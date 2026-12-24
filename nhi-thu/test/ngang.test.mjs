import test from 'node:test';
import assert from 'node:assert/strict';
import { model, run, line, find } from './chung.mjs';
import { ngang } from './ban-ve-ngang.mjs';

const M = model(ngang()), feeds = q => run(M, q).feed.map(line).sort();

test('mạch nằm ngang giữa hai thanh +KM, -KM: cuộn đóng và cuộn cắt đủ nhánh, không đi xuyên qua cuộn dây khác', () => {
  assert.deepEqual(feeds('HC'), ['+KM > 1ZKK:1-2 > 1D1 > KK:5-8 > 1TBJ:11-12 > 1D30 > QF:1-2 > HC', '+KM > 1ZKK:1-2 > 1D2 > n101 > HJ:1-3 > n103 > 1TBJ:11-12 > 1D30 > QF:1-2 > HC']);
  assert.deepEqual(feeds('TQ'), ['+KM > 1ZKK:1-2 > 1D3 > KK:6-7 > 1D40 > QF:3-4 > TQ', '+KM > 1ZKK:1-2 > 1D4 > n110 > TJ:5-7 > n112 > 1LP1 > 1D40 > QF:3-4 > TQ']);
  assert.deepEqual(feeds('TWJ'), ['+KM > 1ZKK:1-2 > 1D8 > QF:5-6 > TWJ']);
});
test('cuộn dây đặt ngang không bị hiểu là cầu chì, con nối là một phần tử', () => {
  assert.equal(find(M, 'HC').what, 'cuộn dây'); assert.equal(find(M, 'TWJ').what, 'cuộn dây'); assert.match(find(M, '1LP1').what, /con nối/);
  assert.equal(M.els.find(e => e.tag === '1R').type, 'resistor'); assert.equal(M.els.filter(e => e.type === 'terminal' && !e.tag).length, 0);
});
test('cực nằm giữa nhánh: chỉ giữ đường đi xuôi từ nguồn, bỏ đường vòng ngược từ phía phụ tải', () => {
  assert.deepEqual(feeds('n112'), ['+KM > 1ZKK:1-2 > 1D4 > n110 > TJ:5-7 > n112']); assert.equal(feeds('1D40').length, 2);
});
test('đường về rời vị trí ở phía khác với phía nguồn cấp tới', () => {
  assert.equal(line(run(M, '101').back[0]), '-KM > 1ZKK:3-4 > HC > QF:2-1 > 1D30 > 1TBJ:12-11 > KK:8-5 > 101');
});
test('KK chân 5-8, 6-7 là khóa điều khiển, 1ZKK là áp tô mát', () => {
  const s = run(M, 'HC').feed.find(r => /KK:5-8/.test(line(r))).steps; assert.equal(s.find(z => z.s === 'KK').what, 'khóa điều khiển'); assert.equal(s.find(z => z.s === '1ZKK').what, 'áp tô mát');
});
