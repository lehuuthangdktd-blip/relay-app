// Chữ vẽ bằng nét. Nhiều phần mềm CAD (phông SHX của AutoCAD, tùy chọn xuất chữ thành nét) đưa chữ ra PDF thành các nét rời chứ không phải chữ,
// nên vòng của số 6 trông như cực đấu dây, đuôi số 6 trông như dây điện. Ở đây tìm các nét đó, đọc ra chữ rồi bỏ khỏi nét vẽ.
// Cùng một phông thì mỗi ký tự luôn có nét giống hệt nhau: ký tự đọc được vài lần là nhớ cho cả bộ bản vẽ, vừa nhanh vừa ít nhầm.
import { Grid, DSU, boxOfPoints, boxUnion, median, distSegSeg, fitCircle } from './geom.js';
import { drawnArrows } from './arrows.js';
import { readLine, LINE } from './reader.js';
import NET from './reader-net.js';

// hướng đọc: 0 trái sang phải, 1 dưới lên trên, 3 trên xuống dưới. Trong khung (u, v): u chạy theo chiều đọc, v hướng xuống chân chữ.
// sh là độ nghiêng của phông (chữ nghiêng 15 độ), nhờ nó chữ được dựng thẳng lại trước khi chia ký tự và đọc
const TURN = { 0: (x, y) => [x, y], 1: (x, y) => [-y, x], 3: (x, y) => [y, -x] }, BACK = { 0: (u, v) => [u, v], 1: (u, v) => [v, -u], 3: (u, v) => [-v, u] };
const frame = (k, sh) => (sh ? (x, y) => { const [u, v] = TURN[k](x, y); return [u + sh * v, v]; } : TURN[k]);
const boxAt = (c, k, sh) => { if (sh) { const f = frame(k, sh); return boxOfPoints(c.l.flatMap(a => a.p.pts.map(([x, y]) => f(x, y)))); } const b = c.b; return k === 0 ? b : k === 1 ? [-b[3], b[0], -b[1], b[2]] : [b[1], -b[2], b[3], -b[0]]; };
const segsOf = p => { const o = [], n = p.pts.length; for (let i = 1; i < n; i++) o.push({ x1: p.pts[i - 1][0], y1: p.pts[i - 1][1], x2: p.pts[i][0], y2: p.pts[i][1] }); if (p.closed && n > 2) o.push({ x1: p.pts[n - 1][0], y1: p.pts[n - 1][1], x2: p.pts[0][0], y2: p.pts[0][1] }); if (!o.length) o.push({ x1: p.pts[0][0], y1: p.pts[0][1], x2: p.pts[0][0], y2: p.pts[0][1] }); return o; };

/** Bảng nhớ hình dạng ký tự, dùng chung cho mọi trang của một bản vẽ. up: chữ dọc đọc từ dưới lên (dương) hay từ trên xuống (âm). */
export const newBook = () => ({ by: new Map(), list: [], up: 0, order: { n: 0, ok: 0 } });
export const BOOK = 2; // đổi khi cách đọc chữ nét thay đổi, để bảng nhớ đã lưu từ bản cũ được lập lại
/** Bảng nhớ ở dạng gọn để lưu lại trên máy, lần sau mở cùng bản vẽ thì không phải đọc lại. */
export const packBook = b => ({ v: BOOK, up: Math.round(b.up), g: b.list.filter(g => g.votes.size).map(g => [g.L.map(l => l.flatMap(p => p.map(v => Math.round(v * 500) / 500))), [...g.votes].map(([c, w]) => [c, Math.round(w * 100) / 100]), g.seen]) });
export function openBook(p) {
  const b = newBook(); if (p?.v !== BOOK) return b; b.up = p.up;
  for (const [L, votes, seen] of p.g) { const g = lookup(b, L.map(l => l.reduce((o, v, i) => (i % 2 ? o[o.length - 1].push(v) : o.push([v]), o), []))); g.votes = new Map(votes); g.seen = seen; }
  return b;
}

/** Các mảnh nhỏ: những nét chạm nhau gom làm một (mũi tên tô đặc không gom với nét chữ đứng sát nó). hook: có chạm vào dây dài, tức là một phần của ký hiệu chứ không phải chữ. */
function pieces(raw, big, own = []) {
  const P = [], long = [], mine = new Map(); own.forEach((l, k) => l.forEach(i => mine.set(i, k)));
  raw.paths.forEach((p, i) => { const b = boxOfPoints(p.pts), s = Math.max(b[2] - b[0], b[3] - b[1]); if (s > big || p.dash) { if (!p.fill || p.stroke) long.push(...segsOf(p)); } else P.push({ i, p, b, s, lw: p.stroke ? p.lw || 0 : 0, g: null, own: mine.get(i) }); });
  if (P.length < 12 || P.length > 60000) return [];
  const G = new Grid(big / 4), ds = new DSU(P.length), touch = (a, b) => { a.g ||= segsOf(a.p); b.g ||= segsOf(b.p); const e = 0.05 * Math.min(a.s, b.s) + 0.1 * Math.min(a.lw, b.lw) + 1e-3; return a.g.some(x => b.g.some(y => distSegSeg(x, y) <= e)); };
  P.forEach((a, i) => {
    const e = 0.06 * a.s + 0.1 * a.lw + 1e-3;
    for (const j of G.query(a.b[0] - e, a.b[1] - e, a.b[2] + e, a.b[3] + e)) {
      const b = P[j]; if (a.own !== b.own || ds.find(i) === ds.find(j) || !a.p.fill !== !b.p.fill || b.b[0] > a.b[2] + e || b.b[2] < a.b[0] - e || b.b[1] > a.b[3] + e || b.b[3] < a.b[1] - e) continue;
      const hole = a.own !== undefined || a.p.fill && b.p.fill && (b.b[0] <= a.b[0] && b.b[1] <= a.b[1] && b.b[2] >= a.b[2] && b.b[3] >= a.b[3] || a.b[0] <= b.b[0] && a.b[1] <= b.b[1] && a.b[2] >= b.b[2] && a.b[3] >= b.b[3]); // lòng của chữ O, 8 trong phông tô đặc
      if (hole || touch(a, b)) ds.union(i, j);
    }
    G.insert(i, ...a.b);
  });
  const by = new Map(); P.forEach((a, i) => { const r = ds.find(i); if (!by.has(r)) by.set(r, []); by.get(r).push(a); });
  const L = new Grid(big); long.forEach((s, i) => L.insertSeg(i, s, 0.1));
  const out = []; for (const l of by.values()) {
    const b = l.map(a => a.b).reduce(boxUnion), s = Math.max(b[2] - b[0], b[3] - b[1]); if (s > big) continue;
    const c = { id: out.length, l, b, s, fill: !!l[0].p.fill, lw: median(l.map(a => a.lw)), first: Math.min(...l.map(a => a.i)), last: Math.max(...l.map(a => a.i)) };
    const e = 0.04 * s + 0.25 * c.lw; c.hook = l[0].own === undefined && L.query(b[0] - e, b[1] - e, b[2] + e, b[3] + e).some(i => l.some(a => (a.g ||= segsOf(a.p)).some(x => distSegSeg(x, long[i]) <= e)));
    c.straight = l.length === 1 && !c.fill && (a => { const q = l[0].p.pts, n = q.length - 1, d = Math.hypot(q[n][0] - q[0][0], q[n][1] - q[0][1]); return !l[0].p.closed && d >= 0.9 * s && q.every(z => Math.abs((q[n][0] - q[0][0]) * (z[1] - q[0][1]) - (q[n][1] - q[0][1]) * (z[0] - q[0][0])) <= 0.03 * d * d); })();
    out.push(c);
  }
  for (const c of out) if (c.straight) for (const s of (c.l[0].g ||= segsOf(c.l[0].p))) { long.push(s); L.insertSeg(long.length - 1, s, 0.1); }
  /** Có dây chạy cắt ngang khoảng hở u0..u1 của một dòng chữ có đầu v0, chân v1 hay không. */
  out.wall = (k, u0, u1, v0, v1) => {
    const [xa, ya] = BACK[k](u0, v0), [xb, yb] = BACK[k](u1, v1), h = v1 - v0;
    return L.query(Math.min(xa, xb), Math.min(ya, yb), Math.max(xa, xb), Math.max(ya, yb)).some(i => { const s = long[i], [a, b] = TURN[k](s.x1, s.y1), [c, d] = TURN[k](s.x2, s.y2); return Math.min(a, c) > u0 && Math.max(a, c) < u1 && Math.min(b, d) < v0 + 0.1 * h && Math.max(b, d) > v1 - 0.1 * h && Math.abs(b - d) > 1.5 * h; });
  };
  return out;
}

/** Độ nghiêng chung của chữ theo chiều đọc k: 0 khi các nét đứng của chữ đứng thẳng. */
function slantOf(C, k) {
  const n = new Float64Array(45); let up = 0;
  for (const c of C) if (!c.hook && !c.fill) for (const a of c.l) for (const s of (a.g ||= segsOf(a.p))) {
    const [u1, v1] = TURN[k](s.x1, s.y1), [u2, v2] = TURN[k](s.x2, s.y2), dv = Math.abs(v2 - v1); if (dv < 0.3 * c.s) continue;
    const r = -(u2 - u1) / (v2 - v1); if (Math.abs(r) < 0.03) up += dv; else if (r > 0.1 && r < 0.44) n[Math.round(r * 100)] += dv;
  }
  let m = 0, at = 0; for (let i = 11; i < 44; i++) { const w = n[i - 1] + n[i] + n[i + 1]; if (w > m) { m = w; at = (n[i - 1] * (i - 1) + n[i] * i + n[i + 1] * (i + 1)) / w; } }
  return m > 0.35 * up && m > 8 * median(C.map(c => c.s)) ? at / 100 : 0;
}
// chữ hẹp (1, I, dấu chấm) có lề rộng hơn thường lệ: trừ phần đó đi thì khoảng hở giữa hai chữ liền nhau gần như bằng nhau
const slim = (b, h) => Math.max(0, 0.5 * h - (b[2] - b[0])) / 2, room = (a, b, h) => (b[0] - a[2] - slim(a, h) - slim(b, h)) / h;

/** Các chữ kề nhau cùng chân tạo thành một dòng. Bắt đầu từ hai chữ chắc chắn rồi lan ra hai đầu, nhận cả = _ - . / : nằm giữa. */
function findLines(C) {
  const H0 = median(C.filter(c => !c.straight && !c.hook).map(c => c.s)) || 1, cand = [], next = (a, b) => C[b].first === C[a].last + 1;
  for (const [k, sh] of [[0, 0], [1, 0], [0, slantOf(C, 0)], [1, slantOf(C, 1)]].filter((q, i) => i < 2 || q[1])) {
    const B = C.map(c => boxAt(c, k, sh)), G = new Grid(3 * H0); B.forEach((b, i) => { if (!C[i].hook) G.insert(i, ...b); });
    const used = new Set(), solid = C.map(c => c.fill && c.l.length === 1 && new Set(c.l[0].p.pts.map(q => q.map(v => v.toFixed(2)).join())).size < 4); // tam giác tô đặc là đầu mũi tên
    const tall = i => { const b = B[i]; return !C[i].hook && !solid[i] && b[3] - b[1] > 0 && b[2] - b[0] <= 1.45 * (b[3] - b[1]); };
    const seeds = []; C.forEach((_, i) => {
      if (!tall(i)) return; const a = B[i], h = a[3] - a[1];
      for (const j of G.query(a[2] - 0.1 * h, a[1], a[2] + 1.1 * h, a[3])) {
        if (j === i || !tall(j) || C[i].straight && C[j].straight) continue; const c = B[j], H = Math.max(h, c[3] - c[1]), r = room(a, c, H); if (c[0] < a[2] - 0.05 * H || r > 0.66) continue;
        const top = Math.abs(a[1] - c[1]) / H, base = Math.abs(a[3] - c[3]) / H; if (top <= 0.07 && base <= 0.07) seeds.push({ i, j, r }); else if ((top <= 0.07 && base <= 0.36 || base <= 0.07 && top <= 0.45) && next(i, j)) seeds.push({ i, j, r: r + 1 }); // chữ hoa đứng cạnh chữ thường, hoặc chữ có đuôi như Q
      }
    });
    seeds.sort((x, y) => x.r - y.r);
    for (const s of seeds) {
      if (used.has(s.i) || used.has(s.j)) continue;
      const a = B[s.i], b = B[s.j], ids = new Set([s.i, s.j]), l = { k, sh, top: Math.min(a[1], b[1]), base: Math.min(a[3], b[3]) }; l.h = l.base - l.top; let L = a, R = b, lo = Math.min(C[s.i].first, C[s.j].first), hi = Math.max(C[s.i].last, C[s.j].last), full = s.r < 1 ? 2 : 1;
      for (let grown = true; grown;) {
        grown = false; const { h } = l;
        for (const right of [true, false]) {
          const list = G.query(right ? L[0] : L[0] - 1.5 * h, l.top - 0.42 * h, right ? R[2] + 1.5 * h : R[2], l.base + 0.48 * h).filter(i => !ids.has(i) && !used.has(i) && !solid[i] && (right ? B[i][2] > L[0] : B[i][0] < R[2]) && !(C[i].fill && !C[s.i].fill && C[i].s > 0.35 * h)).map(i => ({ i, d: right ? B[i][0] - R[2] : L[0] - B[i][2] })).sort((x, y) => x.d - y.d);
          for (const { i, d } of list) {
            const c = B[i], t = c[3] - c[1], order = right ? C[i].first === hi + 1 : C[i].last === lo - 1; if (d > 1.5 * h || c[2] - c[0] > 1.7 * Math.max(h, t)) continue;
            const high = !l.high && Math.abs(c[3] - l.base) <= 0.07 * t && t > 1.08 * h && t <= 1.9 * h && (full < 3 || order), H = high ? t : h, r = right ? room(R, c, H) : room(c, L, H);
            if (!high && (c[1] < l.top - 0.42 * h || c[3] > l.base + 0.48 * h)) continue;
            if (c[3] < l.top - 0.04 * h && t <= 0.28 * h && (c[2] - c[0] > 0.3 * h ? t <= 0.12 * h : c[2] - c[0] <= 0.28 * h && ![...ids].some(j => B[j][2] - B[j][0] < 0.25 * h && Math.abs(B[j][0] + B[j][2] - c[0] - c[2]) < 0.24 * h))) continue; // vạch hoặc chấm nằm hẳn trên đầu dòng là gạch dưới, dấu chấm của dòng bên trên, trừ chấm của chữ i
            if (!C[i].straight && c[2] - c[0] >= 0.7 * h && t <= 0.42 * h && Math.abs(c[1] + c[3] - l.top - l.base) > 0.3 * h) continue; // số 1 nằm nghiêng sát đầu hoặc sát chân dòng: là số chân viết theo chiều khác
            if (r > 0.66 && !(order && r <= 1.25 && (t > 0.35 * h ? c[1] >= l.top - 0.1 * h || high : r <= 1.05))) continue; // cách một khoảng trắng: phải là nét được vẽ liền ngay trước hoặc sau trong file
            if (r > 0.66 && C.wall(k, right ? R[2] : c[2], right ? c[0] : L[0], l.top, l.base)) continue; // có dây chạy giữa: số chân bên trái và bên phải dây là hai nhãn
            ids.add(i); if (high) { l.top = c[1]; l.h = t; l.high = true; full = 1; } else if (Math.abs(c[1] - l.top) <= 0.07 * h && Math.abs(c[3] - l.base) <= 0.07 * h) full++;
            if (c[0] < L[0]) L = c; if (c[2] > R[2]) R = c; lo = Math.min(lo, C[i].first); hi = Math.max(hi, C[i].last); grown = true; break;
          }
          if (grown) break;
        }
      }
      const g = [...ids]; l.ids = g; l.n = g.filter(i => Math.abs(B[i][3] - l.base) <= 0.07 * l.h && B[i][3] - B[i][1] > 0.4 * l.h).length; const row = g.sort((i, j) => B[i][0] - B[j][0]).reduce((n, i, x) => n + (x && (next(g[x - 1], i) || next(i, g[x - 1])) ? 1 : 0), 0); // các ký tự của một nhãn được vẽ liền nhau trong file, còn hàng ký tự tình cờ thẳng nhau của các nhãn dọc đứng cạnh nhau thì không
      l.s = l.n + 0.6 * row - 0.25 * Math.max(0, s.r) + (sh ? 0.1 + 0.5 * l.n * (upright(g, C, k, sh) - upright(g, C, k, 0)) : 0); if (g.length > 7 && l.n < 0.3 * g.length) continue; cand.push(l); g.forEach(i => used.add(i)); // hầu hết mảnh không đứng cùng chân: là ký hiệu, không phải dòng chữ
    }
  }
  // một mảnh có thể rơi vào cả dòng ngang lẫn dòng dọc: dòng có nhiều chữ đều nhau hơn được giữ
  const taken = new Set(), out = []; for (const l of cand.sort((a, b) => b.s - a.s)) { const free = l.ids.filter(i => !taken.has(i)); if (free.length < l.ids.length && free.length < Math.max(2, 0.75 * l.ids.length)) continue; free.forEach(i => taken.add(i)); out.push({ ...l, ids: free }); }
  return { lines: out, taken };
}
/** Tỷ lệ nét đứng thẳng của một dòng khi dựng lại theo độ nghiêng sh. */
function upright(ids, C, k, sh) { const f = frame(k, sh); let a = 0, n = 0; for (const i of ids) for (const q of C[i].l) for (const s of (q.g ||= segsOf(q.p))) { const [u1, v1] = f(s.x1, s.y1), [u2, v2] = f(s.x2, s.y2), dv = Math.abs(v2 - v1); n += dv; if (Math.abs(u2 - u1) < 0.05 * dv) a += dv; } return n ? a / n : 0; }

/** Chia dòng thành từng ký tự (các mảnh chồng nhau theo chiều đọc là một ký tự) và lấy hình dạng của nó theo chiều cao chữ. */
function cellsOf(l, C, book) {
  const f = frame(l.k, l.sh), parts = l.ids.map(i => ({ i, b: boxAt(C[i], l.k, l.sh) })).sort((a, b) => a.b[0] - b.b[0]), out = [];
  for (const q of parts) {
    const p = out[out.length - 1]; if (p) { const e = 0.03 * l.h, ov = Math.min(p.b[2], q.b[2]) - Math.max(p.b[0], q.b[0]) + 2 * e, w = Math.min(p.b[2] - p.b[0], q.b[2] - q.b[0]) + 2 * e; if (ov > 0.45 * w || ov >= 0.04 * l.h && w <= 0.36 * l.h && q.b[1] < p.b[1] - 0.2 * l.h) { p.ids.push(q.i); p.b = boxUnion(p.b, q.b); continue; } }
    out.push({ ids: [q.i], b: q.b });
  }
  for (const c of out) {
    const L = c.ids.flatMap(i => C[i].l).sort((a, b) => a.i - b.i).map(a => { const pts = a.p.pts.map(([x, y]) => { const [u, v] = f(x, y); return [(u - c.b[0]) / l.h, (l.base - v) / l.h]; }); return a.p.closed ? [...pts, pts[0]] : pts; });
    c.sign = signOf(c, C, l); c.look = lookup(book, L); c.at = Math.min(...c.ids.map(i => C[i].first));
  }
  return out;
}
/** Dấu chỉ gồm chấm và vạch thẳng thì nhận theo hình, không cần đọc: . : - _ = + / */
function signOf(c, C, l) {
  const h = l.h, f = frame(l.k, l.sh), P = c.ids.map(i => { const b = boxAt(C[i], l.k, l.sh); return { w: (b[2] - b[0]) / h, t: (b[3] - b[1]) / h, y: (l.base - (b[1] + b[3]) / 2) / h, low: (l.base - b[3]) / h, c: C[i] }; }), one = P.length === 1 ? P[0] : null;
  const dot = q => q.w <= 0.28 && q.t <= 0.28, bar = q => q.w >= 0.3 && q.t <= 0.12;
  if (one && one.w <= 0.28 && one.t > 0.17 && one.t < 0.45 && one.low < -0.06 && one.y < 0.15) return ',';
  if (one && dot(one)) return one.y < 0.3 ? '.' : '';
  if (one && bar(one)) return one.y > 0.22 && one.y < 0.8 ? '-' : one.y <= 0.15 ? '_' : '';
  if (P.length > 1) { const y = P.map(q => q.y).sort((a, b) => a - b), n = 1 + y.slice(1).filter((v, i) => v - y[i] > 0.1).length, d = y[y.length - 1] - y[0]; if (P.every(dot) && n === 2 && d > 0.25) return ':'; if (P.every(bar)) return n === 2 && d < 0.6 ? '=' : n > 1 ? '' : y[0] > 0.2 ? '-' : '_'; } // phông nét đôi vẽ mỗi vạch bằng vài đường sát nhau
  if (one && one.c.l.length === 2 && !one.c.fill && Math.abs(one.w - one.t) < 0.25 * one.t) { const q = one.c.l.map(a => boxOfPoints(a.p.pts.map(([x, y]) => f(x, y)))), H = q.find(b => b[3] - b[1] < 0.08 * h), V = q.find(b => b[2] - b[0] < 0.08 * h); if (H && V && Math.abs((H[1] + H[3]) / 2 - (V[1] + V[3]) / 2) < 0.12 * h && Math.abs((H[0] + H[2]) / 2 - (V[0] + V[2]) / 2) < 0.12 * h) return '+'; }
  if (one && one.c.straight && one.t > 0.75 && one.w > 0.2) { const q = one.c.l[0].p.pts, [a, b] = [f(...q[0]), f(...q[q.length - 1])]; return (a[0] - b[0]) * (a[1] - b[1]) < 0 ? '/' : ''; }
  return '';
}
/** Khung chữ nhật trơn là ký hiệu (cuộn dây, ô hàng kẹp), không phải chữ. */
const isFrame = L => { const P = L.flat(), w = Math.max(...P.map(p => p[0])), h = Math.max(...P.map(p => p[1])), at = (v, a) => Math.abs(v - a) < 0.03, c = (x, y) => P.some(p => at(p[0], x) && at(p[1], y)); return w > 0.2 && P.length <= 8 && P.every(p => (at(p[0], 0) || at(p[0], w)) && (at(p[1], 0) || at(p[1], h))) && c(0, 0) && c(w, 0) && c(0, h) && c(w, h) && L.reduce((n, l) => n + l.slice(1).filter((p, i) => !at(p[0], l[i][0]) && !at(p[1], l[i][1])).length, 0) === 0; };
/** Tìm ký tự có cùng các nét trong bảng nhớ, chưa có thì thêm vào. */
function lookup(book, L) {
  const key = L.map(l => l.length).join(','), list = book.by.get(key) || book.by.set(key, []).get(key), e = 0.06;
  for (const g of list) if (g.L.every((l, i) => l.every((p, j) => Math.abs(p[0] - L[i][j][0]) <= e && Math.abs(p[1] - L[i][j][1]) <= e))) return g;
  const g = { L, votes: new Map(), seen: 0, bar: L.flat().every(p => p[0] < 0.1), frame: isFrame(L) }; list.push(g); book.list.push(g); return g;
}
/** Ký tự được chọn nhiều nhất: s, tỷ lệ phiếu, tổng phiếu, và các ký tự hình gần như nhau cũng có phiếu (0 với O, 1 với I với l) để chọn theo chữ đứng cạnh. */
const TWIN = [['0O', 0.1], ['1Il', 0.1], ['8B', 0.3], ['5S', 0.3], ['2Z', 0.3]];
function best(g) {
  let s = '', m = 0, w = 0; for (const [c, v] of g.votes) { w += v; if (v > m) { m = v; s = c; } } if (!w) return { s, share: 0, w, alt: '' };
  const t = TWIN.find(t => t[0].includes(s)), l = t ? [...t[0]].filter(c => g.votes.get(c) > 0) : [], sum = l.reduce((n, c) => n + g.votes.get(c), 0), bar = t && t[0][0] === '1' && g.bar;
  return { s, share: t ? sum / w : m / w, w, alt: bar ? t[0] : l.length > 1 && sum - m > t[1] * sum ? l.join('') : '' };
}
const known = g => { if (g.seen >= 7) return true; const b = best(g); return b.w >= 2.2 && b.share >= 0.85; }; // đã đọc bảy lần thì đọc thêm cũng không rõ hơn
/** Chọn giữa các ký tự hình gần như nhau: cạnh chữ số thì là số, giữa hai chữ hoa thì là chữ, cạnh chữ thường thì là l. */
function twin(b, L, R, L2) {
  const D = /\d/, U = /[A-ZĐ]/, W = /[a-zà-ỹ]/, letter = [...b.alt].filter(c => !D.test(c)), num = [...b.alt].find(c => D.test(c)); if (!num || !letter.length) return b.s;
  if (W.test(L) || W.test(R)) return letter.includes('l') && (L || !W.test(R)) ? 'l' : letter[0];
  if (D.test(L) || D.test(R) || U.test(L) && !U.test(R) && !U.test(L2) || /[.:/_]/.test(L) && !U.test(R)) return num;
  return U.test(L) && (U.test(R) || U.test(L2)) ? letter[0] : L || R ? (b.s === 'l' ? 'I' : b.s) : num;
}

/** Vẽ một dòng thành ảnh xám đúng cỡ bộ đọc nhãn cần. */
function draw(l, C, k = l.k) {
  const f = frame(k, l.sh), B = l.ids.map(i => boxAt(C[i], k, l.sh)).reduce(boxUnion), th = Math.min(0.13, Math.max(0.075, median(l.ids.map(i => C[i].lw)) / l.h)) * l.h, u0 = B[0] - th / 2, v0 = B[1] - th / 2, cap = B[3] - B[1] + th, z = (LINE.h - 2 * LINE.pad) / cap, W = Math.max(12, Math.round((B[2] - B[0] + th) * z) + 2 * LINE.side), H = LINE.h, a = new Float32Array(W * H), r = th * z / 2;
  const at = (x, y) => { const [u, v] = f(x, y); return [(u - u0) * z + LINE.side, (v - v0) * z + LINE.pad]; };
  for (const i of l.ids) for (const s of C[i].l) {
    if (s.p.fill) { // phông tô đặc: điểm nằm trong số lẻ đường viền là mực
      const q = s.p.pts.map(([x, y]) => at(x, y)), xs = q.map(p => p[0]), ys = q.map(p => p[1]);
      for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(H - 1, Math.max(...ys)); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(W - 1, Math.max(...xs)); x++) { let c = 0; for (let j = 0; j < 9; j++) { const X = x + (j % 3 + 0.5) / 3, Y = y + (Math.floor(j / 3) + 0.5) / 3; let on = false; for (let m = 0, n = q.length - 1; m < q.length; n = m++) if (q[m][1] > Y !== q[n][1] > Y && X < (q[n][0] - q[m][0]) * (Y - q[m][1]) / (q[n][1] - q[m][1]) + q[m][0]) on = !on; if (on) c++; } if (c) a[y * W + x] = Math.abs(a[y * W + x] - c / 9); }
      continue;
    }
    for (const g of (s.g ||= segsOf(s.p))) {
      const [x1, y1] = at(g.x1, g.y1), [x2, y2] = at(g.x2, g.y2), dx = x2 - x1, dy = y2 - y1, D = dx * dx + dy * dy, m = r + 1;
      for (let y = Math.max(0, Math.floor(Math.min(y1, y2) - m)); y <= Math.min(H - 1, Math.max(y1, y2) + m); y++) for (let x = Math.max(0, Math.floor(Math.min(x1, x2) - m)); x <= Math.min(W - 1, Math.max(x1, x2) + m); x++) { const t = D ? Math.max(0, Math.min(1, ((x + 0.5 - x1) * dx + (y + 0.5 - y1) * dy) / D)) : 0, d = Math.hypot(x + 0.5 - x1 - t * dx, y + 0.5 - y1 - t * dy), c = Math.min(1, r + 0.5 - d); if (c > a[y * W + x]) a[y * W + x] = c; }
    }
  }
  const o = new Uint8Array(W * H); for (let i = 0; i < o.length; i++) o[i] = 255 - Math.round(255 * Math.min(1, a[i])); return { data: o, w: W, h: H, u: x => (x - LINE.side) / z + u0 };
}

/** Ghép các ký tự bộ đọc trả về vào từng ô chữ theo vị trí, giữ đúng thứ tự; ký tự đọc thừa hoặc thiếu không làm lệch các ô khác. Bộ đọc báo vị trí trễ hơn tâm chữ một phần ba chiều cao. */
function align(r, im, cells, h) {
  const S = [...r.s].map((s, i) => ({ s, u: im.u(r.at[i].x) - 0.33 * h, q: r.at[i].q })).filter(z => z.s !== ' '), n = S.length, m = cells.length, D = [new Float64Array(m + 1).map((_, j) => 0.6 * j)], W = []; const out = cells.map(() => null);
  const cost = (z, c) => { const d = Math.max(0, c.b[0] - z.u, z.u - c.b[2]) / h; return Math.min(1.5, 2 * d + 0.4 * Math.abs((c.b[0] + c.b[2]) / 2 - z.u) / h) + (c.sign ? (c.sign === z.s ? 0 : 0.35) : '=_/:.+-'.includes(z.s) ? 0.35 : 0); };
  for (let i = 1; i <= n; i++) { D.push(new Float64Array(m + 1)); W.push(new Uint8Array(m + 1)); D[i][0] = 0.6 * i; for (let j = 1; j <= m; j++) { const a = D[i - 1][j - 1] + cost(S[i - 1], cells[j - 1]), b = D[i - 1][j] + 0.6, c = D[i][j - 1] + 0.6; D[i][j] = Math.min(a, b, c); W[i - 1][j] = a <= b && a <= c ? 0 : b <= c ? 1 : 2; } }
  for (let i = n, j = m; i > 0 && j > 0;) { const w = W[i - 1][j]; if (w === 0) { out[--j] = S[--i]; } else if (w === 1) i--; else j--; }
  return out;
}

/**
 * Bước 1: tìm các dòng chữ vẽ bằng nét trên một trang thô { w, h, paths, texts }. Rất nhanh, chưa đọc chữ.
 * Trả về null khi trang không có gì; drop: các nét nằm dưới một chữ đã có sẵn trong file (ghi chú SHX, lớp chữ ẩn).
 */
export function findStrokes(raw, book) {
  const drop = new Set(), big = 0.045 * Math.min(raw.w, raw.h), dup = covered(raw, big, drop), none = drop.size ? { C: [], lines: [], single: [], drop } : null;
  for (const a of drawnArrows(raw.paths, big)) for (const i of a.ids) dup.add(i); // đáy mũi tên thường chạm vào chữ số cuối của địa chỉ
  const base = dup.size ? { ...raw, paths: raw.paths.map((p, i) => (dup.has(i) ? { pts: [[-1e6, -1e6]], stroke: true } : p)) } : raw; let C = pieces(base, big); if (C.length < 8) return none;
  let F = findLines(C); if (F.lines.length < 3 || F.lines.reduce((s, l) => s + l.n, 0) < 10) return none;
  let rest = leftover(base.paths, C, F), own = spot(rest, book); if (own.length) { C = pieces(base, big, own); F = findLines(C); rest = leftover(base.paths, C, F, own); }
  const { lines, taken } = F; for (const l of lines) { l.cells = cellsOf(l, C, book); l.idx = l.ids.flatMap(i => C[i].l.map(a => a.i)); if (l.k === 1) l.other = turned(l, C, book); }
  return { C, lines, single: singles(C, taken, lines, book), drop, rest };
}
/** Dòng dọc đọc từ trên xuống. */
const turned = (l, C, book) => { const o = { ...l, k: 3, top: -l.base, base: -l.top }; o.cells = cellsOf(o, C, book); return o; };

const familiar = (g, votes = 1.5) => { const b = best(g); return b.w >= votes && b.share >= 0.8 && !g.frame; }, segments = L => L.reduce((n, l) => n + l.length - 1, 0);
/** Các nét cỡ chữ chưa thuộc dòng nào, kèm cỡ chữ và vị trí các dòng đã tìm được trên trang. */
function leftover(paths, C, { lines, taken }, own = []) {
  const used = new Set(own.flat()); for (const i of taken) for (const a of C[i].l) used.add(a.i);
  const styles = []; for (const l of lines) if (l.n > 1) for (const k of l.k ? [1, 3] : [0]) { const z = styles.find(z => z.k === k && z.sh === l.sh && Math.abs(z.h - l.h) < 0.03 * l.h); if (z) z.n++; else styles.push({ k, sh: l.sh, h: l.h, n: 1 }); }
  const S = styles.filter(z => z.n > 1).sort((a, b) => b.n - a.n).slice(0, 12), hi = 1.5 * Math.max(0, ...S.map(z => z.h)), P = new Map();
  if (S.length) paths.forEach((p, i) => { if (used.has(i) || p.dash) return; const b = boxOfPoints(p.pts), z = Math.max(b[2] - b[0], b[3] - b[1]); if (z > 0 && z < hi) P.set(i, p.closed && p.pts.length > 2 ? [...p.pts, p.pts[0]] : p.pts); });
  return { P, S, edge: lines.map(l => { const b = l.ids.map(i => boxAt(C[i], l.k, l.sh)).reduce(boxUnion); return { k: l.k, h: l.h, top: l.top, base: l.base, a: b[0], b: b[2] }; }) };
}
/** Chữ dính vào nét khác (chữ đầu của nhãn chạm dây, số chân chạm tiếp điểm) nên bị coi là ký hiệu: tìm đúng hình các ký tự đã quen trong những nét còn lại.
    Trả về các nhóm chỉ số nét, mỗi nhóm là một ký tự. Hình đơn giản như T, L, 7 và hình mới gặp một lần chỉ nhận khi đứng nối tiếp một dòng chữ. */
function spot({ P, S, edge }, book) {
  const round = g => g.L.every(l => l.length > 6 && (q => q && q.err < 0.04)(fitCircle(l))); // một vòng tròn là cực đấu dây, hai vòng chồng nhau có thể là số 8
  const by = new Map(), out = []; for (const g of book.list) if (familiar(g, 0.7) && !(g.L.length < 2 && round(g))) { const n = g.L[0].length; if (!by.has(n)) by.set(n, []); by.get(n).push(g); }
  if (!by.size || !S.length) return out; for (const l of by.values()) l.sort((a, b) => segments(b.L) - segments(a.L));
  const done = new Set(), e = 0.05;
  for (const [i, p] of P) {
    if (done.has(i)) continue; let hit = null;
    for (const { k, sh, h } of S) {
      const list = by.get(p.length); if (!list) break; const f = frame(k, sh), q = p.map(([x, y]) => f(x, y)), [u, v] = q[0];
      for (const g of list) {
        const L = g.L, x0 = u - L[0][0][0] * h, y0 = v + L[0][0][1] * h, fit = (r, l) => r.length === l.length && r.every((z, j) => Math.abs((z[0] - x0) / h - l[j][0]) <= e && Math.abs((y0 - z[1]) / h - l[j][1]) <= e);
        if (!fit(q, L[0]) || !L.every((l, j) => !j || P.has(i + j) && !done.has(i + j) && fit(P.get(i + j).map(([x, y]) => f(x, y)), l))) continue;
        const w = Math.max(...L.flat().map(z => z[0])) * h, one = k === 3 ? [-x0 - w, -x0, -y0] : [x0, x0 + w, y0], n = segments(L);
        if (n < 4 || !familiar(g) || round(g)) { // phải cùng chân, cùng cỡ và sát bên một dòng chữ
          const lo = one[2] - (k === 3 ? 0 : h); if (!edge.some(z => !z.k === !k && Math.abs(z.h - h) < 0.05 * h && Math.abs(z.top - lo) < 0.08 * h && Math.max(z.a - one[1], one[0] - z.b) < 0.6 * h && Math.max(z.a - one[1], one[0] - z.b) > -0.05 * h)) continue;
        }
        hit = L.map((_, j) => i + j); break;
      }
      if (hit) break;
    }
    if (hit) { out.push(hit); for (const j of hit) done.add(j); }
  }
  return out;
}

/** Bước 2: đọc các dòng còn ký tự chưa quen, ghi phiếu vào bảng nhớ. Dòng dài đọc trước vì có nhiều ngữ cảnh. Xong thì bỏ hình các nét, chỉ giữ phần cần để viết ra chữ.
    again: trang này đã đọc một lần, chỉ đọc thêm hình chưa gặp để không tính phiếu hai lần. */
export function learnStrokes(H, book, again) {
  const old = again && new Set(book.list.filter(g => g.seen)), skip = c => c.sign || known(c.look) || old && old.has(c.look);
  const { C, lines } = H, long = (a, b) => b.cells.length - a.cells.length, learn = l => {
    if (l.cells.every(skip)) return; const im = draw(l, C);
    align(readLine(im, NET), im, l.cells, l.h).forEach((z, i) => { const c = l.cells[i]; if (c.sign || old && old.has(c.look)) return; c.look.seen++; if (z && z.s !== '□') c.look.votes.set(z.s, (c.look.votes.get(z.s) || 0) + z.q); });
  };
  for (const l of lines.filter(l => !l.k).sort(long)) learn(l); // dòng ngang trước, vì chắc chắn đúng chiều
  // dòng dọc: một bản vẽ có thể có cả chữ đọc từ dưới lên lẫn từ trên xuống. Theo các ký tự đã quen, chưa quen thì theo thứ tự vẽ (chữ đầu của nhãn luôn được vẽ trước),
  // không rõ nữa thì đọc thử cả hai chiều, cuối cùng mới theo số đông. Thứ tự vẽ chỉ dùng khi khớp với kết quả đọc thử trên các dòng dài
  const both = l => { const d = readLine(draw(l, C), NET).c - readLine(draw(l, C, 3), NET).c; return Math.abs(d) < 30 ? 0 : d; };
  for (const l of lines.filter(l => l.k).sort(long)) {
    let d = seen(l) - seen(l.other); const o = l.cells.slice(1).reduce((a, c, i) => (a === null || a && a !== Math.sign(c.at - l.cells[i].at) ? null : Math.sign(c.at - l.cells[i].at)), 0);
    if (!d) { const t = !o || l.n > 3 && book.order.n < 12 ? both(l) : 0; if (o && t) { book.order.n++; book.order.ok += o * t > 0 ? 1 : 0; } d = o && book.order.ok >= 0.5 * book.order.n ? o : t; }
    if (d) book.up = Math.max(-300, Math.min(300, book.up + 20 * Math.sign(d) * Math.min(5, l.n))); if (d < 0 || !d && book.up < -40) turn(l); learn(l);
  }
  for (const l of H.single) if (l.k === 1) { l.other = turned(l, C, book); const d = seen(l) - seen(l.other); if (d < 0 || !d && book.up < -40) turn(l); }
  // chữ số đứng một mình (số chân 3, 4 của áp tô mát, số cột) mà hình chưa gặp ở dòng nào thì đọc thẳng, mỗi hình chỉ đọc một lần
  for (const l of H.single) {
    const g = l.cells[0].look; if (l.cells[0].sign || l.pts <= 3 || g.frame || best(g).w >= 1.5 || !apart(l, C)) continue;
    if (g.solo === undefined) { const r = readLine(draw(l, C), NET); g.solo = r.c >= 95 && /^\d$/.test(r.s) ? r.s : ''; } l.solo = g.solo;
  }
  H.C = null;
}
const seen = l => l.cells.filter(c => !c.sign && familiar(c.look)).length;
/** Đổi chiều đọc của một dòng dọc, giữ chiều kia để còn đổi lại. */
const turn = l => { const { k, top, base, cells } = l, o = l.other; Object.assign(l, { k: o.k, top: o.top, base: o.base, cells: o.cells }); Object.assign(o, { k, top, base, cells }); };
/** Trang có chữ nhận ra thêm được nhờ bảng nhớ đã đầy hơn lúc đọc trang đó. */
export const moreStrokes = (H, book) => !!H.rest && spot(H.rest, book).length > 0;
/** Hai bên theo chiều đọc không có mảnh nào cỡ chữ đứng sát: đúng là chữ đứng một mình, không phải một phần của nhãn dài hơn. */
function apart(l, C) {
  const a = boxAt(C[l.ids[0]], l.k, 0), h = l.h;
  return !C.some(c => { if (c.id === l.ids[0] || c.hook || c.straight || c.s < 0.4 * h || c.s > 2 * h) return false; const b = boxAt(c, l.k, 0); return Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.5 * h && Math.max(a[0] - b[2], b[0] - a[2]) < 0.6 * h; });
}

/** Bước 3: viết ra chữ theo bảng nhớ. Trả về { texts, drop, weak }: chữ, chỉ số các nét cần bỏ, và số dòng còn chưa chắc. */
export function spellStrokes({ lines, single, drop }) {
  const texts = [], out = new Set(drop); let weak = 0; for (const l of lines) if (l.other && seen(l.other) > seen(l)) turn(l);
  const put = (l, w) => {
    const b = l.cells.map(c => c.b).reduce(boxUnion), [x, y] = BACK[l.k](b[0] - l.sh * l.base, l.base), { s } = w; if (!s) return; if (!w.sure) weak++;
    texts.push({ s, x, y, w: b[2] - b[0], h: l.h, ang: l.k === 0 ? 0 : l.k === 1 ? -Math.PI / 2 : Math.PI / 2, net: true, ...(w.sure ? {} : { weak: true }) }); for (const i of l.idx) out.add(i);
  };
  const real = l => l.cells.some(c => !c.sign && !c.look.bar && !c.look.frame && best(c.look).share >= 0.4); // một dãy vạch đứng (thanh cái, nét gạch) không phải là IIII hay 1111, một dãy ô vuông không phải là 0000
  const list = lines.map(l => ({ l, w: word(l) })).filter(({ l, w }) => /[\p{L}\d]/u.test(w.s) && w.p >= (l.cells.length > 2 ? 0.55 : 0.72) && real(l)), good = list.filter(({ l, w }) => l.cells.length > 2 && new Set(w.s.replace(/[^\p{L}\d]/gu, '').replace(/[Il]/g, '1')).size > 1).length;
  if (good > 1) { for (const { l, w } of list) put(l, w); lone(single, list.map(z => z.l.h), put); } // ít hơn thì chỉ là vài ký hiệu tình cờ giống chữ
  return { texts, drop: out, weak };
}
/** Cả ba bước cho một trang. book: bảng nhớ ký tự dùng chung giữa các trang. */
export function readStrokes(raw, book = newBook()) { const H = learned(raw, book); return H && spellStrokes(H); }
/** Tìm và đọc các dòng chữ của một trang; đọc xong mà nhận ra thêm chữ dính nét khác thì tìm lại một lần. */
export function learned(raw, book, again) {
  const H = findStrokes(raw, book); if (!H) return null; learnStrokes(H, book, again); if (!moreStrokes(H, book)) return H;
  const N = findStrokes(raw, book); if (!N?.lines.length) return H; learnStrokes(N, book, true); return N;
}

/** Trang thô sau khi thay các nét chữ bằng chữ đọc được. */
export const withStrokes = (raw, r) => { if (!r) return raw; const drop = r.drop instanceof Set ? r.drop : new Set(r.drop); return { ...raw, paths: raw.paths.filter((_, i) => !drop.has(i)), texts: [...raw.texts, ...r.texts] }; };

/** Ghép một dòng thành chữ: s, độ tin p và sure (mọi ký tự đều quen mặt). */
function word(l) {
  const gaps = l.cells.slice(1).map((c, i) => room(l.cells[i].b, c.b, l.h)), wide = Math.min(0.85, Math.max(0.42, 2.1 * median(gaps))), gap = i => i > 0 && gaps[i - 1] > wide; let p = 0, sure = true;
  const S = l.cells.map((c, i) => {
    if (c.sign) return { s: c.sign, alt: '' }; const b = best(c.look); // cùng một hình thì chỉ là một ký tự, nên lấy ký tự được đọc ra nhiều nhất trong cả bộ bản vẽ
    if (b.share >= 0.4) { p += b.share * Math.min(1, 0.55 + 0.25 * b.w); if (b.w < 1.7 || b.share < 0.75) sure = false; return b; }
    sure = false; return { s: '□', alt: '' }; // không đọc được thì ghi rõ là chưa biết, không được lặng lẽ bỏ: 43.1 mà mất số 1 thành 43 là sai chỗ
  });
  const at = (i, d) => (i + d < 0 || i + d >= S.length || gap(d > 0 ? i + d : i) || d < -1 && gap(i - 1) || S[i + d].alt ? '' : S[i + d].s), low = /[a-z]/;
  const tall = l.cells.some((c, i) => /[\dA-Zbdfhklt]/.test(S[i].s) && !/[COSVWXZU]/.test(S[i].s) && c.b[3] - c.b[1] > 0.9 * l.h); // có chữ hoa hoặc chữ số thì chiều cao dòng là chiều cao chữ hoa
  const s = S.map((b, i) => {
    let t = b.alt ? twin(b, at(i, -1), at(i, 1), at(i, -2)) : b.s; const h = (l.base - l.cells[i].b[1]) / l.h;
    if (tall && t === '0' && h < 0.82) t = 'o'; else if (t === '1' && low.test(at(i, -1)) && low.test(at(i, 1))) t = 'l'; else if (/[COSVWXZU]/.test(t) && h < 0.82) t = t.toLowerCase();
    else if (tall && /[cosvwxzu]/.test(t) && h > 0.92) t = t === 'o' ? (/\d/.test(at(i, -1) + at(i, 1)) ? '0' : 'O') : t.toUpperCase();
    return (gap(i) ? ' ' : '') + t;
  }).join('').replace(/(^| )([TN])0(?=\.? \d)/g, '$1$2O'); // TO 40, NO. 5: phông nét thường vẽ chữ O và số 0 giống hệt nhau
  return { s: s.trim(), p: p / Math.max(1, l.cells.filter(c => !c.sign).length), sure }; // dấu chấm, gạch không tính vào độ tin: một hàng chấm có lẫn vài hình lạ không phải là chữ
}

/** Các mảnh đứng một mình có thể là một chữ, theo chiều ngang và chiều dọc. */
function singles(C, taken, lines, book) {
  const mid = median(lines.map(l => l.h)), lean = [0, 1].map(k => lines.filter(l => l.k === k && l.sh).sort((a, b) => b.n - a.n)[0]?.sh || 0), out = [];
  for (const c of C) {
    if (taken.has(c.id) || c.hook || c.straight || c.l.length === 1 && c.l[0].p.pts.length > 7 && (q => q && q.err < 0.04)(fitCircle(c.l[0].p.pts))) continue; // vòng tròn thật là cực đấu dây, không phải chữ O
    for (const k of [0, 1]) { const b = boxAt(c, k, 0), h = b[3] - b[1]; if (h < 0.45 * mid || h > 4 * mid || b[2] - b[0] > 1.3 * h) continue; const l = { k, sh: lean[k], ids: [c.id], h, top: b[1], base: b[3], idx: c.l.map(a => a.i), pts: c.l.reduce((n, a) => n + a.p.pts.length, 0) }; l.cells = cellsOf(l, C, book); if (l.cells.length === 1 && l.cells[0].look) out.push(l); }
  }
  return out;
}
/** Chữ đứng một mình (số tờ ở khung tên, số cực 1, 2, tên A, B): chỉ nhận khi đúng hình một ký tự đã gặp trong các dòng khác. Hình đơn giản như T, L, X dễ trùng với ký hiệu điện nên phải đúng cả cỡ chữ đang dùng. */
function lone(single, heights, put) {
  const hit = new Map(), say = new Map(), near = (a, b) => Math.abs(a - b) < 0.04 * b; for (const l of single) { const q = l.cells[0], g = !q.sign && !q.look.frame && best(q.look); say.set(l, !g ? '' : g.w < 1.5 || g.share < 0.8 ? '' : g.alt ? twin(g, '', '', '') : g.s); }
  // cỡ chữ có dùng trên trang: có ở hai dòng chữ, hoặc có từ ba ký tự đứng riêng trở lên, không cùng một ký tự và phải có chữ số
  const some = single.map(l => ({ h: l.h, s: say.get(l) || l.solo || '' })).filter(z => /^[\p{L}\d]$/u.test(z.s)), used = h => { if (heights.filter(z => near(z, h)).length > 1) return true; const g = some.filter(z => near(z.h, h)); return g.length > 2 && g.some(z => /\d/.test(z.s)) && new Set(g.map(z => z.s)).size > 1; };
  for (const l of single) {
    const s = say.get(l); if (!s || hit.has(l.ids[0])) continue;
    if (/[\p{L}\d]/u.test(s) && (used(l.h) || /\d/.test(s) && l.pts > 3)) hit.set(l.ids[0], { l, s });
  }
  for (const l of single) if (l.solo && !hit.has(l.ids[0]) && used(l.h)) hit.set(l.ids[0], { l, s: l.solo });
  for (const { l, s } of hit.values()) put(l, { s, p: 1, sure: true });
}

/** Nét vẽ nằm gọn trong ô của một chữ đã có sẵn trong PDF (ghi chú SHX của AutoCAD, lớp chữ ẩn để tìm kiếm) là hình của chính chữ đó: bỏ. */
function covered(raw, big, drop) {
  const T = raw.texts.filter(t => t.s.trim()), out = new Set(); if (!T.length) return out;
  const G = new Grid(big), box = T.map(t => { const c = Math.cos(t.ang), s = Math.sin(t.ang), P = [[t.x, t.y], [t.x + c * t.w, t.y + s * t.w], [t.x + s * t.h, t.y - c * t.h], [t.x + c * t.w + s * t.h, t.y + s * t.w - c * t.h]]; return boxOfPoints(P); }); box.forEach((b, i) => G.insert(i, ...b));
  const hit = T.map(() => []);
  raw.paths.forEach((p, i) => { if (p.dash) return; const b = boxOfPoints(p.pts); if (Math.max(b[2] - b[0], b[3] - b[1]) > big) return; for (const j of G.query(...b)) { const t = box[j], m = (T[j].shx ? 0.12 : 0.3) * T[j].h; if (b[0] >= t[0] - m && b[1] >= t[1] - m && b[2] <= t[2] + m && b[3] <= t[3] + m) hit[j].push({ i, b }); } });
  hit.forEach((l, j) => {
    if (!l.length) return; const t = T[j], b = l.map(z => z.b).reduce(boxUnion), v = Math.abs(Math.sin(t.ang)) > 0.7, w = v ? b[3] - b[1] : b[2] - b[0], h = v ? b[2] - b[0] : b[3] - b[1], n = t.s.replace(/\s/g, '').length;
    if (t.shx || l.length >= n && n > 1 && w > 0.8 * t.w && w < 1.15 * t.w && h > 0.75 * t.h && h < 1.6 * t.h) for (const z of l) { out.add(z.i); drop.add(z.i); }
  });
  return out;
}
