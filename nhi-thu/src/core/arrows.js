// Ký hiệu chỉ hướng ở đầu dây: mũi tên hở, tam giác rỗng, khung mũi tên có chữ bên trong.
// Các nét này không dẫn điện. Nếu để lẫn vào dây dẫn thì đầu dây sang tờ khác bị che mất, chữ trong khung bị hiểu là tên thiết bị.
import { hyp, Grid, boxOfPoints, distPointSeg } from './geom.js';

/** Đa giác khép kín hình chữ nhật có một hoặc hai đầu nhọn: khung ghi tên tín hiệu, số tờ. */
export function isFlag(P, u) {
  if (P.length < 5 || P.length > 7) return false;
  const b = boxOfPoints(P);
  return [0, 1].some(k => { // k = 0: nằm ngang, k = 1: thẳng đứng
    const lo = b[1 - k], hi = b[3 - k], th = hi - lo, len = b[2 + k] - b[k]; if (th < 1.1 * u || th > 7 * u || len < Math.max(1.8 * u, 0.8 * th) || len > 45 * u) return false;
    let top = 0, bot = 0, tip = 0, mid = 0;
    for (const q of P) { const c = q[1 - k], t = q[k], e = 0.12 * th; if (Math.abs(c - lo) < e) top++; else if (Math.abs(c - hi) < e) bot++; else if (Math.abs(c - (lo + hi) / 2) < e) { mid++; if (Math.min(t - b[k], b[2 + k] - t) < 0.05 * len) tip++; } else return false; }
    return top === 2 && bot === 2 && tip >= 1 && mid <= 2;
  });
}

/** Đa giác lồi. */
export function isConvex(P) {
  let s = 0;
  for (let i = 0; i < P.length; i++) { const [a, b, c] = [P[i], P[(i + 1) % P.length], P[(i + 2) % P.length]], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(z) < 1e-9) continue; if (s && Math.sign(z) !== s) return false; s = Math.sign(z); }
  return s !== 0;
}

/**
 * Mũi tên đặc mà trong file lại là nhiều nét: viền rời đè lên mảng tô, gạch dày, nét xòe ra từ đỉnh, một nét zíc zắc.
 * Trả về [{ pts: [đỉnh, hai góc đáy], ids }], ids là chỉ số các nét thuộc mũi tên, để coi cả cụm là một tam giác tô đặc.
 */
export function drawnArrows(paths, max) {
  const S = [], fills = new Grid(max), F = [], at = new Grid(max), body = new Grid(max), all = new Grid(max), used = new Set(), out = [], e = 0.012 * max;
  paths.forEach((p, i) => {
    if (p.dash || p.curve || p.pts.length < 2 || p.pts.length > 90) return; const b = boxOfPoints(p.pts), s = Math.max(b[2] - b[0], b[3] - b[1]); if (s > max) return; if (!p.fill || p.stroke) all.insert(i, ...b); if (s < 0.02 * max) return;
    if (p.fill) { fills.insert(F.length, ...b); F.push(b); if (!p.stroke) return; }
    const P = p.closed ? [...p.pts, p.pts[0]] : p.pts; for (let j = 1; j < P.length; j++) { const a = P[j - 1], c = P[j], L = hyp(a[0] - c[0], a[1] - c[1]); if (L < 0.02 * max) continue; const k = S.length; S.push({ i, a, b: c, L }); at.insert(2 * k, ...a, ...a); at.insert(2 * k + 1, ...c, ...c); body.insert(k, Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1])); }
  });
  const end = j => (j % 2 ? S[j >> 1].b : S[j >> 1].a);
  for (let j = 0; j < 2 * S.length; j++) {
    const V = end(j); if (used.has(S[j >> 1].i)) continue; const l = at.near(V[0], V[1], e).filter(k => { const q = end(k); return hyp(q[0] - V[0], q[1] - V[1]) <= e; }); if (l.length < 2 || l[0] < j && l.includes(j) && Math.min(...l) < j) continue;
    // hai cạnh bên: xòe rộng nhất và dài bằng nhau
    let A = null, B = null, wide = 0; for (let x = 0; x < l.length; x++) for (let y = 0; y < x; y++) { const P = end(l[x] ^ 1), Q = end(l[y] ^ 1), a = S[l[x] >> 1].L, b = S[l[y] >> 1].L; if (Math.abs(a - b) > 0.08 * Math.max(a, b)) continue; const g = Math.acos(Math.max(-1, Math.min(1, ((P[0] - V[0]) * (Q[0] - V[0]) + (P[1] - V[1]) * (Q[1] - V[1])) / (a * b)))); if (g > wide && g < 1.25) { wide = g; A = P; B = Q; } }
    if (wide < 0.2) continue;
    const T = [V, A, B], b = boxOfPoints(T), size = Math.max(b[2] - b[0], b[3] - b[1]), tol = 0.06 * size, own = body.query(b[0] - tol, b[1] - tol, b[2] + tol, b[3] + tol).filter(k => within(S[k].a, T, tol) && within(S[k].b, T, tol));
    const solid = fills.query(...b).some(k => F[k].every((v, n) => Math.abs(v - b[n]) <= 0.15 * size)); if (!solid && own.length < 7) continue; // viền rỗng thì để cho phần nhận đi ốt, mũi tên rỗng
    const ids = all.query(b[0] - tol, b[1] - tol, b[2] + tol, b[3] + tol).filter(i => !used.has(i) && paths[i].pts.every(q => within(q, T, tol))); if (!ids.length) continue;
    ids.forEach(i => used.add(i)); out.push({ pts: T, ids });
  }
  return out;
}
/** Điểm q nằm trong tam giác T, cho phép lệch ra ngoài e. */
function within(q, T, e) {
  let s = 0, inside = true; for (let i = 0; i < 3; i++) { const [a, b] = [T[i], T[(i + 1) % 3]], z = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]); if (s && z * s < 0) inside = false; if (z) s = Math.sign(z); }
  return inside || [0, 1, 2].some(i => distPointSeg(q[0], q[1], { x1: T[i][0], y1: T[i][1], x2: T[(i + 1) % 3][0], y2: T[(i + 1) % 3][1] }).d <= e);
}

/**
 * obl: nét xiên, hv: nét ngang, dọc. Trả về { arrows, flags, used }: used là các nét thuộc ký hiệu, cần bỏ khỏi dây dẫn.
 */
export function findArrows({ obl, hv, tris, u }) {
  const used = new Set(), arrows = [], flags = [];
  const S = [...obl.filter(s => s.L > 0.35 * u && s.L < 4.2 * u), ...hv], nO = S.length - hv.length, ends = new Grid(2 * u), lines = new Grid(5 * u);
  S.forEach((s, i) => { ends.insert(2 * i, s.x1, s.y1, s.x1, s.y1); ends.insert(2 * i + 1, s.x2, s.y2, s.x2, s.y2); lines.insertSeg(i, s, 0.1 * u); });
  const pt = j => (j % 2 ? [S[j >> 1].x2, S[j >> 1].y2] : [S[j >> 1].x1, S[j >> 1].y1]), at = (x, y, e = 0.11 * u) => ends.near(x, y, e).filter(j => { const q = pt(j); return hyp(q[0] - x, q[1] - y) <= e; });
  const touching = (x, y, no) => lines.near(x, y, 0.11 * u).filter(i => !no.includes(i) && !used.has(S[i]) && distPointSeg(x, y, S[i]).d <= 0.11 * u);
  const take = l => l.forEach(i => used.add(S[i]));

  // tam giác rỗng: chỉ một dây chạm vào là mũi tên, hai dây ở hai phía là đi ốt hoặc bộ đệm
  for (const t of tris) {
    if (t.fill || Math.max(t.box[2] - t.box[0], t.box[3] - t.box[1]) > 4.5 * u) continue;
    const own = []; S.forEach((s, i) => { if (s.tri === t.id) own.push(i); }); if (!own.length) continue;
    const hit = new Set(); for (const i of own) for (const j of lines.query(t.box[0] - 0.1 * u, t.box[1] - 0.1 * u, t.box[2] + 0.1 * u, t.box[3] + 0.1 * u)) { if (own.includes(j)) continue; const q = S[j]; if (distPointSeg(q.x1, q.y1, S[i]).d < 0.12 * u || distPointSeg(q.x2, q.y2, S[i]).d < 0.12 * u || t.pts.some(z => distPointSeg(z[0], z[1], q).d < 0.1 * u)) hit.add(j); }
    if (hit.size === 1) take(own);
  }
  // hai nét xiên đối xứng chụm đầu
  const pairs = [];
  for (let i = 0; i < nO; i++) for (const k of [0, 1]) {
    const V = pt(2 * i + k), A = pt(2 * i + 1 - k), o = at(...V).filter(j => j >> 1 !== i && j >> 1 < nO); if (o.length !== 1 || o[0] >> 1 < i) continue;
    const j = o[0], B = pt(j ^ 1), la = hyp(A[0] - V[0], A[1] - V[1]), lb = hyp(B[0] - V[0], B[1] - V[1]); if (Math.abs(la - lb) > 0.18 * Math.max(la, lb)) continue;
    const e = 0.16 * la, H = Math.abs(A[0] - B[0]) < e && Math.abs((A[1] + B[1]) / 2 - V[1]) < e, W = Math.abs(A[1] - B[1]) < e && Math.abs((A[0] + B[0]) / 2 - V[0]) < e; if (H === W) continue;
    const run = H ? Math.abs(V[0] - A[0]) : Math.abs(V[1] - A[1]), half = (H ? Math.abs(A[1] - B[1]) : Math.abs(A[0] - B[0])) / 2, g = Math.atan2(half, run); if (g < 0.2 || g > 1.1) continue;
    pairs.push({ i, j: j >> 1, V, A, B, o: H ? 'h' : 'v', dir: Math.sign(H ? V[0] - A[0] : V[1] - A[1]) });
  }
  // tam giác rỗng vẽ bằng ba nét rời (hoặc đáy chia làm hai nét): cũng chỉ là mũi tên khi có đúng một dây chạm vào
  for (const q of pairs) {
    if (used.has(S[q.i]) || used.has(S[q.j])) continue;
    const w = hyp(q.A[0] - q.B[0], q.A[1] - q.B[1]), m = [(q.A[0] + q.B[0]) / 2, (q.A[1] + q.B[1]) / 2], on = i => i >= nO && S[i].o !== q.o && S[i].L < 1.15 * w && [[S[i].x1, S[i].y1], [S[i].x2, S[i].y2]].every(z => distPointSeg(z[0], z[1], { x1: q.A[0], y1: q.A[1], x2: q.B[0], y2: q.B[1] }).d <= 0.11 * u);
    const base = lines.near(m[0], m[1], 0.6 * w).filter(on); if (!base.length || base.reduce((n, i) => n + S[i].L, 0) < 0.85 * w) continue;
    const own = [q.i, q.j, ...base], hit = new Set(); for (const i of own) for (const j of lines.near(m[0], m[1], 2.5 * w)) if (!own.includes(j) && !used.has(S[j]) && [[S[j].x1, S[j].y1], [S[j].x2, S[j].y2]].some(z => distPointSeg(z[0], z[1], S[i]).d < 0.12 * u)) hit.add(j);
    for (const z of [q.V, q.A, q.B, m]) for (const j of touching(...z, own)) hit.add(j);
    if (hit.size !== 1) continue; take(own); const P = [q.V, q.A, q.B]; arrows.push({ pts: P, fill: false, box: boxOfPoints(P) });
  }
  // khung mũi tên vẽ bằng các nét rời: hai cánh nối vào hai cạnh song song, khép lại ở phía sau
  for (const q of pairs) {
    if (used.has(S[q.i]) || used.has(S[q.j])) continue;
    const H = q.o === 'h', side = P => at(...P).filter(j => j >> 1 >= nO && S[j >> 1].o === q.o && !used.has(S[j >> 1])).map(j => ({ i: j >> 1, far: pt(j ^ 1) })).filter(z => (H ? q.A[0] - z.far[0] : q.A[1] - z.far[1]) * q.dir > 0.8 * u);
    for (const a of side(q.A)) for (const b of side(q.B)) {
      if (used.has(S[q.i]) || Math.abs(H ? a.far[0] - b.far[0] : a.far[1] - b.far[1]) > 0.25 * u) continue;
      const back = []; let P = [q.V, q.A, a.far, b.far, q.B];
      const other = pairs.find(z => z !== q && z.o === q.o && z.dir === -q.dir && hyp(z.A[0] - a.far[0], z.A[1] - a.far[1]) + hyp(z.B[0] - b.far[0], z.B[1] - b.far[1]) < 0.4 * u || z !== q && z.o === q.o && hyp(z.B[0] - a.far[0], z.B[1] - a.far[1]) + hyp(z.A[0] - b.far[0], z.A[1] - b.far[1]) < 0.4 * u);
      if (other) { back.push(other.i, other.j); P = [q.V, q.A, a.far, other.V, b.far, q.B]; }
      else { // cạnh sau là một nét, hoặc hai nét gặp nhau ở chỗ dây đi vào
        const c = at(...a.far).filter(j => j >> 1 >= nO && S[j >> 1].o !== q.o).map(j => ({ i: j >> 1, far: pt(j ^ 1) })), d = at(...b.far).filter(j => j >> 1 >= nO && S[j >> 1].o !== q.o).map(j => ({ i: j >> 1, far: pt(j ^ 1) }));
        for (const x of c) for (const y of d) if (!back.length && (x.i === y.i || hyp(x.far[0] - y.far[0], x.far[1] - y.far[1]) < 0.12 * u)) back.push(x.i, y.i);
      }
      if (!back.length || !isFlag(P, u)) continue;
      take([q.i, q.j, a.i, b.i, ...back]); flags.push({ box: boxOfPoints(P), pts: P });
    }
  }
  // mũi tên hở: hai cánh để trống, đỉnh nằm trên dây hoặc ngay trước đầu dây (mũi tên kép)
  const free = pairs.filter(q => !used.has(S[q.i]) && !used.has(S[q.j]) && !touching(...q.A, [q.i, q.j]).length && !touching(...q.B, [q.i, q.j]).length);
  for (const q of free) {
    const H = q.o === 'h', onWire = lines.near(...q.V, 2.4 * u).some(i => i >= nO && S[i].o === q.o && S[i].L > 0.8 * u && Math.abs(H ? S[i].y1 - q.V[1] : S[i].x1 - q.V[0]) < 0.12 * u && distPointSeg(...q.V, S[i]).d < (hyp(q.A[0] - q.V[0], q.A[1] - q.V[1]) + 0.3 * u));
    if (!onWire) continue;
    take([q.i, q.j]); const P = [q.A, q.V, q.B]; arrows.push({ pts: P, fill: false, open: true, box: boxOfPoints(P) });
  }
  return { arrows, flags, used };
}
