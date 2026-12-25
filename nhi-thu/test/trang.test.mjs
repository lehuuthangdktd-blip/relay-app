// Quy tắc nối mạch giữa các trang: chữ chỉ sang tờ khác, cùng cực, cùng số dây, cùng tên, và phần người dùng chỉ thêm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromSample, model, run, line, find } from './chung.mjs';
import { KIEU, KIEU_LA, KIEU_CHU, KIEU_LOI, sheetsOf } from './kieu-trang.mjs';
import { Pen } from '../src/app/sample.js';
import { search, refAt } from '../src/core/model.js';
import { doubt, jumpText, missText, pageName, toText } from '../src/core/trace.js';
import { learn, readRef } from '../src/core/refs.js';
import { nearly, respell, variants } from '../src/core/respell.js';

const linked = M => [M.refs.filter(r => r.to).length, M.refs.length], jumps = r => r.feed.flatMap(f => f.steps.filter(s => s.kind === 'jump'));
/** Đủ 3 nhánh cấp YT1 (một nhánh qua tờ 2), 2 nhánh cấp YC, và H1 ở tờ 3 nối được tới cả hai cực nguồn. */
function whole(M) {
  const T = q => { const h = search(M, q)[0]; return h ? run(M, h) : { feed: [], back: [] }; }, a = T('YT1'), b = T('H1'), c = T('YC');
  return a.feed.length === 3 && a.feed.some(f => /^\+110VDC .*BO1/.test(line(f))) && c.feed.length === 2 && b.feed.length === 1 && /^\+110VDC > X1:1/.test(line(b.feed[0])) && /^-110VDC/.test(line(b.back[0] || { steps: [] }));
}
for (const [name, set] of [['quen thuộc', KIEU], ['lạ', KIEU_LA], ['cùng chữ ở hai đầu dây', KIEU_CHU]]) for (const cover of [0, 2]) test(`${Object.keys(set).length} kiểu ghi ${name}${cover ? ', file có 2 trang bìa' : ''}: mạch đi đủ qua các tờ`, () => {
  assert.deepEqual(Object.entries(set).filter(([, o]) => !whole(model(sheetsOf(o, { cover })))).map(([k]) => k), []);
});

test(`${Object.keys(KIEU_LOI).length} cách ghi bằng lời tiếng Việt, tiếng Anh, tiếng Trung và bằng dấu khác`, () => {
  assert.deepEqual(Object.entries(KIEU_LOI).filter(([, o]) => !whole(model(sheetsOf(o)))).map(([k]) => k), []);
});
test('hai file cùng đánh số tờ từ 1: chỉ nối trong cùng một file', () => {
  for (const o of [KIEU['101/2.1'], KIEU['SH.2'], KIEU['2/A1 (IEC)'], KIEU_CHU['A trong khung mũi tên']]) {
    const M = model([...sheetsOf(o), ...sheetsOf(o)]), p = n => Math.floor(M.nodes[n].p / 3); assert.equal(M.links.filter(l => p(l.a) !== p(l.b)).length, 0); assert.deepEqual(search(M, 'YT1').slice(0, 2).map(h => run(M, h).feed.length), [3, 3]);
  }
});

// ---- hai tờ nhỏ: tờ 1 có nguồn và áp tô mát Q1, tờ 2 có tiếp điểm S5 và cuộn K5. a, b vẽ đầu dây ở từng tờ ----
function two(a, b = a) {
  const p = new Pen(), q = new Pen(); for (const z of [p, q]) { z.rect(10, 10, 410, 287, { lw: 0.6 }); z.line(10, 258, 410, 258); }
  p.text('+110VDC', 60, 30, { a: 'm', h: 2.4 }); p.column(60, 32, 120, [['no', 60, 'Q1', '1', '2']]); a(p, 60, 120, 1);
  q.column(200, 60, 200, [['no', 100, 'S5', '13', '14'], ['coil', 150, 'K5']]); q.text('-110VDC', 200, 204, { a: 'm', h: 2.4 }); b(q, 200, 60, -1);
  return [p, q].map(z => ({ w: 420, h: 297, dxf: true, paths: z.paths, texts: z.texts }));
}
const term = (s, wire) => (p, x, y, d) => { p.term(x, y + 0.9 * d, s); if (wire) p.wire(wire, x, y - 14 * d); }, at = s => (p, x, y, d) => p.text(s, x, d > 0 ? y + 3.4 : y - 1.4, { a: 'm', h: 2 }), feed = M => run(M, 'K5').feed.map(line);

test('cùng một cực vẽ ở hai tờ là một điểm điện', () => {
  const M = model(two(term('X1:7'))); assert.deepEqual(feed(M), ['+110VDC > Q1:1-2 > X1:7 > sang trang 2 > X1:7 > S5:13-14 > K5']);
  const s = jumps(run(M, 'K5'))[0]; assert.equal(s.how, 'terminal'); assert.match(jumpText(s), /cực X1:7/); assert.notEqual(doubt(s), '', 'chỉ có tên cực trùng nhau thì phải nhắc kiểm tra');
  const N = model(two(term('X1:7', '137'))); assert.equal(doubt(jumps(run(N, 'K5'))[0]), '', 'trùng cả cực lẫn số dây thì chắc chắn');
});
test('cực trùng tên nhưng khác số dây hoặc ở hai tủ khác nhau thì không nối', () => {
  assert.deepEqual(feed(model(two(term('X1:7', '137'), term('X1:7', '205')))), []);
  const l = two(term('X1:7')); for (const [i, s] of ['+RP1', '+CP1'].entries()) { const p = new Pen(); p.text(s, 340, 275, { h: 3 }); l[i].texts.push(...p.texts); } assert.deepEqual(feed(model(l)), []);
});
test('không có chữ chỉ sang tờ: nối theo số dây, tên đầu dây, địa chỉ đầu kia', () => {
  const how = (a, b) => { const M = model(two(a, b)), r = run(M, 'K5'); return [r.feed.length, jumps(r)[0]?.how, jumps(r)[0]?.sure]; }, wire = s => (p, x, y, d) => p.wire(s, x, y - 14 * d);
  assert.deepEqual(how(wire('137')), [1, 'samelabel', false]); assert.deepEqual(how(at('TRIP')), [1, 'samename', false]); assert.deepEqual(how(at('X2:5'), term('X2:5')), [1, 'address', false]);
  assert.deepEqual(how(at('X2:5'), (p, x, y, d) => { term('X2:5')(p, x, y, d); p.text('X9:1', 90, 200); }), [1, 'address', false]);
  // khác số dây, tên quá chung chung, số chỉ có một hai chữ số: không nối
  for (const [a, b] of [[wire('137'), wire('139')], [at('COM')], [at('SPARE')], [wire('7')]]) assert.equal(how(a, b)[0], 0);
});
test('chữ chỉ sang tờ mà tờ kia không ghi ngược lại: tìm theo số dây, rồi theo ô tọa độ', () => {
  const to2 = (s, wire) => (p, x, y, d) => { p.line(x, y, x + 60, y); p.ref(x + 60, y, 1, s); if (wire) p.wire(wire, x, y - 14 * d); }, A = model(two(to2('/2.4', '137'), (p, x, y, d) => p.wire('137', x, y - 14 * d)));
  assert.equal(feed(A).length, 1); const s = jumps(run(A, 'K5'))[0]; assert.deepEqual([s.how, s.why, s.by, s.sure], ['xref', 'label', '137', true]);
  // tờ 2 không ghi gì: ô được chỉ chỉ có đúng một đầu dây hở, nối nhưng phải nhắc kiểm tra
  const M = model(sheetsOf({ ref: r => (r.page === 2 ? `/${r.page}.${r.col}.${r.row}` : '') })); assert.equal(run(M, 'YT1').feed.length, 3);
  assert.deepEqual(linked(M), [5, 5]); const z = M.refs; assert.deepEqual(z.map(r => [r.why, r.sure]), z.map(() => ['zone', false])); assert.match(doubt(jumps(run(M, 'YT1'))[0]), /ô/);
});
test('đầu nối trang cùng chữ: nối đủ 5 cặp, ít bằng chứng thì nhắc kiểm tra, dây đi cùng một nơi thì không nối với nhau', () => {
  for (const [k, o] of Object.entries(KIEU_CHU)) assert.deepEqual(linked(model(sheetsOf(o))), [10, 10], k);
  const end = (s, turn = 1) => (p, x, y, d) => { const k = d * turn; p.line(x, y, x + 60 * k, y); p.ref(x + 60 * k, y, k, s); }, M = model(two(end('TRIP COIL 1'))); assert.equal(feed(M).length, 1); assert.match(doubt(jumps(run(M, 'K5'))[0]), /không ghi số tờ/);
  assert.deepEqual(feed(model(two(end('A')))), [], 'một cặp chữ A đơn lẻ chưa đủ tin'); assert.deepEqual(feed(model(two(end('TỚI SCADA')))), []); assert.deepEqual(feed(model(two(end('TRIP COIL 1'), end('TRIP COIL 1', -1)))), [], 'hai dây cùng đi ra');
});
test('không bao giờ nối cực dương với cực âm, kể cả khi dây đã qua áp tô mát, dù chữ chỉ qua lại nhau', () => {
  const l = two((p, x, y) => { p.line(x, y, x + 60, y); p.ref(x + 60, y, 1, 'SH.2'); }, (p, x, y) => { p.line(x, y, x - 60, y); p.ref(x - 60, y, -1, 'SH.1'); p.text('-110VDC', x - 30, y - 2, { h: 2.4, a: 'm' }); });
  const M = model(l); assert.deepEqual(linked(M), [0, 2]); assert.ok(M.links.every(l => M.nodes[l.a].p === M.nodes[l.b].p));
});

// ---- phần người dùng chỉ thêm ----
const text = (M, p, s) => { const t = M.pages[p].texts.find(t => t.s === s); return { p, x: t.cx, y: t.cy }; };

// ---- bản scan: c là độ tin của bộ đọc chữ. bad: [chữ đúng, chữ đọc sai, trang, lần xuất hiện thứ mấy trên trang] ----
const scan = (o, bad) => sheetsOf(o).map((r, p) => { const seen = new Map(); return { ...r, texts: r.texts.map(t => { const k = (seen.get(t.s) || 0) + 1; seen.set(t.s, k); const z = bad.find(([a, , q, n = 1]) => a === t.s && q === p + 1 && n === k); return { ...t, s: z ? z[1] : t.s, c: 90 }; }) }; });
test('bản scan đọc sai một ký tự: đoán lại theo kiểu ghi chung của bộ bản vẽ', () => {
  const S = [['101/2.1', [['101/1.8', '10111.8', 2], ['133/1.7', '13311.7', 2], ['102/3.1', '10213.1', 2]]], ['101 (2.1)', [['101 (2.1)', '101(2.1)', 1], ['102 (3.1)', '102(3.1)', 2]]],
    ['TO SH. 2 / FROM SH. 1', [['TO SH. 2', 'T0 SH.2', 1], ['TO SH. 2', 'T0 SH. 2', 1, 2], ['TO SH. 3', 'T0 SH. 3', 2]]], ['ĐẾN TỜ SỐ 02', [['ĐẾN TỜ SỐ 02', 'DEN T0 S5 02', 1], ['TỪ TỜ SỐ 01', 'TU T0 S0 01', 2]]],
    ['=D01+R01/2.1', [['=D01+R01/2.2', '-D01+R01/2.2', 1], ['=D01+R01/2.1', '=D01+R012.1', 1], ['=D01+R01/3.1', '=D01+R01.3.1', 2], ['=D01+R01/2.8', 'D01+R01/2.8', 3]]]];
  for (const [k, bad] of S) { const M = model(scan(KIEU[k] || KIEU_LA[k], bad)); assert.deepEqual(linked(M), [10, 10], k); assert.ok(whole(M), k); }
  const M = model(scan(KIEU['101/2.1'], [['101/1.8', '10111.8', 2]])); assert.ok(M.refs.some(r => r.p === 1 && r.text === '101/1.8'), 'hiện chữ đã đoán lại, không hiện chữ đọc sai');
  const cad = model(scan(KIEU['101/2.1'], [['101/1.8', '10111.8', 2]]).map(r => ({ ...r, texts: r.texts.map(({ c, ...t }) => t) }))); assert.ok(!cad.refs.some(r => r.p === 1 && r.text === '101/1.8'), 'chữ lấy thẳng từ file CAD thì không đoán lại');
});
test('bản scan mất dấu trừ ở -110VDC: không coi đó là cực dương thứ hai', () => {
  const M = model(scan(KIEU['101/2.1'], [['-110VDC', '110VDC', 1]])), a = run(M, 'YT1'); assert.equal(a.feed.length, 3); assert.ok(a.feed.every(f => line(f).startsWith('+110VDC'))); assert.match(line(a.back[0]), /^110VDC/);
});
test('ký tự mũi tên trước số tờ chỉ còn một mẩu gạch trên bản scan: không bị coi là một sợi dây', () => {
  const l = sheetsOf(KIEU['→ 2.1']).map(r => { const paths = [...r.paths], texts = r.texts.map(t => { const s = t.s.replace(/^[→←] /, ''); if (s === t.s) return { ...t, c: 90 }; const k = t.w / t.s.length; if (t.s[0] === '→') paths.push({ pts: [[t.x, t.y - t.h * 0.35], [t.x + 1.1 * k, t.y - t.h * 0.35]], closed: false, stroke: true, fill: false, lw: 0.25, dash: false }); return { ...t, s, x: t.x + 2 * k, w: t.w - 2 * k, c: 90 }; }); return { ...r, paths, texts }; });
  const M = model(l); assert.deepEqual(linked(M), [10, 10]); assert.ok(whole(M));
});
test('số dây đọc lệch một chữ số vẫn nối nhưng nhắc kiểm tra, khác hẳn nhau thì không nối', () => {
  const end = s => (p, x, y, d) => { p.line(x, y, x + 60 * d, y); p.ref(x + 60 * d, y, d, s(d)); }, go = (a, b) => model(two(end(d => (d > 0 ? a : b))).map(r => ({ ...r, texts: r.texts.map(t => ({ ...t, c: 90 })) })));
  const M = go('133 SH.2', '139 SH.1'); assert.equal(feed(M).length, 1); assert.match(doubt(jumps(run(M, 'K5'))[0]), /lệch nhau một ký tự/); assert.equal(jumps(run(go('133 SH.2', '207 SH.1'), 'K5')).length, 0);
});
test('sửa chữ chỉ đường đọc nhầm, giữ nguyên tên thiết bị', () => {
  for (const [a, b] of [['T0 SH.2', 'TO SH.2'], ['101T0 SHT 03', '101 TO SHT 03'], ['DEN T0 S5 02', 'DEN TO SO 02'], ['FR0M SHEET 1', 'FROM SHEET 1'], ['T0 1tren 3', 'TO 1tren 3']]) assert.equal(respell(a), b, a);
  for (const s of ['T0', 'T01', 'QT0 1', 'KT0', 'S5', '50/51', 'T0:1']) assert.equal(respell(s), s);
  assert.ok(variants('10111.8').includes('101/1.8')); assert.ok(variants('-D01+R01/2.2').includes('=D01+R01/2.2')); assert.ok(nearly('133', '139')); assert.ok(!nearly('133', '207')); assert.ok(!nearly('133', '1330'));
});
test('chỉ một chữ thì các chữ cùng kiểu được hiểu theo, chỉ lại hoặc hoàn tác được', () => {
  // chỉ một cặp chữ W12, W11: không đủ dữ kiện để tự hiểu
  const l = sheetsOf({ ref: r => (r.name === '101' && (r.page === 1 || r.page === 2 && r.col === 1) ? 'W' + (r.page + 10) : ''), title: () => {} }), M = model(l); assert.deepEqual(linked(M), [0, 0]);
  const sheets = { 0: 11, 1: 12, 2: 13 }, a = { s: 'W12', to: 12, ...text(M, 0, 'W12'), rx: learn('W12', 12).rx }, no = { not: 'W12', ...text(M, 0, 'W12') };
  assert.deepEqual(linked(model(l, { sheets, refs: [a] })), [2, 2]); assert.deepEqual(linked(model(l, { sheets, refs: [a, no] })), [0, 0]); assert.deepEqual(linked(model(l, { sheets, refs: [no, a] })), [2, 2]);
  const { rx, ...one } = a, N = model(l, { sheets, refs: [one] }); assert.equal(N.refs.length, 1); assert.equal(N.refs[0].goal, 1); // không học kiểu ghi: chỉ riêng chữ này
});
test('khai báo số tờ cho một phần file, các trang còn lại vẫn tự nhận', () => {
  const l = sheetsOf({ ref: r => `SH.${r.page + 40}`, title: () => {} }, { cover: 1 }), M = model(l, { sheets: { 0: null, 1: 41 } });
  assert.equal(M.X.how, 'user'); assert.deepEqual(M.sheet, [null, 41, 42, 43]); assert.ok(whole(M)); assert.equal(pageName(M, 2), 'trang 3 (tờ 42)');
  assert.equal(find(M, 'tờ 42').p, 2); assert.equal(find(M, 'trang 2').p, 1); assert.equal(find(M, 'sheet 43').p, 3);
});
test('bỏ một chỗ nối sai, nối tay một chỗ thiếu', () => {
  const raws = fromSample(), M = model(raws), r = M.refs.find(r => r.p === 0 && r.name === '133'), q = M.nodes[r.to.n], cut = { p: r.p, x: r.x, y: r.y, p2: q.p, x2: q.x, y2: q.y };
  const N = model(raws, { unlinks: [cut] }), z = N.refs.find(r => r.p === 0 && r.name === '133'); assert.deepEqual([z.to, z.miss], [null, 'cut']); assert.match(missText(N, z), /bỏ bằng tay/); assert.deepEqual(linked(N), [8, 10]);
  // bỏ chỗ nối theo chữ rồi thì còn trùng số dây 133, chỗ đó phải hiện là cần kiểm tra
  for (const s of jumps(run(N, 'YT1')).filter(s => s.how !== 'xref')) assert.notEqual(doubt(s), '');
  const l = sheetsOf({ ref: r => (r.name === '133' && r.page === 1 ? '' : `SH.${r.page}`) }), A = model(l), a = A.refs.find(r => !r.to), an = A.pages[1], e = an.loose.find(e => e.x / an.w > 0.1 && e.y / an.h > 0.4 && e.y / an.h < 0.7);
  assert.equal(run(A, 'YT1').feed.length, 2); assert.equal(a.miss, 'end'); assert.match(missText(A, a), /trang 2/);
  const B = model(l, { joins: [{ p: 0, x1: a.x, y1: a.y, p2: 1, x2: e.x, y2: e.y }] }), b = B.refs[a.id]; assert.deepEqual([b.hand, b.to.p], [true, 1]); assert.equal(run(B, 'YT1').feed.length, 3);
});
test('chạm vào chữ chỉ sang tờ khác, chép các bước có chuyển trang', () => {
  const M = model(fromSample()), t = text(M, 0, '133/2.2'), k = refAt(M, 0, t.x, t.y, 2); assert.equal(k.ref.text, '133/2.2'); assert.equal(k.ref.to.p, 1); assert.equal(refAt(M, 0, M.pages[0].w / 2, M.pages[0].h / 2, 0.3), null);
  const r = run(M, 'YT1'), i = r.feed.findIndex(f => f.steps.some(s => s.kind === 'jump')); assert.match(toText(M, r, i), /[Ss]ang trang 2/); assert.doesNotMatch(toText(M, r, i), /[*_#`<>\u2014]/);
});
test('chữ chỉ sang tờ khác không lẫn với thông số, số dây, tên cực', () => {
  for (const s of ['100/5A', '110/0.1kV', '2x1.5', '230V/50Hz', 'IP54', '22/0.4', 'C16/2P', '4x2.5mm2']) assert.ok(!readRef(s).some(o => o.sure >= 2), s);
  for (const [s, page, row, col] of [['/5.3', 5, null, 3], ['5/C3', 5, 'C', 3], ['SH.05-B3', 5, 'B', 3], ['Đến tờ số 05', 5, null, null], ['2.1/101', 2, null, 1], ['=D01+R01/5.3', 5, null, 3], ['至5/C3', 5, 'C', 3]]) { const o = readRef(s).find(o => o.page === page); assert.ok(o, s); assert.deepEqual([o.row, o.col], [row, col], s); }
});
