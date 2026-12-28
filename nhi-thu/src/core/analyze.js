// Nhận dạng mạch từ các hình cơ bản: dây dẫn, điểm nối, tiếp điểm, cuộn dây, cầu chì, hàng kẹp...
// Kết quả là đồ thị: nodes (điểm), edges (đoạn dây), elements (phần tử nối các điểm).
import { hyp, Grid, DSU, distPointSeg, distPointBox, segCross, distSegSeg, boxUnion } from './geom.js';
import { markExplodedDashes, textBox } from './prims.js';
import { findArrows } from './arrows.js';

/** Chi phí khi đường dò đi qua từng loại phần tử. Tải (cuộn dây, đèn) rất đắt để đường không đi vòng qua tải khác. */
export const PASS_COST = {
  terminal: 0.2, pinbox: 0.3, link: 0.3, fuse: 0.6, resistor: 0.6, contact: 1, symbol: 1, gap: 4, textgap: 0.4,
  xref: 1.5, samelabel: 3, device: 8, transformer: 25, winding: 60, coil: 60, lamp: 60, motor: 60, load: 60, manual: 0.1,
};

const SIDE = { t: 0, r: 1, b: 2, l: 3 };

export function analyze(p, opt = {}) {
  const u = p.u, W = p.w, H = p.h;
  const J = 0.13 * u;                       // dung sai chạm nhau
  const segsAll = p.segs.map(s => ({ ...s }));
  markExplodedDashes(segsAll, u, p.circles);

  // ---- 1. Phân hướng và gộp các đoạn thẳng hàng ----
  let obl = [], hv = []; const dashed = [];
  for (const s of segsAll) {
    const dx = Math.abs(s.x2 - s.x1), dy = Math.abs(s.y2 - s.y1), L = hyp(dx, dy);
    const o = dy <= Math.max(0.03 * u, 0.012 * L) ? 'h' : dx <= Math.max(0.03 * u, 0.012 * L) ? 'v' : 'o';
    s.o = o; s.L = L;
    if (s.dash && !opt.dashAsWire) { dashed.push(s); continue; }
    if (o === 'o') obl.push(s); else hv.push(s);
  }
  const signs = findArrows({ obl, hv, tris: p.tris, u }), flags = [...(p.flags || []), ...signs.flags];
  if (signs.used.size) { obl = obl.filter(s => !signs.used.has(s)); hv = hv.filter(s => !signs.used.has(s)); }
  // ---- 2. Vòng tròn nhỏ = cực đấu dây (hub), vòng tròn lớn và hình chữ nhật = thân thiết bị ----
  const hubs = [], bodies = [];
  const inner = innerTextIndex(p.texts, u);
  for (const c of p.circles) {
    if (c.dash) continue;
    const txt = c.r > 0.6 * u && c.r < 2.2 * u ? inner(c.cx, c.cy, c.r) : '';
    if (c.r <= 0.86 * u || (c.r <= 1.9 * u && /^\d{1,3}[a-z]?$/i.test(txt))) hubs.push({ x: c.cx, y: c.cy, r: c.r, txt, ends: [] });
    else bodies.push({ shape: 'c', cx: c.cx, cy: c.cy, r: c.r, box: c.box || [c.cx - c.r, c.cy - c.r, c.cx + c.r, c.cy + c.r], ell: !!c.box, pins: [] });
  }
  let rects = dedupeRects([...p.rects.filter(r => !r.dash), ...findRects(hv, u)], u);
  let lines = mergeLines(hv.filter(s => !s.used), u);
  const big = findBrokenRects(lines, hubs, p.dots, obl, u);
  rects = dedupeRects([...rects, ...big.rects], u);
  lines = big.lines;
  const split = splitCells(rects, lines, u, W, H);
  lines = split.lines;
  let border = null;
  for (const r of [...rects, ...split.cells]) {
    const w = r.box[2] - r.box[0], h = r.box[3] - r.box[1];
    if (Math.min(w, h) < 0.35 * u) continue;
    if (w > 0.9 * W && h > 0.7 * H) { if (!border || w * h < (border[2] - border[0]) * (border[3] - border[1])) border = r.box; continue; } // khung bản vẽ
    if (Math.max(w, h) <= 1.35 * u && Math.min(w, h) > 0.6 * Math.max(w, h)) hubs.push({ x: (r.box[0] + r.box[2]) / 2, y: (r.box[1] + r.box[3]) / 2, r: Math.max(w, h) / 2, sq: r.box, txt: '', ends: [] });
    else bodies.push({ shape: 'r', box: r.box, pins: [], cell: !!r.cell });
  }
  for (const f of flags) bodies.push({ shape: 'r', box: f.box, pins: [], flag: true });
  // Hub trùng nhau (vẽ hai vòng) -> giữ một
  hubs.sort((a, b) => b.r - a.r);
  for (let i = 0; i < hubs.length; i++) for (let j = hubs.length - 1; j > i; j--) if (hyp(hubs[i].x - hubs[j].x, hubs[i].y - hubs[j].y) < 0.6 * hubs[i].r) { hubs[i].txt ||= hubs[j].txt; hubs.splice(j, 1); }
  bodies.forEach(b => { b.w = b.box[2] - b.box[0]; b.h = b.box[3] - b.box[1]; b.small = b.w <= 9 * u && b.h <= 9 * u && b.w * b.h <= 50 * u * u; });

  const bodyGrid = new Grid(6 * u);
  bodies.forEach((b, i) => bodyGrid.insert(i, b.box[0] - J, b.box[1] - J, b.box[2] + J, b.box[3] + J));
  const hubGrid = new Grid(4 * u);
  hubs.forEach((h, i) => hubGrid.insert(i, h.x - h.r, h.y - h.r, h.x + h.r, h.y + h.r));

  // ---- 3. Nét nằm gọn trong thân nhỏ là hình trang trí (dấu X của đèn, ký hiệu trong cuộn dây) ----
  const insideSmall = (x1, y1, x2, y2) => {
    const e = 0.05 * u;
    for (const i of bodyGrid.query(Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2))) {
      const b = bodies[i];
      if (!b.small) continue;
      if (b.shape === 'c') { if (hyp(x1 - b.cx, y1 - b.cy) <= b.r + e + (b.ell ? b.r * 0.3 : 0) && hyp(x2 - b.cx, y2 - b.cy) <= b.r + e + (b.ell ? b.r * 0.3 : 0)) return i; }
      else if (Math.min(x1, x2) >= b.box[0] - e && Math.max(x1, x2) <= b.box[2] + e && Math.min(y1, y2) >= b.box[1] - e && Math.max(y1, y2) <= b.box[3] + e) return i;
    }
    return -1;
  };
  const innerStrokes = [];
  const takeInner = s => { const i = insideSmall(s.x1, s.y1, s.x2, s.y2); if (i < 0) return false; s.body = i; innerStrokes.push(s); (bodies[i].inner ||= []).push(s); return true; };
  let L = lines.map(l => (l.o === 'h' ? { o: 'h', x1: l.a, y1: l.c, x2: l.b, y2: l.c, L: l.b - l.a, lw: l.lw } : { o: 'v', x1: l.c, y1: l.a, x2: l.c, y2: l.b, L: l.b - l.a, lw: l.lw })).filter(s => !takeInner(s));
  let O = obl.filter(s => !takeInner(s));
  const arcs = p.arcs.filter(a => !a.dash && !takeInner(a));

  // Chuỗi từ 2 cung trở lên nối đuôi nhau là cuộn dây (biến áp, biến dòng), không phải dây dẫn.
  const { windings, rest: loneArcs } = findWindings(arcs, u);

  // ---- 4. Dây cắt qua thân nhỏ (cầu chì vẽ đè lên dây): cắt dây tại mép thân ----
  L = cutThroughBodies(L, bodies, bodyGrid, u, J);

  // Đầu dây tới được cực tròn: chạm vòng, hoặc hở một chút nhưng chỉ thẳng vào tâm.
  const reach = (x, y, dx, dy) => {
    let best = -1, bd = Infinity;
    for (const i of hubGrid.near(x, y, 0.4 * u)) {
      const h = hubs[i], d = hyp(h.x - x, h.y - y), R = h.sq ? 1.42 * h.r : h.r;
      if (d <= R + J) { if (d < bd) { bd = d; best = i; } continue; }
      if (dx === undefined || d > R + 0.38 * u) continue;
      const al = (h.x - x) * dx + (h.y - y) * dy, la = Math.abs((h.x - x) * -dy + (h.y - y) * dx);
      if (al > 0 && la <= 0.45 * h.r && d < bd) { bd = d; best = i; }
    }
    return best;
  };

  // ---- 5. Tiếp điểm ----
  const ends = [];
  L.forEach((s, i) => {
    const v = s.o === 'v';
    ends.push({ x: s.x1, y: s.y1, dx: v ? 0 : -1, dy: v ? -1 : 0, line: i, k: 0 }, { x: s.x2, y: s.y2, dx: v ? 0 : 1, dy: v ? 1 : 0, line: i, k: 1 });
  });
  const lineGrid = new Grid(5 * u);
  L.forEach((s, i) => lineGrid.insertSeg(i, s, J));
  for (const e of ends) {
    e.hub = -1; e.px = e.x; e.py = e.y; e.ticks = []; e.free = true;
    const h = reach(e.x, e.y, e.dx, e.dy);
    if (h >= 0) { e.hub = h; e.px = hubs[h].x; e.py = hubs[h].y; hubs[h].ends.push(e); }
    for (const j of lineGrid.near(e.x, e.y, J)) {
      if (j === e.line) continue;
      const q = L[j];
      if (distPointSeg(e.x, e.y, q).d > J) continue;
      if (q.o !== L[e.line].o && q.L <= 2.8 * u) e.ticks.push(j); else e.free = false;
    }
  }
  const contacts = findContacts({ L, O, ends, hubs, u, slack: p.slack || 0 });
  const barContacts = findBarContacts({ L, O, ends, u, contacts });
  O = O.filter(s => !s.blade);

  // ---- 6. Dựng đồ thị ----
  const nodes = [], edges = [];
  const nodeGrid = new Grid(2 * u);
  const nodeAt = (x, y, tol = 0.08 * u) => {
    let best = -1, bd = tol;
    for (const i of nodeGrid.near(x, y, tol)) { const d = hyp(nodes[i].x - x, nodes[i].y - y); if (d <= bd) { bd = d; best = i; } }
    if (best >= 0) return best;
    nodes.push({ x, y }); nodeGrid.insert(nodes.length - 1, x, y, x, y);
    return nodes.length - 1;
  };
  const cond = [...L, ...O.map(s => ({ ...s, o: 'o' })), ...loneArcs.map(a => ({ x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2, L: hyp(a.x2 - a.x1, a.y2 - a.y1), o: 'a', pts: a.pts }))];
  const condGrid = new Grid(5 * u);
  cond.forEach((s, i) => condGrid.insertSeg(i, s, J));
  const stops = cond.map(() => []);
  const addStop = (i, t, n) => { stops[i].push({ t, n }); };

  hubs.forEach(h => { h.node = nodeAt(h.x, h.y, 0.02 * u); h.wires = 0; });
  // chấm nối: mọi dây đi qua chấm đều nối với nhau
  for (const d of p.dots) {
    const R = d.r + 0.12 * u, hit = [];
    for (const i of condGrid.near(d.x, d.y, R)) {
      const s = cond[i];
      if (s.pts) continue;
      const q = distPointSeg(d.x, d.y, s);
      if (q.d <= Math.max(0.5 * d.r, 0.12 * u) || (q.d <= R && (q.t === 0 || q.t === 1))) hit.push([i, q.t]);
    }
    if (hit.length < 2) continue;
    const n = nodeAt(d.x, d.y, 0.12 * u);
    nodes[n].dot = true;
    for (const [i, t] of hit) addStop(i, t, n);
  }
  // đầu mút: vào hub, chạm dây khác (chữ T) hoặc chạm đầu mút khác
  cond.forEach((s, i) => {
    for (const k of [0, 1]) {
      const x = k ? s.x2 : s.x1, y = k ? s.y2 : s.y1;
      const h = s.o === 'h' || s.o === 'v' ? reach(x, y, s.o === 'h' ? (k ? 1 : -1) : 0, s.o === 'v' ? (k ? 1 : -1) : 0) : reach(x, y);
      if (h >= 0) { addStop(i, k, hubs[h].node); hubs[h].wires++; continue; }
      const n = nodeAt(x, y, J);
      addStop(i, k, n);
      if (windings.some(w => w.ends.some(q => hyp(q[0] - x, q[1] - y) <= 0.3 * u))) continue; // đầu cuộn dây biến dòng nằm sát dây pha: không phải điểm nối
      for (const j of condGrid.near(x, y, J)) {
        if (j === i || cond[j].pts) continue;
        const q = distPointSeg(x, y, cond[j]);
        if (q.d <= J && q.t > 0 && q.t < 1) addStop(j, q.t, n);
      }
    }
  });
  // hub nằm trên dây liền (cực vẽ đè lên dây)
  hubs.forEach(h => {
    for (const i of condGrid.near(h.x, h.y, J)) {
      if (cond[i].pts) continue;
      const q = distPointSeg(h.x, h.y, cond[i]);
      if (q.d <= Math.max(0.45 * h.r, J) && q.t > 0 && q.t < 1) { addStop(i, q.t, h.node); h.wires += 2; }
    }
  });
  cond.forEach((s, i) => {
    const st = stops[i].sort((a, b) => a.t - b.t);
    for (let k = 1; k < st.length; k++) {
      const a = st[k - 1].n, b = st[k].n;
      if (a === b) continue;
      edges.push({ a, b, len: s.pts ? polyLen(s.pts) : (st[k].t - st[k - 1].t) * s.L, seg: i, o: s.o, pts: s.pts || null });
    }
  });

  // ---- 7. Chân của các thân thiết bị ----
  const deg = new Int32Array(nodes.length);
  for (const e of edges) { deg[e.a]++; deg[e.b]++; }
  const endpointNodes = new Map(); // node -> [{seg, k}]
  cond.forEach((s, i) => { const st = stops[i]; if (!st.length) return; for (const q of [st[0], st[st.length - 1]]) { if (!endpointNodes.has(q.n)) endpointNodes.set(q.n, []); endpointNodes.get(q.n).push(i); } });
  attachPins({ bodies, bodyGrid, nodes, endpointNodes, cond, innerStrokes, nodeAt, hubs, u, J });

  // ---- 8. Phần tử ----
  const elements = [];
  const addEl = e => { e.id = elements.length; elements.push(e); return e; };
  for (const c of contacts) {
    const hs = c.pins.map(e => e.hub); if (c.pins.length !== 2 || hs.some(i => i < 0 || hubs[i].ends.length !== 1) || hs[0] === hs[1]) continue;
    // cạnh vòng tròn có ghi "X1:3" thì đúng là cực hàng kẹp
    if (hs.every(i => { const h = hubs[i]; return (p.texts || []).some(t => /^[-=+]?[A-Z]+\d*[:.]\d+$/i.test(t.s.trim()) && distPointBox(h.x, h.y, textBox(t)) < h.r + 1.1 * u); })) continue;
    hs.forEach(i => { hubs[i].part = true; }); c.rings = hs.map(i => hubs[i].r);
  }
  hubs.forEach((h, i) => {
    if (h.wires < 1 || h.part) return;
    h.el = addEl({ type: 'terminal', pins: [{ n: h.node }], box: [h.x - h.r, h.y - h.r, h.x + h.r, h.y + h.r], txt: h.txt, hub: i }).id;
  });
  for (const c of [...contacts, ...barContacts]) {
    const pins = c.pins.map(e => ({ n: e.hub >= 0 ? hubs[e.hub].node : nodeAt(e.x, e.y, J), dir: [e.dx, e.dy] }));
    if (new Set(pins.map(q => q.n)).size < 2) continue;
    addEl({ type: 'contact', kind: c.kind, pins, box: c.box, links: c.links, rings: !!c.rings });
  }
  for (const w of windings) addEl({ type: 'winding', pins: w.ends.map(q => ({ n: nodeAt(q[0], q[1], 0.3 * u) })), box: w.box, links: [[0, 1]] });
  classifyBodies({ bodies, addEl, nodes, u, inner });

  return finish({ p, u, border, nodes, edges, elements, hubs, bodies, cond, dashed, ends, L, J, nodeAt, tris: [...p.tris, ...signs.arrows] });
}

const polyLen = pts => { let l = 0; for (let i = 1; i < pts.length; i++) l += hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };

function dedupeRects(rs, u) {
  const out = [], e = 0.12 * u;
  for (const r of rs) if (!out.some(q => Math.abs(q.box[0] - r.box[0]) < e && Math.abs(q.box[1] - r.box[1]) < e && Math.abs(q.box[2] - r.box[2]) < e && Math.abs(q.box[3] - r.box[3]) < e)) out.push(r);
  return out;
}

/** Tìm hình chữ nhật vẽ bằng 4 đoạn rời có đầu mút trùng nhau. */
function findRects(hv, u) {
  const e = 0.06 * u, out = [];
  const g = new Grid(2 * u);
  const pts = [];
  hv.forEach((s, i) => { for (const [x, y, k] of [[s.x1, s.y1, 0], [s.x2, s.y2, 1]]) { pts.push({ x, y, i, k }); g.insert(pts.length - 1, x, y, x, y); } });
  const at = (x, y, o) => { const r = []; for (const j of g.near(x, y, e)) { const q = pts[j]; if (hv[q.i].o === o && Math.abs(q.x - x) <= e && Math.abs(q.y - y) <= e) r.push(q); } return r; };
  const other = q => { const s = hv[q.i]; return q.k ? [s.x1, s.y1] : [s.x2, s.y2]; };
  for (let i = 0; i < hv.length; i++) {
    const s = hv[i];
    if (s.o !== 'h' || s.used || s.L < 0.5 * u) continue;
    const a = s.x1 < s.x2 ? [s.x1, s.y1] : [s.x2, s.y2], b = s.x1 < s.x2 ? [s.x2, s.y2] : [s.x1, s.y1];
    let ok = false;
    for (const q of at(a[0], a[1], 'v')) {
      const c = other(q);
      if (c[1] <= a[1] + 0.3 * u) continue;
      for (const r of at(b[0], b[1], 'v')) {
        const d = other(r);
        if (Math.abs(d[1] - c[1]) > e || d[1] <= b[1]) continue;
        for (const t of at(c[0], c[1], 'h')) {
          const f = other(t);
          if (Math.abs(f[0] - d[0]) > e || Math.abs(f[1] - d[1]) > e) continue;
          if (hv[q.i].used || hv[r.i].used || hv[t.i].used) continue;
          out.push({ box: [a[0], a[1], b[0], c[1]], fill: false, lines: true });
          s.used = hv[q.i].used = hv[r.i].used = hv[t.i].used = true; ok = true; break;
        }
        if (ok) break;
      }
      if (ok) break;
    }
  }
  return out;
}

function mergeLines(segs, u) {
  const out = [], e = 0.07 * u, g = 0.07 * u;
  for (const o of ['h', 'v']) {
    const a = segs.filter(s => s.o === o).map(s => (o === 'h'
      ? { c: (s.y1 + s.y2) / 2, a: Math.min(s.x1, s.x2), b: Math.max(s.x1, s.x2), lw: s.lw }
      : { c: (s.x1 + s.x2) / 2, a: Math.min(s.y1, s.y2), b: Math.max(s.y1, s.y2), lw: s.lw })).sort((p, q) => p.c - q.c);
    for (let i = 0; i < a.length;) {
      let j = i;
      while (j < a.length && a[j].c - a[i].c <= e) j++;
      const grp = a.slice(i, j).sort((p, q) => p.a - q.a);
      let cur = null;
      for (const s of grp) {
        if (cur && s.a <= cur.b + g) { if (s.b - s.a > cur.b0 - cur.a0) { cur.c = s.c; cur.a0 = s.a; cur.b0 = s.b; } cur.b = Math.max(cur.b, s.b); cur.lw = Math.max(cur.lw, s.lw); }
        else { cur = { o, c: s.c, a: s.a, b: s.b, a0: s.a, b0: s.b, lw: s.lw || 0 }; out.push(cur); }
      }
      i = j;
    }
  }
  return out;
}

/**
 * Tìm khung thiết bị có cạnh bị các cực tròn cắt thành nhiều khúc, hoặc cạnh dài đã gộp.
 * Vòng dây thật hiếm khi khép kín bằng 4 góc vuông trơn, trừ khi có chấm nối hoặc cực nằm dọc dây.
 */
function findBrokenRects(lines, hubs, dots, obl, u) {
  const e = 0.3 * u, OVER = 1.2 * u;
  const hg = new Grid(4 * u); hubs.forEach((h, i) => hg.insert(i, h.x, h.y, h.x, h.y));
  const dg = new Grid(4 * u); dots.forEach((d, i) => dg.insert(i, d.x, d.y, d.x, d.y));
  const og = new Grid(4 * u); obl.forEach((s, i) => { if (s.L < 3 * u) og.insert(i, Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.max(s.x1, s.x2), Math.max(s.y1, s.y2)); });
  const pt = (o, c, t) => (o === 'h' ? [t, c] : [c, t]);
  // gộp các khúc thẳng hàng cách nhau bởi một cực tròn hoặc dấu ngắt zigzag
  const groups = new Map();
  lines.forEach((l, i) => { const k = l.o + Math.round(l.c / (0.07 * u)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
  const M = [];
  for (const ids of groups.values()) {
    ids.sort((a, b) => lines[a].a - lines[b].a);
    let cur = null;
    for (const i of ids) {
      const l = lines[i];
      if (cur) {
        const gap = l.a - cur.b, mid = pt(l.o, l.c, (l.a + cur.b) / 2);
        let hub = -1, brk = false;
        if (gap > 0 && gap < 3 * u) {
          for (const h of hg.near(...mid, 0.4 * u)) { const q = hubs[h]; if (Math.abs((l.o === 'h' ? q.y : q.x) - l.c) < 0.4 * q.r && gap <= 2 * q.r + 0.8 * u) hub = h; }
          if (hub < 0) { // nét gãy nối liền hai khúc
            const P = pt(l.o, l.c, cur.b), Q = pt(l.o, l.c, l.a);
            const near = og.near(...mid, 0.5 * gap + 0.6 * u).map(j => obl[j]);
            const touch = (s, [x, y]) => hyp(s.x1 - x, s.y1 - y) < 0.25 * u || hyp(s.x2 - x, s.y2 - y) < 0.25 * u;
            brk = near.length >= 2 && near.some(s => touch(s, P)) && near.some(s => touch(s, Q));
          }
        }
        if (hub >= 0 || brk || gap <= 0.07 * u) { cur.b = Math.max(cur.b, l.b); cur.ids.push(i); if (hub >= 0) cur.hubs.push(hub); cur.brk ||= brk; continue; }
      }
      cur = { o: l.o, c: l.c, a: l.a, b: l.b, ids: [i], hubs: [], brk: false }; M.push(cur);
    }
  }
  // cực nằm đúng góc hoặc trên cạnh liền nét
  for (const m of M) for (const h of hg.query(...(m.o === 'h' ? [m.a, m.c - e, m.b, m.c + e] : [m.c - e, m.a, m.c + e, m.b]))) {
    const q = hubs[h], c = m.o === 'h' ? q.y : q.x, t = m.o === 'h' ? q.x : q.y;
    if (Math.abs(c - m.c) < 0.4 * q.r && t > m.a - e && t < m.b + e && !m.hubs.includes(h)) m.hubs.push(h);
  }
  const vg = new Grid(4 * u); // chỉ mục đầu trên của nét đứng, đầu trái của nét ngang
  M.forEach((m, i) => { const [x, y] = pt(m.o, m.c, m.a); vg.insert(i, x, y, x, y); });
  const rects = [], drop = new Set();
  const perp = (h, o) => { // có dây vuông góc tới cực h không
    const q = hubs[h];
    return M.some(m => { // gồm cả dây đi thẳng qua cực vào trong khung
      const t = m.o === 'h' ? q.x : q.y, g = q.r + 0.4 * u;
      return m.o !== o && Math.abs(m.c - (m.o === 'h' ? q.y : q.x)) < 0.5 * q.r + 0.1 * u && t >= m.a - g && t <= m.b + g;
    });
  };
  // đầu nét có thể thừa ra ngoài góc tối đa OVER
  const ok = (end, corner, sign) => { const d = (corner - end) * sign; return d >= -e && d <= OVER; };
  for (const t of M) {
    if (t.o !== 'h' || t.b - t.a < 1.4 * u) continue;
    const L = vg.near(t.a, t.c, OVER + e).map(i => M[i]).filter(m => m.o === 'v' && ok(t.a, m.c, 1) && ok(m.a, t.c, 1) && m.b - m.a >= 1.4 * u);
    if (!L.length) continue;
    const R = vg.near(t.b, t.c, OVER + e).map(i => M[i]).filter(m => m.o === 'v' && ok(t.b, m.c, -1) && ok(m.a, t.c, 1) && m.b - m.a >= 1.4 * u);
    for (const l of L) for (const r of R) {
      if (l === r) continue;
      const lo = Math.min(l.b, r.b);
      const b = vg.near(l.c, lo, OVER + e).map(i => M[i]).find(m => m.o === 'h' && m !== t && ok(m.a, l.c, 1) && ok(m.b, r.c, -1) && ok(l.b, m.c, -1) && ok(r.b, m.c, -1));
      if (!b || b.c - t.c < 1.4 * u) continue;
      const sides = [t, r, b, l];
      if (sides.some(q => q.ids.some(i => drop.has(i)))) continue;
      const box = [l.c, t.c, r.c, b.c];
      const hs = [...new Set(sides.flatMap(q => q.hubs.map(h => h + (q.o === 'h' ? 0 : 0.5))))].map(z => [Math.floor(z), z % 1 ? 'v' : 'h']);
      const np = hs.filter(([h, o]) => perp(h, o)).length;
      if (hs.length && !np) continue;
      const loose = sides.some(q => q.brk) || [[t.a, l.c], [t.b, r.c], [b.a, l.c], [b.b, r.c], [l.a, t.c], [r.a, t.c], [l.b, b.c], [r.b, b.c]].some(([p, q]) => Math.abs(p - q) > e);
      if (loose && np < 3) continue; // khung không khép kín thật: phải có hàng cực đấu dây mới tin
      const onSide = dg.query(box[0] - e, box[1] - e, box[2] + e, box[3] + e).some(i => { const d = dots[i]; return (Math.min(Math.abs(d.x - box[0]), Math.abs(d.x - box[2])) < e && d.y > box[1] - e && d.y < box[3] + e) || (Math.min(Math.abs(d.y - box[1]), Math.abs(d.y - box[3])) < e && d.x > box[0] - e && d.x < box[2] + e); });
      if (onSide) continue;
      sides.forEach(q => q.ids.forEach(i => drop.add(i)));
      rects.push({ box, fill: false, lines: true });
    }
  }
  return { rects, lines: lines.filter((_, i) => !drop.has(i)) };
}

/**
 * Khung lớn được kẻ chia ô (hộp rơ le có hàng ô ghi số chân, hàng kẹp dạng bảng):
 * nét kẻ chạy suốt từ mép này sang mép kia là đường chia ô, không phải dây dẫn.
 */
function splitCells(rects, lines, u, W, H) {
  const e = 0.15 * u, cells = [], drop = new Set();
  for (const r of rects) {
    const w = r.box[2] - r.box[0], h = r.box[3] - r.box[1];
    if ((w <= 9 * u && h <= 9 * u) || (w > 0.9 * W && h > 0.7 * H)) continue;
    const cand = [];
    lines.forEach((l, i) => {
      if (drop.has(i)) return;
      const [c0, c1, t0, t1] = l.o === 'h' ? [r.box[1], r.box[3], r.box[0], r.box[2]] : [r.box[0], r.box[2], r.box[1], r.box[3]];
      if (l.c > c0 + 0.5 * u && l.c < c1 - 0.5 * u && l.a >= t0 - e && l.b <= t1 + e) cand.push(i);
    });
    if (!cand.length) continue;
    const outerTouch = (x, y) => lines.some(l => (l.o === 'h' ? Math.abs(l.c - y) <= e && (Math.abs(l.a - x) <= e || Math.abs(l.b - x) <= e) : Math.abs(l.c - x) <= e && (Math.abs(l.a - y) <= e || Math.abs(l.b - y) <= e))
      && (l.o === 'h' ? l.a < r.box[0] - e || l.b > r.box[2] + e : l.a < r.box[1] - e || l.b > r.box[3] + e));
    const leaf = [];
    const rec = (box, depth) => {
      for (const i of cand) {
        if (drop.has(i)) continue;
        const l = lines[i], hz = l.o === 'h';
        const [c0, c1, t0, t1] = hz ? [box[1], box[3], box[0], box[2]] : [box[0], box[2], box[1], box[3]];
        if (l.c <= c0 + 0.4 * u || l.c >= c1 - 0.4 * u || Math.abs(l.a - t0) > e || Math.abs(l.b - t1) > e) continue;
        if (outerTouch(...(hz ? [l.a, l.c] : [l.c, l.a])) || outerTouch(...(hz ? [l.b, l.c] : [l.c, l.b]))) continue;
        drop.add(i);
        const a = box.slice(), b = box.slice();
        if (hz) { a[3] = l.c; b[1] = l.c; } else { a[2] = l.c; b[0] = l.c; }
        rec(a, depth + 1); rec(b, depth + 1);
        return;
      }
      if (depth) leaf.push(box);
    };
    rec(r.box.slice(), 0);
    for (const b of leaf) cells.push({ box: b, cell: true });
  }
  return { cells, lines: lines.filter((_, i) => !drop.has(i)) };
}

function innerTextIndex(texts, u) {
  const g = new Grid(6 * u);
  texts.forEach((t, i) => g.insert(i, t.cx, t.cy, t.cx, t.cy));
  return (x, y, r) => {
    const a = g.near(x, y, r).map(i => texts[i]).filter(t => hyp(t.cx - x, t.cy - y) <= r * 0.75);
    return a.length ? a.sort((p, q) => hyp(p.cx - x, p.cy - y) - hyp(q.cx - x, q.cy - y))[0].s : '';
  };
}

function findWindings(arcs, u) {
  const windings = [], used = new Set(), e = 0.25 * u;
  const link = (i, x, y) => arcs.findIndex((b, j) => j !== i && !used.has(j) && (hyp(b.x1 - x, b.y1 - y) <= e || hyp(b.x2 - x, b.y2 - y) <= e) && Math.abs(b.r - arcs[i].r) <= 0.35 * arcs[i].r);
  arcs.forEach((a, i) => {
    if (used.has(i) || Math.abs(a.sweep) < 1.4) return;
    const ids = [i], ends = [[a.x1, a.y1], [a.x2, a.y2]];
    used.add(i);
    for (const k of [0, 1]) for (let cur = i;;) {
      const j = link(cur, ...ends[k]);
      if (j < 0) break;
      const b = arcs[j];
      ends[k] = hyp(b.x1 - ends[k][0], b.y1 - ends[k][1]) <= e ? [b.x2, b.y2] : [b.x1, b.y1];
      ids.push(j); used.add(j); cur = j;
    }
    if (ids.length < 2) { used.delete(i); return; }
    let box = null;
    for (const j of ids) for (const [x, y] of arcs[j].pts) box = box ? boxUnion(box, [x, y, x, y]) : [x, y, x, y];
    windings.push({ ends, box, n: ids.length });
  });
  return { windings, rest: arcs.filter((_, i) => !used.has(i)) };
}

/** Dây đi xuyên hoặc đi lấn vào thân nhỏ: bỏ phần nằm trong thân. */
function cutThroughBodies(L, bodies, bodyGrid, u, J) {
  const out = [];
  for (const s of L) {
    const v = s.o === 'v', lo = v ? s.y1 : s.x1, hi = v ? s.y2 : s.x2, c = v ? s.x1 : s.y1;
    let parts = [[lo, hi]];
    for (const i of bodyGrid.query(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.max(s.x1, s.x2), Math.max(s.y1, s.y2))) {
      const b = bodies[i];
      if (!b.small) continue;
      let a0, a1;
      if (b.shape === 'c') {
        const d = Math.abs(c - (v ? b.cx : b.cy));
        const rr = b.ell ? (v ? b.w : b.h) / 2 : b.r;
        if (d >= rr - J) continue;
        const half = (b.ell ? (v ? b.h : b.w) / 2 : b.r) * Math.sqrt(1 - (d / rr) * (d / rr)), m = v ? b.cy : b.cx;
        a0 = m - half; a1 = m + half;
      } else {
        if (c <= (v ? b.box[0] : b.box[1]) + J || c >= (v ? b.box[2] : b.box[3]) - J) continue;
        a0 = v ? b.box[1] : b.box[0]; a1 = v ? b.box[3] : b.box[2];
      }
      const next = [];
      for (const [p, q] of parts) {
        if (q <= a0 + J || p >= a1 - J) { next.push([p, q]); continue; }
        const thru = p < a0 - J && q > a1 + J;
        if (p < a0 - J) next.push([p, a0]);
        if (q > a1 + J) next.push([a1, q]);
        if (thru) b.thru = (b.thru || 0) + 1;
      }
      parts = next;
    }
    for (const [p, q] of parts) if (q - p > 1e-6) out.push(v ? { ...s, y1: p, y2: q, L: q - p } : { ...s, x1: p, x2: q, L: q - p });
  }
  return out;
}

/** Tiếp điểm kiểu IEC: hai đầu dây thẳng hàng, có lưỡi xiên quay quanh một đầu. */
function findContacts({ L, O, ends, hubs, u, slack }) {
  const eg = new Grid(4 * u);
  ends.forEach((e, i) => eg.insert(i, e.px, e.py, e.px, e.py));
  const found = [];
  for (const b of O) {
    if (b.k === 'p' || b.L < 0.7 * u || b.L > 11 * u) continue;
    let best = null;
    for (const k of [0, 1]) {
      const ex = k ? b.x2 : b.x1, ey = k ? b.y2 : b.y1, fx = k ? b.x1 : b.x2, fy = k ? b.y1 : b.y2;
      for (const i of eg.near(ex, ey, 1.3 * u)) {
        const e = ends[i];
        if (hyp(e.px - ex, e.py - ey) > (e.hub >= 0 ? hubs[e.hub].r + 0.3 * u : 0.3 * u) + slack) continue; // slack: ảnh scan cho phép lệch thêm
        if (!e.free && e.hub < 0) continue;
        const vx = fx - e.px, vy = fy - e.py, proj = vx * e.dx + vy * e.dy, lat = vx * -e.dy + vy * e.dx;
        if (proj < 0.42 * b.L || proj < 0.45 * u || Math.abs(lat) < 0.05 * b.L) continue;
        // cực tròn có dây đi tiếp cùng hướng lưỡi thì không phải trục quay
        if (e.hub >= 0 && hubs[e.hub].ends.some(q => q.dx === -e.dx && q.dy === -e.dy)) continue;
        const latMax = Math.max(0.4 * u, 1.25 * Math.abs(lat)), qs = [];
        const cx = e.px + e.dx * proj, cy = e.py + e.dy * proj;
        for (const j of eg.near(cx, cy, Math.max(latMax, 1.3 * proj) + 0.1 * u)) {
          const q = ends[j];
          if (q === e || q.line === e.line || q.dx !== -e.dx || q.dy !== -e.dy) continue;
          if (e.hub >= 0 && q.hub === e.hub) continue;
          const wx = q.px - e.px, wy = q.py - e.py, al = wx * e.dx + wy * e.dy, la = wx * -e.dy + wy * e.dx;
          if (al < 0.3 * proj || al > 2.1 * proj + 0.2 * u || Math.abs(la) > latMax) continue;
          if (!q.free && q.hub < 0) continue;
          let touch = distPointSeg(q.px, q.py, b).d - (q.hub >= 0 ? hubs[q.hub].r : 0);
          for (const t of q.ticks) touch = Math.min(touch, distSegSeg(b, L[t]));
          qs.push({ q, al, la, touch: touch <= 0.22 * u + 0.35 * slack, d: Math.abs(la) + 0.35 * Math.abs(al - proj) });
        }
        if (!qs.length) continue;
        qs.sort((a, c) => a.d - c.d);
        const aligned = qs.find(z => Math.abs(z.la) <= 0.35 * u);
        const touched = qs.filter(z => z.touch).sort((a, c) => a.d - c.d)[0];
        const main = aligned || touched || qs[0];
        const pins = [e, main.q], links = [[0, 1]];
        let kind = main.touch ? 'NC' : 'NO';
        // tiếp điểm chuyển đổi: một đầu chung, hai đầu ra ở hai bên
        const second = qs.find(z => z.q !== main.q && !sameEnd(z.q, main.q, u) && (z.touch !== main.touch || Math.sign(z.la) !== Math.sign(main.la)) && Math.abs(z.la - main.la) > 0.5 * u && Math.abs(z.al - main.al) < 1.5 * u);
        if (second && (main.touch || second.touch || !aligned)) { pins.push(second.q); links.push([0, 2]); kind = 'CO'; }
        const score = main.d + (aligned ? 0 : 1.5 * u);
        if (!best || score < best.score) best = { score, pins, links, kind, blade: b, kinds: kind === 'CO' ? [main.touch ? 'NC' : 'NO', second.touch ? 'NC' : 'NO'] : null };
      }
    }
    if (!best) continue;
    found.push(best);
  }
  // Mỗi cặp đầu dây chỉ nhận một tiếp điểm
  found.sort((a, b) => a.score - b.score);
  const seen = new Set(), out = [];
  for (const c of found) {
    c.blade.blade = true;
    const key = c.pins.map(e => ends.indexOf(e)).sort((a, b) => a - b).join('-');
    if (seen.has(key)) continue;
    seen.add(key);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of [...c.pins.map(e => [e.px, e.py]), [c.blade.x1, c.blade.y1], [c.blade.x2, c.blade.y2]]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    out.push({ ...c, box: [x0, y0, x1, y1] });
  }
  return out;
}

const sameEnd = (a, b, u) => hyp(a.px - b.px, a.py - b.py) < 0.2 * u;

/** Tiếp điểm kiểu ANSI: hai vạch song song -| |-, có gạch chéo là thường đóng. */
function findBarContacts({ L, O, ends, u, contacts }) {
  const used = new Set();
  for (const c of contacts) for (const e of c.pins) used.add(e);
  const bars = [];
  for (const e of ends) {
    if (used.has(e) || e.hub >= 0) continue;
    for (const t of e.ticks) {
      const b = L[t];
      if (b.L < 0.7 * u || b.L > 4.5 * u) continue;
      const m = [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2];
      if (hyp(m[0] - e.x, m[1] - e.y) > 0.2 * b.L) continue;
      bars.push({ e, b, m });
    }
  }
  const out = [], done = new Set();
  for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
    const p = bars[i], q = bars[j];
    if (done.has(i) || done.has(j) || p.b === q.b) continue;
    if (p.e.dx !== -q.e.dx || p.e.dy !== -q.e.dy) continue;
    const wx = q.e.x - p.e.x, wy = q.e.y - p.e.y, al = wx * p.e.dx + wy * p.e.dy, la = Math.abs(wx * -p.e.dy + wy * p.e.dx);
    if (al < 0.2 * u || al > 3 * u || la > 0.25 * u || Math.abs(p.b.L - q.b.L) > 0.35 * p.b.L) continue;
    done.add(i); done.add(j);
    let kind = 'NO';
    for (const s of O) if (s.L < 6 * u && segCross(s, { x1: p.e.x, y1: p.e.y, x2: q.e.x, y2: q.e.y }, 0.1 * u)) { kind = 'NC'; s.blade = true; }
    out.push({ pins: [p.e, q.e], links: [[0, 1]], kind, box: [Math.min(p.b.x1, q.b.x1), Math.min(p.b.y1, q.b.y1), Math.max(p.b.x2, q.b.x2), Math.max(p.b.y2, q.b.y2)] });
  }
  return out;
}

/** Gắn đầu dây chạm mép thân thiết bị thành chân của thân đó. */
function attachPins({ bodies, bodyGrid, nodes, endpointNodes, cond, innerStrokes, nodeAt, hubs, u, J }) {
  const tol = 0.2 * u;
  const onEdge = (b, x, y) => {
    if (b.shape === 'c') {
      if (b.ell) { const k = hyp((x - b.cx) / (b.w / 2), (y - b.cy) / (b.h / 2)); return Math.abs(k - 1) * b.r <= tol ? 0 : -1; }
      return Math.abs(hyp(x - b.cx, y - b.cy) - b.r) <= tol ? 0 : -1;
    }
    const [x0, y0, x1, y1] = b.box;
    if (x < x0 - tol || x > x1 + tol || y < y0 - tol || y > y1 + tol) return -1;
    const d = [Math.abs(y - y0), Math.abs(x - x1), Math.abs(y - y1), Math.abs(x - x0)];
    const m = Math.min(...d);
    return m <= tol ? d.indexOf(m) : -1;
  };
  const inBody = (b, x, y) => (b.shape === 'c' ? hyp(x - b.cx, y - b.cy) < b.r - tol / 2 : x > b.box[0] + tol / 2 && x < b.box[2] - tol / 2 && y > b.box[1] + tol / 2 && y < b.box[3] - tol / 2);
  const area = b => b.w * b.h;
  const contains = (a, b) => a.box[0] <= b.box[0] + tol && a.box[1] <= b.box[1] + tol && a.box[2] >= b.box[2] - tol && a.box[3] >= b.box[3] - tol && area(a) > area(b) * 1.05;
  const add = (b, n, side, inside) => { const q = b.pins.find(z => z.n === n); if (q) { q.inside &&= inside; return; } b.pins.push({ n, side, inside }); };

  const visit = (n, x, y, segs) => {
    const hit = [];
    for (const i of bodyGrid.near(x, y, tol)) { const s = onEdge(bodies[i], x, y); if (s >= 0) hit.push([i, s]); }
    for (const [i, side] of hit) {
      const b = bodies[i];
      const inside = segs.every(s => { const f = hyp(s.x1 - x, s.y1 - y) > hyp(s.x2 - x, s.y2 - y); const k = Math.min(1, 0.6 * u / (s.L || 1)); const mx = f ? s.x2 + (s.x1 - s.x2) * k : s.x1 + (s.x2 - s.x1) * k, my = f ? s.y2 + (s.y1 - s.y2) * k : s.y1 + (s.y2 - s.y1) * k; return inBody(b, mx, my); });
      // đầu dây từ ngoài vào: chỉ tính cho thân nhỏ nhất, bỏ khung lớn bao ngoài
      if (!inside && hit.some(([j]) => j !== i && contains(b, bodies[j]))) continue;
      add(b, n, side, inside);
    }
  };
  for (const [n, ids] of endpointNodes) visit(n, nodes[n].x, nodes[n].y, ids.map(i => cond[i]));
  for (const h of hubs) if (h.wires) visit(h.node, h.x, h.y, [{ x1: h.x, y1: h.y, x2: h.x, y2: h.y, L: 0 }]);
  // nét bên trong thân nhỏ chạm mép: là chân nếu bên kia mép có thân khác hoặc có dây
  for (const s of innerStrokes) for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]]) {
    const b = bodies[s.body];
    const side = onEdge(b, x, y);
    if (side < 0) continue;
    for (const j of bodyGrid.near(x, y, tol)) {
      const c = bodies[j];
      if (j === s.body || contains(c, b) || contains(b, c)) continue;
      const sd = onEdge(c, x, y);
      if (sd < 0) continue;
      if (b.shape === 'r') { const cor = Math.min(hyp(x - b.box[0], y - b.box[1]), hyp(x - b.box[2], y - b.box[1]), hyp(x - b.box[0], y - b.box[3]), hyp(x - b.box[2], y - b.box[3])); if (cor < 0.3 * u) continue; }
      const n = nodeAt(x, y, J);
      add(b, n, side, true); add(c, n, sd, false);
    }
  }
}

function classifyBodies({ bodies, addEl, nodes, u, inner }) {
  // hai vòng tròn giao nhau = máy biến áp, biến điện áp
  const grp = new DSU(bodies.length);
  const cs = bodies.map((b, i) => i).filter(i => bodies[i].shape === 'c');
  for (const i of cs) for (const j of cs) if (i < j) {
    const a = bodies[i], b = bodies[j], d = hyp(a.cx - b.cx, a.cy - b.cy);
    if (d < 0.98 * (a.r + b.r) && d > 0.35 * Math.max(a.r, b.r) && Math.max(a.r, b.r) < 1.6 * Math.min(a.r, b.r)) grp.union(i, j);
  }
  const groups = new Map();
  bodies.forEach((b, i) => { const r = grp.find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); });
  for (const ids of groups.values()) {
    const bs = ids.map(i => bodies[i]);
    const pins = [];
    for (const b of bs) for (const q of b.pins) if (!pins.some(z => z.n === q.n)) pins.push({ ...q });
    const box = bs.map(b => b.box).reduce(boxUnion);
    const b = bs[0];
    if (ids.length > 1) { if (pins.length) { const e = addEl({ type: 'transformer', pins, box }); ids.forEach(i => { bodies[i].el = e.id; }); } continue; }
    if (!pins.length) continue;
    const txt = b.small ? inner(b.box[0] + b.w / 2, b.box[1] + b.h / 2, Math.min(b.w, b.h) / 2) : '';
    let type = 'device', links = null, box2 = false; // box2: chưa chắc là cuộn dây, điện trở hay cầu chì
    if (b.flag) { b.el = addEl({ type, pins, box, txt, links: pins.length === 2 ? [[0, 1]] : [], big: false, inner: 0, flag: true }).id; continue; }
    // ô vuông nhỏ ghi số chân, nằm trong hoặc sát mép hộp thiết bị lớn: là chân của thiết bị đó
    const host = b.shape === 'r' && Math.max(b.w, b.h) <= 4.2 * u && /^(?:[A-Z]{0,3}\d{0,3}[A-Z]?|[+\-~]|PE|[A-Z]{1,2}[+\-]?)$/i.test(txt)
      ? bodies.findIndex(c => {
        if (c === b || c.small || c.shape !== 'r' || c.cell || c.box[0] > b.box[0] + 0.3 * u || c.box[2] < b.box[2] - 0.3 * u || c.box[1] > b.box[1] + 0.3 * u || c.box[3] < b.box[3] - 0.3 * u) return false;
        // ô không ghi chữ thì phải nằm sát mép hộp mới coi là chân
        return !!txt || Math.min(...[0, 1, 2, 3].map(i => Math.abs(c.box[i] - b.box[i]))) < 0.5 * u;
      }) : -1;
    if (host >= 0 || (b.cell && b.small && /^[A-Z]{0,3}\d{1,3}$/i.test(txt))) {
      const l = []; for (let i = 0; i < pins.length; i++) for (let j = i + 1; j < pins.length; j++) l.push([i, j]);
      const e = addEl({ type: 'pinbox', pins, box, txt, links: l, hostIdx: host });
      b.el = e.id; continue;
    }
    if (pins.length === 2) {
      const [p, q] = pins, dx = Math.abs(nodes[p.n].x - nodes[q.n].x), dy = Math.abs(nodes[p.n].y - nodes[q.n].y);
      const vert = dy > dx;
      links = [[0, 1]];
      if (b.shape === 'c') {
        const X = (b.inner || []).filter(s => s.o === 'o' && s.L > 1.2 * b.r).length;
        type = b.thru ? 'link' : /^M/.test(txt) ? 'motor' : X >= 2 ? 'lamp' : 'load';
      } else if (b.small) {
        const along = vert ? b.h : b.w, across = vert ? b.w : b.h;
        const opp = Math.abs(p.side - q.side) === 2;
        if (/^[IUTt]?[<>]+$/.test(txt.replace(/\s/g, ''))) type = 'symbol'; // bộ nhả quá dòng, quá nhiệt trong áp tô mát
        else if (b.thru) type = 'fuse';
        else if (!opp) type = 'device';
        else if (across >= 1.15 * along) type = 'coil';
        // hình chữ nhật nằm dọc theo dây: dẹt là điện trở hoặc cầu chì, dày hơn hoặc có chữ bên trong là cuộn dây; tên thiết bị sẽ quyết định sau
        else if (along >= 1.6 * across) {
          const n = (b.inner || []).length;
          if (/^\d{1,3}$/.test(txt)) { b.el = addEl({ type: 'pinbox', pins, box, txt, links, hostIdx: -1 }).id; continue; } // ô của hàng kẹp vẽ dạng bảng
          if (!txt && n === 1 && b.inner[0].o === 'o') { b.el = addEl({ type: 'contact', kind: 'NO', pins, box, links }).id; continue; } // công tắc vẽ trong ô, ví dụ công tắc từ
          if (!txt && n >= 2) type = 'load'; // điện trở sấy
          else { box2 = true; type = txt || along < 2.3 * across && along >= 1.6 * u ? 'coil' : 'resistor'; }
        }
        else type = b.inner && b.inner.length ? 'symbol' : 'coil';
      }
    } else if (pins.length > 2) {
      // chân thẳng hàng ở hai cạnh đối diện: từng cực của thiết bị nhiều cực
      links = [];
      for (let i = 0; i < pins.length; i++) for (let j = i + 1; j < pins.length; j++) {
        const p = pins[i], q = pins[j];
        if (p.inside || q.inside) continue; // mạch bên trong đã vẽ rõ thì đi theo nét vẽ
        if (b.shape === 'r' ? Math.abs(p.side - q.side) !== 2 : false) continue;
        const v = b.shape === 'c' ? false : p.side === SIDE.t || p.side === SIDE.b;
        const off = v ? Math.abs(nodes[p.n].x - nodes[q.n].x) : Math.abs(nodes[p.n].y - nodes[q.n].y);
        if (b.shape === 'r' && off <= 0.3 * u) links.push([i, j]);
      }
      if (b.thru && b.small) type = 'fuse';
      else if (b.shape === 'c' && /^M/.test(txt)) type = 'motor';
    }
    const e = addEl({ type, pins, box, txt, links, big: !b.small, inner: b.inner ? b.inner.length : 0, box2 });
    b.el = e.id;
  }
}

/** Nối khe hở nhỏ thẳng hàng, tính lưới điện (net) và trả kết quả. */
function finish({ p, u, border, nodes, edges, elements, hubs, bodies, cond, dashed, ends, L, J, nodeAt, tris }) {
  const deg = new Int32Array(nodes.length);
  for (const e of edges) { deg[e.a]++; deg[e.b]++; }
  const elPin = new Uint8Array(nodes.length);
  for (const e of elements) for (const q of e.pins) elPin[q.n] = 1;
  // đầu dây còn hở, thẳng hàng, đối diện nhau
  const free = ends.filter(e => e.hub < 0).map(e => ({ ...e, n: nodeAt(e.x, e.y, J) })).filter(e => deg[e.n] === 1 && !elPin[e.n]);
  // mạch vẽ bên trong thiết bị thường dừng cách ô chân một khe nhỏ: nối vào ô chân mà nó chỉ thẳng tới
  for (const b of elements) {
    if (b.type !== 'pinbox') continue;
    const R = 1.4 * u, [x0, y0, x1, y1] = b.box;
    for (const e of free) {
      if (e.taken || e.x < x0 - R || e.x > x1 + R || e.y < y0 - R || e.y > y1 + R) continue;
      const hit = e.dx ? e.y > y0 && e.y < y1 && (e.dx > 0 ? x0 - e.x : e.x - x1) : e.x > x0 && e.x < x1 && (e.dy > 0 ? y0 - e.y : e.y - y1);
      if (hit === false || hit < -0.1 * u || hit > R || b.pins.some(q => q.n === e.n)) continue;
      e.taken = true; b.pins.push({ n: e.n, inside: true });
      for (let i = 0; i < b.pins.length - 1; i++) b.links.push([i, b.pins.length - 1]);
    }
  }
  for (let i = free.length - 1; i >= 0; i--) if (free[i].taken) free.splice(i, 1);
  const g = new Grid(4 * u);
  free.forEach((e, i) => g.insert(i, e.x, e.y, e.x, e.y));
  const tg = new Grid(6 * u);
  p.texts.forEach((t, i) => tg.insert(i, ...t.box));
  const done = new Set();
  free.forEach((e, i) => {
    if (done.has(i)) return;
    let best = null;
    const R = 14 * u;
    const x1 = e.x + e.dx * R, y1 = e.y + e.dy * R, w = 0.3 * u;
    for (const j of g.query(Math.min(e.x, x1) - w, Math.min(e.y, y1) - w, Math.max(e.x, x1) + w, Math.max(e.y, y1) + w)) {
      const q = free[j];
      if (j === i || done.has(j) || q.dx !== -e.dx || q.dy !== -e.dy || q.line === e.line) continue;
      const al = (q.x - e.x) * e.dx + (q.y - e.y) * e.dy, la = Math.abs((q.x - e.x) * -e.dy + (q.y - e.y) * e.dx);
      if (al <= 0 || la > 0.25 * u) continue;
      if (!best || al < best.al) best = { j, al, q };
    }
    if (!best) return;
    let type = null;
    if (best.al <= 0.4 * u) type = 'join';
    else {
      // dây bị ngắt để viết số hiệu dây vào giữa
      const box = [Math.min(e.x, best.q.x), Math.min(e.y, best.q.y), Math.max(e.x, best.q.x), Math.max(e.y, best.q.y)];
      let cover = 0; const arrow = tris.some(t => [e, best.q].some(z => distPointBox(z.x, z.y, t.box) < 0.35 * u) && Math.max(t.box[2] - t.box[0], t.box[3] - t.box[1]) < 4 * u); // đầu dây có mũi tên: dây sang tờ khác, không phải dây bị ngắt
      if (!arrow) for (const k of tg.query(box[0] - 0.1 * u, box[1] - 0.1 * u, box[2] + 0.1 * u, box[3] + 0.1 * u)) {
        const t = p.texts[k];
        const mid = e.dx ? Math.abs(t.cy - e.y) : Math.abs(t.cx - e.x);
        if (mid > 0.45 * t.h) continue;
        cover += Math.min(e.dx ? t.box[2] : t.box[3], e.dx ? box[2] : box[3]) - Math.max(e.dx ? t.box[0] : t.box[1], e.dx ? box[0] : box[1]);
      }
      if (cover >= 0.55 * best.al) type = 'textgap';
    }
    if (!type) return;
    done.add(i); done.add(best.j);
    if (type === 'join') edges.push({ a: e.n, b: best.q.n, len: best.al, seg: -1, o: 'j' });
    else elements.push({ id: elements.length, type, pins: [{ n: e.n }, { n: best.q.n }], box: [Math.min(e.x, best.q.x), Math.min(e.y, best.q.y), Math.max(e.x, best.q.x), Math.max(e.y, best.q.y)], links: [[0, 1]] });
  });

  const ds = new DSU(nodes.length);
  for (const e of edges) ds.union(e.a, e.b);
  const map = new Map();
  nodes.forEach((n, i) => { const r = ds.find(i); if (!map.has(r)) map.set(r, map.size); n.net = map.get(r); });
  return { w: p.w, h: p.h, u, border, nodes, edges, elements, nets: map.size, texts: p.texts, dashed, frames: dashFrames(p.rects, dashed, u), tris, bodies: bodies.map(b => ({ box: b.box, shape: b.shape, small: b.small, el: b.el ?? -1 })) };
}

/** Khung nét đứt: hình chữ nhật vẽ liền, hoặc ghép từ bốn cạnh nét đứt rời. */
function dashFrames(rects, dashed, u) {
  const out = rects.filter(r => r.dash).map(r => r.box);
  const runs = { h: [], v: [] };
  for (const o of ['h', 'v']) {
    const a = dashed.filter(s => s.o === o).map(s => (o === 'h' ? { c: (s.y1 + s.y2) / 2, a: Math.min(s.x1, s.x2), b: Math.max(s.x1, s.x2) } : { c: (s.x1 + s.x2) / 2, a: Math.min(s.y1, s.y2), b: Math.max(s.y1, s.y2) })).sort((p, q) => p.c - q.c);
    a.forEach((s, i) => { s.k = i && s.c - a[i - 1].c < 0.05 * u ? a[i - 1].k : i; }); a.sort((p, q) => p.k - q.k || p.a - q.a); // cùng một cạnh nhưng tọa độ lệch nhau vài phần nghìn
    for (const s of a) { const l = runs[o].findLast(r => Math.abs(r.c - s.c) < 0.12 * u && s.a - r.b < 2.5 * u && s.a >= r.a - 0.1 * u); if (l) { l.gap = Math.max(l.gap, s.a - l.b); l.len = Math.max(l.len, s.b - s.a); l.n++; l.b = Math.max(l.b, s.b); } else runs[o].push({ ...s, gap: 0, len: s.b - s.a, n: 1 }); }
    runs[o] = runs[o].filter(r => r.b - r.a > 3 * u);
  }
  if (runs.h.length * runs.h.length * runs.v.length > 4e6) return out;
  // nét đứt tách thành nhiều đoạn rời: đoạn gập ở góc khung có thể đã mất, cạnh hụt đi tới một gạch và một khe
  const near = (x, y, ...l) => Math.abs(x - y) < 1.2 * u + Math.max(...l.map(r => (r.n > 2 ? Math.min(2.4 * u, r.gap + r.len) : 0)));
  for (let i = 0; i < runs.h.length; i++) for (let j = i + 1; j < runs.h.length; j++) {
    const p = runs.h[i], q = runs.h[j], t = Math.min(p.c, q.c), b = Math.max(p.c, q.c);
    if (!near(p.a, q.a, p, q) || !near(p.b, q.b, p, q) || b - t < 3 * u) continue;
    const side = x => runs.v.filter(v => near(v.c, x, p, q) && near(v.a, t, v) && near(v.b, b, v)).sort((v, w) => Math.abs(v.c - x) - Math.abs(w.c - x))[0], l = side(Math.min(p.a, q.a)), r = side(Math.max(p.b, q.b)); if (l && r && l !== r) out.push([l.c, t, r.c, b]);
  }
  return out;
}
