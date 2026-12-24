// Nắn phẳng ảnh chụp bản vẽ: ảnh chụp tay luôn bị phối cảnh (dây ngang, dây dọc hơi chụm lại), trong khi phần dò nét
// cần dây nằm đúng ngang, đúng dọc. Bản vẽ có rất nhiều đường ngang dọc nên lấy chính chúng làm chuẩn.
import { strokeWidth } from './raster.js';

/**
 * Các nét mảnh, thẳng, dài tối thiểu Lmin, chạy gần theo chiều ngang (vertical: gần theo chiều dọc), nghiêng tới khoảng 15 độ.
 * Trả về { m, c, a, b, L }: đường y = c + m x (dọc: x = c + m y), chạy từ a đến b.
 */
function longStrokes(b, w, h, vertical, sw, Lmin) {
  const N = vertical ? h : w, M = vertical ? w : h, T = 2.6 * sw + 2, G = Math.round(3 * sw + 3);
  const own = new Int32Array(M).fill(-1), when = new Int32Array(M).fill(-1e6), C = [], out = [];
  const step = vertical ? 1 : w, start = vertical ? i => i * w : i => i;
  for (let i = 0; i < N; i++) {
    let p = start(i);
    for (let y = 0; y < M; y++, p += step) {
      if (!b[p]) continue;
      const y0 = y; while (y + 1 < M && b[p + step]) { y++; p += step; }
      if (y - y0 + 1 > T) continue; // chỗ cắt với nét vuông góc
      let id = -1; for (let q = Math.max(0, y0 - 1); q <= Math.min(M - 1, y + 1); q++) if (own[q] >= 0 && i - when[q] <= G && i > when[q]) { id = own[q]; break; }
      const v = (y0 + y) / 2;
      let c = C[id]; if (!c || Math.abs(v - c.v) > 1.2 + 0.4 * (i - c.b)) { id = C.length; C.push(c = { a: i, b: i, v, n: 0, x: 0, y: 0, xx: 0, xy: 0, yy: 0 }); }
      const X = i - c.a; c.b = i; c.v = v; c.n++; c.x += X; c.y += v; c.xx += X * X; c.xy += X * v; c.yy += v * v;
      for (let q = y0; q <= y; q++) { own[q] = id; when[q] = i; }
    }
  }
  for (const c of C) {
    const L = c.b - c.a; if (L < Lmin || c.n < 0.7 * L) continue;
    const D = c.n * c.xx - c.x * c.x, m = (c.n * c.xy - c.x * c.y) / D, k = (c.y - m * c.x) / c.n;
    const rms = Math.sqrt(Math.max(0, (c.yy - k * c.y - m * c.xy) / c.n)); if (rms > 0.5 * sw + 0.6 || Math.abs(m) > 0.27) continue;
    out.push({ m, c: k - m * c.a, a: c.a, b: c.b, L });
  }
  return out;
}

/**
 * Tìm p, q để p - s q = m với nhiều nét { s, m, w } nhất: thử mọi cặp nét ở xa nhau, giữ cặp được nhiều nét khác đồng ý,
 * rồi tính lại bằng bình phương tối thiểu, bỏ dần các nét lạc.
 */
function fit(l) {
  const sum = l.reduce((s, z) => s + z.w, 0), bins = new Map(), pick = [];
  // mỗi dải vị trí góp vài nét dài nhất, để khung bên trái không lấn hết phần còn lại
  for (const z of [...l].sort((a, b) => b.w - a.w)) { const k = Math.floor(z.s * 8), n = bins.get(k) || 0; if (n < 6) { bins.set(k, n + 1); pick.push(z); } }
  const near = (p, q, tol) => { let s = 0; for (const z of pick) { const r = (z.m - p + z.s * q) / tol; if (r < 1 && r > -1) s += Math.sqrt(z.w) * (1 - r * r); } return s; };
  let p = 0, q = 0, top = -1;
  for (let i = 0; i < pick.length; i++) for (let j = 0; j <= i; j++) {
    const a = pick[i], b = pick[j], d = a.s - b.s, Q = i === j ? 0 : (b.m - a.m) / d; // cặp trùng nhau: giả thiết không méo
    if ((i !== j && Math.abs(d) < 0.12) || Math.abs(Q) > 0.35) continue;
    const P = a.m + a.s * Q, v = near(P, Q, 0.008) * (1 - 0.3 * Math.abs(Q)); if (v > top) { top = v; p = P; q = Q; }
  }
  let used = [], tol = 0.012;
  for (let k = 0; k < 10; k++) {
    let A = 0, B = 0, D = 0, E = 0, F = 0; used = [];
    for (const z of l) { const r = z.m - (p - z.s * q); if (Math.abs(r) > tol) continue; const t = 1 - (r / tol) ** 2, W = z.w * t * t; used.push([Math.abs(r), z]); A += W; B -= W * z.s; D += W * z.s * z.s; E += W * z.m; F -= W * z.s * z.m; }
    if (used.length < 2) return null;
    const det = A * (D + 1e-3 * A) - B * B; p = (E * (D + 1e-3 * A) - B * F) / det; q = (A * F - B * E) / det;
    // siết dần theo độ lệch của các nét đang khớp
    used.sort((x, y) => x[0] - y[0]); const W = used.reduce((s, z) => s + z[1].w, 0); let s = 0, med = 0; for (const [r, z] of used) { s += z.w; if (s >= W / 2) { med = r; break; } }
    tol = Math.min(0.012, Math.max(0.0035, 5 * med));
  }
  return { p, q, l: used.map(z => z[1]), share: used.reduce((s, z) => s + z[1].w, 0) / sum };
}

/**
 * Trả về null khi không đủ nét để kết luận, ngược lại { rot, H }:
 * rot là góc nghiêng chung (độ); H là ma trận 9 số đưa điểm (x, y) của ảnh đã nắn về điểm tương ứng trong ảnh gốc,
 * đơn vị điểm ảnh, bằng null khi ảnh không méo và chỉ cần xoay.
 */
export function findFlat(b, w, h) {
  const sw = strokeWidth(b, w, h), S = Math.max(w, h) / 2, Lmin = Math.max(0.03 * S * 2, 12 * sw);
  const cap = z => Math.min(z.L, S) ** 3;
  // tọa độ tính từ tâm ảnh, chia cho nửa cạnh dài
  const Hs = longStrokes(b, w, h, false, sw, Lmin).map(z => ({ m: z.m, s: (z.c + z.m * (w / 2) - h / 2) / S, w: cap(z), z })); // y' = s + m x'
  const Vs = longStrokes(b, w, h, true, sw, Lmin).map(z => ({ m: z.m, s: (z.c + z.m * (h / 2) - w / 2) / S, w: cap(z), z })); // x' = s + m y'
  if (Hs.length < 4 || Vs.length < 4) return null;
  // các đường ngang cùng đi qua điểm tụ (1, b1, c1): b1 - s c1 = m. Các đường dọc qua (a2, 1, c2): a2 - s c2 = m.
  const F = fit(Hs), G = fit(Vs); if (!F || !G || F.l.length < 4 || G.l.length < 4 || F.share < 0.5 || G.share < 0.5) return null;
  const b1 = F.p, c1 = F.q, a2 = G.p, c2 = G.q;
  const bend = Math.max(Math.abs(c1) * h / 2 / S, Math.abs(c2) * w / 2 / S, Math.abs(b1 + a2) / 2);
  const rot = Math.atan((b1 - a2) / 2) * 180 / Math.PI; if (bend < 0.0022 || bend > 0.3) return { rot: Math.abs(rot) < 0.02 ? 0 : rot, H: null };
  const k = 1 - b1 * a2, l1 = (b1 * c2 - c1) / k, l2 = (c1 * a2 - c2) / k, n1 = Math.hypot(1, b1), n2 = Math.hypot(1, a2);
  // ảnh đã nắn (X, Y) -> hướng (u, v) -> bỏ phối cảnh ngược
  const inv = [1 / n1, a2 / n2, 0, b1 / n1, 1 / n2, 0, -(l1 / n1 + l2 * b1 / n1), -(l1 * a2 / n2 + l2 / n2), 1];
  const fwd = (x, y) => { const d = l1 * x + l2 * y + 1, u = x / d, v = y / d, e = 1 / (n1 * n2) - a2 * b1 / (n1 * n2); return [(u / n2 - v * a2 / n2) / e, (v / n1 - u * b1 / n1) / e]; };
  // giữ toàn bộ phần có nét vẽ nằm trong khung ảnh
  let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity;
  const put = (x, y) => { const [X, Y] = fwd(x, y); X0 = Math.min(X0, X); X1 = Math.max(X1, X); Y0 = Math.min(Y0, Y); Y1 = Math.max(Y1, Y); };
  for (const { m, s, z } of F.l) for (const t of [z.a, z.b]) { const x = (t - w / 2) / S; put(x, s + m * x); }
  for (const { m, s, z } of G.l) for (const t of [z.a, z.b]) { const y = (t - h / 2) / S; put(s + m * y, y); }
  const W = w / S, H = h / S, r = Math.min(1, 0.985 * W / (X1 - X0), 0.985 * H / (Y1 - Y0)), slide = (p, q, L) => (q - p > L ? (p + q) / 2 : p < -L / 2 ? p + L / 2 : q > L / 2 ? q - L / 2 : 0);
  const ox = slide(X0 * r, X1 * r, 0.985 * W) / r, oy = slide(Y0 * r, Y1 * r, 0.985 * H) / r;
  // điểm ảnh ra (x, y) -> tọa độ chuẩn ((x - w/2)/(S r) + ox, ...) -> inv -> điểm ảnh vào
  const q = 1 / (S * r), A = [q, 0, ox - w / 2 * q, 0, q, oy - h / 2 * q, 0, 0, 1], B = [S, 0, w / 2, 0, S, h / 2, 0, 0, 1];
  const mul = (P, Q) => { const o = new Array(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let t = 0; t < 3; t++) o[3 * i + j] += P[3 * i + t] * Q[3 * t + j]; return o; };
  return { rot: 0, H: mul(B, mul(inv, A)) };
}

/** Đổi ma trận nắn sang ảnh cùng nội dung nhưng phóng k lần. */
export const scaleFlat = (H, k) => [H[0], H[1], H[2] * k, H[3], H[4], H[5] * k, H[6] / k, H[7] / k, H[8]];

/** Nắn ảnh: ch kênh mỗi điểm (1: xám, 4: RGBA). Vùng ngoài ảnh gốc để trắng. */
export function warp(g, w, h, H, ch = 1) {
  const o = new (ch === 4 ? Uint8ClampedArray : Uint8Array)(w * h * ch).fill(255), n = ch === 4 ? 3 : 1;
  for (let y = 0; y < h; y++) {
    let X = H[1] * y + H[2], Y = H[4] * y + H[5], D = H[7] * y + H[8];
    for (let x = 0; x < w; x++, X += H[0], Y += H[3], D += H[6]) {
      const u = X / D, v = Y / D, x0 = Math.floor(u), y0 = Math.floor(v); if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) continue;
      const fx = u - x0, fy = v - y0, i = (y0 * w + x0) * ch, j = i + w * ch, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy, t = (y * w + x) * ch;
      for (let k = 0; k < n; k++) o[t + k] = g[i + k] * a + g[i + ch + k] * b + g[j + k] * c + g[j + ch + k] * d + 0.5;
    }
  }
  return o;
}

// ---------------------------------------------------------------- xoay từng góc 90 độ (k: số lần xoay theo chiều kim đồng hồ)

/** Điểm (x, y) của trang w x h nằm ở đâu sau khi xoay. */
export const turnPoint = (x, y, w, h, k) => (k === 1 ? [h - y, x] : k === 2 ? [w - x, h - y] : k === 3 ? [y, w - x] : [x, y]);

/** Xoay ảnh một kênh. */
export function turnGray(g, w, h, k) {
  if (!k) return g;
  const o = new Uint8Array(w * h), W = k & 1 ? h : w; let i = 0;
  for (let y = 0; y < h; y++) {
    let [p, d] = k === 1 ? [h - 1 - y, W] : k === 2 ? [(h - 1 - y) * W + w - 1, -1] : [(w - 1) * W + y, -W];
    for (let x = 0; x < w; x++, p += d) o[p] = g[i++];
  }
  return o;
}

/** Xoay nét và chữ của cả trang. */
export function turnRaw(raw, k) {
  if (!k) return raw;
  const at = (x, y) => turnPoint(x, y, raw.w, raw.h, k), PI2 = 2 * Math.PI;
  return {
    ...raw, _c: undefined, w: k & 1 ? raw.h : raw.w, h: k & 1 ? raw.w : raw.h,
    paths: raw.paths.map(p => ({ ...p, pts: p.pts.map(([x, y]) => at(x, y)) })),
    texts: raw.texts.map(t => { const [x, y] = at(t.x, t.y); let a = (t.ang + k * Math.PI / 2) % PI2; if (a > Math.PI + 1e-6) a -= PI2; return { ...t, x, y, ang: Math.abs(a) < 1e-9 ? 0 : a }; }),
  };
}

/** Điểm của một chuỗi khi xét chiều đọc: từ dài đáng tin hơn hẳn số và ký hiệu ngắn. */
export const wordy = s => (s.match(/[\p{L}\d]+/gu) || []).reduce((a, w) => a + Math.min(w.length, 12) ** 2, 0);

/** n[k]: điểm của các chữ đứng xuôi sau khi xoay k lần 90 độ theo chiều kim đồng hồ. Chỉ xoay khi hơn chiều đang có lead lần. */
export function turnOf(n, wide, lead) {
  const s = n.map((v, k) => v * (wide === !(k & 1) ? 2 : 1)), best = [1, 2, 3].sort((a, b) => s[b] - s[a])[0];
  return s[best] >= 60 && s[best] > lead * s[0] ? best : 0;
}

/** Bản vẽ có sẵn chữ mà cả tờ nằm ngang hông hoặc lộn ngược: trả về số lần cần xoay để đọc xuôi. File từ CAD gần như luôn đúng chiều. */
export function uprightTurn(raw) {
  const T = []; for (const t of raw.texts) { const q = t.ang / (Math.PI / 2), r = Math.round(q), c = Math.cos(t.ang), s = Math.sin(t.ang); if (Math.abs(q - r) < 0.05) T.push({ k: ((-r % 4) + 4) % 4, v: wordy(t.s), x: t.x + (c * t.w + s * t.h) / 2, y: t.y + (s * t.w - c * t.h) / 2 }); }
  const lo = f => Math.min(...T.map(f)), hi = f => Math.max(...T.map(f)), X = t => t.x, Y = t => t.y, x0 = lo(X), x1 = hi(X), y0 = lo(Y), y1 = hi(Y), dx = 0.05 * (x1 - x0), dy = 0.05 * (y1 - y0), n = [0, 0, 0, 0];
  for (const t of T) n[t.k] += t.v * (t.x < x0 + dx || t.x > x1 - dx || t.y < y0 + dy || t.y > y1 - dy ? 9 : 1);
  return turnOf(n, raw.w > raw.h, 3);
}
