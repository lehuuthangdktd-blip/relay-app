// Địa chỉ có tên nhóm bản vẽ (TÍN HIỆU=NHÓM/TỜ.CỘT): bấm hoặc gõ vào là phải tới đúng tờ của đúng ngăn, đúng đầu dây.
// Chạy cả với chữ thật lẫn chữ vẽ bằng nét, vì PDF in từ phần mềm CAD thường không còn chữ nào.
import test from 'node:test';
import assert from 'node:assert/strict';
import { baysOf, asStrokes } from './nhom-trang.mjs';
import { net } from './phong-net.mjs';
import { photo, readPhoto } from './anh-nhom.mjs';
import { circuit } from './mach-ngau.mjs';
import { model, run, line } from './chung.mjs';
import { search, goalOf, addressOf, refAt } from '../src/core/model.js';
import { learn, readRef } from '../src/core/refs.js';
import { doubt, missText, pageName, sheetName } from '../src/core/trace.js';
import { newBook, openBook, packBook, readStrokes, withStrokes } from '../src/core/strokes.js';
import { binarize } from '../src/core/raster.js';
import { turnGray } from '../src/core/flat.js';
import { findTextLines, wayUp } from '../src/core/textscan.js';
import { readLine } from '../src/core/reader.js';
import { fold } from '../src/core/viet.js';

const spell = (sheets, book = newBook()) => sheets.map(s => withStrokes(s, readStrokes(s, book))); // như lúc mở file: các trang dùng chung một bảng nhớ ký tự
const refOf = (M, e) => M.refs.find(r => r.p === e.p && Math.hypot(r.x - e.x, r.y - e.y) < 3);
/** Đầu dây nào nối sai hoặc chưa nối; mảng rỗng là đúng hết. */
function wrong(M, ends) {
  return ends.filter(e => e.to != null).map(e => [e, refOf(M, e), ends[e.to]]).filter(([, r, t]) => { const n = r?.to && M.nodes[r.to.n]; return !n || n.p !== t.p || Math.hypot(n.x - t.x, n.y - t.y) > 3; }).map(([e, r]) => `${e.text}: ${r ? r.text : 'không thấy'}`);
}
/** Số chỗ nối giữa hai ngăn khác nhau mà không dựa vào địa chỉ ghi trên bản vẽ. */
const stray = M => M.links.filter(l => l.type !== 'xref' && M.X.place[M.nodes[l.a].p] !== M.X.place[M.nodes[l.b].p]).length;

const KIEU = {
  'TÊN=NHÓM/TỜ.CỘT': undefined, 'TÊN NHÓM/TỜ.CỘT': r => `${r.name} ${r.g}/${r.no}.${r.col}`, '=NHÓM/TỜ.CỘT, không có tên': r => `${r.g}/${r.no}.${r.col}`, 'TÊN=NHÓM/TỜ, không có cột': r => `${r.name}=${r.g}/${r.no}`,
  '=NHÓM.TỜ.CỘT': r => `${r.name}${r.g}.${r.no}.${r.col}`, '=NHÓM+TỦ/TỜ.CỘT': r => `${r.name}${r.g}+R1/${r.no}.${r.col}`,
};
for (const [k, ref] of Object.entries(KIEU)) test(`kiểu ghi ${k}: tới đúng tờ của đúng ngăn, đúng đầu dây`, () => {
  const { sheets, ends } = baysOf(ref), M = model(sheets);
  assert.deepEqual(sheets.map((_, p) => pageName(M, p)), ['trang 1 (=E01/25)', 'trang 2 (=E01/26)', 'trang 3 (=E02/25)', 'trang 4 (=E02/26)', 'trang 5 (=E03/7)']);
  assert.deepEqual(wrong(M, ends), []); assert.equal(stray(M), 0, 'hai ngăn giống hệt nhau, trùng cả số dây lẫn tên cực, không được nối vào nhau');
  assert.ok(M.refs.filter(r => r.to).every(r => !doubt({ ...r, how: 'xref' })), 'hai đầu ghi địa chỉ của nhau thì là chắc chắn');
});

test('chữ vẽ bằng nét: đọc ra chữ, không coi vòng của số 6, 8, 0 là cực đấu dây, nối đúng như chữ thật', () => {
  const { sheets, ends } = baysOf(), A = model(sheets), M = model(spell(sheets.map(asStrokes))), terms = m => m.els.filter(e => e.type === 'term' || e.type === 'terminal').length;
  assert.deepEqual(wrong(M, ends), []); assert.deepEqual(M.refs.map(r => r.text).sort(), A.refs.map(r => r.text).sort()); assert.equal(stray(M), 0); assert.equal(terms(M), terms(A)); assert.equal(terms(A), 26);
  assert.deepEqual(run(M, 'K36').feed.map(line), run(A, 'K36').feed.map(line)); assert.ok(run(M, 'K36').feed.some(f => f.steps.some(s => s.kind === 'jump')));
});
test('chữ vẽ bằng nét: file không đọc trước thì đúng là hỏng như cũ, để phép thử trên không đậu nhờ may mắn', () => {
  const { sheets } = baysOf(); assert.equal(model(sheets.map(asStrokes)).refs.length, 0);
});
test('chữ vẽ bằng nét: bảng nhớ ký tự lưu lại rồi mở ra cho cùng một kết quả', () => {
  const raws = baysOf().sheets.map(asStrokes), b = newBook(), s = l => l.map(r => r.texts.map(t => t.s)); spell(raws, b); const c = packBook(b), first = s(spell(raws, b));
  assert.deepEqual(s(spell(raws, openBook(JSON.parse(JSON.stringify(c))))), first); assert.ok(JSON.stringify(c).length < 20000);
});

test('gõ địa chỉ, tên tín hiệu hoặc cả hai vào ô tìm: tới đúng đầu dây', () => {
  const { sheets, ends } = baysOf(), M = model(sheets), at = q => { const h = search(M, q)[0]; return h && [h.kind, h.p + 1, h.kind === 'net' ? h.label : h.at || '']; };
  assert.deepEqual(at('=E02/25.6'), ['net', 3, 'Q1.TRIP_8']); assert.deepEqual(at('Q1.TRIP_8=E02/25.6'), ['net', 3, 'Q1.TRIP_8']); assert.deepEqual(at('e02/25.6'), ['net', 3, 'Q1.TRIP_8']); assert.deepEqual(at('Q2.TRIP_8=E01/25.6'), ['net', 1, 'Q2.TRIP_8']);
  assert.deepEqual(at('=E02/26'), ['page', 4, '']); assert.deepEqual(at('=E01/26.8'), ['page', 2, '8']); assert.deepEqual(search(M, '=E02/31'), []);
  const l = search(M, 'Q1.TRIP_8').filter(h => h.kind === 'net'); assert.deepEqual(l.map(h => [h.p + 1, h.what]).sort(), [[1, 'tín hiệu'], [3, 'tín hiệu']]);
  assert.deepEqual(addressOf(M, '=E02/25.6').goals, [2]); assert.equal(sheetName(M, 2), '=E02/25'); assert.equal(addressOf(M, 'X1:7'), null);
  // chạm thẳng vào chữ địa chỉ trên bản vẽ
  for (const e of ends) { const t = M.pages[e.p].texts.find(t => t.s === e.text), k = refAt(M, e.p, t.cx, t.cy, 1); assert.equal(k?.ref?.text, e.text); }
});
test('địa chỉ ghi ở chỗ không có dây (bảng tra, chú thích): vẫn dẫn tới đúng đầu dây cùng tên tín hiệu', () => {
  const { sheets, ends } = baysOf(), M = model(sheets), t = M.pages[4].texts.find(t => t.s === 'Q1.TRIP_8=E02/25.6'), k = refAt(M, 4, t.cx, t.cy, 1); assert.ok(k.mark);
  const g = goalOf(M, k.mark, 4), e = ends.find(e => e.p === 2 && e.name === 'Q1.TRIP_8'); assert.equal(g.p, 2); assert.ok(Math.hypot(g.ref.x - e.x, g.ref.y - e.y) < 3);
});
test('tờ được chỉ tới không có trong file: nói rõ thiếu tờ nào, không nối bừa sang tờ cùng số của ngăn khác', () => {
  const { sheets, ends } = baysOf(), M = model(sheets), r = refOf(M, ends.at(-1)); assert.equal(r.to, null); assert.equal(r.miss, 'page'); assert.match(missText(M, r), /=E02\/31/);
  const cut = sheets.filter((_, p) => p !== 2), N = model(cut), lost = ends.filter(e => e.p !== 2 && e.to != null && ends[e.to].p === 2); assert.ok(lost.length > 2); // bỏ tờ =E02/25: tờ =E01/25 cùng số, cùng cột, cùng số dây vẫn còn
  for (const e of lost) { const r = refOf(N, { ...e, p: e.p > 2 ? e.p - 1 : e.p }); assert.equal(r.to, null, e.text); assert.match(missText(N, r), /=E02\/25/); } assert.equal(stray(N), 0);
});
test('chỉ một chữ thì mọi địa chỉ cùng kiểu, kể cả của ngăn khác, được hiểu theo', () => {
  const odd = r => `${r.name}_${r.g.slice(1)}_S${r.no}`, { sheets, ends } = baysOf(odd), M = model(sheets); assert.equal(M.refs.filter(r => r.to).length, 0); // kiểu ghi không có trong quy tắc nào
  const e = ends[4], t = M.pages[e.p].texts.find(t => t.s === e.text), k = learn(e.text, 25, '=E02'); assert.ok(k.rx && k.rg);
  const N = model(sheets, { refs: [{ s: e.text, to: 25, loc: '=E02', p: e.p, x: t.cx, y: t.cy, rx: k.rx, rg: k.rg }] }); assert.deepEqual(wrong(N, ends), []); assert.equal(stray(N), 0);
});

test('bản scan: đọc đủ dấu _ và = trong địa chỉ, dấu gạch dưới không thành dây, nối đúng hai ngăn', () => {
  const { sheets } = baysOf(), R = [0, 2].map(i => readPhoto(photo(asStrokes(sheets[i]), 8))), M = model(R), T = R.map(r => r.texts.map(t => t.s));
  for (const [i, s] of [[0, 'Q1.TRIP_8=E02/25.6'], [0, 'Q2.TRIP_8=E02/25.5'], [1, 'Q1.TRIP_8=E01/25.5'], [1, 'Q2.TRIP_8=E01/25.6'], [0, '=E01'], [1, '=E02']]) assert.ok(T[i].includes(s), `trang ${i + 1} không đọc được ${s}: ${T[i].filter(t => /[=_]/.test(t)).join(' | ')}`);
  const near = M.refs.filter(r => r.to).map(r => `${r.p + 1} ${r.text} > ${r.to.p + 1} ${M.refs[r.to.ref].text}`).sort();
  assert.deepEqual(near, ['1 Q1.TRIP_8=E02/25.6 > 2 Q1.TRIP_8=E01/25.5', '1 Q2.TRIP_8=E02/25.5 > 2 Q2.TRIP_8=E01/25.6', '2 Q1.TRIP_8=E01/25.5 > 1 Q1.TRIP_8=E02/25.6', '2 Q2.TRIP_8=E01/25.6 > 1 Q2.TRIP_8=E02/25.5']);
  // không còn mẩu nét nào trong vùng chữ địa chỉ: dấu gạch dưới sót lại sẽ thành một sợi dây ngắn giữ mất địa chỉ
  for (const r of R) for (const t of r.texts.filter(t => /TRIP_8=/.test(t.s))) assert.equal(r.paths.filter(p => p.pts.every(([x, y]) => x > t.x - 1.4 * t.h && x < t.x + 0.4 * t.h && y > t.y - t.w && y < t.y)).length, 0, t.s);
});

test('địa chỉ có số cột không đọc được vẫn dẫn tới đúng tờ', () => {
  const [r] = readRef('Q1.TRIP_8=E02/25.'); assert.equal(r.loc, '=E02'); assert.equal(r.page, 25); assert.equal(r.col, null); assert.equal(r.name, 'Q1.TRIP_8');
});

test('bản scan có chữ dính liền nhau: vẫn là một dòng, địa chỉ không bị cắt đôi', () => {
  const { sheets } = baysOf(r => `${r.name.replace('TRIP', 'TRIPL')}=${r.g}/${r.no}.${r.col}`), tight = s => { const a = s.indexOf('TRIPL'); return a < 0 ? 0 : i => (i >= a && i < a + 4 ? -0.1 : 2); };
  const R = [0, 2].map(i => readPhoto(photo(asStrokes(sheets[i], tight), 8))), M = model(R), T = R.map(r => r.texts.map(t => t.s).filter(s => /=E0\d\/25/.test(s)));
  for (const l of T) { assert.equal(l.length, 2, T.flat().join(' | ')); for (const s of l) assert.match(s, /^Q[12]\.TR..?L_8=E0[12]\/25\.[56]$/); } // chữ cái dính nhau có thể đọc nhầm một chữ, nhưng dòng không bị cắt mất phần tên
  const L = M.refs.filter(r => r.to); assert.equal(L.length, 4); for (const r of L) { assert.equal(r.to.p, 1 - r.p); assert.equal(M.refs[r.to.ref].text.slice(0, 2), r.text.slice(0, 2)); }
});

test('bản scan in nhòe, chữ I dính chữ P và hai vạch dấu bằng dính nhau: địa chỉ không bị cắt đôi', () => {
  const { sheets, ends } = baysOf(), r = sheets[0], im = photo(asStrokes(r), 8), { g, w } = im, only = (t, s) => asStrokes({ w: r.w, h: r.h, paths: [], texts: [{ ...t, s }] }).paths;
  /** Khung bao các nét thứ a..b của ký tự thứ i trong nhãn t, theo điểm ảnh. */
  const glyph = (t, i) => only(t, t.s).slice(only(t, t.s.slice(0, i)).length, only(t, t.s.slice(0, i + 1)).length), box = P => { const q = P.flatMap(p => p.pts), f = k => q.map(z => z[k] * 8); return [Math.min(...f(0)), Math.min(...f(1)), Math.max(...f(0)), Math.max(...f(1))]; };
  const smear = ([x0, y0, x1, y1], half) => { for (let y = Math.round(y0); y <= y1; y++) for (let x = Math.round(x0); x <= x1; x++) if (!half || y % 2) g[y * w + x] = 60; }; let n = 0;
  for (const t of r.texts.filter(t => /TRIP_8=/.test(t.s))) {
    const I = box(glyph(t, t.s.indexOf('IP'))), P = box(glyph(t, t.s.indexOf('IP') + 1)), [a, b] = glyph(t, t.s.indexOf('=')).map(p => box([p])).sort((a, b) => a[0] - b[0]);
    smear([Math.max(I[0], P[0]), P[3], Math.min(I[2], P[2]), I[1]]); smear([a[2], a[1], b[0], a[3]], true); n++;
  }
  assert.equal(n, 2); const T = readPhoto(im).texts.map(t => t.s).filter(s => /[/_]/.test(s)).sort();
  assert.deepEqual(T.map(s => s.replace('.TRP_', '.TRIP_')), ends.filter(e => e.p === 0).map(e => e.text).sort()); // chữ I dính hẳn vào chữ P thì đọc thiếu chữ I, nhưng dòng còn nguyên
});

test('bản scan nằm ngang có nhiều địa chỉ dài viết dọc: không bị xoay ngang hông, tờ lộn ngược vẫn xoay lại', () => {
  for (const [seed, p] of [[3, 1], [7, 1]]) {
    const r = circuit(seed, { ghi: 'nhom' }).sheets[p], im = photo(asStrokes({ ...r, texts: r.texts.map(t => ({ ...t, s: fold(t.s) })) }), 8), way = (g, w, h) => wayUp(g, findTextLines(binarize(g, w, h), w, h), w, h, readLine);
    assert.ok(im.w > im.h); assert.equal(way(im.g, im.w, im.h), 0, `mạch ${seed}`); assert.equal(way(turnGray(im.g, im.w, im.h, 2), im.w, im.h), 2, `mạch ${seed} lộn ngược`);
  }
});

test('hai tờ cùng số 25 của hai ngăn, mỗi cặp địa chỉ có một tên bị đọc sai: vẫn nối đúng cặp, có đánh dấu cần kiểm tra', () => {
  const { sheets } = baysOf(), say = (r, a, b) => ({ ...r, dxf: undefined, texts: r.texts.map(t => ({ ...t, c: 90, s: t.s === a ? b : t.s })) });
  const M = model([say(sheets[0], 'Q1.TRIP_8=E02/25.6', 'Q1.TRP_8=E02/25.6'), say(sheets[2], 'Q2.TRIP_8=E01/25.6', 'Q2.TRP_8=E01/25.6')]);
  assert.deepEqual(M.sheet, [25, 25]); const L = M.refs.filter(r => r.to).map(r => [r.p, r.text, r.to.p, M.refs[r.to.ref].text, r.sure]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
  assert.deepEqual(L, [[0, 'Q1.TRP_8=E02/25.6', 1, 'Q1.TRIP_8=E01/25.5', false], [0, 'Q2.TRIP_8=E02/25.5', 1, 'Q2.TRP_8=E01/25.6', false], [1, 'Q1.TRIP_8=E01/25.5', 0, 'Q1.TRP_8=E02/25.6', false], [1, 'Q2.TRP_8=E01/25.6', 0, 'Q2.TRIP_8=E02/25.5', false]]);
});

test('chỉ mở vài tờ trong bộ: tờ nào có thì nối đúng, tờ nào thiếu thì báo thiếu chứ không nối sang tờ khác', () => {
  for (const style of [undefined, r => `${r.name}${r.own ? '' : r.g}/${r.no}.${r.col}`]) { // kiểu thứ hai: tờ cùng nhóm thì không ghi nhóm
   const { sheets, ends } = baysOf(style), n = sheets.length;
   for (let k = 1; k < 1 << n; k++) {
     const S = [...sheets.keys()].filter(i => k >> i & 1); if (S.length === n) continue; const M = model(S.map(i => sheets[i]));
     for (const e of ends.filter(e => e.to != null && S.includes(e.p))) {
       const t = ends[e.to], r = refOf(M, { ...e, p: S.indexOf(e.p) }), at = `mở trang ${S.map(i => i + 1)}: ${e.text}`; assert.ok(r, at + ' không thấy'); const q = r.to && M.nodes[r.to.n];
       if (S.includes(t.p)) assert.ok(q && q.p === S.indexOf(t.p) && Math.hypot(q.x - t.x, q.y - t.y) < 3, at + ' nối sai'); else { assert.equal(r.to, null, at + ' nối nhầm sang ' + (q && S[q.p] + 1)); assert.equal(r.miss, 'page', at); }
     }
   }
  }
});
