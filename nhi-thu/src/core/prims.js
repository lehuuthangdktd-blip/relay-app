// Chuẩn hóa nét vẽ thô (từ PDF, DXF, ảnh scan) thành các hình cơ bản để nhận dạng mạch.
// Kết quả: { w, h, u, segs, arcs, circles, rects, tris, flags, dots, texts }
//   u = chiều cao chữ hoa điển hình, là thước đo chung để mọi ngưỡng co giãn theo tỷ lệ bản vẽ.
import { hyp, fitCircle, boxOfPoints, median, Grid, DSU } from './geom.js';
import { fixLegacyVietnamese } from './viet.js';
import { respell } from './respell.js';
import { isFlag, isConvex, drawnArrows } from './arrows.js';

const HALF_PI = Math.PI / 2;

/** Tính hộp bao của chữ từ điểm gốc (chân chữ), bề rộng, chiều cao chữ hoa và góc xoay. */
export function textBox(t) {
  const c = Math.cos(t.ang), s = Math.sin(t.ang);
  const ux = s, uy = -c; // hướng lên của chữ (y màn hình hướng xuống)
  const pts = [[t.x, t.y], [t.x + c * t.w, t.y + s * t.w], [t.x + ux * t.h, t.y + uy * t.h], [t.x + c * t.w + ux * t.h, t.y + s * t.w + uy * t.h]];
  return boxOfPoints(pts);
}

function finishText(t) {
  t.box = textBox(t);
  t.cx = (t.box[0] + t.box[2]) / 2; t.cy = (t.box[1] + t.box[3]) / 2;
  const q = Math.round(t.ang / HALF_PI);
  t.dir = Math.abs(t.ang - q * HALF_PI) < 0.1 ? (q % 2 ? 'v' : 'h') : 'o';
  return t;
}

/** Hai nhãn trọn vẹn đứng sát nhau (X0.6 và X0.7, 901 và 901) thì không ghép làm một. */
const shapeOf = s => s.replace(/[a-zà-ỹđ]/gi, 'A').replace(/\d/g, '9').replace(/(.)\1+/g, '$1');
const twoLabels = (a, b) => a.length >= 3 && b.length >= 3 && /\d/.test(b) && (a === b || shapeOf(a) === shapeOf(b) || (/\d$/.test(a) && /^[A-Z]{1,4}\d*[.:]\d+$/i.test(b)));

/** Ghép các mảnh chữ rời (nhiều phần mềm CAD xuất từng ký tự) và làm sạch chuỗi. */
export function prepTexts(list) {
  const ts = [];
  for (const t of list) {
    const lead = t.s.length - t.s.trimStart().length;
    let s = t.s.replace(/[\u0000-\u001f\u200b-\u200f\ufeff]/g, ''); if (t.c != null) s = respell(s); // c: độ tin khi đọc từ ảnh
    if (!s.trim()) continue;
    const cw = t.w / Math.max(1, t.s.length);
    const o = { ...t, s: s.replace(/\s+/g, ' ').trim() };
    if (lead) { o.x += Math.cos(t.ang) * cw * lead; o.y += Math.sin(t.ang) * cw * lead; o.w -= cw * lead; }
    const tail = t.s.length - t.s.trimEnd().length;
    if (tail) o.w -= cw * tail;
    ts.push(finishText(o));
  }
  fixLegacyVietnamese(ts);
  // Ghép theo từng hướng: sắp theo đường chân chữ rồi theo vị trí chạy chữ.
  const out = [];
  const groups = new Map();
  for (const t of ts) {
    const k = Math.round(t.ang * 20);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  for (const g of groups.values()) {
    const c = Math.cos(g[0].ang), s = Math.sin(g[0].ang);
    for (const t of g) { t._p = t.x * c + t.y * s; t._q = -t.x * s + t.y * c; }
    g.sort((a, b) => a._q - b._q || a._p - b._p);
    const used = new Uint8Array(g.length);
    for (let i = 0; i < g.length; i++) {
      if (used[i]) continue;
      let cur = g[i];
      for (let j = i + 1; j < g.length; j++) {
        const n = g[j];
        if (n._q - cur._q > 0.15 * cur.h) break;
        if (used[j] || Math.abs(n.h - cur.h) > 0.15 * cur.h) continue;
        const gap = n._p - (cur._p + cur.w);
        // chỉ ghép khi sát nhau như trong cùng một từ
        if (gap < -0.3 * cur.h || gap > 0.22 * cur.h) continue;
        if (n._p < cur._p || twoLabels(cur.s, n.s)) continue;
        cur = finishText({ ...cur, s: cur.s + n.s, w: n._p + n.w - cur._p });
        used[j] = 1;
      }
      out.push(cur);
    }
  }
  // Bỏ chữ trùng lặp tuyệt đối (in đè hai lần để làm đậm)
  const seen = new Set();
  return out.filter(t => {
    const k = `${t.s}|${Math.round(t.cx / (0.4 * t.h))}|${Math.round(t.cy / (0.4 * t.h))}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
}

function unitOf(texts, raw) {
  // Lấy mức 75%: tên thiết bị thường to hơn số chân, số dây; tránh cỡ chữ quá nhỏ kéo thước đo xuống.
  const hs = [];
  for (const t of texts) if (t.s.length <= 12 && t.h > 0) hs.push(t.h);
  if (hs.length >= 8) return hs.sort((a, b) => a - b)[Math.floor(hs.length * 0.75)];
  if (raw.unit) return raw.unit;
  if (texts.length) return median(texts.map(t => t.h));
  return Math.max(raw.w, raw.h) / 200;
}

const near = (a, b, e) => Math.abs(a[0] - b[0]) <= e && Math.abs(a[1] - b[1]) <= e;

/** Bỏ điểm trùng và điểm nằm giữa đoạn thẳng. */
function simplify(pts, eps) {
  const r = [];
  for (const p of pts) if (!r.length || !near(p, r[r.length - 1], eps)) r.push(p);
  for (let i = 1; i < r.length - 1;) {
    const [a, b, c] = [r[i - 1], r[i], r[i + 1]];
    const L = hyp(c[0] - a[0], c[1] - a[1]);
    const d = L > 0 ? Math.abs((c[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (c[1] - a[1])) / L : 0;
    const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
    if (L > 0 && d < eps * 0.6 && dot > 0) r.splice(i, 1); else i++;
  }
  return r;
}

/** Nhận dạng cung tròn hoặc đường tròn từ chuỗi điểm. */
function asArc(pts, closed) {
  if (pts.length < 5) return null;
  const f = fitCircle(pts);
  if (!f || !isFinite(f.r) || f.err > 0.07) return null;
  // cung phải quay đều một chiều
  let sweep = 0;
  for (let i = 1; i < pts.length; i++) {
    let d = Math.atan2(pts[i][1] - f.cy, pts[i][0] - f.cx) - Math.atan2(pts[i - 1][1] - f.cy, pts[i - 1][0] - f.cx);
    if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    if (Math.abs(d) > 1.2) return null;
    sweep += d;
  }
  if (closed || Math.abs(sweep) > 5.9) return Math.abs(sweep) > 4.9 || closed ? { ...f, full: true } : null;
  if (Math.abs(sweep) < 0.35) return null;
  return { ...f, full: false, sweep };
}

/** Diện tích đa giác. */
const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length]; a += x0 * y1 - x1 * y0; } return Math.abs(a) / 2; };

/** Chấm nối, mũi tên bị xuất thành nhiều mảnh tam giác nhỏ (DXF đời cũ, một số máy in PDF): ghép lại thành một hình. */
function joinShards(paths, u) {
  const S = [];
  for (const p of paths) if (p.fill && !p.stroke && p.pts.length >= 3 && p.pts.length <= 5) { const b = boxOfPoints(p.pts); if (Math.max(b[2] - b[0], b[3] - b[1]) <= 1.5 * u) S.push(p); }
  if (S.length < 3) return paths;
  const at = new Map(), ds = new DSU(S.length), q = 0.02 * u;
  S.forEach((p, i) => { for (const [x, y] of p.pts) { const k = `${Math.round(x / q)},${Math.round(y / q)}`; if (at.has(k)) ds.union(at.get(k), i); else at.set(k, i); } });
  const G = new Map(); S.forEach((p, i) => { const r = ds.find(i); if (!G.has(r)) G.set(r, []); G.get(r).push(p); });
  const drop = new Set(), add = [];
  for (const g of G.values()) {
    if (g.length < 3) continue;
    const H = hull(g.flatMap(p => p.pts)), b = boxOfPoints(H), A = area(H); if (Math.max(b[2] - b[0], b[3] - b[1]) > 2.6 * u || !A) continue;
    const sum = g.reduce((z, p) => z + area(p.pts), 0); if (Math.abs(sum / A - 1) > 0.15) continue; // các mảnh phải lấp kín hình bao
    g.forEach(p => drop.add(p)); add.push({ ...g[0], pts: H, closed: true, curve: H.length > 6 });
  }
  return add.length ? [...paths.filter(p => !drop.has(p)), ...add] : paths;
}
function hull(P) {
  const S = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), side = L => { const h = []; for (const p of L) { while (h.length > 1) { const a = h[h.length - 2], b = h[h.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break; h.pop(); } h.push(p); } h.pop(); return h; };
  return [...side(S), ...side(S.reverse())];
}

/** Nét thẳng hai đầu tròn mà phần mềm in ra thành hình tô (hay gặp ở nét đứt): trả về hai đầu nét và bề dày, hoặc null. */
function asPill(pts, u) {
  let cx = 0, cy = 0, xx = 0, xy = 0, yy = 0; for (const [x, y] of pts) { cx += x; cy += y; } cx /= pts.length; cy /= pts.length; for (const [x, y] of pts) { xx += (x - cx) ** 2; xy += (x - cx) * (y - cy); yy += (y - cy) ** 2; }
  const t = Math.atan2(2 * xy, xx - yy) / 2, c = Math.cos(t), s = Math.sin(t); let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [x, y] of pts) { const a = (x - cx) * c + (y - cy) * s, b = (y - cy) * c - (x - cx) * s; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
  const L = a1 - a0, w = b1 - b0; if (w > 0.35 * u || L < 2.5 * w || area(pts) < 0.78 * L * w) return null;
  const at = a => [cx + a * c - (b0 + b1) / 2 * s, cy + a * s + (b0 + b1) / 2 * c], a = at(a0 + w / 2), b = at(a1 - w / 2); // bỏ phần đầu tròn thừa ra ngoài hai đầu nét
  if (Math.abs(a[0] - b[0]) < 0.02 * u) a[0] = b[0] = (a[0] + b[0]) / 2; if (Math.abs(a[1] - b[1]) < 0.02 * u) a[1] = b[1] = (a[1] + b[1]) / 2; return { a, b, w };
}

export function normalize(raw) {
  const texts = prepTexts(raw.texts || []);
  const u = unitOf(texts, raw);
  const eps = 0.02 * u;
  const segs = [], arcs = [], circles = [], rects = [], tris = [], flags = [], dots = [];
  let outlineGlyphs = 0;

  const addSeg = (a, b, p, k, tri) => {
    const L = hyp(a[0] - b[0], a[1] - b[1]);
    if (L < eps) return;
    segs.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], lw: p.lw, dash: !!p.dash, k, tri });
  };
  const addCircle = (f, p) => {
    const filled = p.fill || p.lw >= 1.2 * f.r;
    const R = f.r + (p.stroke ? p.lw / 2 : 0);
    if (filled && R <= 0.62 * u) dots.push({ x: f.cx, y: f.cy, r: R });
    else circles.push({ cx: f.cx, cy: f.cy, r: f.r, fill: !!p.fill, dash: !!p.dash });
  };

  const drawn = drawnArrows(raw.paths || [], 4.5 * u), gone = new Set(drawn.flatMap(a => a.ids));
  const paths = drawn.length ? [...raw.paths.filter((_, i) => !gone.has(i)), ...drawn.map(a => ({ pts: a.pts, closed: true, curve: false, stroke: false, fill: true, lw: 0, dash: false }))] : raw.paths || [];
  for (const p of joinShards(paths, u)) {
    let pts = p.pts;
    if (!pts.length) continue;
    const bb = boxOfPoints(pts), bw = bb[2] - bb[0], bh = bb[3] - bb[1];
    const size = Math.max(bw, bh);
    // chấm: nét dài gần bằng 0 nhưng rất dày, hoặc hình tô nhỏ gần vuông/tròn
    if (size <= Math.max(eps, 0.6 * p.lw) && p.stroke) {
      if (p.lw >= 0.18 * u && p.lw <= 1.3 * u) dots.push({ x: (bb[0] + bb[2]) / 2, y: (bb[1] + bb[3]) / 2, r: p.lw / 2 });
      continue;
    }
    const isLoop = p.closed || (pts.length > 3 && near(pts[0], pts[pts.length - 1], eps));

    if (p.fill && !p.stroke) {
      const t = Math.min(bw, bh);
      if (size <= 1.25 * u && t >= 0.5 * size && t > 0.12 * u) {
        const f = pts.length >= 7 ? fitCircle(pts) : null;
        const s4 = simplify(pts, eps);
        if ((f && f.err < 0.25) || s4.length <= 6 && s4.length >= 4) { dots.push({ x: (bb[0] + bb[2]) / 2, y: (bb[1] + bb[3]) / 2, r: size / 2 }); continue; }
      }
      if (t <= 0.35 * u && size > 1.2 * t && pts.length <= 7) { // hình chữ nhật mỏng tô đặc = nét thẳng
        if (bw >= bh) addSeg([bb[0], (bb[1] + bb[3]) / 2], [bb[2], (bb[1] + bb[3]) / 2], { lw: bh }, 'l');
        else addSeg([(bb[0] + bb[2]) / 2, bb[1]], [(bb[0] + bb[2]) / 2, bb[3]], { lw: bw }, 'l');
        continue;
      }
      const pill = pts.length > 7 && size > 0.4 * u ? asPill(pts, u) : null; if (pill) { addSeg(pill.a, pill.b, { lw: pill.w }, 'l'); continue; }
      const s = simplify(pts, eps);
      if (s.length > 1 && near(s[0], s[s.length - 1], eps)) s.pop();
      if (s.length === 3) { tris.push({ pts: s, fill: true, box: bb }); continue; }
      if (s.length === 4 && !p.curve) { // nét xiên có bề dày
        const e = [0, 1, 2, 3].map(i => hyp(s[i][0] - s[(i + 1) % 4][0], s[i][1] - s[(i + 1) % 4][1]));
        const a = e[0] + e[2], b = e[1] + e[3];
        if (Math.min(a, b) < 0.5 * u && Math.max(a, b) > 3 * Math.min(a, b)) {
          const m = (i, j) => [(s[i][0] + s[j][0]) / 2, (s[i][1] + s[j][1]) / 2];
          if (a > b) addSeg(m(1, 2), m(3, 0), { lw: b / 2 }, 'l'); else addSeg(m(0, 1), m(2, 3), { lw: a / 2 }, 'l');
          continue;
        }
      }
      if (size <= 2.2 * u) outlineGlyphs++;
      continue; // hình tô khác: không dẫn điện, bỏ qua
    }

    if (p.curve && !p.mixed || pts.length >= 8) {
      const a = asArc(pts, isLoop);
      if (a) {
        if (a.full) addCircle(a, p);
        else arcs.push({ pts, x1: pts[0][0], y1: pts[0][1], x2: pts[pts.length - 1][0], y2: pts[pts.length - 1][1], cx: a.cx, cy: a.cy, r: a.r, sweep: a.sweep, dash: !!p.dash });
        continue;
      }
      if (isLoop && p.curve && !p.mixed && bw > 0 && bh > 0) { // elip
        const q = bw / bh;
        if (q > 0.35 && q < 2.9) { circles.push({ cx: (bb[0] + bb[2]) / 2, cy: (bb[1] + bb[3]) / 2, r: (bw + bh) / 4, box: bb, fill: !!p.fill, dash: !!p.dash }); continue; }
      }
    }
    const s = p.curve ? pts : simplify(pts, eps);
    if (isLoop) {
      if (s.length > 1 && near(s[0], s[s.length - 1], eps)) s.pop();
      if (s.length === 3 && !p.curve) { const id = tris.length; tris.push({ pts: s, fill: !!p.fill, box: bb, id }); if (!p.fill) for (let i = 0; i < 3; i++) addSeg(s[i], s[(i + 1) % 3], p, 'p', id); continue; }
      if (s.length === 4 && !p.curve) {
        const ax = i => { const a = s[i], b = s[(i + 1) % 4]; return Math.abs(a[0] - b[0]) < 0.06 * u ? 'v' : Math.abs(a[1] - b[1]) < 0.06 * u ? 'h' : 'o'; };
        const o = [0, 1, 2, 3].map(ax).join('');
        if (o === 'hvhv' || o === 'vhvh') {
          if (Math.min(bw, bh) <= 0.18 * u) { // khung quá mỏng = nét đôi
            if (bw >= bh) addSeg([bb[0], (bb[1] + bb[3]) / 2], [bb[2], (bb[1] + bb[3]) / 2], p, 'l'); else addSeg([(bb[0] + bb[2]) / 2, bb[1]], [(bb[0] + bb[2]) / 2, bb[3]], p, 'l');
          } else if (p.fill && size <= 1.1 * u && Math.min(bw, bh) > 0.5 * size) dots.push({ x: (bb[0] + bb[2]) / 2, y: (bb[1] + bb[3]) / 2, r: size / 2 });
          else rects.push({ box: bb, fill: !!p.fill, dash: !!p.dash });
          continue;
        }
      }
      // khung nhiều cạnh khép kín, có chữ bên trong hoặc hình mũi tên: là ký hiệu, không phải dây dẫn
      if (!p.dash && s.length > 4 && bw < 45 * u && bh < 45 * u && Math.min(bw, bh) > 1.1 * u) {
        const flag = !p.curve && isFlag(s, u);
        if (flag || isConvex(s) && Math.min(bw, bh) < 9 * u && texts.some(t => t.cx > bb[0] && t.cx < bb[2] && t.cy > bb[1] && t.cy < bb[3] && t.box[0] > bb[0] - 0.3 * u && t.box[2] < bb[2] + 0.3 * u)) { flags.push({ box: bb, pts: s }); continue; }
      }
      for (let i = 0; i < s.length; i++) addSeg(s[i], s[(i + 1) % s.length], p, p.curve ? 'c' : 'p');
      continue;
    }
    for (let i = 1; i < s.length; i++) addSeg(s[i - 1], s[i], p, p.curve ? 'c' : 'l');
  }
  chainArcs(segs, arcs, circles, dots, u);
  // chấm nối trong DXF thường gồm vòng tròn viền và mảng tô trùng nhau: đó là chấm, không phải cực đấu dây
  for (let i = circles.length - 1; i >= 0; i--) { const c = circles[i], cx = c.x ?? c.cx, cy = c.y ?? c.cy; if (dots.some(d => Math.hypot(d.x - cx, d.y - cy) < 0.2 * u && d.r >= 0.7 * c.r)) circles.splice(i, 1); }
  return { w: raw.w, h: raw.h, u, segs, arcs, circles, rects, tris, flags, dots, texts, outlineGlyphs, imageRatio: raw.imageRatio || 0, slack: raw.slack || 0 };
}

/** Nối các đoạn cực ngắn rời nhau (CAD xuất đường tròn thành nhiều đoạn) thành đường tròn hoặc cung. */
function chainArcs(segs, arcs, circles, dots, u) {
  const small = [];
  for (let i = 0; i < segs.length; i++) { const s = segs[i]; if (!s.dash && hyp(s.x2 - s.x1, s.y2 - s.y1) <= 0.95 * u) small.push(i); }
  if (small.length < 6) return;
  const e = 0.03 * u, key = (x, y) => Math.round(x / e) * 1e7 + Math.round(y / e);
  const ends = new Map();
  const put = (x, y, i) => { const k = key(x, y); const a = ends.get(k); if (a) a.push(i); else ends.set(k, [i]); };
  for (const i of small) { const s = segs[i]; put(s.x1, s.y1, i); put(s.x2, s.y2, i); }
  const get = (x, y) => { // dò cả ô lân cận để tránh rơi vào biên làm tròn
    const out = new Set(), kx = Math.round(x / e), ky = Math.round(y / e);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of ends.get((kx + a) * 1e7 + ky + b) || []) out.add(i);
    return [...out];
  };
  const used = new Set(), drop = new Set();
  for (const i0 of small) {
    if (used.has(i0)) continue;
    used.add(i0);
    const s0 = segs[i0], chain = [[s0.x1, s0.y1], [s0.x2, s0.y2]], ids = [i0];
    const grow = tail => {
      for (;;) {
        const p = tail ? chain[chain.length - 1] : chain[0];
        const c = get(p[0], p[1]).filter(j => !ids.includes(j));
        if (c.length !== 1 || used.has(c[0])) return;
        const s = segs[c[0]];
        const q = Math.abs(s.x1 - p[0]) + Math.abs(s.y1 - p[1]) < Math.abs(s.x2 - p[0]) + Math.abs(s.y2 - p[1]) ? [s.x2, s.y2] : [s.x1, s.y1];
        ids.push(c[0]); used.add(c[0]);
        if (tail) chain.push(q); else chain.unshift(q);
        if (ids.length > 200) return;
      }
    };
    grow(true); grow(false);
    if (ids.length < 5) continue;
    const loop = near(chain[0], chain[chain.length - 1], 2 * e);
    const a = asArc(chain, loop);
    if (!a || a.r > 6 * u) continue;
    ids.forEach(j => drop.add(j));
    if (a.full) {
      const lw = s0.lw || 0;
      if (lw >= 1.2 * a.r && a.r + lw / 2 <= 0.62 * u) dots.push({ x: a.cx, y: a.cy, r: a.r + lw / 2 });
      else circles.push({ cx: a.cx, cy: a.cy, r: a.r, fill: false, dash: false });
    } else arcs.push({ pts: chain, x1: chain[0][0], y1: chain[0][1], x2: chain[chain.length - 1][0], y2: chain[chain.length - 1][1], cx: a.cx, cy: a.cy, r: a.r, sweep: a.sweep, dash: false });
  }
  if (drop.size) { let n = 0; for (let i = 0; i < segs.length; i++) if (!drop.has(i)) segs[n++] = segs[i]; segs.length = n; }
}

/** Đánh dấu nét đứt bị xuất thành nhiều đoạn ngắn rời nhau trên cùng một đường thẳng. */
export function markExplodedDashes(segs, u, circles = []) {
  const cg = new Grid(4 * u);
  circles.forEach((c, i) => cg.insert(i, c.cx, c.cy, c.cx, c.cy));
  // đầu các nét xiên: khe hở có lưỡi tiếp điểm là tiếp điểm nối tiếp nhau, không phải nét đứt
  const bg = new Grid(4 * u), tips = [];
  for (const s of segs) { const dx = Math.abs(s.x1 - s.x2), dy = Math.abs(s.y1 - s.y2), L = Math.hypot(dx, dy); if (L < 0.7 * u || L > 6 * u || Math.min(dx, dy) < 0.12 * L) continue; for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]]) { bg.insert(tips.length, x, y, x, y); tips.push([x, y]); } }
  const blade = (x, y) => bg.near(x, y, 0.3 * u).some(i => Math.hypot(tips[i][0] - x, tips[i][1] - y) <= 0.3 * u);
  const lines = new Map();
  segs.forEach((s, i) => {
    if (s.dash) return;
    const h = Math.abs(s.y1 - s.y2) <= 0.04 * u, v = Math.abs(s.x1 - s.x2) <= 0.04 * u;
    if (!h && !v) return;
    const c = h ? s.y1 : s.x1;
    const k = (h ? 'h' : 'v') + Math.round(c / (0.05 * u));
    if (!lines.has(k)) lines.set(k, []);
    lines.get(k).push({ i, h, c, a: h ? Math.min(s.x1, s.x2) : Math.min(s.y1, s.y2), b: h ? Math.max(s.x1, s.x2) : Math.max(s.y1, s.y2) });
  });
  for (const l of lines.values()) {
    if (l.length < 4) continue;
    l.sort((p, q) => p.a - q.a);
    let run = [l[0]];
    const flush = () => {
      if (run.length >= 4) {
        const gaps = [], lens = [];
        for (let i = 1; i < run.length; i++) gaps.push(run[i].a - run[i - 1].b);
        for (let i = 1; i < run.length - 1; i++) lens.push(run[i].b - run[i].a);
        const gmax = Math.max(...gaps), gmin = Math.min(...gaps), lmax = Math.max(...lens);
        if (gmax <= 1.7 * gmin + 0.05 * u && lmax <= 6 * u) {
          // độ dài phải lặp lại: tối đa 2 cỡ (gạch, chấm)
          const sizes = [];
          for (const L of lens) if (!sizes.some(z => Math.abs(z - L) <= 0.25 * Math.max(z, L) + 0.05 * u)) sizes.push(L);
          if (sizes.length <= 2) for (const r of run) segs[r.i].dash = true;
        }
      }
    };
    for (let i = 1; i < l.length; i++) {
      const p = run[run.length - 1], g = l[i].a - p.b, m = (l[i].a + p.b) / 2;
      // khe hở có vòng tròn nằm giữa là cực đấu dây, không phải nét đứt
      const term = g > 0 && (cg.near(l[i].h ? m : l[i].c, l[i].h ? l[i].c : m, 0.35 * u).length > 0 || (g > 0.8 * u && (l[i].h ? blade(p.b, p.c) || blade(l[i].a, p.c) : blade(p.c, p.b) || blade(p.c, l[i].a))));
      if (!term && g > 0.08 * u && g <= 2.4 * u) run.push(l[i]);
      else { flush(); run = [l[i]]; }
    }
    flush();
  }
}

export { Grid };
