// Dựng ảnh xám từ một trang nét vẽ rồi đọc lại như bản scan, dùng cho phần kiểm thử.
import { binarize, vectorize } from '../src/core/raster.js';
import { findTextLines, readTexts, pickReader } from '../src/core/textscan.js';
import { readLine } from '../src/core/reader.js';
import NET from '../src/core/reader-net.js';

/** Ảnh xám của trang { w, h, paths } (đơn vị mm), k điểm ảnh mỗi mm, nền 230, mực 30, mép nét mờ dần như bản scan. */
export function photo(r, k) {
  const w = Math.round(r.w * k), h = Math.round(r.h * k), g = new Uint8Array(w * h).fill(230), put = (x, y, v) => { const i = y * w + x; if (v < g[i]) g[i] = v; };
  for (const p of r.paths) {
    const P = p.pts.map(([x, y]) => [x * k, y * k]), m = Math.max(3.4, (p.lw || 0.25) * k) / 2, seg = P.slice(1).map((q, i) => [P[i], q]); if (p.closed || p.fill) seg.push([P[P.length - 1], P[0]]);
    for (const [[x1, y1], [x2, y2]] of seg) {
      const L = Math.hypot(x2 - x1, y2 - y1) || 1e-6, ux = (x2 - x1) / L, uy = (y2 - y1) / L, e = m + 1.5;
      for (let y = Math.max(0, Math.floor(Math.min(y1, y2) - e)); y <= Math.min(h - 1, Math.max(y1, y2) + e); y++) for (let x = Math.max(0, Math.floor(Math.min(x1, x2) - e)); x <= Math.min(w - 1, Math.max(x1, x2) + e); x++) {
        const dx = x + 0.5 - x1, dy = y + 0.5 - y1, t = Math.max(0, Math.min(L, dx * ux + dy * uy)), d = Math.hypot(dx - t * ux, dy - t * uy) - m; if (d < 1) put(x, y, Math.round(130 + 100 * Math.max(-1, d)));
      }
    }
    if (p.fill) { const ys = P.map(q => q[1]); for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(h - 1, Math.max(...ys)); y++) { const X = []; P.forEach((a, i) => { const b = P[(i + 1) % P.length], c = y + 0.5; if ((a[1] <= c) !== (b[1] <= c)) X.push(a[0] + (c - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }); X.sort((a, b) => a - b); for (let i = 0; i + 1 < X.length; i += 2) for (let x = Math.max(0, Math.round(X[i])); x < Math.min(w, X[i + 1]); x++) put(x, y, 30); } }
  }
  return { g, w, h };
}

/** Đọc ảnh thành trang thô, giống các bước của luồng đọc bản scan trong ứng dụng. */
export function readPhoto({ g, w, h }) {
  const b = binarize(g, w, h), F = findTextLines(b, w, h), T = readTexts(g, F, w, h, pickReader(g, F, w, h, [readLine, im => readLine(im, NET)])), v = vectorize(b, w, h, { boxes: T.flatMap(t => [t.box, ...(t.marks || [])]), unit: F.u });
  const texts = T.map(t => { const [x0, y0, x1, y1] = t.box, W = x1 - x0, H = y1 - y0; return t.up ? (t.down ? { s: t.s, x: x0, y: y0, w: H, h: W, ang: Math.PI / 2, c: t.c } : { s: t.s, x: x1, y: y1, w: H, h: W, ang: -Math.PI / 2, c: t.c }) : { s: t.s, x: x0, y: y1, w: W, h: H, ang: 0, c: t.c }; });
  return { w, h, paths: v.paths, texts, unit: F.u, slack: v.slack, imageRatio: 1, read: 'anh' };
}
