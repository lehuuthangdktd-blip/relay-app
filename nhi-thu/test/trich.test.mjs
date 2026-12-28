// Sơ đồ trích: từ bản vẽ gốc dựng ra một tờ mới chỉ có một mạch. Tờ này được dùng để đối chiếu tại tủ,
// nên không được thiếu thiết bị, không thừa thiết bị, không nối sai, và chỗ nào chưa chắc thì phải nói rõ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { circuit, signature, drawn } from './mach-ngau.mjs';
import { asStrokes } from './nhom-trang.mjs';
import { photo, readPhoto } from './anh-nhom.mjs';
import { model, find, fromSample, fromPdf, fromDxf } from './chung.mjs';
import { Pen } from '../src/app/sample.js';
import { extract } from '../src/core/extract.js';
import { sketch, headOf, nameOf, placeName, SCANNED } from '../src/core/sketch.js';
import { askedRole, coilsFor, coilRole, driverOf } from '../src/core/roles.js';
import { toPdf } from '../src/core/out-pdf.js';
import { toDxf } from '../src/core/out-dxf.js';
import { decodeDxf, parseDxf } from '../src/core/dxf.js';
import { extractPdfPage } from '../src/core/pdf.js';
import { fold } from '../src/core/viet.js';
import { trace } from '../src/core/trace.js';

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const readPdf = async u8 => { const doc = await pdfjs.getDocument({ data: new Uint8Array(u8), verbosity: 0 }).promise, out = []; for (let i = 1; i <= doc.numPages; i++) out.push(await extractPdfPage(pdfjs, await doc.getPage(i), null)); await doc.destroy(); return out; };
const readDxf = s => parseDxf(decodeDxf(new TextEncoder().encode(s)));
const sheet = (M, G) => sketch(M, G, { ...headOf(M, G), file: 'bản vẽ thử', date: '28/12/2026' });
const names = (G, c) => G.parts.filter(q => c === undefined || q.c === c).map(q => [nameOf(q), ...(q.style === 'term' ? [] : [q.pins.filter(Boolean).join('-')])].join(' '));
/** Các mạch ngẫu nhiên có đáp án. Mạch nào vẽ không vừa khổ giấy thì bỏ qua. */
function circuits(from, to, o) { const l = []; for (let s = from; s <= to; s++) try { l.push({ seed: s, ...circuit(s, o) }); } catch { /* không vừa giấy */ } return l; }
const got = (raws, goal, o) => { const M = model(raws), G = extract(M, find(M, goal), o); assert.equal(G.reason, undefined, goal); return { M, G }; };

const CUT = ['X1:1', '1QF 1-2', '43LR 5-6', 'SB2 13-14', 'X1:6', '52a 13-14', 'X1:7', 'YT1 A1-A2', '43LR 7-8', 'K2 13-14', 'X2:1', 'F21 BO1 21-22', 'X2:2', 'X1:8', '1QF 4-3', 'X1:2'];
const RELAY = ['X2:9', 'DO2 1-2', 'X2:10', 'K2 A1-A2', 'X2:11'];

for (const [k, load] of [['vẽ sẵn', fromSample], ['PDF', fromPdf], ['DXF', fromDxf]]) test(`mạch cắt YT1 của bản vẽ mẫu, đọc từ ${k}: đủ thiết bị từ nguồn đến cuộn cắt và về cực âm`, async () => {
  const { M, G } = got(await load(), 'YT1'), H = headOf(M, G);
  assert.deepEqual(names(G, 0).sort(), [...CUT].sort()); assert.deepEqual(names(G, 1).sort(), [...RELAY].sort()); assert.equal(G.parts.length, CUT.length + RELAY.length);
  assert.deepEqual([H.title, H.sub, H.sheets], ['SƠ ĐỒ TRÍCH MẠCH CẮT YT1', 'Từ +110VDC đến cuộn cắt YT1, về -110VDC', '1, 2']);
  const by = s => G.parts.find(q => nameOf(q) === s); assert.deepEqual(['1QF', 'SB2', '52a', 'K2', 'F21 BO1', 'YT1', 'X1:6'].map(s => by(s).name), ['áp tô mát (CB)', 'nút ấn', 'tiếp điểm phụ máy cắt', 'tiếp điểm rơ le', 'tiếp điểm rơ le', 'cuộn cắt', 'cực đấu dây']);
  assert.equal(placeName(M, by('YT1').places[0]), 'tờ 1, ô E5'); assert.ok(![...G.parts, ...G.marks].some(q => q.soft || q.guess), 'bản vẽ mẫu rõ ràng thì không có chỗ nào phải đoán');
});

test('mạch đóng YC: công tắc hành trình, tiếp điểm khóa 86, kèm mạch cuộn của rơ le 86 và K1', () => {
  const { G } = got(fromSample(), 'YC'), by = s => G.parts.find(q => nameOf(q) === s && q.c === 0);
  assert.deepEqual(G.drives.map(e => e.tag).sort(), ['86', 'K1']); assert.equal(G.role, 'close'); assert.equal(by('LS1').name, 'công tắc hành trình'); assert.equal(by('86').contact, 'NC'); assert.equal(by('YC').name, 'cuộn đóng');
  const { G: B } = got(fromSample(), 'YC', { drives: false }); assert.deepEqual(names(B).sort(), names(G, 0).sort(), 'bỏ chọn mạch cuộn rơ le thì chỉ còn mạch chính'); assert.equal(B.drives.length, 2);
});

test('mạch ngẫu nhiên nhiều nhánh, nhiều tờ, ba cách ghi địa chỉ: trích ra đúng mạch, không thiếu, không thừa, không nối sai', () => {
  let n = 0; for (const ghi of ['nhom', 'day', 'to']) for (const c of circuits(1, 14, { ghi })) { n++; assert.deepEqual(signature(drawn(got(c.sheets, c.goal).G)), signature(c.truth), `${ghi}, mạch ${c.seed}`); }
  assert.ok(n > 30, `chỉ thử được ${n} mạch`);
});

test('số tổ hợp nhánh quá lớn không liệt kê hết được thì vẫn đủ mặt mọi thiết bị', () => {
  const big = circuits(1, 60, { ghi: 'nhom', wide: 5 }).filter(c => c.paths[0] > 40).slice(0, 5); assert.ok(big.length > 1);
  for (const c of big) assert.deepEqual(signature(drawn(got(c.sheets, c.goal).G)), signature(c.truth), `mạch ${c.seed}, ${c.paths[0]} đường`);
});

test('tờ mới lưu ra PDF, DXF rồi mở lại bằng chính ứng dụng: vẫn đúng mạch đó', async () => {
  for (const c of circuits(1, 7, { ghi: 'nhom' })) {
    const { M, G } = got(c.sheets, c.goal), R = sheet(M, G), want = signature(c.truth);
    for (const [k, raws] of [['PDF', await readPdf(await toPdf(R, { title: 'thử' }))], ['DXF', readDxf(toDxf(R))]]) { assert.equal(raws.length, 1, 'chỉ một tờ'); assert.deepEqual(signature(drawn(got(raws, c.goal).G)), want, `${k}, mạch ${c.seed}`); }
  }
  const { M, G } = got(fromSample(), 'YT1'), back = got(await readPdf(await toPdf(sheet(M, G), {})), 'YT1'); assert.deepEqual(names(back.G).sort(), names(G).sort()); assert.deepEqual(signature(drawn(back.G)).map(s => s.replaceAll('F21 BO1', 'BO1')).sort(), signature(drawn(G))); // trên tờ mới, tên rơ le chứa tiếp điểm được ghi liền
});

/** Chữ đè chữ, chữ đè nét, chữ ra ngoài khung trên tờ mới. */
function messy(R) {
  const out = [], B = R.texts.map(t => [t.x, t.y - t.h, t.x + t.w, t.y + 0.2 * t.h]), e = 0.12, over = (p, q) => p[0] < q[2] - e && q[0] < p[2] - e && p[1] < q[3] - e && q[1] < p[3] - e;
  B.forEach((b, i) => {
    const s = R.texts[i].s, z = [b[0] + 0.25, b[1] + 0.25, b[2] - 0.25, R.texts[i].y - 0.15]; for (let j = 0; j < i; j++) if (over(b, B[j])) out.push(`"${s}" đè "${R.texts[j].s}"`); if (b[0] < 10 || b[2] > R.w - 10 || b[1] < 10 || b[3] > R.h - 10) out.push(`"${s}" ra ngoài khung`);
    for (const p of R.paths) { if (p.frame && p.lw > 0.5) continue; const P = p.closed ? [...p.pts, p.pts[0]] : p.pts; if (P.some((a, k) => k && Array.from({ length: 21 }, (_, t) => t / 20).some(t => { const x = P[k - 1][0] + (a[0] - P[k - 1][0]) * t, y = P[k - 1][1] + (a[1] - P[k - 1][1]) * t; return x > z[0] && x < z[2] && y > z[1] && y < z[3]; }))) out.push(`"${s}" đè lên nét`); }
  }); return out;
}
test('tờ mới đọc được: không chữ nào đè lên chữ khác, lên nét hoặc ra ngoài khung, không có dấu gạch dài', () => {
  const M = model(fromSample()), l = ['YT1', 'YC', 'K2', '86', 'H1'].map(s => [s, M, extract(M, find(M, s))]); for (const ghi of ['nhom', 'day']) for (const c of circuits(20, 27, { ghi, wide: 4 })) l.push([`${ghi} ${c.seed}`, ...Object.values(got(c.sheets, c.goal))]);
  for (const [k, M, G] of l) { const R = sheet(M, G); assert.deepEqual(messy(R), [], k); assert.ok(!R.texts.some(t => /[\u2013\u2014]/.test(t.s)), k); assert.ok(R.size, `${k}: phải vừa một khổ giấy chuẩn`); }
});

test('số chân không thấy trên bản vẽ gốc: tờ mới ghi dấu ? và nhắc xem lại, không để trống như thể đã đủ', () => {
  const full = got(fromSample(), 'YT1'), all = S => S.texts.map(t => t.s); assert.ok(!all(sheet(full.M, full.G)).some(s => s.includes('?')), 'đủ số chân thì không có dấu ?');
  const raws = structuredClone(fromSample()), p = raws.findIndex(r => r.texts.some(t => t.s === 'SB2')), at = raws[p].texts.find(t => t.s === 'SB2'), near = raws[p].texts.filter(t => t.s === '14').sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
  raws[p].texts = raws[p].texts.filter(t => t !== near); const { M, G } = got(raws, 'YT1'), l = all(sheet(M, G));
  assert.ok(l.includes('13-?'), 'cột Chân'); assert.ok(l.includes('?'), 'trên hình'); assert.match(l.join(' '), /Dấu \? là số chân không thấy trên bản vẽ gốc hoặc máy chưa đọc được: SB2\. Phải xem lại bản gốc\./);
});

test('mỗi thiết bị trên tờ mới có đúng một dòng trong bảng đối chiếu và chạm vào thì biết chỗ trên bản vẽ gốc', () => {
  const { M, G } = got(fromSample(), 'YT1'), R = sheet(M, G); for (const q of G.parts) { const z = R.hot.filter(z => z.q === q); assert.ok(z.length >= 2, `${nameOf(q)}: phải chạm được ở cả sơ đồ lẫn bảng`); assert.ok(q.places.length, nameOf(q)); }
  const said = R.texts.map(t => t.s).join(' '); for (const s of ['Đối chiếu tại tủ', 'cuộn cắt', '+110VDC', '-110VDC', 'đo kiểm tra không còn điện', 'còn cấp cho các mạch khác, không vẽ ở đây']) assert.ok(said.includes(s), s);
});

test('gõ chức năng thay cho tên: mạch cắt, mạch đóng', () => {
  for (const s of ['mạch cắt', 'Mạch cắt máy cắt', 'cuộn cắt', 'MACH CAT', 'trip coil', 'sơ đồ mạch cắt của máy cắt', 'trip circuit']) assert.equal(askedRole(s), 'trip', s);
  for (const s of ['mạch đóng', 'cuộn đóng máy cắt', 'closing coil', 'close circuit']) assert.equal(askedRole(s), 'close', s);
  for (const s of ['YT1', 'máy cắt', 'đóng', 'open', '101', 'cầu chì', 'mạch điều khiển']) assert.equal(askedRole(s), null, s);
  const M = model(fromSample()); assert.deepEqual([coilsFor(M, 'trip'), coilsFor(M, 'close')].map(l => l.map(e => e.tag)), [['YT1'], ['YC']]); assert.equal(coilRole(M, M.els.find(e => e.tag === 'K2' && e.type === 'coil')).role, '', 'rơ le trung gian không phải cuộn cắt');
  assert.equal(driverOf(M, M.els.find(e => e.tag === 'K2' && e.type === 'contact')).el.type, 'coil');
});

test('vị trí ngay tại nguồn, vị trí không có dây thì nói lý do, không vẽ tờ trống', () => {
  const M = model(fromSample()); assert.equal(extract(M, find(M, '+110VDC')).reason, 'tai-nguon');
  const P = new Pen(); P.column(100, 60, 200, [['no', 95, 'S1', '13', '14'], ['coil', 150, 'YT1']]); const N = model([{ w: 420, h: 297, dxf: true, paths: P.paths, texts: P.texts }]), G = extract(N, find(N, 'YT1')); assert.ok(G.reason || G.points.some(p => p.lost), 'không có nguồn thì phải ghi rõ');
});

/** Một tờ vẽ tay cho từng tình huống đã từng làm sai. */
const draw = f => { const P = new Pen(); f(P); return [{ w: 420, h: 297, dxf: true, paths: P.paths, texts: P.texts }]; };
test('đường về không đi vòng qua cuộn khác, kể cả khi lối đó ngắn hơn', () => {
  // cuộn đang xem và cuộn khác đấu chung cực trên; đường về riêng của nó đi qua hai cực
  const { G } = got(draw(P => { P.text('+110VDC', 100, 48, { a: 'm' }); P.column(100, 50, 130, [['term', 60, 'X1:1'], ['no', 80, 'SB1', '13', '14']]); P.line(100, 130, 160, 130); P.column(100, 130, 220, [['coil', 150, 'YT1'], ['term', 180, 'X1:5'], ['term', 200, 'X1:6']]); P.column(160, 130, 220, [['coil', 150, 'K9']]); P.line(80, 220, 160, 220); P.text('-110VDC', 78, 221, { a: 'r' }); }), 'YT1');
  assert.deepEqual(names(G), ['X1:1', 'SB1 13-14', 'YT1 A1-A2', 'X1:5', 'X1:6']);
});
test('hai đầu một cực hàng kẹp cùng số dây: vẫn vẽ cực đó, không nối tắt qua', () => {
  const { G } = got(draw(P => { P.text('+110VDC', 100, 48, { a: 'm' }); P.column(100, 50, 220, [['no', 70, 'SB1', '13', '14'], ['term', 110, 'X1:3'], ['no', 140, '52a', '13', '14'], ['coil', 170, 'YT1'], ['term', 195, 'X1:4']]); P.wire('105', 100, 98); P.wire('105', 100, 122); P.text('-110VDC', 100, 226, { a: 'm' }); }), 'YT1');
  assert.deepEqual(names(G), ['SB1 13-14', 'X1:3', '52a 13-14', 'YT1 A1-A2', 'X1:4']);
});

test('bản scan: tờ ít dây có khung nét đậm vẫn nhận đủ cuộn dây, và tờ mới ghi rõ phải so lại với bản gốc', () => {
  const c = circuit(13, { ghi: 'nhom' }), S = c.sheets.map(r => readPhoto(photo(asStrokes({ ...r, texts: r.texts.map(t => ({ ...t, s: fold(t.s) })) }), 300 / 25.4))), { M, G } = got(S, c.goal);
  assert.deepEqual(signature(drawn(G)), signature(c.truth)); assert.ok(sheet(M, G).texts.map(t => t.s).join(' ').includes(SCANNED.slice(0, 50)));
  const { M: A, G: B } = got(c.sheets, c.goal); assert.ok(!sheet(A, B).texts.map(t => t.s).join(' ').includes(SCANNED.slice(0, 30)), 'file CAD thì không có dòng này');
});
test('trích được mạch của mọi vị trí tìm thấy trên bản vẽ mẫu mà không lỗi', () => {
  const M = model(fromSample()); let n = 0; for (const e of M.els.filter(e => e.pins.length && (e.full || e.tag))) { const G = extract(M, { kind: 'el', el: e.id, p: e.p, x: 0, y: 0 }); if (G.reason) continue; const R = sheet(M, G); assert.ok(R.paths.length && toDxf(R).endsWith('EOF\r\n'), e.tag); n++; }
  assert.ok(n > 40, `chỉ trích được ${n} vị trí`); assert.ok(trace(M, find(M, 'YT1')).feed.length > 1);
});
