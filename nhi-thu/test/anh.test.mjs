// Ảnh chụp và bản quét: nắn phẳng, nhận chiều đọc, vòng tròn nhỏ có dây xuyên qua.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findFlat, warp, turnGray, turnPoint, turnRaw, uprightTurn } from '../src/core/flat.js';
import { binarize, findCircles, strokeWidth, vectorize } from '../src/core/raster.js';
import { sampleSheets } from '../src/app/sample.js';
import { normalize } from '../src/core/prims.js';
import { analyze } from '../src/core/analyze.js';
import { nameEverything } from '../src/core/naming.js';
import { buildModel, search } from '../src/core/model.js';
import { trace } from '../src/core/trace.js';

const W = 1600, H = 1120;
/** Ảnh nền trắng, vẽ nét dày sw và vòng tròn. */
function draw(lines, rings = [], sw = 4, w = W, h = H) {
  const g = new Uint8Array(w * h).fill(230), dot = (x, y, d) => { if (x >= 0 && y >= 0 && x < w && y < h) { const v = Math.max(30, Math.min(230, 130 + (d - sw / 2) * 130)); if (v < g[y * w + x]) g[y * w + x] = v; } };
  for (const [x1, y1, x2, y2] of lines) { const L = Math.hypot(x2 - x1, y2 - y1), n = Math.ceil(L); for (let i = 0; i <= n; i++) { const x = x1 + (x2 - x1) * i / n, y = y1 + (y2 - y1) * i / n; for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) { const X = Math.floor(x) + k, Y = Math.floor(y) + j, t = Math.max(0, Math.min(1, ((X + 0.5 - x1) * (x2 - x1) + (Y + 0.5 - y1) * (y2 - y1)) / L / L)); dot(X, Y, Math.hypot(X + 0.5 - x1 - t * (x2 - x1), Y + 0.5 - y1 - t * (y2 - y1))); } } }
  for (const [cx, cy, r] of rings) for (let y = Math.floor(cy - r - 5); y < cy + r + 5; y++) for (let x = Math.floor(cx - r - 5); x < cx + r + 5; x++) dot(x, y, Math.abs(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - r));
  return g;
}
const grid = [[60, 60, 1540, 60], [60, 1060, 1540, 1060], [60, 60, 60, 1060], [1540, 60, 1540, 1060], [200, 200, 1300, 200], [200, 900, 1400, 900], [400, 200, 400, 520], [400, 560, 400, 900], [800, 200, 800, 900], [1200, 200, 1200, 640], [800, 420, 1200, 420]];
/** Phối cảnh quanh tâm: p, q là độ chụm, deg là góc nghiêng, z là độ thu nhỏ. */
const tilt = (p, q, deg, z = 1.15) => { const a = deg * Math.PI / 180, c = z * Math.cos(a), s = z * Math.sin(a), x = W / 2, y = H / 2, k = 1 - p * x - q * y; return [x * p + c, x * q - s, x * k - c * x + s * y, y * p + s, y * q + c, y * k - s * x - c * y, p, q, k]; };

test('ảnh phẳng không bị nắn, ảnh nghiêng trả về đúng góc', () => {
  const f = findFlat(binarize(draw(grid), W, H), W, H); assert.equal(f.H, null); assert.equal(f.rot, 0);
  const q = findFlat(binarize(warp(draw(grid), W, H, tilt(0, 0, -1.2)), W, H), W, H); assert.equal(q.H, null); assert.ok(Math.abs(Math.abs(q.rot) - 1.2) < 0.05, String(q.rot));
});

test('ảnh chụp méo phối cảnh được nắn thẳng lại', () => {
  for (const t of [[5e-5, 0, 0], [0, 6e-5, 1], [8e-5, -5e-5, -2], [-1.2e-4, 6e-5, 1.5]]) {
    const g = warp(draw(grid), W, H, tilt(...t)), f = findFlat(binarize(g, W, H), W, H); assert.ok(f?.H, 'không nhận ra ảnh méo ' + t);
    const again = findFlat(binarize(warp(g, W, H, f.H), W, H), W, H); assert.equal(again.H, null, 'nắn xong vẫn còn méo ' + t); assert.ok(Math.abs(again.rot) < 0.06, String(again.rot));
  }
});

test('xoay ảnh và xoay nét khớp nhau, xoay bốn lần về chỗ cũ', () => {
  const w = 5, h = 3, g = Uint8Array.from({ length: 15 }, (_, i) => i);
  for (const k of [1, 2, 3]) { const o = turnGray(g, w, h, k), nw = k & 1 ? h : w; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [X, Y] = turnPoint(x + 0.5, y + 0.5, w, h, k); assert.equal(o[Math.floor(Y) * nw + Math.floor(X)], g[y * w + x]); } }
  assert.deepEqual([...turnGray(turnGray(g, w, h, 1), h, w, 3)], [...g]);
});

test('trang nằm ngang hông được xoay lại theo chiều chữ rồi dò đúng mạch', () => {
  const S = sampleSheets(); for (const s of S) assert.equal(uprightTurn(s), 0);
  for (const k of [1, 2, 3]) {
    const R = S.map(s => turnRaw(s, k)); R.forEach(r => assert.equal(uprightTurn(r), 4 - k));
    const M = buildModel(R.map(r => nameEverything(analyze(normalize(turnRaw(r, uprightTurn(r)))))), {}); assert.equal(trace(M, search(M, 'YT1')[0], {}).feed.length, 3);
    // người dùng cố ý để trang nằm ngang vẫn dò được, vì chữ có sẵn trong file
    const N = buildModel(R.map(r => nameEverything(analyze(normalize(r)))), {}); assert.equal(trace(N, search(N, 'YT1')[0], {}).feed.length, 3, 'xoay ' + 90 * k);
  }
});

test('tờ hàng kẹp có nhãn cực viết dọc nhiều hơn chữ ngang không bị xoay nhầm', () => {
  const T = (s, x, y, ang = 0, h = 3) => ({ s, x, y, w: s.length * h * 0.8, h, ang }), texts = [T('SƠ ĐỒ ĐẤU NỐI HÀNG KẸP X1', 20, 288, 0, 4), T('Tờ 3/3', 390, 288, 0, 4)];
  for (let i = 1; i <= 8; i++) texts.push(T(String(i), i * 50 - 25, 6)); for (let i = 0; i < 6; i++) texts.push(T('ABCDEF'[i], 4, 30 + i * 45));
  for (let i = 1; i <= 24; i++) texts.push(T('X1:' + i, 40 + i * 13, 120, -Math.PI / 2), T('K' + i + ':14', 40 + i * 13, 80, -Math.PI / 2), T('Cáp W' + (100 + i), 40 + i * 13, 200, -Math.PI / 2));
  const raw = { w: 420, h: 297, paths: [], texts }; assert.equal(uprightTurn(raw), 0); assert.equal(uprightTurn(turnRaw(raw, 2)), 2);
});

test('vòng tròn nhỏ có dây xuyên qua, có gạch chéo hoặc dấu X', () => {
  const d = 10 * Math.SQRT1_2, wire = [100, 40, 100, 260], G = (l, r) => { const g = draw(l, r, 4, 300, 300), b = binarize(g, 300, 300); return findCircles(b, 300, 300, 24, strokeWidth(b, 300, 300)); };
  for (const [name, l] of [['dây xuyên qua', [wire]], ['gạch chéo', [[100, 40, 100, 90], [100, 110, 100, 260], [100 - 15, 115, 115, 85]]], ['dấu X', [[100, 40, 100, 90], [100, 110, 100, 260], [100 - d, 100 - d, 100 + d, 100 + d], [100 - d, 100 + d, 100 + d, 100 - d]]]]) {
    const c = G(l, [[100, 100, 10]]); assert.equal(c.length, 1, name); assert.ok(Math.hypot(c[0].x - 100, c[0].y - 100) < 1.5 && Math.abs(c[0].r - 10) < 2, name + ' ' + JSON.stringify(c));
  }
  assert.equal(G([wire, [60, 100, 140, 100]], []).length, 0);
});

// ---- ký hiệu chuyển trang trên bản quét. Chữ cao 26 điểm ảnh, nét dày 4 ----
const fill = (g, f) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (f(x + 0.5, y + 0.5)) g[y * W + x] = 30; return g; };
const disc = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) <= r;
/** Tam giác đặc, đáy giữa ở (x0, y0), chỉ về hướng dx, dy. */
const head = (x0, y0, dx, dy, len = 30, half = 13) => (x, y) => { const a = (x - x0) * dx + (y - y0) * dy, c = Math.abs((x - x0) * dy - (y - y0) * dx); return a >= 0 && a <= len && c <= half * (1 - a / len); };
const any = (...l) => (x, y) => l.some(f => f(x, y)), traced = g => vectorize(binarize(g, W, H), W, H, { unit: 26 });
const texts = Array.from({ length: 12 }, (_, i) => ({ s: 'K' + (i + 1), x: 1450, y: 100 + 80 * i, w: 40, h: 26, ang: 0 })), read = (v, more = []) => nameEverything(analyze(normalize({ ...v, texts: [...texts, ...more], imageRatio: 1 })));

test('đầu mũi tên đặc ở cuối dây không bị coi là chấm nối, chấm nối thật vẫn là chấm nối', () => {
  const g = fill(draw([[100, 200, 700, 200], [400, 200, 400, 600], [900, 300, 1300, 300], [100, 800, 700, 800]]), any(disc(400, 200, 9), head(700, 200, 1, 0), head(400, 600, 0, 1), head(870, 300, 1, 0), disc(100, 800, 9)));
  const v = traced(g), tri = v.paths.filter(p => p.fill && p.pts.length === 3);
  assert.equal(v.dots.length, 2, 'chấm nối ở chỗ rẽ và chấm ở cuối dây'); assert.equal(tri.length, 3);
  const [a] = tri.filter(t => t.pts.some(q => q[0] > 720 && q[0] < 740)); assert.ok(a.pts.filter(q => Math.abs(q[0] - 700) < 4).length === 2, 'đáy mũi tên nằm ở phía dây');
  const an = read(v), at = (x, y) => an.nodes.reduce((b, n) => (Math.hypot(n.x - x, n.y - y) < Math.hypot(b.x - x, b.y - y) ? n : b)).net; assert.equal(at(100, 200), at(400, 600), 'mạch ở chỗ rẽ không bị đứt');
});

test('khung mũi tên, ô, vòng tròn ghi số tờ trên bản quét là chỗ kết thúc của dây', () => {
  const g = draw([[100, 200, 700, 200], [700, 178, 860, 178], [700, 222, 860, 222], [700, 178, 700, 222], [860, 178, 884, 200], [860, 222, 884, 200], [100, 400, 700, 400], [700, 378, 860, 378], [700, 422, 860, 422], [700, 378, 700, 422], [860, 378, 860, 422], [100, 600, 700, 600]], [[734, 600, 34]]);
  const an = read(traced(g), [{ s: '2/A1', x: 750, y: 210, w: 60, h: 20, ang: 0, c: 99 }, { s: '2/B1', x: 750, y: 410, w: 60, h: 20, ang: 0, c: 99 }, { s: 'A', x: 726, y: 610, w: 16, h: 20, ang: 0, c: 99 }]), end = (x, y) => an.ends.find(e => Math.hypot(e.x - x, e.y - y) < 8 && e.el >= 0);
  assert.ok(end(700, 200)?.flag, 'khung mũi tên'); assert.ok(end(700, 400), 'ô chữ nhật'); assert.ok(end(700, 600)?.ring, 'vòng tròn'); assert.deepEqual(an.conns.filter(c => c.kind === 'ring').map(c => c.s), ['A']);
  assert.deepEqual(an.refs.map(r => r.text).sort(), ['2/A1', '2/B1']);
});
