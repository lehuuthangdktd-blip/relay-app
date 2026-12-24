import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceOf, isRating, looksAnsi, looksTag, looksWire, key } from '../src/core/labels.js';
import { fixLegacyVietnamese, fold } from '../src/core/viet.js';
import { normalize } from '../src/core/prims.js';
import { analyze } from '../src/core/analyze.js';
import { fixText } from '../src/core/textscan.js';

test('nhận ra cực nguồn theo các cách ghi thường gặp', () => {
  for (const s of ['+110VDC', '+KM', 'L+', '+24V', 'DC+']) assert.equal(sourceOf(s)?.pol, '+', s);
  for (const s of ['-110VDC', '-KM', 'L-', '0V', '0VDC']) assert.equal(sourceOf(s)?.pol, '-', s);
  for (const s of ['YT1', 'X1:7', '101', 'K1']) assert.equal(sourceOf(s), null, s);
});

test('phân biệt tên thiết bị với thông số', () => {
  for (const s of ['52a', '52b', '89a', '86a']) assert.equal(!!isRating(s), false, s);
  for (const s of ['1KA', '2KM']) assert.equal(!!isRating(s), false, s);
  for (const s of ['10A', '2.5mm2', '22kV', '0.5A', '25kA', '40MVA']) assert.equal(!!isRating(s), true, s);
  for (const s of ['86', '52', '50/51', '27']) assert.equal(!!looksAnsi(s), true, s);
  for (const s of ['YT1', '43LR', 'QF1', '1QF', 'KA12', '-K1']) assert.equal(!!looksTag(s), true, s);
  assert.equal(key('x1:7'), key('X1.7'));
  for (const s of ['101', 'N101', 'L1', 'N 101', '101 A', '+KM']) assert.equal(looksWire(s), true, s);
  for (const s of ['V6 QU0', 'Rơ le', 'Xem trang 5']) assert.equal(looksWire(s), false, s);
});

test('chữ TCVN3 và VNI cũ được chuyển sang Unicode', () => {
  assert.equal(fold('Máy cắt đóng'), fold('MAY CAT DONG'));
  const t = [{ s: 'M¸y c¾t', vn3: true }, { s: 'YT1' }]; fixLegacyVietnamese(t);
  assert.deepEqual(t.map(x => x.s), ['Máy cắt', 'YT1']);
});

test('sửa ký tự bộ đọc ảnh hay nhầm', () => {
  for (const [a, b] of [['Al', 'A1'], ['Xl:7', 'X1:7'], ['1O1', '101'], ['OVDC', '0VDC'], ['901901', '901'], ['2 1', '21'], ['X 1', 'X1'], ['X1 2', 'X1 2'], ['F2 1', 'F21']]) assert.equal(fixText(a), b, a);
  assert.equal(fixText('volet'), 'volet');
});

/** Dựng một trang chỉ có nét, đơn vị milimét, chữ cao 2,5. */
const page = (lines, texts = []) => ({ w: 200, h: 200, paths: lines.map(([a, b, c, d]) => ({ pts: [[a, b], [c, d]], closed: false, stroke: true, fill: false, lw: 0.25, dash: false })), texts: [...texts, ...Array.from({ length: 12 }, (_, i) => ({ s: 'K' + i, x: 150, y: 10 + 8 * i, w: 6, h: 2.5, ang: 0 }))] });

test('bốn tiếp điểm nối tiếp cách đều nhau không bị coi là nét đứt', () => {
  const L = []; let y = 20; for (let i = 0; i < 4; i++) { L.push([50, y, 50, y + 12]); L.push([45.5, y + 12.3, 50, y + 17]); y += 17; } L.push([50, y, 50, y + 12]);
  const a = analyze(normalize(page(L))); assert.equal(a.elements.filter(e => e.type === 'contact').length, 4);
});

test('dây cắt chéo nhau không có chấm thì không nối', () => {
  const a = analyze(normalize(page([[20, 50, 120, 50], [70, 20, 70, 90]]))), n = p => a.nodes.findIndex(q => Math.hypot(q.x - p[0], q.y - p[1]) < 0.5);
  assert.notEqual(a.netOf ? a.netOf(n([20, 50])) : a.nodes[n([20, 50])].net, a.netOf ? a.netOf(n([70, 20])) : a.nodes[n([70, 20])].net);
});
