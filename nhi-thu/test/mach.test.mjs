import test from 'node:test';
import assert from 'node:assert/strict';
import { fromSample, fromDxf, fromPdf, model, run, line, find } from './chung.mjs';
import { dxfR12, dxfLayouts } from './dxf-kieu.mjs';
import { parseDxf } from '../src/core/dxf.js';
import { search, hitTest } from '../src/core/model.js';
import { condition, toText } from '../src/core/trace.js';
import { sameWire } from '../src/core/labels.js';

const CAT = [
  '+110VDC > X1:1 > 1QF:1-2 > 43LR:5-6 > SB2:13-14 > X1:6 > 52a:13-14 > X1:7 > YT1',
  '+110VDC > X1:1 > 1QF:1-2 > 43LR:7-8 > K2:13-14 > X1:6 > 52a:13-14 > X1:7 > YT1',
  '+110VDC > X1:1 > 1QF:1-2 > sang trang 2 > X2:1 > BO1:21-22 > X2:2 > sang trang 1 > X1:6 > 52a:13-14 > X1:7 > YT1',
];
const DONG = [
  '+110VDC > X1:1 > 1QF:1-2 > 43LR:1-2 > SB1:13-14 > X1:3 > 86:21-22 > LS1:13-14 > 52b:21-22 > X1:4 > YC',
  '+110VDC > X1:1 > 1QF:1-2 > 43LR:3-4 > K1:13-14 > X1:3 > 86:21-22 > LS1:13-14 > 52b:21-22 > X1:4 > YC',
];

for (const [name, load] of [['bản vẽ mẫu', fromSample], ['PDF', fromPdf], ['DXF', fromDxf]]) {
  test(`${name}: đủ mọi nhánh từ nguồn đến cuộn cắt và cuộn đóng`, async () => {
    const M = model(await load());
    assert.deepEqual(run(M, 'YT1').feed.map(line).sort(), [...CAT].sort());
    assert.deepEqual(run(M, 'YC').feed.map(line).sort(), [...DONG].sort());
  });
  test(`${name}: đường về cực âm`, async () => {
    const M = model(await load());
    assert.equal(run(M, 'YT1').back.map(line)[0], '-110VDC > X1:2 > 1QF:3-4 > X1:8 > YT1');
  });
}

test('tìm được theo nhiều cách gõ', () => {
  const M = model(fromSample());
  for (const [q, label] of [['yt1', 'YT1'], ['x1 7', 'X1:7'], ['X1:7', 'X1:7'], ['x1.7', 'X1:7'], ['X2 4', 'X2:4'], ['43lr', '43LR'], ['52a', '52a'], ['86', '86']]) assert.equal(find(M, q).label, label, q);
  assert.equal(find(M, '133').kind, 'net'); assert.equal(find(M, 'dây 133').kind, 'net'); assert.equal(find(M, 'trang 2').kind, 'page'); assert.equal(find(M, 'F21').kind, 'zone');
  assert.equal(search(M, 'KHONGCO99').length, 0);
  assert.equal(find(M, 'B01').label, 'BO1', 'gõ số 0 thay chữ O'); assert.equal(find(M, 'Kl').tag ?? find(M, 'Kl').label, 'K1');
  assert.match(find(M, 'cuộn K1').what, /cuộn dây/); assert.match(find(M, 'tiếp điểm K1').what, /tiếp điểm/); assert.equal(find(M, 'cực X1:7').label, 'X1:7'); assert.equal(find(M, 'K1 trang 1').p, 0);
});

test('rơ le có cả cuộn dây và tiếp điểm: cuộn dây đứng trước', () => {
  const M = model(fromSample()), r = search(M, 'K1').filter(o => o.exact);
  assert.ok(r.length >= 2); assert.match(r[0].what, /cuộn dây/); assert.ok(r.slice(1).some(o => /tiếp điểm/.test(o.what)));
});

test('nêu đúng trạng thái cần có của tiếp điểm', () => {
  const M = model(fromSample()), steps = run(M, 'YC').feed[0].steps, need = s => condition(steps.find(z => z.s === s))?.need;
  assert.equal(need('86'), 'phải giữ nguyên'); assert.equal(need('52b'), 'phải giữ nguyên'); assert.equal(need('LS1'), 'phải đóng lại'); assert.equal(need('1QF'), 'phải đang đóng');
});

test('văn bản gửi Zalo là chữ thuần, có đủ từng đoạn', () => {
  const M = model(fromSample()), r = run(M, 'YT1'), t = toText(M, r, 0);
  assert.match(t, /\+110VDC/); assert.match(t, /X1:7/); assert.doesNotMatch(t, /[*_#`<>\u2014]/);
  assert.equal(r.feed[0].steps.filter(s => s.kind === 'seg').length, 8);
});

test('chạm vào dây hoặc ký hiệu trên bản vẽ', () => {
  const M = model(fromSample()), e = M.els.find(x => x.tag === 'YT1'), z = hitTest(M, e.p, (e.box[0] + e.box[2]) / 2, (e.box[1] + e.box[3]) / 2, 2);
  assert.equal(z.kind, 'el'); assert.equal(z.el, e.id);
  const w = find(M, '101'), n = hitTest(M, w.p, w.x, w.y, 2); assert.equal(n.kind, 'net');
  assert.equal(hitTest(M, 0, 405, 20, 1), null);
});

test('sửa tay: cắt dây, nối dây, đặt tên, đặt nguồn', () => {
  const raws = fromSample(), M = model(raws), sb = M.els.find(e => e.tag === 'SB2'), n = M.nodes[sb.pins[1].n];
  const cut = { p: sb.p, x: n.x, y: n.y + 4 };
  const A = model(raws, { cuts: [cut] }); assert.equal(run(A, 'YT1').feed.length, 2);
  const B = model(raws, { cuts: [cut], joins: [{ p: sb.p, x1: n.x, y1: n.y + 1, p2: sb.p, x2: n.x, y2: n.y + 8 }] }); assert.equal(run(B, 'YT1').feed.length, 3);
  const y = M.els.find(e => e.tag === 'YC'), C = model(raws, { tags: [{ p: y.p, x: (y.box[0] + y.box[2]) / 2, y: (y.box[1] + y.box[3]) / 2, s: 'YC9' }] });
  assert.equal(run(C, 'YC9').feed.length, 2);
  const w = find(M, '133'), D = model(raws, { sources: [{ p: w.p, x: w.x, y: w.y, pol: '+', s: 'NGUON THU' }] });
  assert.ok(run(D, 'YT1').feed.some(f => f.source.s === 'NGUON THU'));
});

test('không có nguồn thì báo rõ và liệt kê đầu dây', () => {
  const raws = fromSample().slice(0, 1); raws[0].texts = raws[0].texts.filter(t => !/110V|\/\d\.\d/.test(t.s));
  const r = run(model(raws), 'YT1'); assert.equal(r.feed.length, 0); assert.ok(r.ends.length > 0);
});

test('thiếu tờ bản vẽ: vẫn dò được tới chỗ chuyển trang', () => {
  const M = model(fromSample().slice(1)); // chỉ có tờ 2 và 3
  const r = run(M, 'BO1'); assert.ok(r.feed.length > 0); assert.equal(r.feed[0].source.kind, 'ref');
});

test('cùng số dây ở hai chỗ thì nối, nhưng +110VDC với -110VDC và tên một chữ cái thì không', () => {
  const M = model(fromSample()), same = M.links.filter(l => l.type === 'samelabel');
  assert.equal(same.filter(l => /110VDC/.test(l.label) && M.nets[M.nodes[l.a].net].src.some(s => s.pol === '+') && M.nets[M.nodes[l.b].net].src.some(s => s.pol === '-')).length, 0);
  assert.equal(same.filter(l => /^[A-Z]$/i.test(l.label)).length, 0);
  assert.equal(find(M, '+110VDC').label, '+110VDC'); assert.equal(find(M, '-110VDC').label, '-110VDC');
  assert.deepEqual([...new Set(search(M, '110VDC').filter(o => o.kind === 'net').map(o => o.label))].sort(), ['+110VDC', '-110VDC']);
});

test('chữ hay lặp lại trên nhiều dây không được coi là số dây chung', () => {
  for (const x of ['133', '101', 'A411', 'n102', '133A', '208N', '24V2', '+110VDC', '-KM1', 'L1/N', '1003', 'X1:7', '7L+']) assert.equal(sameWire(x), true, x);
  for (const x of ['Cáp', 'Cap', 'COM', 'SUPPLY', 'GNYE', '16A', '20A', 'C16', '125A', '2,5', '1.5', '0.75', '7m', '2.5mm2', '6 bar', 'BO1', 'BI12', 'COM2', 'I0', 'A1', 'U1', '--']) assert.equal(sameWire(x), false, x);
});

test('sơ đồ hàng kẹp: tìm đúng cực, đi qua ô cực, không nối các dây với nhau vì chữ giống nhau', () => {
  const path = (pts, closed) => ({ pts, closed, stroke: true, lw: 0.35 }), T = (s, x, y, up, h = 3) => ({ s, x, y, w: s.length * h * 0.75, h, ang: up ? -Math.PI / 2 : 0 }), paths = [], texts = [T('SƠ ĐỒ ĐẤU NỐI HÀNG KẸP X1', 20, 285), T('+110VDC', 41, 55)];
  for (let i = 1; i <= 12; i++) {
    const x = 33 + i * 15; paths.push(path([[x, 100], [x + 15, 100], [x + 15, 152], [x, 152]], true), path([[x + 7.5, 100], [x + 7.5, 62]]), path([[x + 7.5, 152], [x + 7.5, 225]]));
    texts.push(T('X1:' + i, x + 9, 148, 1), T(`K${i}:14`, x + 9, 121, 1), T('Cáp', x + 6.5, 205, 1), T('16A', x + 6.5, 180, 1), T(String(200 + i), x + 6.5, 92, 1));
  }
  const M = model([{ w: 420, h: 297, paths, texts }]); assert.equal(M.links.filter(l => l.type === 'samelabel').length, 0);
  const at = i => hitTest(M, 0, (40.5 + i * 15) * M.pages[0].w / 420, 215 * M.pages[0].h / 297), hit = find(M, 'X1:7'); assert.equal(hit.label, 'X1:7'); assert.equal(hit.what, 'cực đấu dây');
  assert.deepEqual(run(M, at(1)).feed.map(line), ['+110VDC > X1:1 > dây']); for (const i of [2, 7, 12]) assert.equal(run(M, at(i)).feed.length, 0, 'cực ' + i);
});

for (const [name, make] of [['R12, tờ vẽ là khối chèn tỷ lệ 2, chấm nối bị tách mảnh', dxfR12], ['mỗi tờ một layout', dxfLayouts]]) test(`DXF ${name}: vẫn đủ nhánh và đúng thứ tự tờ`, () => {
  const sheets = parseDxf(make(fromSample())); assert.equal(sheets.length, 3);
  if (make === dxfLayouts) assert.deepEqual(sheets.map(r => r.label), ['Tờ 1', 'Tờ 2', 'Tờ 3']);
  const M = model(sheets); assert.deepEqual(run(M, 'YT1').feed.map(line).sort(), [...CAT].sort()); assert.deepEqual(run(M, 'YC').feed.map(line).sort(), [...DONG].sort());
});

test('nhiều tủ vẽ cùng sơ đồ, cùng số dây: chỉ nối trong cụm trang của tủ đó', () => {
  const one = fromSample(), n = one.length, at = f => new Set(f.flatMap(b => b.steps.map(s => s.p))), M = model([...one, ...one, ...one]);
  assert.deepEqual(M.groups, [[0, 1, 2], [3, 4, 5], [6, 7, 8]]);
  for (const tu of [0, 1, 2]) for (const [q, want] of [['YT1', CAT], ['YC', DONG]]) {
    const hit = search(M, q).find(o => o.exact && o.p === tu * n), r = run(M, hit);
    assert.deepEqual(r.feed.map(line).map(s => s.replace(/sang trang (\d+)/g, (z, p) => `sang trang ${p - tu * n}`)).sort(), [...want].sort(), `${q} tủ ${tu + 1}`);
    for (const p of at([...r.feed, ...r.back])) assert.equal(Math.floor(p / n), tu);
  }
  // tờ 1 không ghi tham chiếu, mỗi tủ đánh số tờ lại từ 1: tham chiếu ở tờ 2 phải trỏ về tờ 1 của chính tủ đó
  const cut = structuredClone(one); cut[0].texts = cut[0].texts.filter(t => !/\/\d\.\d/.test(t.s)); const W = model([...cut, ...cut, ...cut]);
  for (const r of W.refs) assert.equal(Math.floor(r.goal / n), Math.floor(r.p / n), r.text);
  for (const tu of [0, 1, 2]) for (const p of at(run(W, search(W, 'YT1').find(o => o.exact && o.p === tu * n)).feed)) assert.equal(Math.floor(p / n), tu);
  // xếp theo loại tờ thay vì theo tủ vẫn chia đúng
  assert.deepEqual(model([one[0], one[0], one[1], one[1]]).groups, [[0, 2], [1, 3]]);
  // người dùng khai báo lại cụm
  const X = model([...one, ...one], { groups: [[0, 1, 2, 3, 4, 5]] }); assert.equal(X.groups.length, 0); assert.ok(X.links.some(l => l.type === 'samelabel' && X.nodes[l.a].p < 3 && X.nodes[l.b].p > 2));
  assert.equal(model(one).groups.length, 0);
});
