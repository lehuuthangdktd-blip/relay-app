// Gán chữ trên bản vẽ vào đúng đối tượng: tên phần tử, số chân, tên cực đấu dây, số dây, nhãn nguồn, tham chiếu trang.
import { Grid, DSU, distPointBox, distPointSeg, distBoxBox, hyp } from './geom.js';
import { readRef } from './refs.js';
import { norm, key, sourceOf, looksPin, looksTag, looksWire, wireName, isMeasure, looksAnsi, kindByTag, isResistor, isCoilName } from './labels.js';

const STRIP = /^[-=+]*(?:X[A-Z]{0,3}|TB[A-Z]?|TD|JX|[A-Z]?UD|[A-Z]?CD|[A-Z]?ID|[A-Z]?QD|[A-Z]?YD|[A-Z]?KD|[A-Z]?ZD|[A-Z]?PD|[A-Z]?BD|XT|TER)\d{0,3}[A-Z]?\d{0,2}$/i;

/** Các nút thuộc nét vẽ tay thao tác: cụm nét rất nhỏ, không chạm phần tử nào, nằm sát đầu một nét đứt. */
function grips(an, loose, adj, busy) {
  const { nodes, edges, dashed, u } = an, out = new Set(); if (!dashed?.length) return out;
  for (const l of loose) {
    if (out.has(l.n)) continue; const C = [l.n], b = [l.x, l.y, l.x, l.y]; let ok = true;
    for (let i = 0; i < C.length && ok; i++) { const q = nodes[C[i]]; b[0] = Math.min(b[0], q.x); b[1] = Math.min(b[1], q.y); b[2] = Math.max(b[2], q.x); b[3] = Math.max(b[3], q.y); ok = C.length < 9 && !busy(C[i]) && b[2] - b[0] < 3 * u && b[3] - b[1] < 3 * u; for (const j of adj[C[i]]) { const o = edges[j].a === C[i] ? edges[j].b : edges[j].a; if (!C.includes(o)) C.push(o); } }
    if (ok && dashed.some(s => [[s.x1, s.y1], [s.x2, s.y2]].some(([x, y]) => distPointBox(x, y, b) < 0.5 * u))) for (const n of C) out.add(n);
  }
  return out;
}

/** Tên chân theo tiêu chuẩn, không bao giờ là tên của tiếp điểm hay cuộn dây. */
const STD_PIN = /^(?:A[12]|B[12]|X[12]|[LT][1-6]|[UVW][12]?|\d[LT]\d|COM|NO|NC|PE)$/;

export function nameEverything(an) {
  const { elements, nodes, edges, texts, u } = an;
  const grid = pageGrid(an);
  an.grid = grid;
  texts.forEach((t, i) => { t.i = i; t.n = norm(t.s); t.k = key(t.s); t.use = grid.used.has(i) ? 'grid' : null; t.src = t.use ? null : sourceOf(t.s); t.opt = t.use || !/\d/.test(t.s) ? [] : readRef(t.s); t.ref = t.opt[0]?.sure >= 2 ? t.opt[0] : null; });
  const tg = new Grid(5 * u);
  texts.forEach((t, i) => { if (!t.use) tg.insert(i, ...t.box); });

  // Bậc của nút, đầu dây hở
  const deg = new Int32Array(nodes.length), adj = nodes.map(() => []);
  edges.forEach((e, i) => { deg[e.a]++; deg[e.b]++; adj[e.a].push(i); adj[e.b].push(i); });
  const pinNode = new Uint8Array(nodes.length);
  for (const e of elements) if (e.type !== 'terminal') for (const q of e.pins) pinNode[q.n] = 1;
  const hubNode = new Uint8Array(nodes.length);
  for (const e of elements) if (e.type === 'terminal') hubNode[e.pins[0].n] = 1;
  an.adj = adj;

  // ---- Đầu dây hở: nơi ghi nhãn nguồn, tham chiếu sang trang khác ----
  const loose = [];
  nodes.forEach((n, i) => {
    if (deg[i] !== 1 || pinNode[i] || hubNode[i]) return;
    const e = edges[adj[i][0]], o = nodes[e.a === i ? e.b : e.a];
    const L = hyp(n.x - o.x, n.y - o.y) || 1;
    // bỏ các nét cụt rất ngắn (vạch ký hiệu)
    const on = e.a === i ? e.b : e.a;
    if ((L < 0.8 * u && deg[on] > 2) || (L < 2.2 * u && pinNode[on])) return;
    loose.push({ n: i, x: n.x, y: n.y, dx: (n.x - o.x) / L, dy: (n.y - o.y) / L, bit: L < 1.4 * u && deg[on] === 1 && !pinNode[on] && !hubNode[on] });
  });
  // mũi tên vẽ ở đầu dây: dời điểm nhìn ra ngoài mũi tên
  for (const l of loose) for (const t of an.tris) if (distPointBox(l.x, l.y, t.box) < 0.35 * u && Math.max(t.box[2] - t.box[0], t.box[3] - t.box[1]) < 4 * u) { l.arrow = t; break; }
  // mẩu nét lẻ hở cả hai đầu, nằm ngay trước một đầu dây thật: gạch ngang, thân của ký tự mũi tên, không phải dây. Bản scan còn sót cả dấu gạch dưới, nằm thấp hơn dây
  const side = an.texts.some(t => t.c != null) ? 0.9 * u : 0.3 * u;
  const crumb = l => l.bit && loose.some(q => { const al = (l.x - q.x) * q.dx + (l.y - q.y) * q.dy; return !q.bit && Math.abs((l.x - q.x) * -q.dy + (l.y - q.y) * q.dx) < side && al > 0 && al < 2.6 * u; });
  const bits = new Set(loose.filter(crumb)); for (let i = loose.length - 1; i >= 0; i--) if (bits.has(loose[i])) loose.splice(i, 1);
  // tay bấm, tay xoay của nút ấn và khóa: nét nhỏ đứng riêng ở đầu nét đứt cơ khí, không phải đầu dây, không được nhận tên của nút
  const grip = grips(an, loose, adj, n => pinNode[n] || hubNode[n]); for (let i = loose.length - 1; i >= 0; i--) if (grip.has(loose[i].n)) loose.splice(i, 1);
  an.loose = loose;
  const lg = new Grid(5 * u);
  loose.forEach((l, i) => lg.insert(i, l.x, l.y, l.x, l.y));

  // Dây cũng có thể kết thúc ở một cực đấu dây, hoặc ở một ký hiệu có chữ bên trong: khung mũi tên, ô, vòng tròn ghi số tờ
  const ends = loose.map(l => ({ n: l.n, x: l.x, y: l.y, dx: l.dx, dy: l.dy, box: l.arrow ? l.arrow.box : [l.x, l.y, l.x, l.y], arrow: !!l.arrow, el: -1, l }));
  for (const e of elements) {
    if (!e.pins.length || e.type === 'textgap' || e.type === 'pinbox' || new Set(e.pins.map(q => nodes[q.n].net)).size > 1) continue;
    const n = e.pins[0].n, w = e.box[2] - e.box[0], h = e.box[3] - e.box[1]; if (e.type === 'terminal' ? deg[n] > 1 : w > 30 * u || h > 30 * u || Math.min(w, h) > 9 * u) continue;
    let dx = 0, dy = 0; if (adj[n].length) { const g = edges[adj[n][0]], o = nodes[g.a === n ? g.b : g.a], L = hyp(nodes[n].x - o.x, nodes[n].y - o.y) || 1; dx = (nodes[n].x - o.x) / L; dy = (nodes[n].y - o.y) / L; }
    ends.push({ n, x: nodes[n].x, y: nodes[n].y, dx, dy, box: e.box, arrow: false, el: e.id, term: e.type === 'terminal', flag: !!e.flag });
  }
  const round = new Set((an.bodies || []).filter(b => b.shape === 'c' && b.el >= 0).map(b => b.el)); for (const e of ends) { e.ring = round.has(e.el) && !e.term; e.box1 = e.el >= 0 && elements[e.el].type === 'device' && !elements[e.el].big && elements[e.el].pins.length === 1; }
  an.sources = []; an.refs = collectRefs(an, ends, tg); an.conns = collectConns(an, ends, tg); an.ends = ends;

  const eg = new Grid(5 * u);
  edges.forEach((e, i) => { const a = nodes[e.a], b = nodes[e.b]; eg.insertSeg(i, { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, 0.1 * u); });
  // chỗ người vẽ quen đặt số dây: tính trước để số dây ở sát đầu dây bên cạnh không bị nhận nhầm
  const isLabel = t => !(t.use || t.strip || t.ref || !(looksWire(t.s) && wireName(t.s) || t.src)); let usual = usualGap(an, texts.filter(t => isLabel(t) && /\d{3}/.test(t.s)), eg);
  const usualWire = t => (usual[t.dir] == null ? null : wiresBy(an, t, eg).map(c => ({ ...c, e: Math.abs(c.off - usual[t.dir]) })).filter(c => c.e <= 0.35 * u).sort((a, b) => a.e - b.e)[0] || null);

  // Nhãn đứng ngay đầu dây hở (tiếp nối hướng dây, hoặc ngay trên/dưới đầu dây)
  const endPairs = [];
  texts.forEach((t, i) => {
    if (t.use || (!t.src && (!looksWire(t.s) || isMeasure(t.s) || /^\d{1,2}$/.test(t.n) || usualWire(t)))) return;
    for (const j of lg.query(t.box[0] - 6 * u, t.box[1] - 6 * u, t.box[2] + 6 * u, t.box[3] + 6 * u)) {
      const l = loose[j], { d, along, la } = seenFrom(ends[j], t, u), lim = t.src ? (along ? 4 * u : 1.4 * u) : along && !(t.dir === 'v' && Math.abs(l.dx) > 0.7) ? 2.2 * u : 0; // số dây viết đứng ở cuối một dây ngang là của dây đứng bên cạnh
      if (d <= lim) endPairs.push({ t: i, l: j, s: d / u + la / u * 0.6 + (along ? 0 : 1) + (t.src ? 0 : 1) });
    }
  });
  endPairs.sort((a, b) => a.s - b.s);
  const lblTaken = new Set();
  for (const { t: i, l: j } of endPairs) {
    const t = texts[i], l = loose[j], net = nodes[l.n].net;
    if (t.use || lblTaken.has(j)) continue;
    lblTaken.add(j); t.use = 'end'; (l.labels ||= []).push(t.s); (l.lt ||= []).push(i); t.on = { n: l.n };
    if (t.src) an.sources.push({ n: l.n, net, t: i, s: t.s, ...t.src, end: true });
  }

  // ---- Số dây: chữ viết song song, sát ngay dây dẫn; lặp lại nhiều lần thì gần như chắc chắn là số dây ----
  an.edgeGrid = eg;
  const count = new Map();
  for (const t of texts) {
    if (t.use || !looksWire(t.s)) continue;
    for (const i of eg.query(t.box[0] - u, t.box[1] - u, t.box[2] + u, t.box[3] + u)) {
      const a = nodes[edges[i].a], b = nodes[edges[i].b];
      if (Math.abs(a.x - b.x) > Math.abs(a.y - b.y) !== (t.dir === 'h') || hyp(a.x - b.x, a.y - b.y) < 1.5 * u) continue;
      const q = distPointSeg(t.cx, t.cy, { x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      if (q.d < t.h / 2 + 0.9 * u && q.t > 0 && q.t < 1) { t.along = true; count.set(t.k, (count.get(t.k) || 0) + 1); break; }
    }
  }
  const wirePenalty = t => (count.get(t.k) || 0) >= 2 ? (t.along ? 5 : 3) : t.along ? 1 : 0;

  // ---- Cực đấu dây ----
  const pairs = [];
  for (const e of elements) {
    if (e.type !== 'terminal') continue;
    if (e.txt) { e.tag = e.txt; continue; }
    for (const i of tg.query(e.box[0] - 3 * u, e.box[1] - 3 * u, e.box[2] + 3 * u, e.box[3] + 3 * u)) {
      const t = texts[i];
      if (t.use || t.s.length > 12 || t.ref || / /.test(t.s.trim()) && t.s.length > 8) continue;
      const d = distBoxBox(t.box, e.box) / u;
      if (d > 2.6) continue;
      const sep = /[A-Z]+\d*[:.]\d+/.test(t.n);
      pairs.push({ e, t: i, d, s: d + (sep ? -1.2 : /^:?\d{1,3}[A-Z]?$/.test(t.n) ? 0 : /\d/.test(t.n) ? 0.2 : 1.3) + (t.src ? 1.5 : 0) });
    }
  }
  steadyOffset(pairs, texts, u);
  greedy(pairs, texts, 'terminal');
  // Số cực đứng một mình: ghép với tên hàng kẹp cùng hàng, gần nhất về bên trái (hoặc phía trên)
  const strips = texts.filter(t => !t.use && STRIP.test(t.s));
  for (const e of elements) {
    if (e.type !== 'terminal' || !e.tag || !/^:?\d{1,3}[A-Z]?$/i.test(e.tag)) continue;
    let best = null, bd = 60 * u;
    const ex = (e.box[0] + e.box[2]) / 2, ey = (e.box[1] + e.box[3]) / 2;
    for (const t of strips) {
      const dx = ex - t.cx, dy = ey - t.cy;
      const row = Math.abs(dy) < 2.2 * u && dx > -3 * u ? Math.abs(dx) : Math.abs(dx) < 2.2 * u && dy > -2 * u ? dy * 1.5 : Infinity;
      if (row < bd) { bd = row; best = t; }
    }
    if (best) { e.strip = best.s; e.full = best.s.replace(/^[-=+]+/, '') + ':' + e.tag.replace(/^:/, ''); best.strip = true; }
  }

  // ---- Số chân viết sát chân, dạng chuẩn (13, 14, A1, A2, L1, T1...): nhận trước để không nhầm thành tên thiết bị ----
  const pinPairs = strong => {
    pairs.length = 0;
    for (const e of elements) {
      if (e.type === 'terminal' || e.type === 'textgap' || (strong && (e.big || e.type === 'transformer' || e.type === 'motor'))) continue;
      e.pins.forEach((q, k) => {
        if (q.name) return;
        const n = nodes[q.n];
        for (const i of tg.near(n.x, n.y, 3 * u)) {
          const t = texts[i];
          if (t.use || !looksPin(t.s) || (strong && !/^(?:\d{1,2}|A[12]|[LT][1-6]|\d[LT]\d|[UVW][12]?|X[12]|COM|NO|NC)$/.test(t.n))) continue;
          const d = distPointBox(n.x, n.y, t.box) / u;
          if (d > (strong ? 1.9 : 2.6)) continue;
          pairs.push({ e, k, t: i, s: d + (/^\d{1,2}$|^[AXY][12]$|^\d[LT]\d$/.test(t.n) ? 0 : 0.5) + (t.src ? 0.6 : 0) + (t.h > 1.25 * u ? 1 : 0) + (t.s.length > 2 ? wirePenalty(t) : 0) });
        }
      });
    }
    pairs.sort((a, b) => a.s - b.s);
    for (const p of pairs) { const t = texts[p.t]; if (t.use || p.e.pins[p.k].name || p.s > 4) continue; t.use = 'pin'; p.e.pins[p.k].name = t.s; t.on = { e: p.e.id, k: p.k }; }
  };
  pinPairs(true);

  // ---- Tên phần tử ----
  const boxOf = an.bodies.filter(b => b.shape === 'r').map(b => b.box);
  const inAnyBody = t => boxOf.findIndex(b => t.cx > b[0] && t.cx < b[2] && t.cy > b[1] && t.cy < b[3] && b[2] - b[0] < 0.6 * an.w);
  pairs.length = 0;
  for (const e of elements) {
    if (e.type === 'terminal' || e.type === 'pinbox' || e.type === 'textgap') continue;
    if (e.txt && looksTag(e.txt) && !/^M?\s?\d?~?$/i.test(e.txt) && /\d/.test(e.txt)) { e.tag = e.txt; continue; }
    const R = (e.big ? 3 : 5.5) * u;
    for (const i of tg.query(e.box[0] - R, e.box[1] - R, e.box[2] + R, e.box[3] + R)) {
      const t = texts[i];
      if (t.use || t.ref || !looksTag(t.s)) continue;
      if (['contact', 'coil', 'symbol', 'fuse', 'resistor'].includes(e.type) && STD_PIN.test(t.n)) continue;
      let d = distBoxBox(t.box, e.box) / u;
      const inside = t.cx > e.box[0] && t.cx < e.box[2] && t.cy > e.box[1] && t.cy < e.box[3];
      if (e.big && inside) d = Math.min(3, 0.5 + 0.12 * hyp(t.cx - e.box[0], t.cy - e.box[1]) / u);
      else if (!inside) { const b = inAnyBody(t); if (b >= 0 && !(e.box[0] >= boxOf[b][0] - u && e.box[2] <= boxOf[b][2] + u && e.box[1] >= boxOf[b][1] - u && e.box[3] <= boxOf[b][3] + u)) continue; }
      if (d * u > R) continue;
      const small = t.h < 0.78 * u;
      const strong = /^[-=+]*[A-Z0-9+=]*[A-Z]+\d+[A-Z]?(?:[.\-:/]?\d+)?$/.test(t.n) || /^\d+[A-Z]+\d+$/.test(t.n);
      const cy = Math.abs(t.cy - (e.box[1] + e.box[3]) / 2) / u, cx = Math.abs(t.cx - (e.box[0] + e.box[2]) / 2) / u;
      let s = d + 0.18 * Math.min(cx, cy) + (strong ? 0 : /\d/.test(t.s) ? 0.8 : 1.6) + (small ? 1.6 : 0) + (t.s.length > 10 ? 1 : 0) + (/\s/.test(t.s) ? 0.8 : 0) + (t.src ? 2 : 0) + wirePenalty(t);
      if (inside && /^[-=+]*X[A-Z]{0,2}\d{0,3}[:.]\d{1,3}[A-Z]?$/.test(t.n)) s -= 1.5; // ô hàng kẹp ghi cả tên cực X1:7 lẫn nơi đấu tới K7:14
      if (/^(?:A[12]|B[12]|X[12]|[UVW][12]?|\d?[LT]\d|COM|NO|NC|PE|[A-Z])$/.test(t.n)) s += 2.5; // thường là số chân, tên pha
      pairs.push({ e, t: i, s });
    }
  }
  // bộ nhả nhiệt, từ của áp tô mát: hộp nhỏ nối liền ngay sau tiếp điểm, không phải cuộn dây
  const atNode = new Map();
  for (const e of elements) if (e.type !== 'terminal') for (const q of e.pins) { if (!atNode.has(q.n)) atNode.set(q.n, []); atNode.get(q.n).push(e); }
  const touching = e => e.pins.flatMap(q => { // phần tử nối ngay tại nút, hoặc qua một đoạn dây rất ngắn
    const r = [...(atNode.get(q.n) || [])];
    for (const i of adj[q.n]) if (edges[i].len < 1.6 * u) r.push(...(atNode.get(edges[i].a === q.n ? edges[i].b : edges[i].a) || []));
    return r.filter(z => z !== e);
  });
  for (let pass = 0; pass < 2; pass++) for (const e of elements) if ((e.type === 'coil' || e.type === 'device') && !e.big && e.inner >= 3 && touching(e).some(z => z.type === 'contact' || z.release)) { e.type = 'symbol'; e.release = true; }
  for (const e of elements) if (e.type === 'symbol' && touching(e).some(z => z.type === 'contact' || z.release)) e.release = true;
  const linked = linkPoles(an, touching);
  greedy(pairs.filter(p => p.s < 7.5), texts, 'tag');
  // nhóm nhiều cực chưa có tên: tên thường ghi cạnh tay thao tác, thẳng hàng với nét đứt cơ khí
  for (const g of linked) {
    if (g.some(e => e.tag)) continue;
    const box = g.map(e => e.box).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    let best = null, bd = 11 * u;
    for (const i of tg.query(box[0] - 11 * u, box[1] - 3 * u, box[2] + 11 * u, box[3] + 3 * u)) {
      const t = texts[i];
      if (t.use || t.ref || t.src || !looksTag(t.s) || !/\d/.test(t.s) || STD_PIN.test(t.n) || wirePenalty(t) >= 3) continue;
      const d = distBoxBox(t.box, box);
      if (d < bd) { bd = d; best = t; }
    }
    if (best) { best.use = 'tag'; g[0].tag = best.s; best.on = { e: g[0].id }; }
  }
  // thiết bị đặt tên bằng mã số chức năng (86, 94, 52...): chỉ xét phần tử còn trống tên
  pairs.length = 0;
  for (const e of elements) {
    if (e.tag || !['contact', 'coil', 'lamp', 'symbol', 'device'].includes(e.type) || e.release) continue;
    for (const i of tg.query(e.box[0] - 5 * u, e.box[1] - 2 * u, e.box[2] + 5 * u, e.box[3] + 2 * u)) {
      const t = texts[i];
      if (t.use || t.ref || t.along || t.h < 0.85 * u || !looksAnsi(t.s)) continue;
      const d = distBoxBox(t.box, e.box) / u;
      if (d < 4.5) pairs.push({ e, t: i, s: d + 0.18 * Math.abs(t.cy - (e.box[1] + e.box[3]) / 2) / u });
    }
  }
  greedy(pairs, texts, 'tag');
  pinPairs(false);

  // ---- Nhiều cực của cùng một thiết bị, bộ nhả gắn liền, tiếp điểm nằm trong hộp thiết bị ----
  const mid = e => [(e.box[0] + e.box[2]) / 2, (e.box[1] + e.box[3]) / 2];
  for (const g of linked) {
    // sắp theo vị trí; số chân lặp lại nghĩa là sang thiết bị khác (hai công tắc tơ liên động cơ khí)
    const hz = Math.abs(mid(g[0])[0] - mid(g[g.length - 1])[0]) > Math.abs(mid(g[0])[1] - mid(g[g.length - 1])[1]);
    g.sort((a, b) => mid(a)[hz ? 0 : 1] - mid(b)[hz ? 0 : 1]);
    const parts = [[]], seen = new Set();
    for (const e of g) {
      const names = e.type === 'contact' ? e.pins.map(q => q.name).filter(Boolean) : [];
      if (names.some(x => seen.has(x))) { parts.push([]); seen.clear(); }
      names.forEach(x => seen.add(x)); parts[parts.length - 1].push(e);
    }
    for (const part of parts) {
      const from = (part.some(e => e.tag) ? part : g).filter(e => e.tag);
      if (!from.length) continue;
      for (const e of part) if (!e.tag) { e.tag = [...from].sort((a, b) => distBoxBox(a.box, e.box) - distBoxBox(b.box, e.box))[0].tag; e.sharedTag = true; }
    }
  }
  // tên hộp thiết bị lớn, rồi truyền cho tiếp điểm và ô chân nằm bên trong
  for (const b of an.bodies) {
    if (b.small || b.shape !== 'r' || b.box[2] - b.box[0] > 0.92 * an.w) continue;
    if (b.el >= 0 && elements[b.el].tag) { b.tag = elements[b.el].tag; continue; }
    let best = null, bs = 6;
    for (const i of tg.query(b.box[0], b.box[1] - 3 * u, b.box[2], b.box[3] + 2 * u)) {
      const t = texts[i];
      if (t.use || !looksTag(t.s) || !/\d/.test(t.s) || t.h < 0.8 * u) continue;
      const ins = t.cy > b.box[1] && t.cy < b.box[3], d = Math.min(Math.abs(t.cy - b.box[1]), Math.abs(t.cy - b.box[3])) / u;
      const s = d * (ins ? 0.35 : 1) + 0.06 * Math.min(Math.abs(t.cx - b.box[0]), Math.abs(t.cx - (b.box[0] + b.box[2]) / 2)) / u - (t.h > 1.2 * u ? 1 : 0);
      if (s < bs) { bs = s; best = t; }
    }
    if (best) { best.use = 'tag'; b.tag = best.s; if (b.el >= 0) { elements[b.el].tag = best.s; best.on = { e: b.el }; } }
  }
  const hostOf = e => { // hộp nhỏ nhất có tên, chứa trọn phần tử
    let r = null, ra = Infinity;
    for (const b of an.bodies) {
      if (b.small || !b.tag || b.el === e.id) continue;
      if (e.box[0] < b.box[0] - 0.4 * u || e.box[2] > b.box[2] + 0.4 * u || e.box[1] < b.box[1] - 0.4 * u || e.box[3] > b.box[3] + 0.4 * u) continue;
      const a = (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]); if (a < ra) { ra = a; r = b; }
    }
    return r;
  };
  for (const e of elements) {
    if (e.type === 'textgap') continue;
    const inBox = e.type === 'terminal' || !e.tag || e.type === 'pinbox' ? hostOf(e) : null;
    if (!inBox) continue;
    e.host = inBox.tag;
    if (e.type === 'pinbox') {
      e.pin = e.txt || e.pins.map(q => q.name).find(Boolean) || '';
      if (!e.pin) { // tên chân ghi ở đầu nét vẽ ngắn bên trong hộp
        const ns = e.pins.map(q => nodes[q.n].net), l = loose.find(z => z.labels && ns.includes(nodes[z.n].net) && z.x > inBox.box[0] && z.x < inBox.box[2] && z.y > inBox.box[1] && z.y < inBox.box[3]);
        if (l) { e.pin = l.labels[0]; l.labels = l.lt = null; }
      }
      if (!e.pin) { // ô chân để trống: lấy chữ gần nhất nằm trong hộp thiết bị, thẳng hàng với ô
        const [cx, cy] = mid(e); let bd = 7 * u, bt = null;
        for (const i of tg.near(cx, cy, 7 * u)) { const t = texts[i]; if (t.use || t.s.length > 8 || t.cx < inBox.box[0] || t.cx > inBox.box[2] || t.cy < inBox.box[1] || t.cy > inBox.box[3]) continue; const d = Math.min(Math.abs(t.cx - cx) * 3 + Math.abs(t.cy - cy), Math.abs(t.cy - cy) * 3 + Math.abs(t.cx - cx)); if (d < bd) { bd = d; bt = t; } }
        if (bt) { bt.use = 'pin'; bt.on = { e: e.id }; e.pin = bt.s; }
      } e.tag = inBox.tag; e.full = inBox.tag + (e.pin ? ':' + e.pin : '');
    }
    else if (e.type === 'terminal') { if (e.tag && !/[A-Z].*\d/i.test(e.tag)) e.full = inBox.tag + ':' + e.tag.replace(/^:/, ''); }
    else { e.tag = inBox.tag; e.sharedTag = true; }
  }

  // ---- Khung nét đứt bao quanh một nhóm phần tử (tủ, rơ le): tên khung ghi ở góc trên ----
  an.zones = [];
  for (const b of an.frames || []) {
    const w = b[2] - b[0], h = b[3] - b[1];
    if (w > 0.92 * an.w || Math.min(w, h) < 3 * u) continue;
    let best = null, bs = 5;
    for (const i of tg.query(b[0], b[1] - 2.5 * u, b[2], b[3] + 2.5 * u)) {
      const t = texts[i];
      if (t.use || !looksTag(t.s) || t.h < 0.8 * u || /^[IQEA] ?\d{1,3}[.,]\d$/.test(t.s)) continue; // I 0.0, Q 0.1 là địa chỉ vào ra của PLC, không phải tên thiết bị
      const dy = Math.min(Math.abs(t.cy - b[1]), Math.abs(t.cy - b[3])) / u, s = dy + 0.05 * Math.min(Math.abs(t.box[0] - b[0]), Math.abs(t.cx - (b[0] + b[2]) / 2)) / u + (/\d/.test(t.s) ? 0 : 1) - (t.h > 1.2 * u ? 1 : 0);
      if (s < bs) { bs = s; best = t; }
    }
    if (best) { best.use = 'zone'; an.zones.push({ box: b, tag: best.s }); }
  }
  for (const e of elements) {
    let z = null; for (const q of an.zones) if (e.box[0] > q.box[0] && e.box[2] < q.box[2] && e.box[1] > q.box[1] && e.box[3] < q.box[3] && (!z || q.box[2] - q.box[0] < z.box[2] - z.box[0])) z = q;
    if (z) e.zone = z.tag;
  }

  // hình chữ nhật nằm dọc theo dây: tên cho biết là cầu chì, điện trở hay cuộn dây
  for (const e of elements) if (e.box2) { const k = kindByTag(e.tag); if (k === 'fuse' || k === 'mcb') e.type = 'fuse'; else if (isResistor(e.tag)) e.type = 'resistor'; else if (isCoilName(e.tag)) e.type = 'coil'; }

  // ---- Số dây và nhãn điện thế viết dọc theo dây ----
  an.wireLabels = [];
  usual = usualGap(an, texts.filter(t => isLabel(t) && /\d{2}/.test(t.s)), eg); // tính lại khi tên thiết bị, số chân đã có chủ
  const cands = []; let above = 1, below = 0;
  for (const t of texts) {
    if (!isLabel(t)) continue;
    const fit = usualWire(t);
    if (fit) { cands.push({ t, L: [{ i: fit.i, x: fit.x, y: fit.y, d: 0, side: 0 }] }); continue; }
    const lim = Math.max(t.h / 2, Math.min(t.box[2] - t.box[0], t.box[3] - t.box[1]) / 2) + 1.45 * u, L = [];
    // hướng từ thân chữ xuống chân chữ: chữ đọc từ dưới lên có chân nằm bên phải
    const [nx, ny] = t.dir === 'h' ? [0, 1] : t.ang > 0 ? [-1, 0] : [1, 0];
    for (const i of eg.query(t.box[0] - u, t.box[1] - u, t.box[2] + u, t.box[3] + u)) {
      const a = nodes[edges[i].a], b = nodes[edges[i].b];
      if (hyp(a.x - b.x, a.y - b.y) < 0.6 * u) continue;
      const q = distPointSeg(t.cx, t.cy, { x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      const horiz = Math.abs(a.x - b.x) > Math.abs(a.y - b.y), along = horiz === (t.dir === 'h');
      const d = q.d + (along ? 0 : 1.1 * u); // số dây viết song song với dây của nó
      if (d < lim) L.push({ i, x: q.x, y: q.y, d, side: along ? Math.sign(Math.round(((q.x - t.cx) * nx + (q.y - t.cy) * ny) / (0.15 * u))) : 0 });
    }
    if (!L.length) continue;
    if (L.every(c => c.side > 0)) above++; else if (L.every(c => c.side < 0)) below++;
    cands.push({ t, L });
  }
  // chữ nằm giữa hai dây: chọn dây ở phía mà người vẽ quen đặt, thường là chữ nằm trên dây
  const wrong = below > 2 * above ? 1 : above > 2 * below ? -1 : 0;
  for (const { t, L } of cands) {
    let best = null, bd = Infinity;
    for (const c of L) { const d = c.d + (wrong && c.side === wrong ? 0.95 * u : 0); if (d < bd) { bd = d; best = c; } }
    if (!best) continue;
    t.use = 'wire'; t.on = { edge: best.i, x: best.x, y: best.y };
    const net = nodes[edges[best.i].a].net;
    an.wireLabels.push({ s: t.s, net, edge: best.i, x: best.x, y: best.y, t: t.i });
    if (t.src && !t.src.vague) an.sources.push({ n: edges[best.i].a, net, t: t.i, s: t.s, ...t.src, x: best.x, y: best.y, edge: best.i });
  }

  refsOnWire(an, ends);

  // Tổng hợp nhãn của từng net
  an.netLabels = new Map();
  const put = (net, s) => { if (!an.netLabels.has(net)) an.netLabels.set(net, []); const a = an.netLabels.get(net); if (!a.includes(s)) a.push(s); };
  for (const w of an.wireLabels) put(w.net, w.s);
  for (const l of loose) for (const s of l.labels || []) put(nodes[l.n].net, s);
  return an;
}

/** Các dây chạy song song với chữ t, chữ nằm trong khoảng của dây; off là khoảng cách có dấu, dương khi dây ở phía chân chữ. */
function wiresBy(an, t, eg) {
  const { nodes, edges, u } = an, H = t.dir === 'h', R = 4 * u, r = [], [nx, ny] = H ? [0, 1] : t.ang > 0 ? [-1, 0] : [1, 0];
  for (const i of eg.query(t.box[0] - (H ? 0 : R), t.box[1] - (H ? R : 0), t.box[2] + (H ? 0 : R), t.box[3] + (H ? R : 0))) {
    const a = nodes[edges[i].a], b = nodes[edges[i].b]; if (Math.abs(a.x - b.x) > Math.abs(a.y - b.y) !== H || hyp(a.x - b.x, a.y - b.y) < 1.5 * u) continue;
    const q = distPointSeg(t.cx, t.cy, { x1: a.x, y1: a.y, x2: b.x, y2: b.y }); if (q.t > 0 && q.t < 1 && q.d < R) r.push({ i, x: q.x, y: q.y, off: (q.x - t.cx) * nx + (q.y - t.cy) * ny });
  }
  return r;
}
/**
 * Người vẽ thường đặt số dây cách dây một khoảng cố định. Khi khoảng đó lớn, hoặc các dây sát nhau, dây gần chữ nhất
 * lại là dây bên cạnh. Trả về khoảng quen đặt cho chữ ngang và chữ dọc, null nếu cách "dây gần nhất" đã đúng.
 */
function usualGap(an, list, eg) {
  const { u } = an, out = { h: null, v: null };
  for (const dir of ['h', 'v']) {
    const bin = 0.3 * u, votes = new Map(); let n = 0, close = 0;
    for (const t of list) { if (t.dir !== dir) continue; const L = wiresBy(an, t, eg); if (!L.length) continue; n++; if (L.some(c => Math.abs(c.off) < t.h / 2 + 0.9 * u)) close++; for (const b of new Set(L.flatMap(c => [Math.floor(c.off / bin), Math.ceil(c.off / bin)]))) votes.set(b, (votes.get(b) || 0) + 1); }
    let best = null; for (const [b, c] of votes) if (!best || c > best.c || c === best.c && Math.abs(b) < Math.abs(best.b)) best = { b, c };
    if (best && n >= 6 && best.c >= 0.75 * n && best.c > close && Math.abs(best.b * bin) > 1.4 * u) out[dir] = best.b * bin;
  }
  return out;
}

/** Vị trí của chữ t nhìn từ đầu dây e: khoảng cách d, độ lệch ngang la, along là nằm trên hướng kéo dài của dây. */
function seenFrom(e, t, u) {
  const mx = t.cx - e.x, my = t.cy - e.y, al = mx * e.dx + my * e.dy, la = Math.abs(mx * -e.dy + my * e.dx), half = Math.abs(e.dx) > 0.7 ? (t.box[3] - t.box[1]) / 2 : (t.box[2] - t.box[0]) / 2;
  return { d: distBoxBox(t.box, e.box), la, along: al > 0 && la <= half + 0.8 * u };
}

/** Ký hiệu của đầu nối trang: A, B2, 12. */
export const MARK = /^(?:[A-Z]{1,2}\d{0,2}|\d{1,2})$/;
/** Chữ của đầu nối trang ở mỗi đầu dây: nằm trong khung mũi tên, trong vòng tròn, hoặc đứng ngay sau mũi tên. */
function collectConns(an, ends, tg) {
  const { texts, u } = an, out = [];
  for (const e of ends) {
    if (e.term || !(e.arrow || e.flag || e.ring)) continue;
    let best = null; for (const i of tg.query(e.box[0] - 4 * u, e.box[1] - 4 * u, e.box[2] + 4 * u, e.box[3] + 4 * u)) {
      const t = texts[i]; if (t.use || t.dir === 'o' || t.s.length > 40 || !/[\p{L}\d]/u.test(t.s)) continue;
      const inside = e.el >= 0 && t.cx > e.box[0] && t.cx < e.box[2] && t.cy > e.box[1] && t.cy < e.box[3], v = seenFrom(e, t, u); if (e.el >= 0 ? !inside : !v.along || v.d > 3 * u || v.la > 1.2 * u) continue;
      const d = inside ? 0 : v.d; if (!best || d < best.d) best = { i, d, s: t.s };
    }
    if (best) out.push({ n: e.n, el: e.el, kind: e.flag ? 'flag' : e.ring ? 'ring' : 'arrow', s: best.s, t: best.i, x: e.x, y: e.y, dx: e.dx, dy: e.dy });
  }
  return out;
}

/**
 * Chữ có thể là tham chiếu sang tờ khác ở mỗi đầu dây. Chữ gần như chắc chắn (SH.5, /5.3, 5/C3) được giữ riêng ngay;
 * chữ còn mơ hồ (5.3, 5, T2/A1) chỉ ghi lại làm ứng viên, sheets.js sẽ quyết định khi đã đọc đủ các trang.
 */
function collectRefs(an, ends, tg) {
  const { texts, u, elements } = an, out = [], pairs = [];
  ends.forEach((e, j) => {
    const cap = e.el >= 0 && !e.term, near = [];
    for (const i of tg.query(e.box[0] - 12 * u, e.box[1] - 12 * u, e.box[2] + 12 * u, e.box[3] + 12 * u)) {
      const t = texts[i]; if (t.use || t.dir === 'o') continue;
      const inside = e.el >= 0 && t.cx > e.box[0] - 0.2 * u && t.cx < e.box[2] + 0.2 * u && t.cy > e.box[1] - 0.2 * u && t.cy < e.box[3] + 0.2 * u, v = seenFrom(e, t, u), best = t.opt[0]?.sure ?? -1;
      if (inside) { near.push({ i, t, d: 0, la: 0, along: true, inside }); if (/\d/.test(t.s)) pairs.push({ j, i: [i], s: 0, where: 'in', opt: t.opt, text: t.s }); continue; }
      if (e.l ? v.d > 12 * u : v.d > 7 * u) continue;
      if (v.d < 3.4 * u && (v.along || v.la < 3 * u)) near.push({ i, t, ...v });
      if (!/\d/.test(t.s) || cap && !e.flag && !(e.ring && best >= 2 && MARK.test(norm(elements[e.el].txt || '')))) continue; // chữ cạnh một thiết bị là bảng tra tiếp điểm của nó, không phải chỗ dây sang tờ
      const word = t.opt[0]?.word || t.opt[0]?.tpl[0] === '/', far = e.arrow || e.el >= 0 ? 2 : 1;
      const lim = best >= 2 ? (v.along ? (word ? 6 : 5) * far : 0.8 + 0.7 * far) : best >= 0 || /\d/.test(t.s) ? (v.along ? 2.4 + 2 * far : 0.7 + 0.7 * far) : 0;
      if (v.d <= lim * u) pairs.push({ j, i: [i], s: v.d / u + v.la / u * 0.6 + (v.along ? 0 : 1) - (best >= 2 ? 1.5 : best >= 1 ? 0.5 : 0), where: v.along ? 'along' : 'beside', opt: t.opt, text: t.s });
    }
    // chữ viết hai dòng: "TO SHEET" trên "5", số tờ trên tọa độ ô trong vòng tròn chia đôi
    for (const a of near) for (const b of near) {
      const h = a.t.box[3] - a.t.box[1], gap = b.t.box[1] - a.t.box[3]; if (a === b || a.t.dir !== 'h' || b.t.dir !== 'h' || a.inside !== b.inside || gap < -0.2 * h || gap > 1.5 * h || Math.abs(b.t.h - a.t.h) > 0.35 * a.t.h) continue;
      if (Math.min(Math.abs(a.t.cx - b.t.cx), Math.abs(a.t.box[0] - b.t.box[0]), Math.abs(a.t.box[2] - b.t.box[2])) > 0.6 * u || a.t.ref || b.t.ref) continue;
      const text = a.t.s + '|' + b.t.s, opt = /\d/.test(text) ? readRef(text).map(o => ({ ...o, sure: a.inside || o.word || o.go ? o.sure : Math.min(1, o.sure) })) : []; if (!opt.length || opt[0].sure <= Math.max(a.t.opt[0]?.sure ?? -1, b.t.opt[0]?.sure ?? -1)) continue;
      pairs.push({ j, i: [a.i, b.i], s: Math.min(a.d, b.d) / u - 1, where: a.inside ? 'in' : 'along', opt, text });
    }
  });
  pairs.sort((a, b) => a.s - b.s);
  const taken = new Set(), count = new Map();
  for (const strong of [true, false]) for (const q of pairs) {
    const sure = q.opt[0]?.sure >= 2; if (sure !== strong || q.i.some(i => taken.has(i)) || (count.get(q.j) || 0) >= 4) continue;
    q.i.forEach(i => { taken.add(i); if (sure) texts[i].use = 'ref'; }); count.set(q.j, (count.get(q.j) || 0) + 1);
    const e = ends[q.j]; out.push({ n: e.n, el: e.el, term: !!e.term, arrow: e.arrow, t: q.i, text: q.text, where: q.where, opt: q.opt, dx: e.dx, dy: e.dy });
  }
  // chữ chắc chắn là tham chiếu nhưng đặt xa đầu dây hơn thường lệ: thuộc về đầu dây gần nhất chưa có tham chiếu
  const eg = new Grid(6 * u), has = new Set(out.filter(r => r.opt[0]?.sure >= 2).map(r => r.n)); ends.forEach((e, j) => { if (e.el < 0 || e.term || e.flag) eg.insert(j, ...e.box); });
  texts.forEach((t, i) => {
    if (t.use || t.dir === 'o' || taken.has(i) || !(t.opt[0]?.sure >= 2)) return;
    const l = eg.near(t.cx, t.cy, 16 * u).filter(j => !has.has(ends[j].n)).map(j => ({ j, d: distBoxBox(t.box, ends[j].box) })).sort((a, b) => a.d - b.d); if (!l.length || l[0].d > 4.5 * u || l[1] && l[1].d < l[0].d + 0.8 * u) return;
    const e = ends[l[0].j]; t.use = 'ref'; has.add(e.n); out.push({ n: e.n, el: e.el, term: !!e.term, arrow: e.arrow, t: [i], text: t.s, where: 'far', opt: t.opt, dx: e.dx, dy: e.dy });
  });
  return out;
}

/** Tham chiếu viết dọc theo dây, cách đầu dây một đoạn: lần theo dây thẳng đến đầu dây gần nhất. */
function refsOnWire(an, ends) {
  const { texts, nodes, edges, adj, u } = an, at = new Map(ends.map(e => [e.n, e])), has = new Set(an.refs.filter(r => r.opt[0]?.sure >= 2).map(r => r.n)), seen = new Set(an.refs.flatMap(r => r.t));
  texts.forEach((t, i) => {
    if (seen.has(i) || t.dir === 'o' || !(t.opt[0]?.sure >= 1) || t.use && t.use !== 'wire' && t.use !== 'ref') return;
    const H = t.dir === 'h'; let best = null, bd = t.h / 2 + 1.3 * u;
    for (const k of an.edgeGrid.query(t.box[0] - u, t.box[1] - u, t.box[2] + u, t.box[3] + u)) { const a = nodes[edges[k].a], b = nodes[edges[k].b]; if (Math.abs(a.x - b.x) > Math.abs(a.y - b.y) !== H) continue; const q = distPointSeg(t.cx, t.cy, { x1: a.x, y1: a.y, x2: b.x, y2: b.y }); if (q.d < bd) { bd = q.d; best = k; } }
    if (best === null) return;
    // đi thẳng về hai phía tới khi hết dây
    for (const start of [edges[best].a, edges[best].b]) {
      let n = start, from = best, len = 0;
      for (let step = 0; step < 6; step++) {
        const e = at.get(n); len = Math.abs(H ? nodes[n].x - t.cx : nodes[n].y - t.cy); if (len > 16 * u) break;
        if (e) { if (!has.has(n) && !(e.el >= 0 && !e.term && !e.flag)) { if (t.ref) t.use = 'ref'; an.refs.push({ n, el: e.el, term: !!e.term, arrow: e.arrow, t: [i], text: t.s, where: 'over', opt: t.opt, dx: e.dx, dy: e.dy }); has.add(n); } return; }
        const go = adj[n].filter(k => k !== from && (Math.abs(nodes[edges[k].a].x - nodes[edges[k].b].x) > Math.abs(nodes[edges[k].a].y - nodes[edges[k].b].y)) === H); if (go.length !== 1) break;
        from = go[0]; n = edges[from].a === n ? edges[from].b : edges[from].a;
      }
    }
  });
}

/**
 * Người vẽ thường đặt chữ lệch một phía cố định so với ký hiệu (cùng bên trái hoặc cùng bên phải).
 * Bỏ phiếu độ lệch hay gặp nhất rồi ưu tiên các cặp theo đúng độ lệch đó, tránh gán nhầm sang cực kế bên.
 */
function steadyOffset(pairs, texts, u) {
  if (pairs.length < 4) return;
  const bin = 0.5 * u, votes = new Map(), all = new Set();
  const keysOf = p => {
    const t = texts[p.t], ex = (p.e.box[0] + p.e.box[2]) / 2, ey = (p.e.box[1] + p.e.box[3]) / 2, r = [];
    [['l', t.box[0], t.cy], ['r', t.box[2], t.cy], ['c', t.cx, t.cy], ['t', t.cx, t.box[1]], ['b', t.cx, t.box[3]]].forEach(([k, x, y]) => {
      const a = (x - ex) / bin, b = (y - ey) / bin;
      for (const i of [Math.floor(a), Math.ceil(a)]) for (const j of [Math.floor(b), Math.ceil(b)]) r.push(k + t.dir + i + ',' + j);
    });
    return [...new Set(r)];
  };
  for (const p of pairs) { all.add(p.e.id); p.keys = keysOf(p); for (const k of p.keys) { if (!votes.has(k)) votes.set(k, [new Set(), new Set()]); votes.get(k)[0].add(p.e.id); votes.get(k)[1].add(p.t); } }
  const N = Math.max(6, all.size);
  for (const p of pairs) { let m = 0; for (const k of p.keys) { const v = votes.get(k); m = Math.max(m, Math.min(v[0].size, v[1].size)); } if (m >= 3) p.s -= 2.5 * m / N; }
}

function greedy(pairs, texts, use) {
  pairs.sort((a, b) => a.s - b.s);
  for (const p of pairs) {
    const t = texts[p.t];
    if (t.use || p.e.tag) continue;
    t.use = use; p.e.tag = t.s; p.e.tagText = p.t; t.on = { e: p.e.id };
  }
}

/** Nhóm các tiếp điểm được nối cơ khí bằng nét đứt (cùng một thiết bị). */
function linkPoles(an, touching) {
  const { elements, dashed, u } = an;
  const cs = elements.filter(e => e.type === 'contact');
  if (!cs.length) return [];
  const small = elements.filter(e => (e.type === 'device' || e.type === 'coil' || e.type === 'symbol') && !e.big);
  const nc = cs.length; cs.push(...small);
  const ds = new DSU(cs.length);
  const g = new Grid(6 * u);
  cs.forEach((c, i) => { if (i < nc) g.insert(i, c.box[0] - u, c.box[1], c.box[2] + u, c.box[3]); });
  // gộp các nét đứt rời cùng đường thẳng thành một đoạn dài
  const runs = [];
  for (const o of ['h', 'v']) {
    const a = dashed.filter(s => s.o === o).map(s => (o === 'h' ? { c: (s.y1 + s.y2) / 2, a: Math.min(s.x1, s.x2), b: Math.max(s.x1, s.x2) } : { c: (s.x1 + s.x2) / 2, a: Math.min(s.y1, s.y2), b: Math.max(s.y1, s.y2) })).sort((p, q) => p.c - q.c || p.a - q.a);
    const by = new Map();
    for (const s of a) { const k = Math.round(s.c / (0.1 * u)); if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
    for (const l of by.values()) { l.sort((p, q) => p.a - q.a); let cur = null; for (const s of l) { if (cur && s.a - cur.b < 2.5 * u) cur.b = Math.max(cur.b, s.b); else { cur = { o, ...s }; runs.push(cur); } } }
  }
  for (const r of runs) {
    if (r.b - r.a > 60 * u) continue;
    const box = r.o === 'h' ? [r.a, r.c, r.b, r.c] : [r.c, r.a, r.c, r.b];
    const hit = g.query(box[0] - u, box[1] - u, box[2] + u, box[3] + u).filter(i => {
      const b = cs[i].box, vertical = b[3] - b[1] > b[2] - b[0];
      if ((r.o === 'h') !== vertical) return false; // nét liên động phải vuông góc với trục tiếp điểm
      return r.o === 'h' ? r.c > b[1] && r.c < b[3] && r.a < b[2] + 0.8 * u && r.b > b[0] - 0.8 * u : r.c > b[0] && r.c < b[2] && r.a < b[3] + 0.8 * u && r.b > b[1] - 0.8 * u;
    });
    for (let i = 1; i < hit.length; i++) ds.union(hit[0], hit[i]);
    // cơ cấu truyền động (ô vuông nhỏ) nằm ngay đầu nét đứt
    if (hit.length) for (let i = nc; i < cs.length; i++) {
      const b = cs[i].box, [ex, ey] = r.o === 'h' ? [[r.a, r.b], [r.c, r.c]] : [[r.c, r.c], [r.a, r.b]];
      if ([0, 1].some(k => distPointBox(ex[k], ey[k], b) < 0.6 * u)) ds.union(hit[0], i);
    }
  }
  const idx = new Map(cs.map((c, i) => [c, i]));
  cs.forEach((c, i) => { if (c.type === 'contact' || c.release) for (const z of touching(c)) if (idx.has(z) && (z.release || c.release)) ds.union(i, idx.get(z)); });
  const m = new Map();
  cs.forEach((c, i) => { const r = ds.find(i); if (!m.has(r)) m.set(r, []); m.get(r).push(c); });
  return [...m.values()].filter(a => a.length > 1);
}

/** Đọc lưới tọa độ của khung bản vẽ: hàng số cột sát mép trên/dưới, chữ cái hàng sát mép trái/phải. */
export function pageGrid(an) {
  const { texts, w, h } = an, used = new Set();
  const out = { cols: null, rows: null, used, inner: [...(an.border || [0, 0, w, h])] }; // inner: phần giấy nằm trong khung và trong hàng số cột, chữ cái hàng
  const near = (t, side) => (side === 't' ? t.cy < 0.09 * h : side === 'b' ? t.cy > 0.86 * h : side === 'l' ? t.cx < 0.06 * w : t.cx > 0.94 * w);
  const seq = (list, pos, val, min) => {
    // tìm chuỗi tăng đều
    list.sort((a, b) => pos(a.t) - pos(b.t));
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const run = [list[i]];
      for (let j = i + 1; j < list.length; j++) if (val(list[j].t) === val(run[run.length - 1].t) + 1) run.push(list[j]);
      if (run.length >= min && (!best || run.length > best.length)) {
        const gaps = run.slice(1).map((r, k) => pos(r.t) - pos(run[k].t));
        if (Math.max(...gaps) <= 1.6 * Math.min(...gaps) + 1) best = run;
      }
    }
    return best;
  };
  const byLine = (side, rx, axis) => {
    const m = [];
    texts.forEach((t, i) => { if (near(t, side) && rx.test(t.s)) m.push({ t, i }); });
    // gom các chữ cùng hàng/cột
    const g = new Map();
    for (const q of m) { const c = axis === 'x' ? q.t.cy : q.t.cx; const k = [...g.keys()].find(z => Math.abs(z - c) < 0.8 * q.t.h) ?? c; if (!g.has(k)) g.set(k, []); g.get(k).push(q); }
    return [...g.values()];
  };
  for (const side of ['t', 'b']) for (const l of byLine(side, /^\d{1,2}$/, 'x')) {
    const s = seq(l, t => t.cx, t => +t.s, 5);
    if (s && s[s.length - 1].t.cx - s[0].t.cx > 0.5 * w) { s.forEach(q => used.add(q.i)); if (side === 't') out.inner[1] = Math.max(out.inner[1], ...s.map(q => q.t.box[3])); else out.inner[3] = Math.min(out.inner[3], ...s.map(q => q.t.box[1])); if (!out.cols) out.cols = s.map(q => ({ v: +q.t.s, p: q.t.cx })); }
  }
  for (const side of ['l', 'r']) for (const l of byLine(side, /^[A-Z]$/, 'y')) {
    const s = seq(l, t => t.cy, t => t.s.charCodeAt(0), 3);
    if (s && s[s.length - 1].t.cy - s[0].t.cy > 0.4 * h) { s.forEach(q => used.add(q.i)); if (side === 'l') out.inner[0] = Math.max(out.inner[0], ...s.map(q => q.t.box[2])); else out.inner[2] = Math.min(out.inner[2], ...s.map(q => q.t.box[0])); if (!out.rows) out.rows = s.map(q => ({ v: q.t.s, p: q.t.cy })); }
  }
  return out;
}

/** Ô lưới của một điểm, ví dụ "C7". Rỗng nếu bản vẽ không có lưới. */
export function gridOf(grid, x, y) {
  const pick = (a, p) => a.reduce((b, c) => (Math.abs(c.p - p) < Math.abs(b.p - p) ? c : b)).v;
  return (grid.rows ? pick(grid.rows, y) : '') + (grid.cols ? pick(grid.cols, x) : '');
}

/** Vùng bản vẽ ứng với ô lưới hàng row, cột col. Trả về null khi bản vẽ không có lưới hoặc không có ô đó. */
export function zoneBox(an, row, col) {
  const { cols, rows } = an.grid;
  const span = (a, v, end) => { const q = a?.find(z => z.v === v); if (!q) return null; const g = Math.abs(a[a.length - 1].p - a[0].p) / (a.length - 1) / 2; return [Math.max(0, q.p - g), Math.min(end, q.p + g)]; };
  const X = col == null ? null : span(cols, col, an.w), Y = row ? span(rows, row, an.h) : null;
  return X || Y ? [X ? X[0] : 0, Y ? Y[0] : 0, X ? X[1] : an.w, Y ? Y[1] : an.h] : null;
}
