// Dò nét từ ảnh (bản vẽ scan, ảnh chụp): nhị phân hóa, chỉnh nghiêng, tách đường ngang dọc, vòng tròn, chấm nối, nét xiên.
// Kết quả có cùng cấu trúc với pdf.js nên phần nhận dạng mạch phía sau dùng chung.

/** Ảnh RGBA -> mức xám. */
export function toGray(rgba, w, h) {
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) { const a = rgba[j + 3]; const v = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8; g[i] = a === 255 ? v : (v * a + 255 * (255 - a)) / 255; }
  return g;
}

/** Ngưỡng thích nghi theo trung bình vùng lân cận, chịu được nền loang và bóng mờ. */
export function binarize(g, w, h) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
  const R = Math.max(8, Math.round(Math.max(w, h) / 64)), b = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
      const m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const v = g[y * w + x];
      if (v < m * 0.86 - 6 || v < 60) b[y * w + x] = 1;
    }
  }
  return b;
}

/** Góc nghiêng của bản scan (độ), dò theo độ tập trung của mực trên các hàng ngang. */
export function skewOf(b, w, h) {
  const P = [], step = Math.max(1, Math.floor(w * h / 6e6));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x++) if (b[y * w + x] && !(x && b[y * w + x - 1] && x % 3)) P.push(x, y);
  if (P.length < 400) return 0;
  const score = a => { const t = Math.tan(a * Math.PI / 180), H = new Float64Array(h + 2 * w + 10), o = w + 5; for (let i = 0; i < P.length; i += 2) H[Math.round(P[i + 1] - P[i] * t) + o]++; let s = 0; for (const v of H) s += v * v; return s; };
  let best = 0, bs = score(0) * 1.002;
  for (let a = -4; a <= 4; a += 0.25) { const s = score(a); if (s > bs) { bs = s; best = a; } }
  for (const d of [0.1, 0.03]) { const c = best; for (let k = -3; k <= 3; k++) { const s = score(c + k * d); if (s > bs) { bs = s; best = c + k * d; } } }
  return Math.abs(best) < 0.04 ? 0 : best;
}

export function rotateGray(g, w, h, deg) {
  const o = new Uint8Array(w * h).fill(255), a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = cx + (x - cx) * c - (y - cy) * s, Y = cy + (x - cx) * s + (y - cy) * c, x0 = Math.floor(X), y0 = Math.floor(Y);
    if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) continue;
    const fx = X - x0, fy = Y - y0, i = y0 * w + x0;
    o[y * w + x] = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
  }
  return o;
}

/** Bề dày nét phổ biến nhất. Một đường dài chỉ được tính tới một mức, nếu không thì trên tờ ít dây, khung bản vẽ nét đậm sẽ quyết định bề dày và nét mảnh bị coi là vết bẩn. */
export function strokeWidth(b, w, h) {
  const H = new Float64Array(40);
  const scan = (n, m, at) => {
    const N = new Uint16Array(((m >> 2) + 1) * 40), cap = 0.04 * n;
    for (let i = 0; i < n; i += 3) { let r = 0; for (let j = 0; j <= m; j++) { if (j < m && at(i, j)) r++; else { if (r && r < 40) N[(j >> 2) * 40 + r]++; r = 0; } } }
    N.forEach((v, i) => { H[i % 40] += Math.min(v, cap); });
  };
  scan(h, w, (y, x) => b[y * w + x]); scan(w, h, (x, y) => b[y * w + x]);
  let best = 1; for (let i = 1; i < 40; i++) if (H[i] > H[best]) best = i;
  // lấy trung bình quanh đỉnh cho mượt
  let s = 0, n = 0; for (let i = Math.max(1, best - 1); i <= best + 1; i++) { s += i * H[i]; n += H[i]; }
  return Math.max(1, s / n);
}

/** Gán nhãn thành phần liên thông. val: giá trị điểm cần gom. eight: xét 8 hướng. */
export function components(b, w, h, val, eight) {
  const lab = new Int32Array(w * h), comps = [null], st = new Int32Array(w * h);
  for (let i0 = 0; i0 < b.length; i0++) {
    if (b[i0] !== val || lab[i0]) continue;
    const id = comps.length, c = { id, x0: w, y0: h, x1: 0, y1: 0, n: 0, edge: false, seed: i0 };
    let sp = 0; st[sp++] = i0; lab[i0] = id;
    while (sp) {
      const i = st[--sp], x = i % w, y = (i - x) / w;
      c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      const L = x > 0, R = x < w - 1, U = y > 0, D = y < h - 1;
      if (!L || !R || !U || !D) c.edge = true;
      const go = j => { if (b[j] === val && !lab[j]) { lab[j] = id; st[sp++] = j; } };
      if (L) go(i - 1); if (R) go(i + 1); if (U) go(i - w); if (D) go(i + w);
      if (eight) { if (L && U) go(i - w - 1); if (R && U) go(i - w + 1); if (L && D) go(i + w - 1); if (R && D) go(i + w + 1); }
    }
    comps.push(c);
  }
  return { lab, comps };
}

/**
 * Tìm đoạn thẳng ngang (hoặc dọc) dài tối thiểu Lmin. Gom các dải mực ở những hàng kề nhau.
 * Trả về { a, b, c0, c1, gaps }: chạy từ a đến b, bề dày từ hàng c0 đến c1, gaps là số chỗ hở trên mỗi điểm ảnh ở hàng liền nhất.
 */
export function runsToLines(b, w, h, vertical, Lmin, sw, maxT) {
  const N = vertical ? w : h, M = vertical ? h : w, at = vertical ? (r, k) => b[k * w + r] : (r, k) => b[r * w + k];
  const gapMax = Math.max(1, Math.round(sw * 0.7));
  let prev = []; const segs = [];
  for (let r = 0; r < N; r++) {
    const cur = [];
    let s = -1, last = -1, n = 0;
    for (let k = 0; k < M; k++) {
      if (at(r, k)) { if (s < 0) { s = k; n = 0; } else if (k > last + 1) n++; last = k; }
      else if (s >= 0 && k - last > gapMax) { if (last - s + 1 >= Lmin) cur.push({ s, e: last, n, g: null }); s = -1; }
    }
    if (s >= 0 && last - s + 1 >= Lmin) cur.push({ s, e: last, n, g: null });
    for (const q of cur) {
      for (const p of prev) {
        if (p.e < q.s || p.s > q.e) continue;
        const g = p.g; let root = g; while (root.up) root = root.up;
        if (!q.g) { q.g = root; } else { let r2 = q.g; while (r2.up) r2 = r2.up; if (r2 !== root) { root.up = r2; r2.rows.push(...root.rows); root.rows = null; } }
      }
      if (!q.g) { q.g = { rows: [] }; segs.push(q.g); }
      let g = q.g; while (g.up) g = g.up;
      g.rows.push([r, q.s, q.e, q.n]); q.g = g;
    }
    prev = cur;
  }
  const out = [];
  for (const g of segs) {
    if (!g.rows) continue;
    let a = Infinity, e = -Infinity, c0 = Infinity, c1 = -Infinity, sum = 0, wsum = 0;
    for (const [r, s, t] of g.rows) { if (s < a) a = s; if (t > e) e = t; if (r < c0) c0 = r; if (r > c1) c1 = r; sum += t - s + 1; wsum += r * (t - s + 1); }
    const len = e - a + 1, thick = sum / len;
    if (thick > maxT || thick > len * 0.5) continue; // mảng đặc, không phải nét
    // đường hơi nghiêng: lấy tâm ở hai đầu để biết độ lệch
    let gaps = Infinity; for (const [, s, t, n] of g.rows) if (t - s + 1 > 0.5 * len) gaps = Math.min(gaps, n / (t - s + 1));
    out.push({ a, b: e, c: wsum / sum, c0, c1, thick, gaps: gaps === Infinity ? 0 : gaps, rows: g.rows });
  }
  return out;
}

const OFFSETS = Array.from({ length: 72 }, (_, i) => [Math.cos(i * Math.PI / 36), Math.sin(i * Math.PI / 36)]);

/**
 * Dò nét toàn bộ một ảnh nhị phân.
 * boxes: các vùng chữ đã biết (từ OCR) cần bỏ qua, dạng [x0,y0,x1,y1].
 */
export function vectorize(b0, w, h, { boxes = [], unit = 0 } = {}) {
  const b = b0.slice(), sw = strokeWidth(b, w, h);
  const u = unit || estimateUnit(b0, w, h, sw);
  // Xóa chữ, nhưng giữ lại dây dẫn chạy xuyên qua hoặc chạy sát ô chữ (dải mực dài hơn hẳn nét chữ)
  for (const [bx0, by0, bx1, by1] of boxes) {
    const x0 = Math.max(0, Math.floor(bx0)), y0 = Math.max(0, Math.floor(by0)), x1 = Math.min(w - 1, Math.ceil(bx1)), y1 = Math.min(h - 1, Math.ceil(by1));
    const lim = 1.3 * Math.min(x1 - x0, y1 - y0), lone = y1 - y0 > 1.3 * (x1 - x0) && y1 - y0 < 2.2 * u, kill = []; // lone: một chữ hẹp đứng riêng như số 1, nét dọc dài bằng cả ô chữ vẫn là chữ
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x; if (!b0[i]) continue;
      let t = y, d = y, l = x, r = x; while (t > 0 && (y - t <= lim || lone && t >= y0) && b0[(t - 1) * w + x]) t--; while (d < h - 1 && (d - t <= lim || lone && d <= y1) && b0[(d + 1) * w + x]) d++;
      while (l > 0 && x - l <= lim && b0[y * w + l - 1]) l--; while (r < w - 1 && r - l <= lim && b0[y * w + r + 1]) r++;
      if ((d - t <= lim || lone && t >= y0 - 1 && d <= y1 + 1) && r - l <= lim) kill.push(i);
    }
    for (const i of kill) b[i] = 0;
  }
  const paths = [], line = (x1, y1, x2, y2, lw) => paths.push({ pts: [[x1, y1], [x2, y2]], closed: false, curve: false, stroke: true, fill: false, lw, dash: false });

  // ---- 1. Chấm nối và mũi tên: chỗ mực dày hơn hẳn nét vẽ ----
  const k = Math.max(3, Math.round(1.75 * sw) + 1), I = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += b[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
  const sumBox = (x0, y0, x1, y1) => I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
  const core = new Uint8Array(w * h);
  for (let y = 0; y + k <= h; y++) for (let x = 0; x + k <= w; x++) if (b[y * w + x] && b[(y + k - 1) * w + x + k - 1] && sumBox(x, y, x + k, y + k) >= k * k - (k > 5 ? 1 : 0)) core[y * w + x] = 1;
  const blobs = [], solid = []; // solid: ô bao của các mảng đặc
  for (const c of components(core, w, h, 1, true).comps) {
    if (!c) continue;
    const x0 = c.x0, y0 = c.y0, x1 = c.x1 + k, y1 = c.y1 + k, bw = x1 - x0, bh = y1 - y0, S = Math.max(bw, bh);
    if (S > 3.2 * u) continue;
    const fill = sumBox(x0, y0, x1, y1) / (bw * bh);
    if (fill > 0.35) solid.push([x0, y0, x1, y1]);
    if (S <= 1.25 * u && Math.min(bw, bh) >= 0.62 * S && fill > 0.68) {
      const head = stubArrow(b, w, h, [x0, y0, x1, y1], k, sw);
      if (head) paths.push({ pts: head, closed: true, curve: false, stroke: false, fill: true, lw: 0, dash: false }); else blobs.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: (bw + bh) / 4 });
    }
    else if (S >= 0.6 * u && S <= 3.2 * u && fill > 0.35 && fill < 0.95) paths.push({ pts: arrowPts(b, w, x0, y0, x1, y1), closed: true, curve: false, stroke: false, fill: true, lw: 0, dash: false });
  }

  // ---- 2. Vòng tròn: tìm qua các lỗ rỗng khép kín ----
  const maxT = Math.max(4 * sw + 1, 0.35 * u);
  const erase = (B, ls, vertical, pad) => { for (const l of ls) for (const [r, s, e] of l.rows) for (let d = -pad; d <= pad; d++) { const rr = r + d; if (rr < 0 || rr >= (vertical ? w : h)) continue; for (let q = s; q <= e; q++) B[vertical ? q * w + rr : rr * w + q] = 0; } };
  const circles = findCircles(b, w, h, u, sw);
  const noWire = b.slice();
  erase(noWire, runsToLines(b, w, h, false, 2.4 * u, sw, maxT), false, 0); erase(noWire, runsToLines(b, w, h, true, 2.4 * u, sw, maxT), true, 0);
  for (const c of components(noWire, w, h, 1, true).comps) { // đèn, động cơ, đồng hồ: bên trong có hình bất kỳ
    if (!c) continue;
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, S = Math.max(bw, bh);
    if (S < 1.1 * u || S > 8 * u || Math.min(bw, bh) < 0.86 * S) continue;
    const x = (c.x0 + c.x1 + 1) / 2, y = (c.y0 + c.y1 + 1) / 2, r = (bw + bh) / 4 - sw / 2;
    if (circles.some(q => Math.hypot(q.x - x, q.y - y) < 0.4 * r) || ring(b, w, h, x, y, r, sw) < 0.88 || ring(b, w, h, x, y, r + 1.7 * sw + 0.06 * r, 0) > 0.42) continue;
    circles.push({ x, y, r });
  }
  const work = b.slice();
  for (const c of circles) {
    const R = c.r + 0.8 * sw + 0.7, r0 = Math.max(0, c.r - 0.8 * sw - 0.7);
    for (let y = Math.max(0, Math.floor(c.y - R)); y <= Math.min(h - 1, c.y + R); y++) for (let x = Math.max(0, Math.floor(c.x - R)); x <= Math.min(w - 1, c.x + R); x++) { const d = Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y); if (d <= R && d >= r0) work[y * w + x] = 0; }
  }

  // ---- 3. Đường ngang, dọc ----
  const Lmin = Math.max(0.62 * u, 5 * sw), real = l => l.thick >= 0.5 * sw || l.b - l.a > 4 * u;
  let H = runsToLines(work, w, h, false, Lmin, sw, maxT).filter(real), V = runsToLines(work, w, h, true, Lmin, sw, maxT).filter(real);
  const left = work.slice();
  erase(left, H, false, 1); erase(left, V, true, 1);
  // cạnh đáy của mũi tên đặc, đường kính của chấm nối cũng cho ra một vạch ngắn: không phải dây
  const inSolid = (x0, y0, x1, y1, m = sw + 1) => solid.some(b => x0 >= b[0] - m && x1 <= b[2] + m && y0 >= b[1] - m && y1 <= b[3] + m);
  H = H.filter(l => !inSolid(l.a, l.c, l.b, l.c)); V = V.filter(l => !inSolid(l.c, l.a, l.c, l.b));
  const hs = H.map(l => ({ a: l.a, b: l.b + 1, c: l.c + 0.5, t: l.thick })), vs = V.map(l => ({ a: l.a, b: l.b + 1, c: l.c + 0.5, t: l.thick }));

  // ---- 4. Nét ngắn và nét xiên còn lại: lưỡi tiếp điểm, vạch tiếp điểm thường đóng, gạch chéo ----
  const obl = [];
  for (const c of components(left, w, h, 1, true).comps) {
    if (!c || c.n < 0.35 * u * sw * 0.8) continue;
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, D = Math.hypot(bw, bh);
    if (D < 0.5 * u || D > 12 * u || inSolid(c.x0, c.y0, c.x1, c.y1, 1.5 * k)) continue; // phần mũi nhọn còn sót của mũi tên
    const one = fitStroke(left, w, c, sw);
    for (const s of one ? [one] : splitStrokes(left, w, c, sw, u)) {
      const dx = Math.abs(s[2] - s[0]), dy = Math.abs(s[3] - s[1]);
      if (dy < 0.12 * dx) hs.push({ a: Math.min(s[0], s[2]) - 0.5 * sw, b: Math.max(s[0], s[2]), c: (s[1] + s[3]) / 2, t: sw, short: true });
      else if (dx < 0.12 * dy) vs.push({ a: Math.min(s[1], s[3]) - 0.5 * sw, b: Math.max(s[1], s[3]), c: (s[0] + s[2]) / 2, t: sw, short: true });
      else obl.push(s);
    }
  }
  // vạch ngắn vuông góc ngay đầu dây (tiếp điểm thường đóng): lưỡi tiếp điểm thường đè lên nên phải dò riêng
  const tick = (src, dst, vertical) => {
    const at = vertical ? (k, r) => b[r * w + k] : (k, r) => b[k * w + r], M = vertical ? w : h, N = vertical ? h : w, add = [];
    for (const l of src) for (const e of [l.a, l.b]) {
      if (l.short || dst.some(m => Math.abs(m.c - e) <= 1.4 * sw + 2 && l.c >= m.a - 2 * sw && l.c <= m.b + 2 * sw)) continue;
      if (circles.some(q => Math.abs(Math.hypot((vertical ? l.c : e) - q.x, (vertical ? e : l.c) - q.y) - q.r) < 1.5 * sw + 1)) continue; // cung tròn ngay đầu dây không phải vạch
      const c = Math.round(l.c - 0.5); let best = null;
      for (let r = Math.max(0, Math.round(e - 1.3 * sw)); r <= Math.min(N - 1, e + 1.3 * sw); r++) {
        let p = c, q = c; while (p > 0 && at(p - 1, r)) p--; while (q < M - 1 && at(q + 1, r)) q++;
        for (const [L, z] of [[c - p, -1], [q - c, 1]]) if (L >= 0.45 * u && L <= 2.2 * u && (!best || L > best.L)) best = { L, z, r };
      }
      if (!best) continue;
      let th = 0; const mid = c + Math.round(best.z * (0.5 * sw + 0.35 * (best.L - 0.5 * sw)));
      for (let r = best.r; r >= 0 && at(mid, r); r--) th++; for (let r = best.r + 1; r < N && at(mid, r); r++) th++;
      if (th > 2.3 * sw) continue;
      add.push(best.z > 0 ? { a: l.c, b: l.c + best.L, c: best.r + 0.5, t: sw, short: true } : { a: l.c - best.L, b: l.c, c: best.r + 0.5, t: sw, short: true });
    }
    dst.push(...add);
  };
  tick(vs, hs, true); tick(hs, vs, false);
  snapLines(hs, vs, blobs, circles, sw, u);
  squareTips(obl, hs, vs, u);
  for (const l of hs) if (l.b - l.a > 0.8 * sw) line(l.a, l.c, l.b, l.c, l.t);
  for (const l of vs) if (l.b - l.a > 0.8 * sw) line(l.c, l.a, l.c, l.b, l.t);
  // nét xiên bị nét khác cắt ngang làm đứt (dấu X trong đèn): nối lại khi hai mẩu thẳng hàng và chỗ hở có mực
  for (let i = 0; i < obl.length; i++) for (let j = i + 1; j < obl.length; j++) {
    const p = obl[i], q = obl[j]; let m = null;
    for (const a of [0, 2]) for (const c of [0, 2]) { const d = Math.hypot(p[a] - q[c], p[a + 1] - q[c + 1]); if (d <= 3 * sw + 2 && (!m || d < m.d)) m = { d, a, c }; }
    if (!m) continue;
    const [x1, y1, x2, y2] = [p[2 - m.a], p[3 - m.a], q[2 - m.c], q[3 - m.c]], L = Math.hypot(x2 - x1, y2 - y1), off = (x, y) => Math.abs((x - x1) * (y2 - y1) - (y - y1) * (x2 - x1)) / L;
    if (L < Math.hypot(p[2] - p[0], p[3] - p[1]) + Math.hypot(q[2] - q[0], q[3] - q[1]) - sw || Math.max(off(p[m.a], p[m.a + 1]), off(q[m.c], q[m.c + 1])) > 0.9 * sw + 1) continue;
    if (!b[Math.floor((p[m.a + 1] + q[m.c + 1]) / 2) * w + Math.floor((p[m.a] + q[m.c]) / 2)]) continue;
    obl[i] = [x1, y1, x2, y2]; obl.splice(j, 1); j = i;
  }
  // kéo hai đầu nét xiên tới đầu dây gần nhất (bị cụt do xóa phần giao)
  const ends = []; for (const l of hs) ends.push([l.a, l.c], [l.b, l.c]); for (const l of vs) ends.push([l.c, l.a], [l.c, l.b]);
  for (const s of obl) {
    for (const k of [0, 2]) {
      const o = 2 - k, dx = s[k] - s[o], dy = s[k + 1] - s[o + 1], L = Math.hypot(dx, dy) || 1; let best = null, bd = 0.9 * u;
      for (const [x, y] of ends) { const al = ((x - s[k]) * dx + (y - s[k + 1]) * dy) / L, la = Math.abs((x - s[k]) * -dy + (y - s[k + 1]) * dx) / L; if (la > 0.8 * sw + 1 || al < -0.6 * u || al > bd) continue; const d = Math.abs(al) + la; if (d < bd) { bd = d; best = [x, y]; } }
      if (best) { s[k] = best[0]; s[k + 1] = best[1]; }
    }
    line(...s, sw);
  }
  // vạch nằm trọn trong một ô chữ là nét chữ còn sót (hai số 4 in dính nhau thành một vạch dài), không phải dây
  const inText = p => boxes.some(([x0, y0, x1, y1]) => p.pts.every(([x, y]) => x > x0 - 1 && x < x1 + 1 && y > y0 - 1 && y < y1 + 1)); if (boxes.length) for (let i = paths.length - 1; i >= 0; i--) if (inText(paths[i])) paths.splice(i, 1);
  for (const c of circles) paths.push({ pts: discPts(c.x, c.y, c.r), closed: true, curve: true, stroke: true, fill: false, lw: sw, dash: false });
  for (const d of blobs) paths.push({ pts: discPts(d.x, d.y, d.r), closed: true, curve: true, stroke: false, fill: true, lw: 0, dash: false });
  return { w, h, paths, texts: [], unit: u, sw, slack: 1.7 * sw, circles, dots: blobs };
}

/** Mảng mực gồm nhiều nét dính nhau (lưỡi tiếp điểm chạm vạch, tay thao tác): tách dần từng nét thẳng dài nhất. */
function splitStrokes(b, w, c, sw, u) {
  let P = [];
  for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (b[y * w + x]) P.push([x + 0.5, y + 0.5]);
  if (P.length > 40 * u * sw) return [];
  const out = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let pass = 0; pass < 5 && P.length > (pass ? 0.3 : 0.6) * u * sw; pass++) {
    // sau nét đầu tiên, chấp nhận cả vạch ngang dọc rất ngắn (vạch của tiếp điểm thường đóng)
    let best = null; const min = pass ? 0.38 * u : 0.75 * u;
    for (let it = 0; it < 160; it++) {
      const p = P[Math.floor(rnd() * P.length)], q = P[Math.floor(rnd() * P.length)], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 0.9 * min) continue;
      const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L, on = [];
      for (const z of P) { const dx = z[0] - p[0], dy = z[1] - p[1]; if (Math.abs(-dx * uy + dy * ux) <= 0.5 * sw + 0.4) on.push(dx * ux + dy * uy); }
      on.sort((m, n) => m - n);
      let s = 0; for (let i = 1; i <= on.length; i++) if (i === on.length || on[i] - on[i - 1] > 1.2 * sw) { const len = on[i - 1] - on[s], den = (i - s) / (len * sw + 1); const sc = len * Math.min(1, den / 0.75); if (len >= min && den > 0.55 && (len >= 0.75 * u || Math.min(Math.abs(ux), Math.abs(uy)) < 0.16) && (!best || sc > best.sc)) best = { sc, p, ux, uy, a: on[s], b: on[i - 1] }; s = i; }
    }
    if (!best) break;
    const { p, ux, uy, a, b: e } = best;
    out.push([p[0] + ux * a, p[1] + uy * a, p[0] + ux * e, p[1] + uy * e]);
    P = P.filter(z => { const dx = z[0] - p[0], dy = z[1] - p[1], t = dx * ux + dy * uy; return Math.abs(-dx * uy + dy * ux) > 0.7 * sw + 0.6 || t < a - 1 || t > e + 1; });
  }
  return out;
}

/** Đưa các đầu mút về đúng giao điểm, gom các nét thẳng hàng, để sai số vài điểm ảnh không làm đứt mạch. */
/**
 * Khung mũi tên ghi số tờ: hai nét xiên chụm đầu, nối tiếp hai cạnh song song. Ảnh scan làm các góc lệch nhau vài điểm ảnh,
 * nắn lại cho khép kín để khung được nhận ra là một ký hiệu, không bị coi là dây.
 */
function squareTips(obl, hs, vs, u) {
  const near = 0.6 * u, S = obl.filter(s => { const L = Math.hypot(s[2] - s[0], s[3] - s[1]); return L > 0.5 * u && L < 5 * u; });
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) for (const a of [0, 2]) for (const c of [0, 2]) {
    const p = S[i], q = S[j]; if (Math.hypot(p[a] - q[c], p[a + 1] - q[c + 1]) > near) continue;
    for (const [ls, k] of [[hs, 0], [vs, 1]]) { // k = 0: hai cạnh nằm ngang
      const A = [p[2 - a], p[3 - a]], B = [q[2 - c], q[3 - c]], tip = (p[a + k] + q[c + k]) / 2, dir = Math.sign(tip - (A[k] + B[k]) / 2), end = dir > 0 ? 'b' : 'a';
      const side = P => ls.filter(l => Math.abs(l.c - P[1 - k]) < 0.4 * u && Math.abs(l[end] - P[k]) < near && l.b - l.a > u).sort((x, y) => Math.abs(x.c - P[1 - k]) - Math.abs(y.c - P[1 - k]))[0], x = side(A), y = side(B);
      if (!x || !y || x === y) continue;
      const th = Math.abs(x.c - y.c), mid = (x.c + y.c) / 2, at = (x[end] + y[end]) / 2; if (th < 1.1 * u || th > 7 * u || Math.abs((p[a + 1 - k] + q[c + 1 - k]) / 2 - mid) > 0.25 * th || (tip - at) * dir < 0.15 * th) continue;
      const put = (s, m, l) => { const T = k ? [mid, tip] : [tip, mid], E = k ? [l.c, at] : [at, l.c]; s[m] = T[0]; s[m + 1] = T[1]; s[2 - m] = E[0]; s[3 - m] = E[1]; };
      x[end] = y[end] = at; put(p, a, x); put(q, c, y);
    }
  }
}

function snapLines(hs, vs, dots, circles, sw, u) {
  const t = 1.25 * sw + 2;
  for (const ls of [hs, vs]) { // các nét lệch nhau dưới một điểm ảnh rưỡi coi là thẳng hàng
    ls.sort((p, q) => p.c - q.c);
    for (let i = 0; i < ls.length;) {
      let j = i + 1; while (j < ls.length && ls[j].c - ls[j - 1].c <= 1.2 && ls[j].c - ls[i].c <= 0.7 * sw + 1) j++;
      const grp = ls.slice(i, j).sort((p, q) => p.a - q.a); let run = [];
      const flush = () => { let S = 0, L = 0; for (const l of run) { S += l.c * (l.b - l.a); L += l.b - l.a; } for (const l of run) l.c = S / L; run = []; };
      for (const l of grp) { if (run.length && l.a - run[run.length - 1].b > 8 * u) flush(); run.push(l); }
      if (run.length) flush();
      i = j;
    }
  }
  const snap = (A, B) => { for (const l of A) for (const k of ['a', 'b']) { let best = null, bd = t; for (const m of B) { const d = Math.abs(m.c - l[k]); if (d < bd && l.c >= m.a - t && l.c <= m.b + t) { bd = d; best = m.c; } } if (best !== null) l[k] = best; } };
  snap(hs, vs); snap(vs, hs);
  // chấm nối về đúng giao điểm hai dây
  for (const d of dots) {
    const H = hs.filter(l => Math.abs(l.c - d.y) <= d.r + 1 && l.a <= d.x + d.r && l.b >= d.x - d.r).sort((p, q) => Math.abs(p.c - d.y) - Math.abs(q.c - d.y))[0], V = vs.filter(l => Math.abs(l.c - d.x) <= d.r + 1 && l.a <= d.y + d.r && l.b >= d.y - d.r).sort((p, q) => Math.abs(p.c - d.x) - Math.abs(q.c - d.x))[0];
    if (H) d.y = H.c; if (V) d.x = V.c;
  }
  // xóa vòng tròn làm cụt mất một đoạn dây: kéo đầu dây lại đúng mép vòng
  for (const c of circles) for (const [ls, p, q] of [[hs, c.y, c.x], [vs, c.x, c.y]]) for (const l of ls) {
    const off = Math.abs(l.c - p); if (off > 0.7 * c.r || c.r < 0.6 * u) continue; const g = Math.sqrt(c.r * c.r - off * off), lim = 1.6 * sw + 3;
    if (l.b < q - g && l.b > q - g - lim) l.b = q - g; if (l.a > q + g && l.a < q + g + lim) l.a = q + g;
  }
  // tâm cực đấu dây về đúng trục dây đi vào
  for (const c of circles) {
    if (c.r > 1.2 * u) continue;
    const near = (l, p, q) => Math.abs(l.c - p) <= 0.45 * c.r + 1 && (Math.abs(l.a - q) <= c.r + 1.6 * sw + 2 || Math.abs(l.b - q) <= c.r + 1.6 * sw + 2);
    const V = vs.find(l => near(l, c.x, c.y)), H = hs.find(l => near(l, c.y, c.x));
    if (V) c.x = V.c; if (H) c.y = H.c;
  }
}

const discPts = (x, y, r) => OFFSETS.filter((_, i) => i % 3 === 0).map(([c, s]) => [x + r * c, y + r * s]);

/** Mũi tên đặc: trả về tam giác theo hướng nhọn. */
function arrowPts(b, w, x0, y0, x1, y1) {
  const col = x => { let n = 0; for (let y = y0; y < y1; y++) n += b[y * w + x]; return n; }, row = y => { let n = 0; for (let x = x0; x < x1; x++) n += b[y * w + x]; return n; };
  const L = col(x0 + 1), R = col(x1 - 2), T = row(y0 + 1), B = row(y1 - 2), m = Math.max(L, R, T, B), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (m === L) return [[x0, y0], [x0, y1], [x1, cy]];
  if (m === R) return [[x1, y0], [x1, y1], [x0, cy]];
  if (m === T) return [[x0, y0], [x1, y0], [cx, y1]];
  return [[x0, y1], [x1, y1], [cx, y0]];
}

/**
 * Đầu mũi tên đặc ở cuối dây, trả về mỗi mũi tên là danh sách các lát mực { v, l: [[lát, từ, đến]] }, v: mũi tên thẳng đứng.
 * Chữ số cuối của địa chỉ hay chạm đáy mũi tên, phải tách mũi tên ra trước thì mới đọc được chữ số đó.
 */
export function arrowHeads(b, w, h, sw, u) {
  const k = Math.max(3, Math.round(1.75 * sw) + 1), D = new Uint16Array(w * h), core = new Uint8Array(w * h), out = []; // D: cạnh của ô vuông đầy mực lớn nhất có góc dưới phải ở điểm này
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (b[i]) { D[i] = x && y ? 1 + Math.min(D[i - 1], D[i - w], D[i - w - 1]) : 1; if (D[i] >= k) core[i] = 1; }
  for (const c of components(core, w, h, 1, true).comps) {
    if (!c) continue; const x0 = c.x0 - k + 1, y0 = c.y0 - k + 1, x1 = c.x1, y1 = c.y1, W = x1 - x0 + 1, H = y1 - y0 + 1; if (Math.max(W, H) > 2.4 * u || Math.max(W, H) < 0.4 * u) continue;
    for (const v of [true, false]) {
      const [a, z, m] = v ? [y0, y1, Math.round((x0 + x1) / 2)] : [x0, x1, Math.round((y0 + y1) / 2)], T = v ? h : w, Q = v ? w : h, at = (t, q) => t >= 0 && q >= 0 && t < T && q < Q && b[v ? t * w + q : q * w + t];
      const cut = t => { if (!at(t, m)) return null; let p = m, q = m; while (at(t, p - 1) && m - p < 2 * u) p--; while (at(t, q + 1) && q - m < 2 * u) q++; return [t, p, q]; }, size = t => (r => (r ? r[2] - r[1] + 1 : 0))(cut(t));
      const lo = size(a + Math.round(0.15 * (z - a))), hi = size(z - Math.round(0.15 * (z - a))), d = lo < 0.75 * hi ? -1 : hi < 0.75 * lo ? 1 : 0; if (!d) continue; // d: chiều từ đáy tới mũi nhọn
      const mid = d < 0 ? z - Math.round(0.35 * (z - a)) : a + Math.round(0.35 * (z - a)); let t = mid, base = mid; while (size(t + d) > 1.7 * sw) t += d; while (size(base - d) > size(base) - 1.5 && Math.abs(base - mid) < u) base -= d; // đáy là lát rộng nhất, qua đó là chữ số đứng sát
      const tip = t + d, most = size(base); if (size(base - d) > 0.75 * most) base -= d; // từ mũi nhọn trở đi phải là dây, dài hơn chính mũi tên
      let n = 0; while (n < 1.6 * u && size(tip + d * n) && size(tip + d * n) <= 1.8 * sw + 1) n++; if (n < 1.5 * u || Math.abs(tip - base) < 0.6 * most || Math.abs(tip - base) > 4 * most) continue;
      const l = []; for (let t = base; t !== tip; t += d) l.push(cut(t)); out.push({ v, l: l.filter(Boolean) }); break;
    }
  }
  return out;
}

/**
 * Đầu mũi tên đặc, ngắn, ở cuối dây nhìn gần giống chấm nối. Chấm tròn thì hai bên cân nhau, mũi tên thì dày dần về một phía.
 * Chỉ xét chỗ có đúng một dây đi ra: chấm nối thật có từ hai dây trở lên, nhầm chấm nối thành mũi tên sẽ làm đứt mạch.
 */
export function stubArrow(b, w, h, [x0, y0, x1, y1], k, sw) {
  const X0 = x0 - k - 1, Y0 = y0 - k - 1, X1 = x1 + k, Y1 = y1 + k; if (X0 < 1 || Y0 < 1 || X1 > w - 2 || Y1 > h - 2) return null;
  const frame = []; for (let x = X0; x < X1; x++) frame.push(b[Y0 * w + x]); for (let y = Y0; y < Y1; y++) frame.push(b[y * w + X1]); for (let x = X1; x > X0; x--) frame.push(b[Y1 * w + x]); for (let y = Y1; y > Y0; y--) frame.push(b[y * w + X0]);
  let runs = 0; for (let i = 0; i < frame.length; i++) if (frame[i] && !frame[(i || frame.length) - 1]) runs++; if (runs !== 1) return null;
  /** Bề dày mực theo từng lát cắt ngang trục, tính từ lát giữa ra hai bên. */
  const skew = v => {
    const lo = v ? Y0 : X0, hi = v ? Y1 : X1, c = Math.round(v ? (x0 + x1 - 1) / 2 : (y0 + y1 - 1) / 2), at = (t, q) => b[v ? t * w + q : q * w + t], from = v ? X0 : Y0, to = v ? X1 : Y1; let n = 0, m = 0, a = -1, z = -1;
    for (let t = lo; t <= hi; t++) { if (!at(t, c)) continue; let p = c, q = c; while (p > from && at(t, p - 1)) p--; while (q < to && at(t, q + 1)) q++; const e = q - p + 1 - 1.4 * sw; if (e <= 0) continue; n += e; m += e * t; if (a < 0) a = t; z = t; }
    return n && z > a ? { s: (m / n - (a + z) / 2) / (z - a + 1), a, z: z + 1 } : { s: 0 };
  };
  const H = skew(false), V = skew(true), o = Math.abs(H.s) >= Math.abs(V.s) ? H : V;
  if (Math.abs(o.s) < 0.08 || Math.abs(H.s + V.s - o.s) > 0.6 * Math.abs(o.s)) return null;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, [base, tip] = o.s < 0 ? [o.a, o.z] : [o.z, o.a];
  return o === H ? [[base, y0], [base, y1], [tip, cy]] : [[x0, base], [x1, base], [cx, tip]];
}

/** Chiều cao chữ điển hình, ước lượng từ các mảng mực nhỏ rời nhau. */
export function estimateUnit(b, w, h, sw) {
  const hs = [];
  for (const c of components(b, w, h, 1, true).comps) {
    if (!c) continue;
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
    if (bh < 4 * sw || bh > 0.06 * h || bw > 1.6 * bh || bw < 0.12 * bh || c.n < 0.12 * bw * bh) continue;
    hs.push(bh);
  }
  if (hs.length < 12) return Math.max(10, 0.0072 * Math.max(w, h));
  hs.sort((x, y) => x - y);
  // đỉnh phân bố của các chiều cao từ mức giữa trở lên
  const H = new Map(); for (const v of hs) { const q = Math.round(v / 2); H.set(q, (H.get(q) || 0) + 1); }
  const sm = [...H.keys()].map(q => [q * 2, (H.get(q) || 0) + 0.6 * ((H.get(q - 1) || 0) + (H.get(q + 1) || 0))]).sort((x, y) => y[1] - x[1]);
  const top = sm[0][1]; return Math.max(...sm.filter(z => z[1] >= 0.45 * top).map(z => z[0])) || hs[Math.floor(hs.length * 0.75)];
}

/** Tỷ lệ điểm trên đường tròn bán kính r có mực (cho phép lệch theo bề dày nét). */
export function ring(b, w, h, x, y, r, sw) {
  let n = 0; const ds = sw ? [0, 0.5, -0.5, 1, -1].map(d => d * Math.max(1, sw * 0.6)) : [0];
  for (const [cs, sn] of OFFSETS) for (const d of ds) { const X = Math.floor(x + (r + d) * cs), Y = Math.floor(y + (r + d) * sn); if (X >= 0 && Y >= 0 && X < w && Y < h && b[Y * w + X]) { n++; break; } }
  return n / OFFSETS.length;
}

export function findCircles(b, w, h, u, sw) {
  // lỗ rỗng: vùng nền bị nét mực bao kín
  const { comps } = components(b, w, h, 0, false), holes = [];
  for (const c of comps) { if (!c || c.edge) continue; const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1; if (Math.max(bw, bh) > 9 * u || Math.min(bw, bh) < 0.16 * u || c.n < 0.02 * u * u) continue; holes.push({ ...c, bw, bh }); }
  // vòng ngoài sát đường tròn phải là nền; hình vuông thì vẫn chạm cạnh
  const out = [], used = new Set();
  const test = hs => {
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1, n = 0;
    for (const q of hs) { x0 = Math.min(x0, q.x0); y0 = Math.min(y0, q.y0); x1 = Math.max(x1, q.x1); y1 = Math.max(y1, q.y1); n += q.n; }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, asp = bw / bh;
    if (asp < 0.8 || asp > 1.25) return null;
    const ri = (bw + bh) / 4, r = ri + sw / 2, x = (x0 + x1 + 1) / 2, y = (y0 + y1 + 1) / 2;
    if (ri < 0.16 * u || ri > 4.5 * u) return null;
    const ratio = n / (Math.PI * ri * ri);
    if (hs.length === 1 ? ratio < 0.8 || ratio > 1.16 : ratio < 0.45 || ratio > 1.12) return null; // vuông: 1.27, tròn: 1
    if (ring(b, w, h, x, y, r, sw) < 0.88 || ring(b, w, h, x, y, r + 1.7 * sw + 0.06 * r, 0) > 0.42) return null;
    return { x, y, r, hs };
  };
  for (const q of holes) { const c = test([q]); if (c) { out.push(c); used.add(q.id); } }
  // vòng tròn có nét bên trong (đèn có dấu X, đồng hồ có chữ): gộp các lỗ kề nhau
  const free = holes.filter(q => !used.has(q.id));
  for (let i = 0; i < free.length; i++) {
    const a = free[i]; if (used.has(a.id)) continue;
    const nb = free.filter(q => q !== a && !used.has(q.id) && Math.max(q.x0, a.x0) - Math.min(q.x1, a.x1) <= 2.2 * sw + 1 && Math.max(q.y0, a.y0) - Math.min(q.y1, a.y1) <= 2.2 * sw + 1).slice(0, 6);
    let best = null;
    for (let m = 1; m < 1 << nb.length; m++) { const set = [a]; for (let j = 0; j < nb.length; j++) if (m >> j & 1) set.push(nb[j]); const c = test(set); if (c && (!best || c.hs.length > best.hs.length)) best = c; }
    if (best) { out.push(best); if (nb.length < 4 || best.hs.length > 2) best.hs.forEach(q => used.add(q.id)); }
  }
  // cực đấu dây nhỏ có dây chạy xuyên qua hoặc có gạch chéo: lỗ tròn bị chia thành hai nửa bằng nhau; có dấu X thì thành bốn phần
  const bit = comps.filter(c => c && !c.edge && !used.has(c.id) && c.n >= Math.max(5, 0.2 * sw * sw) && Math.max(c.x1 - c.x0, c.y1 - c.y0) < 1.8 * u).sort((p, q) => p.x0 - q.x0);
  const par = bit.map((_, i) => i), top = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, sets = new Map(), g = 1.7 * sw + 1;
  for (let i = 0; i < bit.length; i++) for (let j = i + 1; j < bit.length && bit[j].x0 - bit[i].x1 <= 1.8 * u + g; j++) if (bit[j].x0 - bit[i].x1 <= g && Math.max(bit[i].y0, bit[j].y0) - Math.min(bit[i].y1, bit[j].y1) <= g) par[top(j)] = top(i);
  bit.forEach((c, i) => { const k = top(i); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(c); });
  for (const l of sets.values()) {
    if (l.length !== 2 && l.length !== 4) continue;
    const ns = l.map(c => c.n); if (Math.min(...ns) < 0.5 * Math.max(...ns)) continue;
    const x0 = Math.min(...l.map(c => c.x0)), y0 = Math.min(...l.map(c => c.y0)), x1 = Math.max(...l.map(c => c.x1)) + 1, y1 = Math.max(...l.map(c => c.y1)) + 1, asp = (x1 - x0) / (y1 - y0), ri = (x1 - x0 + y1 - y0) / 4, t = sw / 2;
    if (asp < 0.76 || asp > 1.32 || ri < 0.12 * u || ri > 0.9 * u || ri < 1.15 * t) continue;
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2, r = ri + sw / 2, band = 2 * (t * Math.sqrt(ri * ri - t * t) + ri * ri * Math.asin(t / ri)), k = ns.reduce((p, q) => p + q) / (Math.PI * ri * ri - (l.length === 2 ? band : 2 * band - sw * sw));
    if (k < 0.5 || k > 1.7 || !b[Math.floor(y) * w + Math.floor(x)] || Math.hypot(l.reduce((q, c) => q + c.x0 + c.x1 + 1, 0) / 2 / l.length - x, l.reduce((q, c) => q + c.y0 + c.y1 + 1, 0) / 2 / l.length - y) > 0.25 * ri + 0.5) continue;
    if (ring(b, w, h, x, y, r, sw) >= 0.9 && ring(b, w, h, x, y, r + 1.7 * sw + 0.06 * r, 0) <= 0.42) out.push({ x, y, r });
  }
  // bỏ trùng
  return out.filter((c, i) => !out.some((d, j) => j < i && Math.hypot(c.x - d.x, c.y - d.y) < 0.3 * d.r && Math.abs(c.r - d.r) < 0.3 * d.r)).map(({ x, y, r }) => ({ x, y, r }));
}

/** Nếu mảng mực là một nét thẳng thì trả về hai đầu. */
function fitStroke(b, w, c, sw) {
  let sx = 0, sy = 0, n = 0; const P = [];
  for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (b[y * w + x]) { P.push(x, y); sx += x; sy += y; n++; }
  // vùng bao có thể dính mảng khác: chỉ nhận khi đa số điểm thuộc cùng một nét
  if (n > c.n * 1.6 || !n) return null;
  const mx = sx / n, my = sy / n; let a = 0, d = 0, e = 0;
  for (let i = 0; i < P.length; i += 2) { const dx = P[i] - mx, dy = P[i + 1] - my; a += dx * dx; d += dy * dy; e += dx * dy; }
  const th = 0.5 * Math.atan2(2 * e, a - d), ux = Math.cos(th), uy = Math.sin(th);
  let lo = Infinity, hi = -Infinity, off = 0;
  for (let i = 0; i < P.length; i += 2) { const dx = P[i] - mx, dy = P[i + 1] - my, t = dx * ux + dy * uy, q = -dx * uy + dy * ux; if (t < lo) lo = t; if (t > hi) hi = t; off += q * q; }
  const rms = Math.sqrt(off / n), len = hi - lo;
  if (rms > 0.62 * sw + 0.5 || len < 3.2 * sw || n < 0.45 * len * sw) return null;
  return [mx + ux * lo + 0.5, my + uy * lo + 0.5, mx + ux * hi + 0.5, my + uy * hi + 0.5];
}
