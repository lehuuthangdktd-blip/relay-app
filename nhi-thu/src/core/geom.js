// Hình học cơ bản và chỉ mục không gian. Tọa độ: x sang phải, y xuống dưới.

export const hyp = Math.hypot;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Khoảng cách từ điểm đến đoạn thẳng, kèm tham số t (0..1) của chân vuông góc. */
export function distPointSeg(px, py, s) {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  const L2 = dx * dx + dy * dy;
  let t = L2 > 0 ? ((px - s.x1) * dx + (py - s.y1) * dy) / L2 : 0;
  t = clamp(t, 0, 1);
  const x = s.x1 + t * dx, y = s.y1 + t * dy;
  return { d: hyp(px - x, py - y), t, x, y };
}

/** Giao điểm hai đoạn thẳng (nới thêm tol ở hai đầu). Trả về null nếu không cắt hoặc song song. */
export function segCross(a, b, tol = 0) {
  const rx = a.x2 - a.x1, ry = a.y2 - a.y1, sx = b.x2 - b.x1, sy = b.y2 - b.y1;
  const den = rx * sy - ry * sx;
  const la = hyp(rx, ry), lb = hyp(sx, sy);
  if (la === 0 || lb === 0 || Math.abs(den) < 1e-6 * la * lb) return null;
  const qx = b.x1 - a.x1, qy = b.y1 - a.y1;
  const t = (qx * sy - qy * sx) / den, v = (qx * ry - qy * rx) / den;
  const ta = tol / la, tb = tol / lb;
  if (t < -ta || t > 1 + ta || v < -tb || v > 1 + tb) return null;
  return { x: a.x1 + t * rx, y: a.y1 + t * ry, t, v };
}

export function distSegSeg(a, b) {
  if (segCross(a, b)) return 0;
  return Math.min(
    distPointSeg(a.x1, a.y1, b).d, distPointSeg(a.x2, a.y2, b).d,
    distPointSeg(b.x1, b.y1, a).d, distPointSeg(b.x2, b.y2, a).d);
}

/** Khoảng cách từ điểm đến hình chữ nhật [x0,y0,x1,y1] (0 nếu ở trong). */
export function distPointBox(px, py, b) {
  const dx = Math.max(b[0] - px, 0, px - b[2]), dy = Math.max(b[1] - py, 0, py - b[3]);
  return hyp(dx, dy);
}

export function distBoxBox(a, b) {
  const dx = Math.max(b[0] - a[2], 0, a[0] - b[2]), dy = Math.max(b[1] - a[3], 0, a[1] - b[3]);
  return hyp(dx, dy);
}

export function boxOfPoints(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}

export const boxUnion = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** Khớp đường tròn qua tập điểm (Kåsa). Trả về {cx, cy, r, err} với err là sai lệch lớn nhất / r. */
export function fitCircle(pts) {
  const n = pts.length;
  if (n < 3) return null;
  let mx = 0, my = 0;
  for (const p of pts) { mx += p[0]; my += p[1]; }
  mx /= n; my /= n;
  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (const p of pts) {
    const u = p[0] - mx, v = p[1] - my;
    suu += u * u; svv += v * v; suv += u * v;
    suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-12 * (suu + svv) * (suu + svv)) return null;
  const a = (suuu + suvv) / 2, b = (svvv + svuu) / 2;
  const uc = (a * svv - b * suv) / det, vc = (b * suu - a * suv) / det;
  const r = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
  let err = 0;
  for (const p of pts) err = Math.max(err, Math.abs(hyp(p[0] - mx - uc, p[1] - my - vc) - r));
  return { cx: mx + uc, cy: my + vc, r, err: err / r };
}

/** Lưới băm không gian: chèn theo hộp bao, truy vấn trả về danh sách id không trùng. */
export class Grid {
  constructor(cell) { this.c = cell; this.m = new Map(); this.stamp = []; this.k = 0; }
  _key(i, j) { return i * 73856093 ^ j * 19349663; }
  insert(id, x0, y0, x1, y1) {
    const c = this.c;
    const i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this._key(i, j);
      const a = this.m.get(k);
      if (a) a.push(id); else this.m.set(k, [id]);
    }
  }
  insertSeg(id, s, pad = 0) {
    // Đoạn xiên dài: chỉ chèn vào các ô nằm trên đường đi, tránh phủ cả hộp bao.
    const L = hyp(s.x2 - s.x1, s.y2 - s.y1), c = this.c;
    const dx = Math.abs(s.x2 - s.x1), dy = Math.abs(s.y2 - s.y1);
    if (Math.min(dx, dy) < 2 * c) {
      this.insert(id, Math.min(s.x1, s.x2) - pad, Math.min(s.y1, s.y2) - pad, Math.max(s.x1, s.x2) + pad, Math.max(s.y1, s.y2) + pad);
      return;
    }
    const n = Math.ceil(L / c);
    for (let i = 0; i < n; i++) {
      const xa = s.x1 + (s.x2 - s.x1) * i / n, ya = s.y1 + (s.y2 - s.y1) * i / n;
      const xb = s.x1 + (s.x2 - s.x1) * (i + 1) / n, yb = s.y1 + (s.y2 - s.y1) * (i + 1) / n;
      this.insert(id, Math.min(xa, xb) - pad, Math.min(ya, yb) - pad, Math.max(xa, xb) + pad, Math.max(ya, yb) + pad);
    }
  }
  query(x0, y0, x1, y1) {
    const c = this.c, out = [], st = this.stamp, k0 = ++this.k;
    const i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = this.m.get(this._key(i, j));
      if (!a) continue;
      for (const id of a) if (st[id] !== k0) { st[id] = k0; out.push(id); }
    }
    return out;
  }
  near(x, y, r) { return this.query(x - r, y - r, x + r, y + r); }
}

/** Union-find gọn. */
export class DSU {
  constructor(n) { this.p = new Int32Array(n); for (let i = 0; i < n; i++) this.p[i] = i; }
  find(x) { const p = this.p; while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; }
  union(a, b) { a = this.find(a); b = this.find(b); if (a !== b) this.p[b] = a; return a !== b; }
}

export function median(a) {
  if (!a.length) return 0;
  const b = [...a].sort((x, y) => x - y);
  return b[b.length >> 1];
}
