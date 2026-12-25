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
export const newBook = () => ({ by: new Map(), list: [], up: 0 });
export const BOOK = 1; // đổi khi cách đọc chữ nét thay đổi, để bảng nhớ đã lưu từ bản cũ được lập lại
/** Bảng nhớ ở dạng gọn để lưu lại trên máy, lần sau mở cùng bản vẽ thì không phải đọc lại. */
export const packBook = b => ({ v: BOOK, up: Math.round(b.up), g: b.list.filter(g => g.votes.size).map(g => [g.L.map(l => l.flatMap(p => p.map(v => Math.round(v * 500) / 500))), [...g.votes].map(([c, w]) => [c, Math.round(w * 100) / 100]), g.seen]) });
export function openBook(p) {
  const b = newBook(); if (p?.v !== BOOK) return b; b.up = p.up;
  for (const [L, votes, seen] of p.g) { const g = lookup(b, L.map(l => l.reduce((o, v, i) => (i % 2 ? o[o.length - 1].push(v) : o.push([v]), o), []))); g.votes = new Map(votes); g.seen = seen; }
  return b;
}

/** Các mảnh nhỏ: những nét chạm nhau gom làm một (mũi tên tô đặc không gom với nét chữ đứng sát nó). hook: có chạm vào dây dài, tức là một phần của ký hiệu chứ không phải chữ. */
function pieces(raw, big) {
  const P = [], long = [];
  raw.paths.forEach((p, i) => { const b = boxOfPoints(p.pts), s = Math.max(b[2] - b[0], b[3] - b[1]); if (s > big || p.dash) { if (!p.fill || p.stroke) long.push(...segsOf(p)); } else P.push({ i, p, b, s, lw: p.stroke ? p.lw || 0 : 0, g: null }); });
  if (P.length < 12 || P.length > 60000) return [];
  const G = new Grid(big / 4), ds = new DSU(P.length), touch = (a, b) => { a.g ||= segsOf(a.p); b.g ||= segsOf(b.p); const e = 0.05 * Math.min(a.s, b.s) + 0.1 * Math.min(a.lw, b.lw) + 1e-3; return a.g.some(x => b.g.some(y => distSegSeg(x, y) <= e)); };
  P.forEach((a, i) => {
    const e = 0.06 * a.s + 0.1 * a.lw + 1e-3;
    for (const j of G.query(a.b[0] - e, a.b[1] - e, a.b[2] + e, a.b[3] + e)) {
      const b = P[j]; if (ds.find(i) === ds.find(j) || !a.p.fill !== !b.p.fill || b.b[0] > a.b[2] + e || b.b[2] < a.b[0] - e || b.b[1] > a.b[3] + e || b.b[3] < a.b[1] - e) continue;
      const hole = a.p.fill && b.p.fill && (b.b[0] <= a.b[0] && b.b[1] <= a.b[1] && b.b[2] >= a.b[2] && b.b[3] >= a.b[3] || a.b[0] <= b.b[0] && a.b[1] <= b.b[1] && a.b[2] >= b.b[2] && a.b[3] >= b.b[3]); // lòng của chữ O, 8 trong phông tô đặc
      if (hole || touch(a, b)) ds.union(i, j);
    }
    G.insert(i, ...a.b);
  });
  const by = new Map(); P.forEach((a, i) => { const r = ds.find(i); if (!by.has(r)) by.set(r, []); by.get(r).push(a); });
  const L = new Grid(big); long.forEach((s, i) => L.insertSeg(i, s, 0.1));
  const out = []; for (const l of by.values()) {
    const b = l.map(a => a.b).reduce(boxUnion), s = Math.max(b[2] - b[0], b[3] - b[1]); if (s > big) continue;
    const c = { id: out.length, l, b, s, fill: !!l[0].p.fill, lw: median(l.map(a => a.lw)), first: Math.min(...l.map(a => a.i)), last: Math.max(...l.map(a => a.i)) };
    const e = 0.04 * s + 0.25 * c.lw; c.hook = L.query(b[0] - e, b[1] - e, b[2] + e, b[3] + e).some(i => l.some(a => (a.g ||= segsOf(a.p)).some(x => distSegSeg(x, long[i]) <= e)));
    c.straight = l.length === 1 && !c.fill && (a => { const q = l[0].p.pts, n = q.length - 1, d = Math.hypot(q[n][0] - q[0][0], q[n][1] - q[0][1]); return !l[0].p.closed && d >= 0.9 * s && q.every(z => Math.abs((q[n][0] - q[0][0]) * (z[1] - q[0][1]) - (q[n][1] - q[0][1]) * (z[0] - q[0][0])) <= 0.03 * d * d); })();
    out.push(c);
  }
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
          const list = G.query(right ? L[0] : L[0] - 1.5 * h, l.top - 0.42 * h, right ? R[2] + 1.5 * h : R[2], l.base + 0.48 * h).filter(i => !ids.has(i) && !used.has(i) && !solid[i] && !(C[i].fill && !C[s.i].fill && C[i].s > 0.35 * h)).map(i => ({ i, d: right ? B[i][0] - R[2] : L[0] - B[i][2] })).sort((x, y) => x.d - y.d);
          for (const { i, d } of list) {
            const c = B[i], t = c[3] - c[1], order = right ? C[i].first === hi + 1 : C[i].last === lo - 1; if (d > 1.5 * h || c[2] - c[0] > 1.7 * Math.max(h, t)) continue;
            const high = Math.abs(c[3] - l.base) <= 0.07 * t && t > 1.08 * h && t <= 1.9 * h && (full < 3 || order), H = high ? t : h, r = right ? room(R, c, H) : room(c, L, H);
            if (!high && (c[1] < l.top - 0.42 * h || c[3] > l.base + 0.48 * h)) continue;
            if (c[3] < l.top - 0.04 * h && t <= 0.28 * h && (c[2] - c[0] > 0.3 * h ? t <= 0.12 * h : c[2] - c[0] <= 0.28 * h && ![...ids].some(j => B[j][2] - B[j][0] < 0.25 * h && Math.abs(B[j][0] + B[j][2] - c[0] - c[2]) < 0.24 * h))) continue; // vạch hoặc chấm nằm hẳn trên đầu dòng là gạch dưới, dấu chấm của dòng bên trên, trừ chấm của chữ i
            if (r > 0.66 && !(order && r <= 1.25 && (t > 0.35 * h ? c[1] >= l.top - 0.1 * h || high : r <= 1.05))) continue; // cách một khoảng trắng: phải là nét được vẽ liền ngay trước hoặc sau trong file
            ids.add(i); if (high) { l.top = c[1]; l.h = t; full = 1; } else if (Math.abs(c[1] - l.top) <= 0.07 * h && Math.abs(c[3] - l.base) <= 0.07 * h) full++;
            if (c[0] < L[0]) L = c; if (c[2] > R[2]) R = c; lo = Math.min(lo, C[i].first); hi = Math.max(hi, C[i].last); grown = true; break;
          }
          if (grown) break;
        }
      }
      const g = [...ids]; l.ids = g; l.n = g.filter(i => Math.abs(B[i][3] - l.base) <= 0.07 * l.h && B[i][3] - B[i][1] > 0.4 * l.h).length; l.s = l.n - 0.25 * Math.max(0, s.r) + (sh ? 0.1 + 0.5 * l.n * (upright(g, C, k, sh) - upright(g, C, k, 0)) : 0); cand.push(l); g.forEach(i => used.add(i));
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
    c.sign = signOf(c, C, l); c.look = lookup(book, L);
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
/** Tìm ký tự có cùng các nét trong bảng nhớ, chưa có thì thêm vào. */
function lookup(book, L) {
  const key = L.map(l => l.length).join(','), list = book.by.get(key) || book.by.set(key, []).get(key), e = 0.06;
  for (const g of list) if (g.L.every((l, i) => l.every((p, j) => Math.abs(p[0] - L[i][j][0]) <= e && Math.abs(p[1] - L[i][j][1]) <= e))) return g;
  const g = { L, votes: new Map(), seen: 0, bar: L.flat().every(p => p[0] < 0.1) }; list.push(g); book.list.push(g); return g;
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
  const C = pieces(dup.size ? { ...raw, paths: raw.paths.map((p, i) => (dup.has(i) ? { pts: [[-1e6, -1e6]], stroke: true } : p)) } : raw, big); if (C.length < 8) return none;
  const { lines, taken } = findLines(C); if (lines.length < 3 || lines.reduce((s, l) => s + l.n, 0) < 10) return none;
  for (const l of lines) { l.cells = cellsOf(l, C, book); l.idx = l.ids.flatMap(i => C[i].l.map(a => a.i)); }
  return { C, lines, single: singles(C, taken, lines, book), drop };
}

/** Bước 2: đọc các dòng còn ký tự chưa quen, ghi phiếu vào bảng nhớ. Dòng dài đọc trước vì có nhiều ngữ cảnh. Xong thì bỏ hình các nét, chỉ giữ phần cần để viết ra chữ. */
export function learnStrokes(H, book) {
  const { C, lines } = H;
  // chữ dọc đọc từ dưới lên hay từ trên xuống: thử vài dòng dài, đã rõ thì các trang sau theo luôn
  if (Math.abs(book.up) < 300) for (const l of lines.filter(l => l.k === 1).sort((a, b) => b.n - a.n).slice(0, 5)) book.up += readLine(draw(l, C), NET).c - readLine(draw(l, C, 3), NET).c;
  if (book.up < -40) for (const l of [...lines, ...H.single]) if (l.k === 1) { l.k = 3; [l.top, l.base] = [-l.base, -l.top]; l.cells = cellsOf(l, C, book); }
  for (const l of [...lines].sort((a, b) => b.cells.length - a.cells.length)) {
    if (l.cells.every(c => c.sign || known(c.look))) continue; const im = draw(l, C);
    align(readLine(im, NET), im, l.cells, l.h).forEach((z, i) => { const c = l.cells[i]; if (c.sign) return; c.look.seen++; if (z && z.s !== '□') c.look.votes.set(z.s, (c.look.votes.get(z.s) || 0) + z.q); });
  }
  H.C = null;
}

/** Bước 3: viết ra chữ theo bảng nhớ. Trả về { texts, drop, weak }: chữ, chỉ số các nét cần bỏ, và số dòng còn chưa chắc. */
export function spellStrokes({ lines, single, drop }) {
  const texts = [], out = new Set(drop); let weak = 0;
  const put = (l, w) => {
    const b = l.cells.map(c => c.b).reduce(boxUnion), [x, y] = BACK[l.k](b[0] - l.sh * l.base, l.base), { s } = w; if (!s) return; if (!w.sure) weak++;
    texts.push({ s, x, y, w: b[2] - b[0], h: l.h, ang: l.k === 0 ? 0 : l.k === 1 ? -Math.PI / 2 : Math.PI / 2, net: true, ...(w.sure ? {} : { weak: true }) }); for (const i of l.idx) out.add(i);
  };
  const real = l => l.cells.some(c => !c.sign && !c.look.bar && best(c.look).share >= 0.4); // một dãy vạch đứng (thanh cái, nét gạch) không phải là IIII hay 1111
  const list = lines.map(l => ({ l, w: word(l) })).filter(({ l, w }) => /[\p{L}\d]/u.test(w.s) && w.p >= (l.cells.length > 2 ? 0.55 : 0.72) && real(l)), good = list.filter(({ l, w }) => l.cells.length > 2 && new Set(w.s.replace(/[^\p{L}\d]/gu, '').replace(/[Il]/g, '1')).size > 1).length;
  if (good > 1) { for (const { l, w } of list) put(l, w); lone(single, list.map(z => z.l.h), put); } // ít hơn thì chỉ là vài ký hiệu tình cờ giống chữ
  return { texts, drop: out, weak };
}
/** Cả ba bước cho một trang. book: bảng nhớ ký tự dùng chung giữa các trang. */
export function readStrokes(raw, book = newBook()) { const H = findStrokes(raw, book); if (!H) return null; learnStrokes(H, book); return spellStrokes(H); }

/** Trang thô sau khi thay các nét chữ bằng chữ đọc được. */
export const withStrokes = (raw, r) => { if (!r) return raw; const drop = r.drop instanceof Set ? r.drop : new Set(r.drop); return { ...raw, paths: raw.paths.filter((_, i) => !drop.has(i)), texts: [...raw.texts, ...r.texts] }; };

/** Ghép một dòng thành chữ: s, độ tin p và sure (mọi ký tự đều quen mặt). */
function word(l) {
  const gaps = l.cells.slice(1).map((c, i) => room(l.cells[i].b, c.b, l.h)), wide = Math.min(0.85, Math.max(0.42, 2.1 * median(gaps))), gap = i => i > 0 && gaps[i - 1] > wide; let p = 0, sure = true;
  const S = l.cells.map((c, i) => {
    if (c.sign) { p++; return { s: c.sign, alt: '' }; } const b = best(c.look); // cùng một hình thì chỉ là một ký tự, nên lấy ký tự được đọc ra nhiều nhất trong cả bộ bản vẽ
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
  }).join('');
  return { s: s.trim(), p: p / l.cells.length, sure };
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
  const used = h => heights.filter(z => Math.abs(z - h) < 0.04 * h).length > 1, hit = new Map();
  for (const l of single) {
    const q = l.cells[0], g = !q.sign && best(q.look); if (!g || g.w < 1.5 || g.share < 0.8 || hit.has(l.ids[0])) continue;
    const s = g.alt ? twin(g, '', '', '') : g.s; if (/[\p{L}\d]/u.test(s) && (used(l.h) || /\d/.test(s) && l.pts > 3)) hit.set(l.ids[0], { l, s });
  }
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
