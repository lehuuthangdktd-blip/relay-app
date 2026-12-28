// Chữ vẽ bằng nét: PDF in từ phần mềm CAD hay chỉ còn nét, không còn chữ. Đọc sai hoặc sót một nhãn là sơ đồ trích thiếu tên thiết bị,
// nên các bài này dựng lại đúng những chỗ từng đọc sai: chữ chạm dây, nhãn viết dọc hai chiều, số chân một chữ số, ô vuông không phải chữ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { circuit, signature, drawn } from './mach-ngau.mjs';
import { asStrokes } from './nhom-trang.mjs';
import { model, find } from './chung.mjs';
import { Pen } from '../src/app/sample.js';
import { newBook, readStrokes, withStrokes } from '../src/core/strokes.js';
import { extract } from '../src/core/extract.js';
import { fold } from '../src/core/viet.js';

/** Dựng một trang, đổi hết chữ thành nét rồi đọc lại. Trả về trang thô như khi mở file, texts là chữ đọc được. */
const page = f => { const P = new Pen(); f(P); return { w: 420, h: 297, dxf: true, paths: P.paths, texts: P.texts }; };
const read = (raws, book = newBook()) => raws.map(r => asStrokes({ ...r, texts: r.texts.map(t => ({ ...t, s: fold(t.s) })) })).map(r => withStrokes(r, readStrokes(r, book)));
const said = r => r.texts.map(t => t.s.trim()).sort();
const words = ['1QF', '2KM', '43LR', 'X1:12', 'K10', 'SB2', '101', '205', '37', 'F21', '86', '52A'];
const filler = (P, x = 300) => words.forEach((s, i) => P.text(s, x, 40 + 9 * i)); // các nhãn thường để trang có đủ chữ làm mẫu

test('mạch ngẫu nhiên có chữ vẽ bằng nét, nhãn viết dọc sát mũi tên: trích ra đúng mạch', () => {
  let n = 0; for (let s = 1; s <= 10; s++) { let c; try { c = circuit(s, { ghi: s % 2 ? 'nhom' : 'day' }); } catch { continue; } n++; const M = model(read(c.sheets)); assert.deepEqual(signature(drawn(extract(M, find(M, c.goal)))), signature(c.truth), `mạch ${s}`); }
  assert.ok(n > 6);
});

test('nhãn có chữ đầu hoặc chữ cuối chạm vào dây: đọc đủ, dây vẫn liền', () => {
  const [r] = read([page(P => { filler(P); P.line(100, 40, 100, 200); P.text('6KE1', 99.9, 60); P.text('2KM', 100.1, 90, { a: 'r' }); P.text('K10', 99.8, 120); })]), l = said(r);
  assert.deepEqual(l, [...words, '6KE1', '2KM', 'K10'].sort()); assert.ok(r.paths.some(p => p.pts.some(q => Math.abs(q[1] - 40) < 0.1) && p.pts.some(q => Math.abs(q[1] - 200) < 0.1)), 'dây không bị coi là nét chữ');
});

test('chữ ở hai bên một sợi dây là hai nhãn, không bị ghép thành một', () => {
  const l = said(read([page(P => { filler(P); for (const y of [60, 80, 100]) P.line(60, y, 200, y); P.line(120, 40, 120, 160); P.text('11', 119, 70, { a: 'r' }); P.text('12', 121, 70); P.text('S1', 119, 90, { a: 'r' }); P.text('A2', 121, 90); })])[0]);
  assert.deepEqual(l, [...words, '11', '12', 'S1', 'A2'].sort());
});

test('số chân viết ngang nằm ngay dưới số dây viết dọc: hai nhãn riêng, không nuốt mất số chân', () => {
  const l = said(read([page(P => { filler(P); for (const [x, n, pin] of [[100, '102', '11'], [150, '205', '11'], [200, '107', '21']]) { P.line(x, 60, x, 120); P.text(n, x - 1.5, 90, { up: true, h: 1.9 }); P.text(pin, x - 1.6, 92.9, { a: 'r', h: 1.7 }); } })])[0]);
  assert.deepEqual(l, [...words, '102', '11', '205', '11', '107', '21'].sort());
});

test('trên một trang có cả nhãn đọc từ dưới lên lẫn từ trên xuống: mỗi nhãn đọc đúng chiều của nó', () => {
  const l = said(read([page(P => { filler(P); ['X1:12', '43LR', 'K10', '205'].forEach((s, i) => P.text(s, 60 + 12 * i, 120, { up: true })); ['F21', '2KM', 'X1:12', '37'].forEach((s, i) => { P.text(s, 130 + 12 * i, 80); Object.assign(P.texts.at(-1), { ang: Math.PI / 2 }); }); })])[0]);
  assert.deepEqual(l, [...words, 'X1:12', '43LR', 'K10', '205', 'F21', '2KM', 'X1:12', '37'].sort());
});

test('số chân chỉ có một chữ số, đứng riêng cạnh dây: vẫn đọc được', () => {
  const l = said(read([page(P => { filler(P); ['1', '2', '3', '4', '5', '6'].forEach((s, i) => { P.line(60 + 20 * i, 60, 60 + 20 * i, 100); P.text(s, 61 + 20 * i, 80); }); })])[0]);
  assert.deepEqual(l, [...words, '1', '2', '3', '4', '5', '6'].sort());
});

test('dãy ô chữ nhật, vòng tròn cực đấu dây không phải là chữ', () => {
  const l = said(read([page(P => { filler(P); for (let i = 0; i < 6; i++) { P.rect(60 + 3 * i, 60, 62 + 3 * i, 62.5); P.circle(60 + 6 * i, 90, 0.9); P.line(60 + 6 * i, 80, 60 + 6 * i, 89.1); P.line(60 + 6 * i, 90.9, 60 + 6 * i, 100); } })])[0]);
  assert.deepEqual(l, [...words].sort());
});

test('chữ TO, NO không bị đọc thành T0, N0', () => {
  const l = said(read([page(P => { filler(P); P.text('TO 40', 60, 60); P.text('NO. 5', 60, 80); P.text('T0', 60, 100); P.text('101', 60, 120); })])[0]);
  assert.ok(l.includes('TO 40') || l.includes('TO') && l.includes('40'), l.join(' ')); assert.ok(!l.some(s => /^T0 40|^N0/.test(s)), l.join(' '));
});
