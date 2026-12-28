// Vẽ trang có cấu trúc thô (DXF, bản vẽ mẫu) lên canvas, và vẽ lớp đánh dấu đường mạch.
import { hyp } from '../core/geom.js';
import { refBox } from '../core/model.js';
import { INKS } from '../core/ink.js';
import { CAP } from '../core/font-data.js';

export const INK = { feed: '#e6261f', back: '#0a5cff', other: '#f29a96', warn: '#ffb400', dark: '#0b0b0c', page: '#6d28d9' };

/** Gom nét cùng kiểu vào một Path2D để vẽ nhanh. */
function compile(raw) {
  const g = new Map();
  for (const p of raw.paths) {
    if (p.pts.length < 2) continue;
    const k = `${p.fill ? 1 : 0}|${p.stroke ? Math.round((p.lw || 0) * 20) / 20 : ''}|${p.dash ? 1 : 0}|${p.c || ''}`;
    let o = g.get(k); if (!o) g.set(k, (o = { path: new Path2D(), fill: p.fill, stroke: p.stroke, lw: p.lw || 0, dash: p.dash, c: INKS[p.c] || '#111' }));
    p.pts.forEach(([x, y], i) => (i ? o.path.lineTo(x, y) : o.path.moveTo(x, y)));
    if (p.closed) o.path.closePath();
  }
  return [...g.values()];
}

/** t: { s, x, y } là phép biến đổi từ đơn vị bản vẽ sang điểm ảnh của canvas. raw.face: sơ đồ trích, có màu và dùng phông của ứng dụng. */
export function paintRaw(ctx, raw, t) {
  raw._c ||= compile(raw);
  ctx.save();
  ctx.setTransform(t.s, 0, 0, t.s, t.x, t.y);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const q = raw.w / 420, dash = raw.face ? [1.6, 1.1] : [3 * q, 2 * q], cap = raw.face ? CAP / 1000 : 0.716;
  for (const g of raw._c) {
    ctx.strokeStyle = ctx.fillStyle = g.c; if (g.fill) ctx.fill(g.path, 'evenodd');
    if (g.stroke) { ctx.lineWidth = Math.max(g.lw, 0.9 / t.s); ctx.setLineDash(g.dash ? dash : []); ctx.stroke(g.path); }
  }
  ctx.setLineDash([]); ctx.textBaseline = 'alphabetic';
  for (const m of raw.texts) {
    const px = m.h * t.s;
    if (px < 1.6) continue;
    const c = Math.cos(m.ang) * t.s, s = Math.sin(m.ang) * t.s, size = m.h / cap;
    ctx.fillStyle = INKS[m.c] || '#111'; ctx.font = raw.face ? `${m.b ? 600 : 400} 100px "Be Vietnam Pro", Arial, sans-serif` : '100px Arial, "Liberation Sans", sans-serif';
    m._w ||= ctx.measureText(m.s).width / 100 || 1;
    const k = m.w / (m._w * size); // ép vừa bề rộng chữ trong file
    ctx.setTransform(c * k * size / 100, s * k * size / 100, -s * size / 100, c * size / 100, m.x * t.s + t.x, m.y * t.s + t.y);
    ctx.fillText(m.s, 0, 0);
  }
  ctx.restore();
}

/** Điểm gấp khúc của một đoạn mạch, theo thứ tự đi từ nguồn. */
export function segPoints(M, seg) {
  if (seg.gap) return seg.gap.map(n => [M.nodes[n].x, M.nodes[n].y]);
  const out = [];
  for (const h of seg.edges) {
    const e = M.edges[h.i], a = M.nodes[h.from], b = M.nodes[h.to];
    if (!out.length) out.push([a.x, a.y]);
    if (e.pts) { const p = hyp(e.pts[0][0] - a.x, e.pts[0][1] - a.y) <= hyp(e.pts[e.pts.length - 1][0] - a.x, e.pts[e.pts.length - 1][1] - a.y) ? e.pts : [...e.pts].reverse(); out.push(...p.slice(1, -1)); }
    out.push([b.x, b.y]);
  }
  return out;
}

export const lengthOf = p => p.slice(1).reduce((s, q, i) => s + hyp(q[0] - p[i][0], q[1] - p[i][1]), 0);
/** Điểm nằm ở tỷ lệ f dọc theo đường gấp khúc. */
export function along(p, f) {
  let L = lengthOf(p) * f;
  for (let i = 1; i < p.length; i++) { const d = hyp(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (L <= d || i === p.length - 1) { const t = d ? Math.min(1, L / d) : 0; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t, Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0])]; } L -= d; }
  return [...p[0], 0];
}

const poly = (c, p, t) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x * t.s + t.x, y * t.s + t.y) : c.moveTo(x * t.s + t.x, y * t.s + t.y))); };
const boxPath = (c, b, t, m) => { const x = b[0] * t.s + t.x - m, y = b[1] * t.s + t.y - m, w = (b[2] - b[0]) * t.s + 2 * m, h = (b[3] - b[1]) * t.s + 2 * m; c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, Math.min(7, w / 4, h / 4)) : c.rect(x, y, w, h); };

/** Các nét nối hai chân của phần tử mà mạch đi qua. */
function through(M, st) {
  const r = [];
  for (const id of st.els) { const e = M.els[id]; if (e.pins.length < 2) continue; const a = e.pins.find(q => q.name && q.name === st.pinIn), b = e.pins.find(q => q.name && q.name === st.pinOut && q !== a); const [p, q] = a && b ? [a, b] : [e.pins[0], e.pins[1]]; if (e.big && !(a && b)) continue; r.push([[M.nodes[p.n].x, M.nodes[p.n].y], [M.nodes[q.n].x, M.nodes[q.n].y]]); }
  return r;
}

/**
 * Lớp đánh dấu trên trang p.
 * o: { M, main, others, back, step, u, font, veil } với main, back là đường mạch lấy từ trace().
 */
export function paintTrace(c, t, p, o) {
  const { M, main, others = [], back } = o, an = M.pages[p];
  if (!an) return;
  const u = an.u, k = u * t.s; // k: cỡ chữ của bản vẽ tính ra điểm ảnh màn hình
  const paths = [main, back].filter(Boolean);
  const W = an.w * t.s, H = an.h * t.s;
  const pts = new Map(), P = g => { if (!pts.has(g)) pts.set(g, segPoints(M, g)); return pts.get(g); };
  // chữ thuộc về đường mạch (tên phần tử, số chân, số dây): giữ rõ và không để số thứ tự đè lên
  const elOn = new Set(), edOn = new Set(), ndOn = new Set(), N0 = M.firstNode[p]; let base = 0; for (let i = 0; i < p; i++) base += M.pages[i]?.edges.length || 0;
  const local = i => (M.edges[i].src ?? i) - base; // đoạn dây trên trang ứng với đoạn trong mô hình (có thể đã tách tại chỗ ghi số dây)
  for (const r of paths) { for (const s of r.steps) if (s.p === p) for (const id of s.els || (s.el != null ? [s.el] : [])) elOn.add(M.els[id].local); for (const g of r.segs) if (g.p === p) for (const e of g.edges) { edOn.add(local(e.i)); ndOn.add(e.from - N0); ndOn.add(e.to - N0); } }
  const labels = an.texts.filter(x => x.on && ((x.on.e !== undefined && elOn.has(x.on.e)) || (x.on.edge !== undefined && edOn.has(x.on.edge)) || (x.on.n !== undefined && ndOn.has(x.on.n)))).map(x => x.box);
  for (const r of paths) for (const s of r.steps) if (s.kind === 'jump' && s.ref !== undefined) for (const q of [M.refs[s.ref], M.refs[M.refs[s.ref].to?.ref]]) if (q?.p === p) labels.push(refBox(M, q)); // chữ chỉ sang trang trên đường mạch
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  if (paths.length) {
    // làm mờ bản vẽ, chừa vùng quanh đường mạch và phần tử trên đường
    c.fillStyle = `rgba(255,255,255,${o.veil ?? 0.62})`; c.fillRect(t.x, t.y, W, H);
    c.globalCompositeOperation = 'destination-out'; c.strokeStyle = c.fillStyle = '#000'; c.lineWidth = Math.max(9, 1.8 * k);
    for (const r of paths) {
      for (const g of r.segs) if (g.p === p) { poly(c, P(g), t); c.stroke(); }
      for (const s of r.steps) if (s.p === p) for (const id of s.els || (s.el != null ? [s.el] : [])) { boxPath(c, M.els[id].box, t, 0.9 * k); c.fill(); }
      if (r.source.p === p) { c.beginPath(); c.arc(r.source.x * t.s + t.x, r.source.y * t.s + t.y, 1.6 * k, 0, 7); c.fill(); }
    }
    for (const b of labels) { boxPath(c, b, t, 0.35 * k); c.fill(); }
    c.globalCompositeOperation = 'source-over';
  }
  const lw = Math.min(6, Math.max(2.6, 0.34 * k));
  const draw = (r, color, w, dim) => {
    for (const g of r.segs) {
      if (g.p !== p) continue;
      poly(c, P(g), t);
      if (!dim) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = w + 3; c.setLineDash([]); c.stroke(); }
      c.strokeStyle = g.inferred ? INK.warn : color; c.lineWidth = w; c.setLineDash(g.inferred ? [w * 2.2, w * 2] : []); c.stroke();
    }
    c.setLineDash([]);
    for (const s of r.steps) {
      if (s.kind !== 'el' || s.p !== p) continue;
      c.strokeStyle = s.guess ? INK.warn : color; c.lineWidth = Math.max(1.6, w * 0.55); c.setLineDash([w * 0.9, w * 1.5]);
      for (const l of through(M, s)) { poly(c, l, t); c.stroke(); }
      c.setLineDash([]);
    }
  };
  for (const r of others) draw(r, INK.other, Math.max(1.6, lw * 0.55), true);
  if (back) draw(back, INK.back, lw * 0.8);
  if (main) draw(main, o.color || INK.feed, lw);

  for (const r of paths) {
    const color = r === back ? INK.back : o.color || INK.feed;
    for (const s of r.steps) {
      if (s.p !== p) continue;
      if (s.kind === 'el') for (const id of s.els) { boxPath(c, M.els[id].box, t, Math.max(2.5, 0.28 * k)); c.fillStyle = s.guess ? 'rgba(255,180,0,.16)' : r === back ? 'rgba(10,92,255,.08)' : 'rgba(230,38,31,.08)'; c.fill(); c.strokeStyle = s.guess ? INK.warn : color; c.lineWidth = 1.6; c.stroke(); }
      if (s.kind === 'term') { const e = M.els[s.el], x = (e.box[0] + e.box[2]) / 2 * t.s + t.x, y = (e.box[1] + e.box[3]) / 2 * t.s + t.y; c.beginPath(); c.arc(x, y, Math.max(4, 0.55 * k), 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = color; c.lineWidth = Math.max(2, lw * 0.7); c.stroke(); }
    }
    if (r.source.p === p) {
      // nhãn nguồn ghi giữa dây: tô luôn phần dây từ chỗ ghi nhãn đến đầu đoạn 1; nếu đoạn 1 đã chứa chỗ đó thì đặt dấu ở đầu đoạn
      const n0 = M.nodes[r.source.n], q0 = [r.source.x, r.source.y], inSeg = r.source.edge !== undefined && r.segs.some(g => g.edges.some(e => local(e.i) === r.source.edge)), at = inSeg ? [n0.x, n0.y] : q0;
      if (!inSeg && r.source.edge !== undefined) { poly(c, [q0, [n0.x, n0.y]], t); c.strokeStyle = color; c.lineWidth = lw; c.stroke(); }
      const x = at[0] * t.s + t.x, y = at[1] * t.s + t.y, z = Math.max(6, Math.min(11, 0.7 * k)); c.beginPath(); c.arc(x, y, z, 0, 7); c.fillStyle = color; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); }
  }
  // vị trí cần tìm
  const tg = (main || back)?.steps.find(s => s.kind === 'target');
  if (tg && tg.p === p) {
    if (tg.el != null) { boxPath(c, M.els[tg.el].box, t, Math.max(3, 0.24 * k)); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = 3; c.strokeStyle = INK.dark; c.stroke(); }
    else { c.beginPath(); c.arc(tg.x * t.s + t.x, tg.y * t.s + t.y, Math.max(7, Math.min(13, 0.42 * k)), 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = 4; c.strokeStyle = INK.dark; c.stroke(); } // vòng nhỏ để không che số dây
  }
  const act = o.step, cur = act?.path;
  // đoạn hoặc phần tử đang xem
  if (cur && act.s) {
    const s = act.s, color = cur === back ? INK.back : o.color || INK.feed;
    if (s.kind === 'seg') { for (const i of [s.seg, ...(s.more || [])]) { const g = cur.segs[i]; if (g.p !== p) continue; poly(c, P(g), t); c.strokeStyle = INK.warn; c.globalAlpha = 0.55; c.lineWidth = lw + 12; c.stroke(); c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = lw + 4; c.stroke(); c.strokeStyle = color; c.lineWidth = lw + 1; c.stroke(); } }
    else if (s.kind === 'jump') { for (const n of [s.na, s.nb]) { const q = M.nodes[n]; if (q.p !== p) continue; c.beginPath(); c.arc(q.x * t.s + t.x, q.y * t.s + t.y, Math.max(12, 1.6 * k), 0, 7); c.strokeStyle = INK.warn; c.lineWidth = 5; c.stroke(); } }
    else if (s.p === p) { const ids = s.els || (s.el != null ? [s.el] : []); if (ids.length) for (const id of ids) { boxPath(c, M.els[id].box, t, Math.max(8, 1.2 * k)); c.strokeStyle = INK.warn; c.lineWidth = 5; c.stroke(); } else { c.beginPath(); c.arc(s.x * t.s + t.x, s.y * t.s + t.y, Math.max(12, 1.6 * k), 0, 7); c.strokeStyle = INK.warn; c.lineWidth = 5; c.stroke(); } }
  }
  // số thứ tự đoạn, mũi tên chỉ chiều đi từ nguồn
  const used = [];
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const r of paths) {
    const color = r === back ? INK.back : o.color || INK.feed;
    for (const s of r.steps) {
      if (s.kind !== 'seg') continue;
      const g = r.segs[s.seg]; if (g.p !== p) continue;
      const q = P(g), L = lengthOf(q) * t.s, on = act?.s === s;
      const z = Math.max(8.5, Math.min(12, 0.95 * k)) + (on ? 2 : 0);
      if (L < 2.6 * z && !on) continue;
      let at = null, spare = null;
      for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) { const a = along(q, f), x = a[0] * t.s + t.x, y = a[1] * t.s + t.y; if (used.some(v => hyp(v[0] - x, v[1] - y) <= 2.1 * z)) continue; spare ||= [x, y, a[2]]; if (labels.some(b => x > b[0] * t.s + t.x - z && x < b[2] * t.s + t.x + z && y > b[1] * t.s + t.y - z && y < b[3] * t.s + t.y + z)) continue; at = [x, y, a[2]]; break; }
      at ||= spare; if (!at) continue;
      used.push(at);
      c.beginPath(); c.arc(at[0], at[1], z, 0, 7); c.fillStyle = on ? INK.dark : color; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#fff'; c.font = `700 ${Math.round(z * 1.15)}px ${o.font || 'sans-serif'}`; c.fillText(String(s.no), at[0], at[1] + 0.5);
      if (L > 7 * z) for (const f of [0.2, 0.8]) { const a = along(q, f), x = a[0] * t.s + t.x, y = a[1] * t.s + t.y; if (used.some(v => hyp(v[0] - x, v[1] - y) < 1.9 * z)) continue; c.save(); c.translate(x, y); c.rotate(a[2]); c.beginPath(); c.moveTo(lw + 3.5, 0); c.lineTo(-lw - 1, -lw - 2); c.lineTo(-lw - 1, lw + 2); c.closePath(); c.fillStyle = color; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); c.fill(); c.restore(); }
    }
  }
  c.restore();
}

/** Vị trí cần xem khi chưa có đường mạch nào: khoanh vị trí, tô vàng phần dây đang nối liền với nó. */
export function paintSpot(c, t, p, M, x) {
  const an = M.pages[p]; if (!an || x.p !== p) return;
  const k = an.u * t.s, e = x.el != null ? M.els[x.el] : null, pins = !e ? [] : x.pin != null ? [e.pins[x.pin]] : e.pins, nets = new Set(x.kind === 'net' ? [M.nodes[x.n].net] : pins.map(q => M.nodes[q.n].net));
  c.save(); c.lineCap = 'round'; c.strokeStyle = INK.warn; c.lineWidth = Math.min(8, Math.max(4, 0.45 * k)); c.globalAlpha = 0.6; c.globalCompositeOperation = 'multiply';
  for (const g of M.edges) if (g.p === p && !g.cut && nets.has(M.nodes[g.a].net)) { const a = M.nodes[g.a], b = M.nodes[g.b]; poly(c, g.pts || [[a.x, a.y], [b.x, b.y]], t); c.stroke(); }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  const b = e?.box || x.box || x.mark; if (b) boxPath(c, b, t, Math.max(3, 0.24 * k)); else { c.beginPath(); c.arc(x.x * t.s + t.x, x.y * t.s + t.y, Math.max(7, Math.min(13, 0.42 * k)), 0, 7); }
  c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = 3.5; c.strokeStyle = INK.dark; c.stroke(); c.restore();
}

/** Tô mỗi mạch nối liền một màu, để kiểm tra phần mềm nhận dây có đúng không. */
export function paintNets(c, t, p, M) {
  const an = M.pages[p]; if (!an) return;
  const lw = Math.min(5, Math.max(1.8, 0.28 * an.u * t.s));
  c.save(); c.lineCap = 'round'; c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(t.x, t.y, an.w * t.s, an.h * t.s);
  for (const e of M.edges) { if (e.p !== p || e.cut) continue; const a = M.nodes[e.a], b = M.nodes[e.b]; c.strokeStyle = e.manual ? INK.dark : `hsl(${(a.net * 137.5) % 360} 75% 42%)`; c.lineWidth = e.manual ? lw + 2 : lw; poly(c, e.pts || [[a.x, a.y], [b.x, b.y]], t); c.stroke(); }
  for (const e of M.els) { if (e.p !== p || e.type === 'textgap') continue; boxPath(c, e.box, t, 2); c.strokeStyle = e.userTag ? INK.back : 'rgba(11,11,12,.55)'; c.lineWidth = e.userTag ? 2.5 : 1; c.stroke(); }
  for (const s of M.sources || []) if (s.p === p) { c.beginPath(); c.arc(s.x * t.s + t.x, s.y * t.s + t.y, Math.max(6, 0.8 * an.u * t.s), 0, 7); c.fillStyle = /[-N]/.test(s.pol) ? INK.back : s.pol === 'E' ? '#00a05a' : INK.feed; c.globalAlpha = 0.8; c.fill(); c.globalAlpha = 1; }
  c.restore();
}

/** Đánh dấu các chữ chỉ sang tờ khác để biết chỗ nào bấm được. hot: các tham chiếu nằm trên đường mạch đang xem. */
export function paintRefs(c, t, p, M, hot) {
  const an = M.pages[p]; if (!an) return;
  const k = an.u * t.s, m = Math.max(1.5, 0.2 * k);
  const one = (box, color, a, dash) => { boxPath(c, box, t, m); c.globalAlpha = 0.13 * a; c.fillStyle = color; c.fill(); c.globalAlpha = a; c.strokeStyle = color; c.lineWidth = Math.max(1.1, Math.min(2.2, 0.15 * k)); c.setLineDash(dash ? [4, 3] : []); c.stroke(); };
  c.save();
  for (const q of M.X.marks[p]) one(an.texts[q.t].box, q.goals.length ? INK.page : INK.warn, hot ? 0.3 : 0.55, !q.goals.length);
  const seen = new Set();
  for (const r of M.refs) { if (r.p !== p || seen.has(r.t[0])) continue; seen.add(r.t[0]); one(refBox(M, r), r.to ? INK.page : INK.warn, hot && !hot.has(r.id) ? 0.4 : 1, !r.to || !r.sure && !r.hand); }
  c.restore();
}

/** Vùng ô lưới được chỉ tới khi chưa biết đích xác đầu dây nào. */
export function paintZone(c, t, b) {
  c.save(); boxPath(c, b, t, 0); c.fillStyle = 'rgba(255,180,0,.12)'; c.fill(); c.strokeStyle = INK.warn; c.lineWidth = 3; c.setLineDash([9, 6]); c.stroke(); c.restore();
}

/**
 * Nhãn "Sang trang 5" ở đầu dây mà đường mạch r đi sang tờ khác. Trả về vùng bấm của từng nhãn: { box, s } theo điểm màn hình.
 */
export function paintJumps(c, t, p, M, r, { font, W, H }) {
  const an = M.pages[p], out = []; if (!an) return out;
  const scr = b => [b[0] * t.s + t.x, b[1] * t.s + t.y, b[2] * t.s + t.x, b[3] * t.s + t.y], k = an.u * t.s, wires = [], hit = (a, b, m) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
  for (const g of r.segs) if (g.p === p) { const q = segPoints(M, g); for (let i = 1; i < q.length; i++) wires.push(scr([Math.min(q[i][0], q[i - 1][0]), Math.min(q[i][1], q[i - 1][1]), Math.max(q[i][0], q[i - 1][0]), Math.max(q[i][1], q[i - 1][1])])); }
  c.save(); c.font = `600 13px ${font}`; c.textAlign = 'left'; c.textBaseline = 'middle';
  for (const s of r.steps) {
    if (s.kind !== 'jump' || s.p === s.from) continue;
    for (const [n, away, go] of [[s.nb, s.p, 1], [s.na, s.from, 0]]) {
      const N = M.nodes[n]; if (N.p !== p) continue;
      const word = `${go ? 'Sang' : 'Từ'} trang ${away + 1}`, w = c.measureText(word).width + 32, h = 26, ref = M.refs.find(z => z.n === n && (z.id === s.ref || z.to?.ref === s.ref)), x = N.x * t.s + t.x, y = N.y * t.s + t.y;
      if (x < 0 || y < 0 || x > W || y > H) continue;
      const a = ref ? scr(refBox(M, ref)) : [x - 0.8 * k, y - 0.8 * k, x + 0.8 * k, y + 0.8 * k], my = (a[1] + a[3]) / 2, mx = (a[0] + a[2]) / 2, L = [];
      for (const d of [8, 24]) L.push([a[2] + d, my - h / 2], [a[0] - d - w, my - h / 2], [mx - w / 2, a[3] + d], [mx - w / 2, a[1] - d - h], [a[2] - w + 4, a[3] + d], [a[0] - 4, a[3] + d], [a[2] - w + 4, a[1] - d - h], [a[0] - 4, a[1] - d - h]);
      let best = null, bc = Infinity;
      L.forEach(([X, Y], i) => { const b = [X, Y, X + w, Y + h]; let v = i * 0.01; if (X < 2 || Y < 2 || X + w > W - 2 || Y + h > H - 2) v += 20; for (const o of out) if (hit(b, o.box, 3)) v += 9; for (const z of wires) if (hit(b, z, 2)) v += 2; if (k > 4) for (const q of an.texts) if (hit(b, scr(q.box), 0)) v += 0.4; if (v < bc) { bc = v; best = b; } });
      c.beginPath(); c.roundRect ? c.roundRect(best[0], best[1], w, h, 8) : c.rect(best[0], best[1], w, h); c.fillStyle = INK.page; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#fff'; c.fillText(word, best[0] + (go ? 10 : 22), best[1] + h / 2 + 0.5);
      const ax = go ? best[2] - 12 : best[0] + 12, d = go ? 1 : -1; c.beginPath(); c.moveTo(ax - 2.5 * d, best[1] + h / 2 - 4); c.lineTo(ax + 2 * d, best[1] + h / 2); c.lineTo(ax - 2.5 * d, best[1] + h / 2 + 4); c.lineWidth = 2; c.stroke();
      out.push({ box: best, s });
    }
  }
  c.restore(); return out;
}
