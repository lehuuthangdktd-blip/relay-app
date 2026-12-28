// Tìm các dòng chữ trên ảnh bản vẽ (nằm ngang và dựng đứng), tách khỏi nét vẽ để đưa vào nhận dạng chữ.
import { arrowHeads, components, runsToLines, strokeWidth, estimateUnit, ring, findCircles } from './raster.js';
import { LINE } from './reader.js';
import { turnOf, wordy } from './flat.js';

/** Mảng tô đặc (chấm nối, mũi tên, đèn tô đen): nhiều điểm ảnh có bề dày lớn hơn hẳn nét chữ. Đo trên ảnh gốc b0, vì dây chạy qua mũi tên đã bị xóa khỏi b. */
function solid(b0, b, w, h, c, lim) {
  const far = (x, y, dx, dy) => { let n = 1; for (const k of [1, -1]) for (let X = x + dx * k, Y = y + dy * k; n <= lim && X >= 0 && Y >= 0 && X < w && Y < h && b0[Y * w + X]; X += dx * k, Y += dy * k) n++; return n > lim; };
  let thick = 0;
  for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (b[y * w + x] && far(x, y, 0, 1) && far(x, y, 1, 0) && far(x, y, 1, 1) && far(x, y, 1, -1)) thick++;
  return thick > 0.3 * c.n;
}

/** Trả về { u, sw, lab, lines: [{ box, up, ids }] }. up: chữ dựng đứng, đọc từ dưới lên. */
export function findTextLines(b0, w, h) {
  const sw = strokeWidth(b0, w, h), u0 = estimateUnit(b0, w, h, sw), b = b0.slice();
  // bỏ dây dài để chữ chạm dây được tách rời. Chân các chữ số đứng sát nhau (101/2.1) cũng thành một vệt dài nhưng hàng nào cũng nhiều chỗ hở
  const maxT = Math.max(4 * sw + 1, 0.35 * u0);
  /** Chữ đứng sát đầu dây (1.8 rồi tới dây) bị gộp vào vệt dây qua một khe hẹp: phần trước khe mà cao hơn hẳn bề dày dây thì là chữ, không xóa. */
  const stretch = (l, v) => {
    const on = (r, k) => b0[v ? k * w + r : r * w + k], blank = k => { for (let r = l.c0; r <= l.c1; r++) if (on(r, k)) return false; return true; }, m = Math.ceil(0.2 * u0), out = [l.a, l.b]; if (l.c0 < m || l.c1 + m >= (v ? w : h)) return out;
    for (const [i, d] of [[0, 1], [1, -1]]) { let up = false, down = false; for (let k = out[i], n = 0; n < 1.1 * u0; k += d, n++) { if (blank(k)) { if (up && down) { while (blank(k) && n++ < 2 * u0) k += d; out[i] = k; } break; } up ||= !!on(l.c0 - m, k); down ||= !!on(l.c1 + m, k); } }
    return out;
  };
  // mũi tên ở cuối dây phải bỏ trước, nếu không vệt dây chạy xuyên mũi tên vào luôn chữ số đứng sát đáy
  const heads = arrowHeads(b0, w, h, sw, u0); for (const q of heads) for (const [t, a, z] of q.l) for (let i = a; i <= z; i++) b[q.v ? t * w + i : i * w + t] = 0;
  const plain = heads.length ? b.slice() : b0;
  for (const v of [false, true]) for (const l of runsToLines(plain, w, h, v, 2.1 * u0, sw, maxT)) if (l.gaps * u0 < 0.6) { const [a, z] = stretch(l, v); for (const [r, s, e] of l.rows) for (let k = Math.max(s, a); k <= Math.min(e, z); k++) b[v ? k * w + r : r * w + k] = 0; }
  // vòng tròn có dây nối vào là cực đấu dây, không phải chữ O hay số 0: xóa cả vòng lẫn mẩu dây ngắn dính theo.
  // Vòng đủ lớn để ghi chữ mà ruột không chạm vành thì chỉ xóa vành, vì bên trong thường là số tờ của đầu nối trang
  for (const c of findCircles(b0, w, h, u0, sw)) {
    if (c.r > 1.6 * u0) continue;
    // dây phải dính liền vào vòng; chữ đứng cạnh chữ Q, O luôn hở một khe nhỏ
    const len = (dx, dy) => { let n = 0; for (let k = Math.ceil(c.r); k < c.r + 4 * u0; k++) { const x = Math.floor(c.x + dx * k), y = Math.floor(c.y + dy * k); let on = false; for (const o of [0, -1, 1]) { const X = x + (dx ? 0 : o), Y = y + (dx ? o : 0); if (X >= 0 && Y >= 0 && X < w && Y < h && b0[Y * w + X]) { on = true; break; } } if (!on) break; if (k >= c.r + 0.8 * sw) n++; } return n; };
    const ways = [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([dx, dy]) => [dx, dy, len(dx, dy)]).filter(q => q[2] >= 0.45 * u0); if (!ways.length) continue;
    const R = c.r + 0.9 * sw + 1, wipe = (X0, Y0, X1, Y1, f) => { for (let y = Math.max(0, Math.floor(Y0)); y <= Math.min(h - 1, Y1); y++) for (let x = Math.max(0, Math.floor(X0)); x <= Math.min(w - 1, X1); x++) if (!f || f(x + 0.5, y + 0.5)) b[y * w + x] = 0; };
    const hole = c.r - 0.9 * sw - 1, keep = c.r > 0.8 * u0 && ring(b0, w, h, c.x, c.y, hole - 1, 0) < 0.08;
    wipe(c.x - R, c.y - R, c.x + R, c.y + R, (x, y) => { const d = Math.hypot(x - c.x, y - c.y); return d <= R && !(keep && d < hole); });
    for (const [dx, dy, n] of ways) { const t = 0.7 * sw + 1, e = c.r + n + sw, s = keep ? hole : 0; wipe(Math.min(c.x + dx * s, c.x + dx * e) - (dx ? 0 : t), Math.min(c.y + dy * s, c.y + dy * e) - (dy ? 0 : t), Math.max(c.x + dx * s, c.x + dx * e) + (dx ? 0 : t), Math.max(c.y + dy * s, c.y + dy * e) + (dy ? 0 : t)); }
  }
  const { lab, comps } = components(b, w, h, 1, true);
  // viền mảnh còn sót dọc theo dây vừa xóa, dễ bị ghép vào nhãn đứng cạnh thành một nét chữ: mọi điểm đều nằm sát chỗ vừa xóa
  const gone = i => b0[i] && !b[i], fringe = c => {
    let far = Math.floor(0.15 * c.n), touch = false;
    for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) {
      const i = y * w + x; if (lab[i] !== c.id) continue;
      if ((x && gone(i - 1)) || (x < w - 1 && gone(i + 1)) || (y && gone(i - w)) || (y < h - 1 && gone(i + w))) touch = true;
      else if (!((x > 1 && gone(i - 2)) || (x < w - 2 && gone(i + 2)) || (y > 1 && gone(i - 2 * w)) || (y < h - 2 && gone(i + 2 * w))) && --far < 0) return false;
    }
    return touch;
  };
  const rods = [[], []]; // vạch nằm dọc theo chiều đọc (0: chữ ngang, 1: chữ dựng đứng): dấu gạch dưới, dấu bằng, dấu trừ dài
  const big = [], long = [], dense = [], small = [], tiny = []; // long: mảng dài bằng nhiều chữ cái. dense: mảng dày nhưng có lỗ, như chữ I dính chữ P. tiny: đốm rất nhỏ, chỉ dùng khi ghép được thành dấu hai chấm
  const corner = c => { const s = Math.max(1, Math.floor(0.12 * (c.x1 - c.x0 + 1))); for (const x0 of [c.x0, c.x1 - s + 1]) for (const y0 of [c.y0, c.y1 - s + 1]) for (let y = y0; y < y0 + s; y++) for (let x = x0; x < x0 + s; x++) if (b[y * w + x]) return true; return false; };
  /** Dấu bằng in nhòe, hai vạch dính vào nhau: hai mép kín mực, ở giữa còn chỗ hở. Trả về hai vạch, null nếu không phải. */
  const twin = c => {
    const v = c.h > c.w, L = Math.max(c.w, c.h), T = Math.min(c.w, c.h); if (T < 1.9 * sw || T > 3.4 * sw || L < 1.2 * T || L < 0.3 * u0 || L > 1.1 * u0) return null;
    const cov = Array.from({ length: T }, (_, t) => { let n = 0; for (let k = 0; k < L; k++) if (lab[(c.y0 + (v ? k : t)) * w + c.x0 + (v ? t : k)] === c.id) n++; return n / L; });
    const a = cov.findIndex(q => q > 0.8), z = cov.findLastIndex(q => q > 0.8); if (a < 0 || a > 1 || z < T - 2) return null; let m = a; for (let t = a; t <= z; t++) if (cov[t] < cov[m]) m = t; if (cov[m] > 0.7 || m - a < 2 || z - m < 2) return null;
    return [[0, m - 1], [m + 1, T - 1]].map(([i, j]) => { const q = { id: c.id, n: c.n / 2, twin: true, x0: v ? c.x0 + i : c.x0, x1: v ? c.x0 + j : c.x1, y0: v ? c.y0 : c.y0 + i, y1: v ? c.y1 : c.y0 + j }; q.w = q.x1 - q.x0 + 1; q.h = q.y1 - q.y0 + 1; q.cx = (q.x0 + q.x1 + 1) / 2; q.cy = (q.y0 + q.y1 + 1) / 2; return q; });
  };
  /** Có lỗ trắng nằm trọn bên trong: chữ P, O, 6 có, chấm nối và mũi tên thì không. */
  const pierced = c => {
    const W = c.x1 - c.x0 + 3, H = c.y1 - c.y0 + 3, m = new Uint8Array(W * H), q = [0]; let left = W * H - 1; m[0] = 1; // m: đã đi tới từ phía ngoài
    for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (lab[y * w + x] === c.id) { m[(y - c.y0 + 1) * W + x - c.x0 + 1] = 1; left--; }
    while (q.length) { const i = q.pop(), x = i % W; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !m[j]) { m[j] = 1; left--; q.push(j); } }
    return left >= Math.max(4, 0.02 * c.n);
  };
  for (const c of comps) {
    if (!c) continue;
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, S = Math.max(bw, bh), fill = c.n / (bw * bh);
    c.w = bw; c.h = bh; c.cx = (c.x0 + c.x1 + 1) / 2; c.cy = (c.y0 + c.y1 + 1) / 2;
    const foot = c.cy > 0.85 * h ? 1.4 : 1; // số tờ trong khung tên hay viết to hơn chữ trên mạch
    if (S > 1.9 * foot * u0 && S < 8 * u0 && Math.min(bw, bh) > 0.6 * u0 && Math.min(bw, bh) < 1.5 * foot * u0 && S > 1.4 * Math.min(bw, bh) && fill > 0.15 && fill < 0.6) { long.push(c); continue; }
    if (S > 2.6 * foot * u0 || ((S > 0.7 * u0 || Math.min(bw, bh) <= 0.4 * sw) && fringe(c))) continue; // vệt mảnh của dây mà dính vào số 13 thì thành I13
    if (c.n < 0.25 * sw * sw) { if (c.n >= 3 && S >= 2) tiny.push(c); continue; }
    if (fill > (Math.min(bw, bh) <= 1.2 * sw + 1 ? 0.45 : 0.6) && Math.min(bw, bh) <= 1.8 * sw + 1 && S > 1.5 * Math.min(bw, bh) && S >= 0.25 * u0 && S <= 1.3 * u0) rods[bw > bh ? 0 : 1].push(c);
    else rods[bw > bh ? 0 : 1].push(...(twin(c) || []));
    c.bar = fill > 0.8 && Math.min(bw, bh) <= 1.8 * sw + 1 && S > 1.5 * Math.min(bw, bh); // nét thẳng: gạch nối, chữ I, số 1 không chân, hoặc một nét đứt
    const dash = fill > 0.6 && bh <= 1.2 * sw + 1 && bw > 1.5 * bh; // dấu trừ in nhòe, bốn góc bị tròn. Mất dấu này thì -110VDC thành 110VDC. Chỉ xét vạch mỏng nằm ngang: vạch đứng là số 1, chữ số nhỏ viết đứng thì dày hơn
    if (S < Math.max(7, 0.36 * u0) || ((c.bar || dash) && S < 0.58 * u0)) { small.push(c); continue; } // dấu chấm, hai chấm, gạch nối, dấu tiếng Việt
    if (S > 1.9 * foot * u0) continue;
    if (solid(b0, b, w, h, c, Math.max(1.6 * sw + 1, Math.min(2.3 * sw + 1, 0.36 * S)))) { if (pierced(c)) dense.push(c); continue; } // mảng đặc: chấm nối, mũi tên, đèn tô đen
    c.round = Math.abs(bw - bh) <= Math.max(1.5, 0.07 * S) && ring(b0, w, h, c.cx, c.cy, (bw + bh) / 4 - sw / 2, sw) > 0.94 && fill < 0.55 && !corner(c); // cực đấu dây hình tròn, dễ nhầm chữ O. Chữ A cũng gần tròn nhưng có hai chân ở góc
    big.push(c);
  }
  // nối các chữ cái kề nhau thành dòng, thử cả hai hướng
  const cell = 2 * u0, G = new Map(), put = c => { const k = `${Math.floor(c.cx / cell)},${Math.floor(c.cy / cell)}`; if (!G.has(k)) G.set(k, []); G.get(k).push(c); };
  big.forEach(put);
  // chỗ hở rộng giữa hai chữ vẫn nối được nếu có dấu gạch nối, dấu chấm hoặc hai chấm nằm giữa
  const gs = new Map(); for (const c of small) { const k = `${Math.floor(c.cx / cell)},${Math.floor(c.cy / cell)}`; if (!gs.has(k)) gs.set(k, []); gs.get(k).push(c); }
  const bridge = (x0, y0, x1, y1) => { for (let X = Math.floor(x0 / cell); X <= Math.floor(x1 / cell); X++) for (let Y = Math.floor(y0 / cell); Y <= Math.floor(y1 / cell); Y++) for (const c of gs.get(`${X},${Y}`) || []) if (c.cx > x0 && c.cx < x1 && c.cy > y0 && c.cy < y1) return true; return false; };
  const rg = rods.map(l => { const m = new Map(); for (const c of l) { const k = `${Math.floor(c.cx / cell)},${Math.floor(c.cy / cell)}`; if (!m.has(k)) m.set(k, []); m.get(k).push(c); } return m; });
  /**
   * Các dấu là vạch nằm trong khoảng p..q theo chiều đọc, bên cạnh hàng chữ có hai mép t..d: [{ a, z, s, cs }].
   * Nhiều phông vẽ dấu bằng, dấu gạch dưới dài gần bằng chữ cái, bộ đọc dễ nhầm nên nhận theo hình: hai vạch song song là =,
   * một vạch dưới chân chữ là _, một vạch ngang giữa thân chữ là -. s = '^': vạch nằm phía kia, là _ nếu chữ đọc ngược lại.
   * Hai vạch dính nhau chỉ nhận khi nằm cân giữa thân chữ, vì chữ N, H cỡ nhỏ cũng có hai nét song song như vậy.
   */
  /** Giữa hai vạch của dấu bằng phải là nền trắng: mũi tên đặc bị xóa mất dây chạy qua giữa cũng còn lại hai vạch song song. */
  const clear = (g, up) => { const [i, j] = [...g.cs].sort((a, c) => (up ? a.cx - c.cx : a.cy - c.cy)), r0 = (up ? i.x1 : i.y1) + 1, r1 = up ? j.x0 : j.y0; let n = 0; for (let r = r0; r < r1; r++) for (let k = g.a; k < g.z; k++) if (b0[up ? k * w + r : r * w + k]) n++; return n < 0.3 * Math.max(1, r1 - r0) * (g.z - g.a); };
  const signsIn = (up, p, q, t, d) => {
    const H = d - t, A = c => (up ? [c.y0, c.y1 + 1, c.cx] : [c.x0, c.x1 + 1, c.cy]), L = [], e = 0.2 * H; if (!rods[+up].length) return L;
    const [x0, x1, y0, y1] = up ? [t - 0.4 * H, d + 0.4 * H, p, q] : [p, q, t - 0.4 * H, d + 0.4 * H];
    for (let X = Math.floor(x0 / cell); X <= Math.floor(x1 / cell); X++) for (let Y = Math.floor(y0 / cell); Y <= Math.floor(y1 / cell); Y++) for (const c of rg[+up].get(`${X},${Y}`) || []) { const [a, z, m] = A(c); if (a >= p - e && z <= q + e && m > t - 0.35 * H && m < d + 0.35 * H && z - a <= 1.2 * H) L.push({ a, z, m, c }); }
    const out = []; for (const r of L.sort((i, j) => i.a - j.a)) { const g = out.find(g => Math.min(g.z, r.z) - Math.max(g.a, r.a) > 0.6 * Math.max(g.z - g.a, r.z - r.a)); if (g) { g.m.push(r.m); g.cs.push(r.c); g.a = Math.min(g.a, r.a); g.z = Math.max(g.z, r.z); } else out.push({ a: r.a, z: r.z, m: [r.m], cs: [r.c] }); }
    for (const g of out) { const v = g.m.map(m => (d - m) / H).sort((a, b) => a - b); g.s = v.length === 2 ? (v[1] - v[0] > 0.12 && v[1] - v[0] < 0.65 && v[0] > 0.02 && v[1] < 0.98 && (g.cs[0].twin ? Math.abs(v[0] + v[1] - 1) < 0.3 : clear(g, up)) ? '=' : '') : v.length > 2 ? '' : v[0] < 0.1 ? '_' : v[0] > 0.9 ? '^' : v[0] > 0.2 && v[0] < 0.8 ? '-' : ''; }
    return out;
  };
  /** Khoảng hở p..q giữa hai chữ được lấp bằng các dấu, chỗ trống giữa các dấu không quá lim. Trước và sau dấu bằng có thể thêm một dấu cách (TRIP_8 =E02/25.6). */
  const spanned = (up, p, q, t, d, lim) => { let at = p, eq = false; const R = signsIn(up, p, q, t, d), far = 1.15 * (d - t); for (const r of R) { const e = r.s === '='; if (!r.s || r.s === '^' && !up || r.a - at > (e || eq ? far : lim)) return false; at = Math.max(at, r.z); eq = e; } return R.length > 0 && q - at <= (eq ? far : lim); };
  const near = c => { const r = [], X = Math.floor(c.cx / cell), Y = Math.floor(c.cy / cell); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) r.push(...(G.get(`${X + i},${Y + j}`) || [])); return r; };
  /** Hai mảng nét có nối tiếp nhau thành một dòng chữ không. */
  const joins = (a, c, up) => {
    const [a0, a1, c0, c1, p, q, A, C] = up ? [a.x0, a.x1, c.x0, c.x1, a.cy < c.cy ? a.y1 : c.y1, a.cy < c.cy ? c.y0 : a.y0, a.w, c.w] : [a.y0, a.y1, c.y0, c.y1, a.cx < c.cx ? a.x1 : c.x1, a.cx < c.cx ? c.x0 : a.x0, a.h, c.h];
    const ov = Math.min(a1, c1) - Math.max(a0, c0) + 1, H = Math.max(A, C), m = Math.min(A, C), gap = q - p - 1;
    if (m < 0.42 * H || ov < 0.75 * m || gap > 2.8 * H || gap < -0.35 * H) return false;
    const lim = (up ? 0.42 : 0.62) * H, lo = Math.max(a0, c0), hi = Math.min(a1, c1);
    return gap <= lim || (gap <= 1.15 * H && (up ? bridge(lo - 0.1 * H, p, hi + 0.1 * H, q) : bridge(p, lo + 0.1 * H, q, hi + 0.1 * H))) || spanned(up, p + 1, q, lo, hi + 1, lim);
  };
  /**
   * Nhiều chữ cái dính liền nhau (TRIP, KT7) là một mảng dài. Chỉ nhận khi nó nối tiếp một chữ rời cao đúng bằng nó,
   * và cắt ngang ở ba độ cao đều gặp nhiều nét như một dãy chữ. Khung chữ nhật của cuộn dây, cầu chì chỉ gặp hai cạnh.
   */
  const word = (c, up) => {
    const L = up ? c.h : c.w, T = up ? c.w : c.h, on = (r, k) => lab[(c.y0 + (up ? k : r)) * w + c.x0 + (up ? r : k)] === c.id, e = Math.ceil(sw), row = f => Math.floor(f * T);
    const runs = [0.3, 0.5, 0.7].map(f => { let n = 0; for (let k = 0; k < L; k++) if (on(row(f), k) && !(k && on(row(f), k - 1))) n++; return n; }), full = side => { let n = 0; for (let k = 0; k < L; k++) for (let i = 0; i <= e; i++) if (on(side ? T - 1 - i : i, k)) { n++; break; } return n > 0.9 * L; };
    return Math.min(...runs) >= Math.max(2, (0.6 * L) / T) && runs[0] + runs[1] + runs[2] >= (2.8 * L) / T && !(full(0) && full(1));
  };
  const level = (a, c, up) => { const [a0, a1, c0, c1] = up ? [a.x0, a.x1, c.x0, c.x1] : [a.y0, a.y1, c.y0, c.y1], e = 0.18 * (c1 - c0 + 1) + 1; return Math.abs(a0 - c0) <= e && Math.abs(a1 - c1) <= e; };
  for (const c of long.filter(c => { const up = c.h > c.w; return word(c, up) && near(c).some(a => level(a, c, up) && joins(a, c, up)); })) { big.push(c); put(c); }
  for (const c of dense.filter(c => [false, true].some(up => near(c).some(a => level(a, c, up) && joins(a, c, up))))) { big.push(c); put(c); }
  const link = up => {
    const par = new Map(big.map(c => [c.id, c.id])), find = x => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
    for (const a of big) for (const c of near(a)) if (c.id > a.id && joins(a, c, up)) par.set(find(a.id), find(c.id));
    const g = new Map(); for (const c of big) { const r = find(c.id); if (!g.has(r)) g.set(r, []); g.get(r).push(c); }
    return g.values();
  };
  // chữ số và phần lớn chữ cái cao hơn rộng, nên hình dạng cho biết chuỗi nằm ngang hay dựng đứng
  const fits = (g, up) => { const L = c => (up ? c.w : c.h), T = c => (up ? c.h : c.w), m = Math.max(...g.map(L)); let good = 0, bad = 0; for (const c of g) { if (L(c) >= 1.05 * T(c)) good++; else if (T(c) > 1.25 * L(c) && L(c) < 0.85 * m) bad++; }
    // các chữ dính nhau từng cặp ("CV" "L2") đều rộng hơn cao, nhưng cùng chiều cao và thẳng hàng
    if (!good && !bad) { const a0 = g.map(c => (up ? c.x0 : c.y0)), a1 = g.map(c => (up ? c.x1 : c.y1)), e = 0.15 * m + 1; return Math.max(...a0) - Math.min(...a0) <= e && Math.max(...a1) - Math.min(...a1) <= e; }
    return good > 0 && bad <= 0.34 * g.length; };
  const split = (gs, up) => [...gs].flatMap(g => (g.length > 1 && !fits(g, up) ? g.map(c => [c]) : [g]));
  /** Cạnh của khung bao quanh chữ (ô, mũi tên ghi số tờ) dính vào đầu hoặc cuối dòng: vượt hẳn cả trên lẫn dưới các chữ còn lại. */
  const trim = up => g => {
    const lo = c => (up ? c.x0 : c.y0), hi = c => (up ? c.x1 : c.y1), l = [...g].sort((a, b) => (up ? a.cy - b.cy : a.cx - b.cx));
    for (const last of [false, true]) { const c = last ? l[l.length - 1] : l[0], r = l.filter(z => z !== c); if (!r.length) break; const a = Math.min(...r.map(lo)), b = Math.max(...r.map(hi)), m = 0.25 * (b - a + 1); if (lo(c) < a - m && hi(c) > b + m) l.splice(l.indexOf(c), 1); }
    return l;
  };
  const H = split(link(false), false).map(trim(false)), V = split(link(true), true).map(trim(true)).filter(g => g.length > 1), inV = new Map(); V.forEach(g => g.forEach(c => inV.set(c.id, g)));
  const lines = [], used = new Set();
  const take = (g, up) => { g.forEach(c => used.add(c.id)); lines.push({ up, cs: g }); };
  // chữ dựng đứng khi chuỗi theo chiều dọc dài hơn hẳn chuỗi theo chiều ngang
  for (const g of H.sort((p, q) => q.length - p.length)) {
    const rest = g.filter(c => !used.has(c.id)); if (!rest.length) continue;
    const v = rest.map(c => inV.get(c.id)).filter(Boolean).sort((p, q) => q.length - p.length)[0];
    if (v && v.length > rest.length) { const z = v.filter(c => !used.has(c.id)); if (z.length > 1) { take(z, true); const r2 = rest.filter(c => !used.has(c.id)); if (r2.length) take(r2, false); continue; } }
    take(rest, false);
  }
  // dây chạy xuyên giữa ô chữ: mũi tên hở, dấu gạch chéo trên dây hay bị đọc thành N, V, X
  const crossed = ([x0, y0, x1, y1]) => {
    const W = x1 - x0, H1 = y1 - y0, scanRow = (n0, n1, m0, m1, at) => { for (let k = Math.ceil(n0 + 0.25 * (n1 - n0)); k < n0 + 0.75 * (n1 - n0); k++) { let n = 0; for (let j = m0; j < m1; j++) if (gone(at(k, j))) n++; if (n >= 0.8 * (m1 - m0)) return true; } return false; };
    return W > 2 && H1 > 2 && (scanRow(y0, y1, x0, x1, (k, j) => k * w + j) || scanRow(x0, x1, y0, y1, (k, j) => j * w + k));
  };
  /** Cách mọi nét dây vừa xóa hơn m điểm ảnh. Mẩu còn sót của cạnh khung, của dây thì luôn dính vào chỗ vừa xóa. */
  const apart = (c, m) => { for (let y = Math.max(0, c.y0 - m); y <= Math.min(h - 1, c.y1 + m); y++) for (let x = Math.max(0, c.x0 - m); x <= Math.min(w - 1, c.x1 + m); x++) if (gone(y * w + x)) return false; return true; };
  const out = [], signs = new Set();
  for (const l of lines) {
    const cs = l.cs, box = [Math.min(...cs.map(c => c.x0)), Math.min(...cs.map(c => c.y0)), Math.max(...cs.map(c => c.x1)) + 1, Math.max(...cs.map(c => c.y1)) + 1];
    let doubt = cs.length === 1; // ít chữ thì chỉ nhận khi bộ đọc chữ tin chắc
    if (cs.length === 1) { const c = cs[0], [L, T] = c.w > c.h ? [c.w, c.h] : [c.h, c.w]; if (c.round) continue; l.stub = T < 0.36 * u0 && !apart(c, 1); if (L > 1.15 * T && (T < 0.36 * u0 || L > 4 * T || c.n > 0.6 * L * T)) { if (c.w > c.h) continue; } else if (c.w > 1.15 * c.h) l.wide = true; else if (c.h > 1.9 * c.w && c.w > 0.36 * u0 && c.h > 1.25 * u0) { l.up = true; l.alt = apart(c, Math.ceil(0.6 * sw) + 1); } }
    if (cs.every(c => c.bar || c.round)) continue;
    out.push({ up: l.up, alt: l.alt, stub: l.stub, box, cap: l.up ? box[2] - box[0] : box[3] - box[1], ids: new Set(cs.map(c => c.id)), n: cs.length, doubt, cut: crossed(box) });
    // các dấu là vạch: nằm giữa hai chữ, hoặc dấu bằng đứng sát đầu hay cuối dòng (=E01/25)
    const med = f => cs.map(f).sort((x, y) => x - y)[cs.length >> 1]; // hai mép thân chữ lấy giá trị giữa, vì dấu / cao hơn chữ
    const k = out[out.length - 1], [p, q, t, d] = l.up ? [box[1], box[3], med(c => c.x0), med(c => c.x1) + 1] : [box[0], box[2], med(c => c.y0), med(c => c.y1) + 1], e = 0.62 * (d - t), over = r => cs.some(c => { const [a, z] = l.up ? [c.y0, c.y1 + 1] : [c.x0, c.x1 + 1]; return Math.min(z, r.z) - Math.max(a, r.a) > 0.25 * (r.z - r.a); });
    k.gaps = cs.map(c => (l.up ? [c.y0, c.y1 + 1] : [c.x0, c.x1 + 1])).sort((x, y) => x[0] - y[0]).flatMap((c, i, L) => (i && c[0] - L[i - 1][1] > 0.42 * (d - t) ? [[L[i - 1][1], c[0]]] : []));
    // dấu trừ đứng đầu (-110VDC, -K1) có phông vẽ rộng gần bằng chữ số: vạch rời hẳn khỏi dây, sát chữ đầu tiên, không phải một gạch của nét đứt
    const lead = r => {
      const g = l.up ? r.a - q : p - r.z, L = r.z - r.a, c = r.cs[0]; if (r.s !== '-' || r.cs.length > 1 || g < 0 || g > e || L > 0.95 * (d - t) || !apart(c, Math.ceil(0.8 * sw) + 1)) return false;
      return !rods[+l.up].some(o => o !== c && Math.abs(l.up ? o.cx - c.cx : o.cy - c.cy) < 0.25 * L + 1 && Math.abs(l.up ? o.cy - c.cy : o.cx - c.cx) < 3.2 * L);
    };
    k.signs = signsIn(l.up, p - 1.6 * (d - t), q + 1.6 * (d - t), t, d).filter(r => r.s && (r.s !== '^' || l.up) && !over(r) && (r.a >= p && r.z <= q || r.s === '=' && (r.z <= p && p - r.z <= e || r.a >= q && r.a - q <= e) || lead(r)));
    for (const r of k.signs) for (const c of r.cs) { signs.add(c.id); if (r.s === '=' || r.s === '-') (k.add ||= []).push(c); } // dấu gạch dưới không đưa vào ảnh, để chữ giữ đúng cỡ
  }
  for (let i = out.length - 1; i >= 0; i--) if ([...out[i].ids].every(id => signs.has(id))) out.splice(i, 1); // hai vạch của dấu bằng từng bị ghép thành chữ 11
  // gom dấu chấm, hai chấm, gạch nối, dấu cộng vào dòng gần nhất
  for (const c of small) {
    if (signs.has(c.id)) continue;
    let best = null, bd = Infinity;
    for (const l of out) {
      const [x0, y0, x1, y1] = l.box, H1 = l.cap, m = 0.55 * H1;
      const [al, ar, cx, t, d, cy] = l.up ? [y0, y1, c.cy, x0, x1, c.cx] : [x0, x1, c.cx, y0, y1, c.cy];
      if (cy < t - 0.45 * H1 || cy > d + 0.3 * H1) continue;
      const g = cx < al ? al - cx : cx > ar ? cx - ar : 0; if (g > m) continue;
      const s = g + (cy < t ? t - cy : cy > d ? cy - d : 0); if (s < bd) { bd = s; best = l; }
    }
    if (best) { (best.add ||= []).push(c); }
  }
  // dấu hai chấm: hai chấm thẳng hàng theo chiều ngang chữ, chấm nhỏ hơn hay bị coi là nhiễu
  if (tiny.length < 4000) {
    const tg = new Map(); for (const c of tiny) { const k = `${Math.floor(c.cx / cell)},${Math.floor(c.cy / cell)}`; if (!tg.has(k)) tg.set(k, []); tg.get(k).push(c); }
    for (const l of out) {
      const [x0, y0, x1, y1] = l.box, H1 = l.cap, near = []; for (let X = Math.floor(x0 / cell); X <= Math.floor(x1 / cell); X++) for (let Y = Math.floor(y0 / cell); Y <= Math.floor(y1 / cell); Y++) for (const c of tg.get(`${X},${Y}`) || []) if (c.cx > x0 && c.cx < x1 && c.cy > y0 && c.cy < y1) near.push(c);
      if (!near.length || near.length > 12) continue;
      const al = c => (l.up ? c.cy : c.cx), ac = c => (l.up ? c.cx : c.cy), dots = [...(l.add || []).filter(c => !c.bar || Math.max(c.w, c.h) < 0.3 * H1), ...near];
      for (const c of near) if (dots.some(d => d !== c && Math.abs(al(d) - al(c)) <= 0.12 * H1 + 0.5 && Math.abs(ac(d) - ac(c)) > 0.25 * H1 && Math.abs(ac(d) - ac(c)) < 0.8 * H1)) (l.add ||= []).push(c);
    }
  }
  for (const l of out) for (const c of l.add || []) { l.ids.add(c.id); l.box = [Math.min(l.box[0], c.x0), Math.min(l.box[1], c.y0), Math.max(l.box[2], c.x1 + 1), Math.max(l.box[3], c.y1 + 1)]; }
  const hs = out.filter(l => l.n > 1).map(l => l.cap).sort((p, q) => p - q);
  return { u: hs.length > 7 ? hs[Math.floor(hs.length * 0.75)] : u0, sw, lab, lines: out };
}

/** Cắt một dòng chữ thành ảnh xám nền trắng, cao đúng cỡ bộ đọc cần; chữ đứng được xoay nằm ngang (down: chữ đọc từ trên xuống, hoặc chữ ngang bị lộn ngược). */
export function cropLine(g, lab, w, h, l, down = false, { h: LH, pad: py, side: px } = LINE) {
  const [x0, y0, x1, y1] = l.box, bw = x1 - x0, bh = y1 - y0, S = bw + 4, T = bh + 4, src = new Float32Array(S * T).fill(255);
  // chỉ giữ điểm ảnh thuộc chữ và viền sát chữ
  let lo = 255;
  for (let y = -2; y < bh + 2; y++) for (let x = -2; x < bw + 2; x++) {
    const X = x0 + x, Y = y0 + y; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
    let ok = false;
    for (let j = -1; j <= 1 && !ok; j++) for (let i = -1; i <= 1; i++) { const a = X + i, c = Y + j; if (a >= 0 && c >= 0 && a < w && c < h && l.ids.has(lab[c * w + a])) { ok = true; break; } }
    if (ok) { const v = g[Y * w + X]; src[(y + 2) * S + x + 2] = v; if (v < lo) lo = v; }
  }
  const cap = l.up ? bw : bh, len = l.up ? bh : bw, k = (LH - 2 * py) / cap, W = Math.max(12, Math.round(len * k) + 2 * px), o = new Uint8Array(W * LH);
  const m = Math.max(1, Math.round(0.6 / k)), at = (x, y) => (x < 0 || y < 0 || x >= S || y >= T ? 255 : src[y * S + x]); // m x m điểm lấy trung bình khi thu nhỏ nhiều
  for (let y = 0; y < LH; y++) for (let x = 0; x < W; x++) {
    let z = 0;
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const p = (x - px + (i + 0.5) / m) / k, q = (y - py + (j + 0.5) / m) / k; // tọa độ dọc theo chữ, ngang chữ
      const fx = (l.up ? (down ? bw - q : q) : down ? bw - p : p) + 1.5, fy = (l.up ? (down ? p : bh - p) : down ? bh - q : q) + 1.5, a = Math.floor(fx), c = Math.floor(fy), u = fx - a, v = fy - c;
      z += (at(a, c) * (1 - u) + at(a + 1, c) * u) * (1 - v) + (at(a, c + 1) * (1 - u) + at(a + 1, c + 1) * u) * v;
    }
    o[y * W + x] = Math.max(0, Math.min(255, ((z / m / m - lo) * 255) / Math.max(40, 235 - lo)));
  }
  return { data: o, w: W, h: LH };
}

/** Sửa các ký tự bộ đọc chữ hay nhầm, dựa vào cách đặt tên trong bản vẽ điện. */
export function fixText(s) {
  s = s.replace(/[|!]/g, '1').replace(/[“”"'`~]/g, '').replace(/\s+/g, ' ').trim();
  const half = s.length >> 1; if (s.length >= 6 && s.length % 2 === 0 && s.slice(0, half) === s.slice(half)) s = s.slice(0, half); // hai nhãn trùng nhau in sát nhau
  // phông nét đơn có chữ số 1 đứng cách xa: "2 1" là 21, "X 1" là X1
  if (/^\d{1,2} \d$|^\d \d{1,2}$|^[A-Z] \d{1,2}$|^[A-WYZ]\d{1,2} 1$/.test(s)) s = s.replace(' ', '');
  return s.split(' ').map(w => {
    if (/[a-zà-ỹ]{3}/.test(w.replace(/l/g, '1')) || /[A-Z][a-z]+l|l[a-z]{2}/.test(w) || /^(?:[a-z]l|l[a-z])$/.test(w)) return w; // từ mô tả, không phải tên
    w = w.replace(/l/g, '1').replace(/^([+-]?)[oO](?=\s?V?[Dd]?[Cc]?$)/, '$10').replace(/^([+-]?\d+)[Vv][Dd][Cc]$/, '$1VDC');
    w = w.replace(/^[oO(]v?[dD][cC]$/i, '0VDC');
    // sau chữ số đầu tiên của phần số thì O, I, S, B gần như luôn là chữ số
    return w.replace(/(\d|[A-Z]\d*[.:])([oOI]+)(?![A-Za-z])/g, (m, a, b) => a + b.replace(/[oO]/g, '0').replace(/I/g, '1')).replace(/([A-Z])[oO](?=\d|$)/g, (m, a) => (/^[A-Z]{2,}O$/.test(w) ? m : a + '0'));
  }).join(' ');
}

/** Hai nhãn đứng sát nhau bị đọc liền: X0.2X0.3 */
function parts(s) { const m = s.match(/[A-Z]+\d*[.:]\d+|\S+/g) || []; return m.length > 1 && m.every(x => /^[A-Z]+\d*[.:]\d+$/.test(x)) ? m : null; }

/** Đặt lại các dấu là vạch (= _ -) theo hình đã đo được, thay cho dấu mà bộ đọc nhìn ra ở đúng chỗ đó. */
function seal(r, l, down) {
  const S = l.signs; if (!S?.length || !r.at) return r;
  const [x0, y0, x1, y1] = l.box, k = (LINE.h - 2 * LINE.pad) / (l.up ? x1 - x0 : y1 - y0), back = l.up ? !down : down, o = l.up ? (back ? y1 : y0) : back ? x1 : x0, X = v => LINE.side + k * (back ? o - v : v - o);
  let list = [...r.s].map((s, i) => ({ s, x: r.at[i].x, q: r.at[i].q }));
  for (const g of S) {
    const s = g.s === '^' ? (down ? '_' : '') : g.s === '_' && down ? '' : g.s, [a, z] = [X(g.a), X(g.z)].sort((p, q) => p - q); if (!s) continue;
    list = list.filter(c => !(/[-=_~ □]/.test(c.s) && c.x > a - 3 && c.x < z + 3)); const m = (a + z) / 2, i = list.findIndex(c => c.x > m); list.splice(i < 0 ? list.length : i, 0, { s, x: m, q: 1 });
  }
  list = list.filter(c => c.s !== ' ' || l.gaps.some(g => { const [a, z] = [X(g[0]), X(g[1])].sort((p, q) => p - q); return c.x > a - 4 && c.x < z + 4; })); // hai chữ đứng sát nhau thì không có dấu cách
  const n = list.length, w = Math.min(1, ...list.map(c => c.q)), v = list.reduce((t, c) => t + c.q, 0) / Math.max(1, n);
  return { s: list.map(c => c.s).join(''), c: n ? Math.round(100 * Math.min(w + 0.15 * (v - w), 1)) : 0, at: list };
}

/**
 * Chọn bộ đọc hợp với kiểu chữ của trang: đọc thử một số dòng bằng từng bộ, lấy bộ tin chắc hơn.
 * base: bộ thứ nhất, luôn dùng cho vạch dính vào dây (stub), vì nó đã được dạy để không đọc mẩu dây thành số 1.
 */
export function pickReader(g, F, w, h, reads) {
  const L = F.lines.filter(l => l.n > 2 && l.n < 36), step = Math.max(1, L.length / 60), T = []; for (let i = 0; i < L.length; i += step) T.push(L[Math.floor(i)]); if (T.length < 4) return reads[0];
  const v = reads.map(read => T.reduce((n, l) => { const a = readOne(g, F, w, h, read, l, false); return n + (l.up ? Math.max(a.c, readOne(g, F, w, h, read, l, true).c) : a.c); }, 0)); return Object.assign(reads[v.indexOf(Math.max(...v))], { base: reads[0] });
}

/** Đọc một dòng. miss: số ký tự bị bỏ sót so với số nét chữ rời đếm được. 406 đọc ngược thành "90" vì số 4 lộn ngược không ra chữ nào. */
const readOne = (g, F, w, h, read, l, down) => { const r = seal(read(cropLine(g, F.lab, w, h, l, down)), l, down); return { s: fixText(r.s), c: r.c, miss: Math.max(0, l.n - r.s.replace(/[^\p{L}\d]/gu, '').length) }; };
const pt = r => r.c - 25 * r.miss;

/**
 * Ảnh chụp, bản quét hay bị xoay: đọc thử một số nhãn theo các chiều, trả về số lần cần xoay 90 độ theo chiều kim đồng hồ
 * để chữ đứng xuôi. Số dây ghi dọc theo dây, nhãn cực hàng kẹp cũng hay viết dọc, còn chữ sát mép giấy (khung tên) luôn theo
 * chiều tờ giấy nên được tính nặng hơn. Tờ nằm ngang thường gặp hơn tờ đứng.
 */
export function wayUp(g, F, w, h, read) {
  const L = F.lines.filter(l => l.n > 2 && l.n < 36).sort((a, b) => b.n - a.n), done = new Map(), mid = (l, i) => (l.box[i] + l.box[i + 2]) / 2; if (!L.length) return 0;
  const inner = i => { const v = L.map(l => mid(l, i)).sort((a, b) => a - b), a = v[Math.round(0.01 * (v.length - 1))], b = v[Math.round(0.99 * (v.length - 1))]; return l => mid(l, i) >= a + 0.05 * (b - a) && mid(l, i) <= b - 0.05 * (b - a); }, inX = inner(0), inY = inner(1);
  // mỗi nhãn đọc xuôi và ngược; điểm tính theo từng từ, vì dòng ngang được gộp cả câu còn dòng dọc thì tách từng từ
  // địa chỉ sang tờ khác (=E02/25.6) hay viết dọc theo dây trên tờ nằm ngang, nên ít cho biết chiều của tờ
  const aside = (l, s) => l.up && w > h && /\/\s*\d{1,3}([.:]?[A-Z]?\d{1,2})?\s*$/i.test(s) ? 0.2 : 1;
  const look = l => { if (!done.has(l)) { const p = readOne(g, F, w, h, read, l, false), q = readOne(g, F, w, h, read, l, true), a = pt(p), b = pt(q), s = (a > b ? p : q).s; done.set(l, Math.abs(a - b) < 40 || Math.max(a, b) < 60 ? [0, 0] : [(l.up ? 1 : 0) + (a > b ? 0 : 2), wordy(s) * aside(l, s)]); } return done.get(l); };
  const add = (n, list) => { for (const l of list) { const [k, v] = look(l); n[k] += v; } return n; }, e = add([0, 0, 0, 0], L.filter(l => !inX(l) || !inY(l)).slice(0, 14));
  if (w > h && e[0] >= 60 && e[0] > 3 * (e[1] + e[2] + e[3])) return 0;
  return turnOf(add(e.map(v => 4 * v), [...L.filter(l => !l.up).slice(0, 16), ...L.filter(l => l.up).slice(0, 16)]), w > h, 1.6);
}

/**
 * Đọc mọi dòng chữ tìm được. read(ảnh) trả về {s, c}: chữ và độ tin cậy 0..100.
 * Kết quả: [{ s, c, box, up, down, marks }], tọa độ điểm ảnh. marks: ô vuông quanh các dấu gạch dưới nằm ngoài box, để không bị coi là nét dây.
 */
export function readTexts(g, F, w, h, read, say) {
  const L = F.lines, out = [], ups = []; let n = 0;
  const go = (l, down) => readOne(g, F, w, h, l.stub && read.base || read, l, down);
  for (const l of L) if (l.alt) { const r = go({ ...l, up: false }, false); if (r.s.length === 1 && r.c >= 55 && r.c >= Math.max(go(l, false).c, go(l, true).c)) l.up = false; } // một chữ hẹp và cao: số 1 đứng riêng, hoặc hai chữ số dính nhau viết dọc
  for (const l of L) { if (l.up) ups.push({ l, a: go(l, false), b: go(l, true) }); else out.push({ l, ...go(l, false) }); if (++n % 20 === 0) say?.(n / L.length); }
  // chữ dựng đứng: xem cả trang nghiêng về hướng nào, vì 16 xoay ngược vẫn đọc được thành 91
  let up = 0, dn = 0;
  for (const { a, b } of ups) if (Math.abs(pt(a) - pt(b)) >= 40 && Math.max(pt(a), pt(b)) >= 75 && (pt(a) > pt(b) ? a.s : b.s).length > 1) pt(a) > pt(b) ? up++ : dn++;
  const force = up + dn > 2 ? (dn < 0.15 * (up + dn) ? false : up < 0.15 * (up + dn) ? true : null) : up ? false : null;
  for (const { l, a, b } of ups) { const x = force ? b : a, y = force ? a : b, other = x.miss && !y.miss && y.c >= 80; const down = force === null || other ? pt(b) > pt(a) + 4 : force; out.push({ l, down, ...(down ? b : a) }); }
  const res = [];
  for (const { l, s, c, down } of out) {
    if (!/[A-Za-z0-9]/.test(s) || l.cut && s.length < 3 || c < (s.length === 1 ? (/\d/.test(s) ? 55 : 88) : l.doubt ? 55 : 30)) continue;
    const put = (t, box) => res.push({ s: t, c, box, up: l.up, down: !!down }), ps = parts(s); if (!ps) {
      put(s, l.box); const m = (l.signs || []).filter(r => r.s === '_' || r.s === '^').flatMap(r => r.cs.map(c => { const e = Math.max(c.w, c.h) / 2; return [c.cx - e, c.cy - e, c.cx + e, c.cy + e]; })); if (m.length) res[res.length - 1].marks = m; continue; // dấu gạch dưới nằm ngoài khung chữ
    }
    const [x0, y0, x1, y1] = l.box, all = ps.reduce((k, t) => k + t.length, 0); let k = 0;
    for (const t of ps) { const f0 = k / all, f1 = (k + t.length) / all; k += t.length; put(t, !l.up ? [x0 + (x1 - x0) * f0, y0, x0 + (x1 - x0) * f1, y1] : down ? [x0, y0 + (y1 - y0) * f0, x1, y0 + (y1 - y0) * f1] : [x0, y1 - (y1 - y0) * f1, x1, y1 - (y1 - y0) * f0]); }
  }
  return res;
}
