// Ghép các trang đã nhận dạng thành một mô hình mạch thống nhất: lưới điện toàn bộ bản vẽ,
// liên kết giữa các trang, điểm nguồn, chỉ mục tìm kiếm. Có tính đến các chỉnh sửa tay.
import { DSU, Grid, hyp, distPointSeg, distPointBox } from './geom.js';
import { PASS_COST } from './analyze.js';
import { key, wireKey, poleOf, norm, twin, sourceOf, polName, kindByTag, switchName, isFeed, isReturn, looksTag, isLinkPlate, sameWire } from './labels.js';
import { fold } from './viet.js';
import { gridOf } from './naming.js';

export const TYPE_NAME = {
  terminal: 'cực đấu dây', pinbox: 'chân thiết bị', contact: 'tiếp điểm', coil: 'cuộn dây', lamp: 'đèn', fuse: 'cầu chì', resistor: 'điện trở', link: 'cầu nối',
  device: 'thiết bị', motor: 'động cơ', transformer: 'máy biến áp', winding: 'cuộn dây biến dòng, biến áp', load: 'phụ tải', symbol: 'phần tử', textgap: 'số dây', manual: 'nối tay',
};
const LOADS = new Set(['coil', 'lamp', 'motor', 'load', 'winding']);
export const isLoad = e => LOADS.has(e.type);

/** Tên gọi dễ hiểu của một phần tử. */
export function describe(e) {
  const k = kindByTag(e.tag);
  if (e.type === 'resistor' && !e.tag) return 'điện trở hoặc cầu chì';
  if (e.type === 'contact') {
    if (isLinkPlate(e.tag)) return 'con nối';
    // KK với cặp chân 5-8, 6-7... là khóa điều khiển kiểu Trung Quốc; KK chân 1-2, 3-4 là áp tô mát
    if (k === 'mcb' && /^\d{0,2}KK\d*$/.test(key(e.tag))) { const [a, b] = e.pins.map(q => +q.name).sort((x, y) => x - y); if (a && b && !(b - a === 1 && a % 2)) return 'khóa điều khiển'; }
    // số chân hai chữ số tận cùng 1-4 (13-14, 21-22...) là tiếp điểm phụ, không phải cực chính của áp tô mát
    if (k === 'mcb') return e.pins.some(q => /^[1-9][1-4]$/.test(q.name || '')) ? 'tiếp điểm phụ' : 'áp tô mát';
    if (k === 'fuse') return 'cầu chì';
    if (k === 'switch') return switchName(e.tag);
    return 'tiếp điểm';
  }
  if (e.type === 'symbol' && (e.release || k === 'mcb')) return 'bộ nhả áp tô mát';
  if (e.type === 'device' && /^X[A-Z]{0,2}\d{0,3}:\d{1,3}[A-Z]?$/.test(key(e.tag || ''))) return 'cực đấu dây'; // ô trong sơ đồ hàng kẹp
  return TYPE_NAME[e.type] || 'phần tử';
}
export const contactState = kind => ({ NO: 'thường mở', NC: 'thường đóng', CO: 'chuyển đổi' }[kind] || '');

/**
 * ans: danh sách kết quả nameEverything() theo trang (có thể có phần tử null nếu trang chưa đọc).
 * edits: { joins, cuts, tags, sources, groups } do người dùng chỉnh tay.
 */
export function buildModel(ans, edits = {}) {
  const M = { pages: ans, nodes: [], edges: [], els: [], firstNode: [], firstEl: [], links: [], edits };
  ans.forEach((an, p) => {
    M.firstNode[p] = M.nodes.length; M.firstEl[p] = M.els.length;
    if (!an) return;
    const N = M.nodes.length;
    for (const n of an.nodes) M.nodes.push({ p, x: n.x, y: n.y, dot: n.dot });
    for (const e of an.edges) M.edges.push({ a: e.a + N, b: e.b + N, len: e.len / an.u, pts: e.pts, p });
    for (const e of an.elements) M.els.push({ ...e, p, id: M.els.length, local: e.id, pins: e.pins.map(q => ({ ...q, n: q.n + N })) });
  });
  splitAtLabels(M);
  applyEdits(M, edits);

  const ds = new DSU(M.nodes.length);
  M.edges.forEach(e => { if (!e.cut) ds.union(e.a, e.b); });
  const id = new Map();
  M.nodes.forEach((n, i) => { const r = ds.find(i); if (!id.has(r)) id.set(r, id.size); n.net = id.get(r); });
  M.nets = Array.from({ length: id.size }, () => ({ labels: [], src: [], els: [] }));
  M.adj = M.nodes.map(() => []);
  M.edges.forEach((e, i) => { if (!e.cut) { M.adj[e.a].push(i); M.adj[e.b].push(i); } });
  hostDevices(M);
  for (const e of M.els) for (const n of new Set(e.pins.map(q => M.nodes[q.n].net))) M.nets[n].els.push(e.id);

  // Nhãn dây và nguồn
  const wn = new Map(); // chữ ghi trên dây -> nút
  for (const z of M.labelAt) { const a = M.nets[M.nodes[z.n].net].labels; if (!a.includes(z.s)) a.push(z.s); wn.set(z.p + ':' + z.t, z.n); }
  const local = (p, n) => M.nodes[M.firstNode[p] + n];
  ans.forEach((an, p) => {
    if (!an) return;
    const lab = (n, s) => { const a = M.nets[local(p, n).net].labels; if (!a.includes(s)) a.push(s); };
    for (const l of an.loose) for (const s of l.labels || []) lab(l.n, s);
    for (const s of an.sources) if (!s.vague || s.end) addSource(M, { p, n: (s.edge !== undefined ? wn.get(p + ':' + s.t) : undefined) ?? M.firstNode[p] + s.n, x: s.x ?? an.nodes[s.n].x, y: s.y ?? an.nodes[s.n].y, s: s.s, pol: s.pol, strong: s.strong, vague: s.vague, edge: s.edge });
    // tên cực tự nó là nguồn, ví dụ cực ghi "+" hoặc "L"
    for (const e of an.elements) if (e.type === 'terminal' && e.tag && !e.full) { const s = sourceOf(e.tag); if (s && !s.vague) addSource(M, { p, n: M.firstNode[p] + e.pins[0].n, x: (e.box[0] + e.box[2]) / 2, y: (e.box[1] + e.box[3]) / 2, s: e.tag, ...s }); }
  });
  for (const s of edits.sources || []) { const h = nearestNode(M, s.p, s.x, s.y, 3); if (h) addSource(M, { p: s.p, n: h.n, x: h.x, y: h.y, s: s.s || (s.pol === '-' ? 'Nguồn (-)' : 'Nguồn (+)'), pol: s.pol, strong: true, user: true }); }

  groupPages(M);
  linkPages(M);
  indexAll(M);
  // một mạch mang cả hai cực là dấu hiệu nối nhầm, trên bản vẽ hoặc do nhận dạng
  M.conflicts = [];
  M.nets.forEach((n, i) => { for (const [a, b] of [['+', '-'], ['L', 'N']]) { const x = n.src.find(s => s.pol === a && !s.vague), y = n.src.find(s => s.pol === b && !s.vague); if (x && y) M.conflicts.push({ net: i, a: x, b: y }); } });
  return M;
}

/** Đặt một nút đúng chỗ ghi số dây, để vị trí cần xem và điểm nguồn nằm đúng nơi có chữ. */
function splitAtLabels(M) {
  M.labelAt = []; M.edgeLabel = new Map(); let base = 0;
  const parts = new Map();
  M.pages.forEach((an, p) => {
    if (!an) return;
    for (const w of an.wireLabels) {
      const o = base + w.edge, L = parts.get(o) || parts.set(o, [o]).get(o); let at = null, bd = Infinity;
      for (const i of L) { const e = M.edges[i], A = M.nodes[e.a], B = M.nodes[e.b], q = distPointSeg(w.x, w.y, { x1: A.x, y1: A.y, x2: B.x, y2: B.y }); if (q.d < bd) { bd = q.d; at = { i, q, A, B }; } }
      const e = M.edges[at.i], t = at.q.t, near = 0.4 * an.u, dA = hyp(at.q.x - at.A.x, at.q.y - at.A.y), dB = hyp(at.q.x - at.B.x, at.q.y - at.B.y);
      let n = dA <= dB ? e.a : e.b;
      if (!e.pts && Math.min(dA, dB) > near) {
        n = M.nodes.push({ p, x: at.q.x, y: at.q.y }) - 1;
        L.push(M.edges.push({ a: n, b: e.b, len: e.len * (1 - t), pts: null, p, src: o }) - 1); e.b = n; e.len *= t;
      }
      M.labelAt.push({ p, n, k: wireKey(w.s), s: w.s, t: w.t });
      for (const i of L) if (!M.edgeLabel.has(i) || M.edges[i].a === n || M.edges[i].b === n) M.edgeLabel.set(i, w.s);
    }
    base += an.edges.length;
  });
}

/**
 * Hộp thiết bị (rơ le, module I/O) chỉ vẽ các ô chân, không vẽ mạch bên trong:
 * gom các chân đó về một phần tử thiết bị để khi dò có thể chỉ ra "đi vào chân này, ra chân kia".
 */
function hostDevices(M) {
  const cnt = new Map(); // số phần tử chạm vào từng net
  for (const e of M.els) for (const n of new Set(e.pins.map(q => M.nodes[q.n].net))) cnt.set(n, (cnt.get(n) || 0) + 1);
  M.pages.forEach((an, p) => {
    if (!an) return;
    const F = M.firstEl[p], by = new Map();
    an.elements.forEach((e, i) => { if (e.type === 'pinbox' && e.host !== undefined && e.hostIdx >= 0) { if (!by.has(e.hostIdx)) by.set(e.hostIdx, []); by.get(e.hostIdx).push(M.els[F + i]); } });
    for (const [h, list] of by) {
      const b = an.bodies[h];
      let dev = b.el >= 0 ? M.els[F + b.el] : null;
      const pins = [];
      const toEdge = q => { const n = M.nodes[q.n]; return Math.min(Math.abs(n.x - b.box[0]), Math.abs(n.x - b.box[2]), Math.abs(n.y - b.box[1]), Math.abs(n.y - b.box[3])); };
      for (const e of list) {
        const o = [...e.pins].sort((x, y) => toEdge(x) - toEdge(y)), q = o[0]; // chân sát mép hộp là chân đấu dây ra ngoài
        if (o.slice(1).some(z => M.nodes[z.n].net !== M.nodes[q.n].net && cnt.get(M.nodes[z.n].net) > 1)) continue; // bên trong có vẽ mạch: đi theo nét vẽ
        if (!pins.some(z => M.nodes[z.n].net === M.nodes[q.n].net && z.name === e.pin)) pins.push({ n: q.n, name: e.pin, side: q.side, pinbox: e.id });
      }
      if (!pins.length) continue;
      if (!dev) { dev = { type: 'device', big: true, pins: [], box: b.box, tag: b.tag, p, id: M.els.length, local: -1, links: [] }; M.els.push(dev); }
      dev.pins.push(...pins);
    }
  });
}

function addSource(M, s) { const net = M.nodes[s.n].net; s.net = net; M.nets[net].src.push(s); (M.sources ||= []).push(s); }

/** Nút dây gần một điểm nhất; nếu điểm nằm giữa đoạn dây thì tách đoạn tại đó. */
export function nearestNode(M, p, x, y, maxU = 2, split = false) {
  const an = M.pages[p]; if (!an) return null;
  let best = null, bd = maxU * an.u;
  M.edges.forEach((e, i) => {
    if (e.p !== p || e.cut) return;
    const A = M.nodes[e.a], B = M.nodes[e.b];
    const q = distPointSeg(x, y, { x1: A.x, y1: A.y, x2: B.x, y2: B.y });
    if (q.d < bd) { bd = q.d; best = { e: i, t: q.t, x: q.x, y: q.y, n: q.t < 0.5 ? e.a : e.b, d: q.d }; }
  });
  for (let i = 0; i < M.nodes.length; i++) { if (M.nodes[i].p !== p) continue; const d = hyp(M.nodes[i].x - x, M.nodes[i].y - y); if (d < Math.min(maxU * an.u, best ? best.d + 0.35 * an.u : Infinity)) { if (!best || d < best.d + 0.35 * an.u && (best.n !== i || best.t > 0 && best.t < 1)) best = { n: i, x: M.nodes[i].x, y: M.nodes[i].y, d: Math.min(d, best ? best.d : d), e: null }; } }
  if (!best) return null;
  if (split && best.e !== null) {
    const e = M.edges[best.e], L = e.len, n = M.nodes.push({ p, x: best.x, y: best.y }) - 1;
    const i = M.edges.push({ a: n, b: e.b, len: L * (1 - best.t), pts: null, p, src: e.src ?? best.e }) - 1; e.b = n; e.len = L * best.t; e.pts = null;
    if (M.edgeLabel.has(best.e)) M.edgeLabel.set(i, M.edgeLabel.get(best.e));
    best.n = n;
  }
  return best;
}

function applyEdits(M, ed) {
  for (const c of ed.cuts || []) {
    const an = M.pages[c.p]; if (!an) continue;
    let best = -1, bd = 1.5 * an.u, bt = 0;
    M.edges.forEach((e, i) => { if (e.p !== c.p || e.cut) return; const A = M.nodes[e.a], B = M.nodes[e.b], q = distPointSeg(c.x, c.y, { x1: A.x, y1: A.y, x2: B.x, y2: B.y }); if (q.d < bd) { bd = q.d; best = i; bt = q.t; } });
    if (best < 0) continue;
    const e = M.edges[best], A = M.nodes[e.a], B = M.nodes[e.b];
    const P = { p: c.p, x: A.x + (B.x - A.x) * bt, y: A.y + (B.y - A.y) * bt };
    const n1 = M.nodes.push({ ...P }) - 1, n2 = M.nodes.push({ ...P }) - 1;
    const i = M.edges.push({ a: e.a, b: n1, len: e.len * bt, p: c.p, src: e.src ?? best }, { a: n2, b: e.b, len: e.len * (1 - bt), p: c.p, src: e.src ?? best });
    if (M.edgeLabel.has(best)) { M.edgeLabel.set(i - 1, M.edgeLabel.get(best)); M.edgeLabel.set(i - 2, M.edgeLabel.get(best)); }
    e.cut = true;
  }
  for (const j of ed.joins || []) {
    const a = nearestNode(M, j.p, j.x1, j.y1, 3, true), b = nearestNode(M, j.p2 ?? j.p, j.x2, j.y2, 3, true);
    if (!a || !b || a.n === b.n) continue;
    if ((j.p2 ?? j.p) === j.p) M.edges.push({ a: a.n, b: b.n, len: 0.1, p: j.p, manual: true });
    else M.links.push({ a: a.n, b: b.n, type: 'manual', cost: PASS_COST.manual, label: 'nối tay' });
  }
  for (const t of ed.tags || []) {
    let best = null, bd = 3 * (M.pages[t.p]?.u || 1);
    for (const e of M.els) { if (e.p !== t.p || e.type === 'textgap') continue; const d = distPointBox(t.x, t.y, e.box) + (e.big ? 0.5 * M.pages[t.p].u : 0); if (d < bd) { bd = d; best = e; } }
    if (best) { best.tag = t.s; best.full = null; best.strip = null; best.userTag = true; }
  }
}

/**
 * Bộ bản vẽ nhiều ngăn lộ, nhiều tủ thường lặp lại cùng một sơ đồ với cùng số dây: dây 101 của tủ này không phải
 * dây 101 của tủ kia. Chia các trang thành cụm và chỉ nối số dây trùng nhau trong cùng một cụm.
 * M.group[trang] là số cụm, -1 là trang dùng chung, nối được với mọi cụm. edits.groups do người dùng khai báo.
 */
function groupPages(M) {
  const n = M.pages.length; M.group = new Array(n).fill(0); M.groups = [];
  const set = list => { if (list.length < 2) return; M.group.fill(-1); M.groups = list; list.forEach((l, i) => l.forEach(p => { M.group[p] = i; })); };
  if (M.edits.groups) return set(M.edits.groups.map(l => l.filter(p => p >= 0 && p < n)).filter(l => l.length));
  if (n < 2) return;
  const W = M.pages.map(() => new Set()), E = M.pages.map(() => new Set()), P = M.pages.map(() => []); // nhãn dây và cực, tên thiết bị, chỗ đặt ký hiệu
  const wire = (p, s) => { if (!sourceOf(s)) W[p].add(wireKey(s)); };
  for (const z of M.labelAt) wire(z.p, z.s);
  M.pages.forEach((an, p) => { if (an) for (const l of an.loose) for (const s of l.labels || []) wire(p, s); });
  for (const e of M.els) {
    if (e.type === 'terminal') { if (e.full || e.tag) W[e.p].add('T' + key(e.full || e.tag)); continue; }
    if (e.type === 'textgap' || e.type === 'pinbox') continue;
    if (e.tag) E[e.p].add(key(e.tag)); const an = M.pages[e.p]; P[e.p].push([e.type, (e.box[0] + e.box[2]) / 2 / an.w, (e.box[1] + e.box[3]) / 2 / an.h]);
  }
  const jac = (a, b) => { let c = 0; for (const x of a) if (b.has(x)) c++; return c / Math.max(1, a.size + b.size - c); };
  const place = (a, b) => { const used = new Set(); let c = 0; for (const [t, x, y] of a) { const i = b.findIndex((z, i) => !used.has(i) && z[0] === t && Math.abs(z[1] - x) < 0.012 && Math.abs(z[2] - y) < 0.017); if (i >= 0) { used.add(i); c++; } } return c / Math.max(1, a.length, b.length); };
  const same = (p, q) => { if (Math.min(W[p].size, W[q].size) < 3) return false; const w = jac(W[p], W[q]); if (w < 0.6) return false; return Math.max(E[p].size, E[q].size) < 3 ? w >= 0.8 : jac(E[p], E[q]) >= 0.6 || place(P[p], P[q]) >= 0.7; };
  const cls = [];
  for (let p = 0; p < n; p++) { const c = cls.find(c => same(c[0], p)); if (c) c.push(p); else cls.push([p]); }
  const multi = cls.filter(c => c.length > 1); if (!multi.length) return;
  let list = [];
  if (multi.every(c => c.length === multi[0].length)) list = multi[0].map((_, i) => multi.map(c => c[i])); // tờ thứ i của mỗi loại thuộc tủ thứ i
  else { // số tờ không đều: gặp lại loại sơ đồ đã có trong cụm đang xét thì sang cụm mới
    const of = new Map(); multi.forEach((c, i) => c.forEach(p => of.set(p, i))); let has = null;
    for (let p = 0; p < n; p++) { if (!of.has(p)) continue; if (!has || has.has(of.get(p))) { list.push([]); has = new Set(); } list[list.length - 1].push(p); has.add(of.get(p)); }
  }
  list.forEach(l => l.sort((a, b) => a - b)); list.sort((a, b) => a[0] - b[0]);
  // các tủ nằm nối tiếp nhau trong file: trang riêng của tủ nào đi theo tủ đó, trang ở đầu và cuối file là trang dùng chung
  if (list.every((l, i) => !i || l[0] > list[i - 1][list[i - 1].length - 1])) {
    const first = list.map(l => l[0]), span = Math.max(...first.slice(1).map((f, i) => f - first[i])), mine = new Set(list.flat());
    for (let p = first[0]; p < n; p++) { if (mine.has(p)) continue; let i = first.length - 1; while (first[i] > p) i--; if (i < first.length - 1 || p < first[i] + span) list[i].push(p); }
    list.forEach(l => l.sort((a, b) => a - b));
  }
  set(list);
}

/** Liên kết giữa các trang: theo tham chiếu trang trên bản vẽ, sau đó theo nhãn dây giống nhau. */
function linkPages(M) {
  const refs = [];
  M.pages.forEach((an, p) => { if (an) for (const x of an.xrefs) { const n = M.firstNode[p] + x.n, nd = M.nodes[n]; refs.push({ ...x, p, n, net: nd.net, x: nd.x, y: nd.y, grid: gridOf(an.grid, nd.x, nd.y), text: an.texts[x.t].s, labels: M.nets[nd.net].labels }); } });
  M.refs = refs;
  const byLabel = new Map(); // nhãn dây -> các mạch mang nhãn đó
  M.nets.forEach((n, i) => n.labels.forEach(s => { const k = wireKey(s); if (!byLabel.has(k)) byLabel.set(k, new Set()); byLabel.get(k).add(i); }));
  M.byLabel = byLabel;
  const pageOfNet = i => M.nodes[M.netNode[i]].p;
  M.netNode = []; M.nodes.forEach((n, i) => { if (M.netNode[n.net] === undefined) M.netNode[n.net] = i; });
  // Số tờ ghi trên bản vẽ có thể lệch so với thứ tự trang trong file: tìm độ lệch d (trang trong file = số tờ + d)
  // được nhiều cặp tham chiếu qua lại xác nhận nhất. Mỗi tủ có thể đánh số tờ lại từ 1 nên xét riêng từng cụm trang.
  const byPage = new Map();
  for (const r of refs) { if (!byPage.has(r.p)) byPage.set(r.p, []); byPage.get(r.p).push(r); }
  const votes = (from, among) => {
    const v = new Map();
    for (const r of refs) if (from(r.p)) {
      const add = (q, c) => { const d = q + 1 - r.page; v.set(d, (v.get(d) || 0) + c); };
      for (const [q, list] of byPage) if (q !== r.p && among(q) && list.some(z => z.page + q + 1 - r.page === r.p + 1)) add(q, 1); // trang kia ghi tham chiếu ngược lại đúng về trang này
      const at = new Set(); for (const s of [...r.labels, r.name || '']) if (s && !sourceOf(s)) for (const i of byLabel.get(wireKey(s)) || []) if (pageOfNet(i) !== r.p && among(pageOfNet(i))) at.add(pageOfNet(i));
      for (const q of at) add(q, 0.5 / at.size); // trang kia có đúng số dây đó
    }
    return v;
  };
  const top = (v, d0) => { let b = d0; for (const [d, c] of v) { const m = v.get(b) || 0; if (c > m || (c === m && b !== d0 && Math.abs(d) < Math.abs(b))) b = d; } return b; };
  const yes = () => true, all = votes(yes, yes), d0 = top(all, 0), sure = [...all].every(([d, c]) => d === d0 || 1.6 * c <= all.get(d0)), ofGroup = new Map();
  for (const [p, list] of byPage) {
    const g = M.group[p]; let d = d0;
    if (M.groups.length && g >= 0) { if (!ofGroup.has(g)) { const mine = q => M.group[q] === g; ofGroup.set(g, top(votes(mine, mine), d0)); } d = ofGroup.get(g); }
    else if (!sure) d = top(votes(q => q === p, yes), d0);
    for (const r of list) r.goal = r.page + d - 1; // trang trong file mà tham chiếu trỏ tới
  }
  const cand = [];
  const rowOf = g => (g.match(/^[A-Z]/) || [''])[0], colOf = g => +(g.match(/\d+$/) || [NaN])[0];
  refs.forEach((r, i) => refs.forEach((q, j) => {
    if (j <= i || r.goal !== q.p || q.goal !== r.p || r.net === q.net) return;
    const alike = r.labels.filter(s => q.labels.some(z => wireKey(z) === wireKey(s))).length;
    const named = r.name && q.name && key(r.name) === key(q.name) ? 3 : 0;
    // tọa độ ô ghi trong tham chiếu phải trỏ đúng về phía bên kia (chấp nhận lệch 1 ô)
    const fit = (a, b) => { let s = 0; const g = b.grid; if (a.row && rowOf(g)) s += rowOf(g) === a.row ? 1 : Math.abs(rowOf(g).charCodeAt(0) - a.row.charCodeAt(0)) === 1 ? 0.3 : -0.7; if (a.col != null && !isNaN(colOf(g))) s += Math.abs(colOf(g) - a.col) <= 1 ? 1 : -0.5; return s; };
    const s = 2.5 * Math.min(1, alike) + named + fit(r, q) + fit(q, r) - Math.abs(r.y - q.y) / (M.pages[r.p].h) * 0.8 + 0.2;
    if (r.p === q.p && s < 1.2) return; // hai đầu dây trên cùng một trang: phải khớp cả ô tọa độ
    cand.push({ i, j, s });
  }));
  cand.sort((a, b) => b.s - a.s);
  const used = new Set();
  for (const c of cand) {
    if (used.has(c.i) || used.has(c.j)) continue;
    used.add(c.i); used.add(c.j);
    const r = refs[c.i], q = refs[c.j]; r.to = q; q.to = r;
    M.links.push({ a: r.n, b: q.n, type: 'xref', cost: PASS_COST.xref + (c.s < 0.5 ? 2 : 0), sure: c.s >= 0.5, label: r.text, la: r.text, lb: q.text });
  }
  // tham chiếu một chiều: trang kia không ghi ngược lại, tìm nhãn giống nhau
  refs.forEach(r => {
    if (r.to) return;
    for (const s of [...r.labels, ...(r.name ? [r.name] : [])]) {
      const hit = [...(byLabel.get(wireKey(s)) || [])].filter(i => i !== r.net && pageOfNet(i) === r.goal);
      if (hit.length === 1) { const b = labelNode(M, hit[0], s); M.links.push({ a: r.n, b, type: 'xref', cost: PASS_COST.xref + 0.5, sure: true, label: r.text, la: r.text }); r.to = { p: pageOfNet(hit[0]), n: b }; break; }
    }
  });
  // cùng số dây ở chỗ khác. Số có 1-2 chữ số, tên chỉ một chữ cái (pha A, B, C) quá phổ biến nên không tự nối.
  for (const [w, set] of byLabel) {
    const k = w.split('|')[0];
    if (set.size < 2 || /^(?:\d{1,2}|[A-Z])$/.test(k) || /^(?:PE|GND|\+|-|\u2212)$/.test(k)) continue;
    const own = i => M.nets[i].labels.find(s => wireKey(s) === w), src = sourceOf(own([...set][0]));
    if (src && src.pol === 'E' || ![...set].every(i => sameWire(own(i)))) continue;
    const cost = PASS_COST.samelabel + (src ? 1 : 0), by = new Map();
    for (const i of set) { const g = M.group[pageOfNet(i)]; if (!by.has(g)) by.set(g, []); by.get(g).push({ s: own(i), n: labelNode(M, i, own(i)) }); }
    const tie = (a, b, g) => M.links.push({ a: a.n, b: b.n, type: 'samelabel', cost, label: b.s, g });
    for (const l of by.values()) if (l.length <= 40) for (let i = 1; i < l.length; i++) tie(l[i - 1], l[i]);
    if (by.has(-1)) for (const [g, l] of by) if (g >= 0) tie(by.get(-1)[0], l[0], g); // g: chỉ dùng khi vị trí cần xem nằm trong cụm g hoặc ở trang dùng chung
  }
}

function labelNode(M, net, s) {
  const k = wireKey(s), p = M.nodes[M.netNode[net]].p, an = M.pages[p], F = M.firstNode[p];
  for (const l of an.loose) if ((l.labels || []).some(z => wireKey(z) === k) && M.nodes[F + l.n].net === net) return F + l.n;
  for (const z of M.labelAt) if (z.k === k && M.nodes[z.n].net === net) return z.n;
  return M.netNode[net];
}

// ---------------------------------------------------------------- tìm kiếm

function indexAll(M) {
  const I = M.index = [];
  const add = o => { o.k = key(o.label); o.pol = poleOf(o.label); o.t = twin(o.k); o.f = fold(o.label); if (o.k || o.f) I.push(o); };
  const at = (p, x, y) => gridOf(M.pages[p].grid, x, y);
  M.pages.forEach((an, p) => { if (an) an._ref = new Map(); });
  for (const e of M.els) {
    if (e.type === 'textgap') continue;
    const x = (e.box[0] + e.box[2]) / 2, y = (e.box[1] + e.box[3]) / 2, base = { p: e.p, x, y, at: at(e.p, x, y), el: e.id };
    const label = e.full || e.tag;
    if (!label) continue;
    const w = { coil: 0, motor: 0, lamp: 0, load: 1, transformer: 1, device: 1.5, fuse: 2, resistor: 2, contact: 2, terminal: 0.5, pinbox: 0.5, symbol: 6, link: 5, winding: 1 }[e.type] ?? 4;
    add({ ...base, kind: 'el', label, w: w + (e.part ? 4 : 0), what: describe(e) + (e.type === 'contact' ? ' ' + contactState(e.kind) : ''), pins: e.pins.map(q => q.name).filter(Boolean) });
    // tên kèm thông số, ví dụ "2QF1 C16": cho phép tìm riêng từng phần
    if (/\s/.test(label) && !e.full) for (const w2 of label.split(/\s+/)) if (looksTag(w2) && /\d/.test(w2)) { add({ ...base, kind: 'el', label: w2, w: w + 0.2, what: describe(e) }); break; }
    if (e.zone && !label.includes(e.zone)) add({ ...base, kind: 'el', label: e.zone + ':' + label, w: w + 0.5, what: describe(e) + ' trong ' + e.zone });
    if (e.full && e.tag !== e.full && e.type === 'terminal') add({ ...base, kind: 'el', label: e.tag, w: 5, what: describe(e) + ' ' + e.full });
    if (e.type !== 'terminal' && e.type !== 'pinbox') e.pins.forEach((q, k) => { if (q.name) add({ ...base, x: M.nodes[q.n].x, y: M.nodes[q.n].y, kind: 'pin', pin: k, label: `${label}:${q.name}`, w: w + 0.3, what: `chân ${q.name} của ${describe(e)} ${label}` }); });
  }
  M.pages.forEach((an, p) => {
    if (an) for (const z of an.zones) add({ kind: 'zone', p, box: z.box, x: (z.box[0] + z.box[2]) / 2, y: (z.box[1] + z.box[3]) / 2, at: at(p, z.box[0], z.box[1]), label: z.tag, w: 1, what: 'khung thiết bị' });
  });
  M.nets.forEach((n, i) => {
    for (const s of n.labels) {
      const nd = labelNode(M, i, s), N = M.nodes[nd];
      add({ kind: 'net', net: i, n: nd, p: N.p, x: N.x, y: N.y, at: at(N.p, N.x, N.y), label: s, w: 3, what: 'số dây' });
    }
  });
  M.pages.forEach((an, p) => {
    if (!an) return;
    for (const t of an.texts) if (!t.use || t.use === 'ref') add({ kind: 'text', p, x: t.cx, y: t.cy, at: at(p, t.cx, t.cy), label: t.s, w: 8, what: 'chữ trên bản vẽ', mark: t.box });
  });
}

/** Tìm vị trí theo chữ người dùng nhập. Trả về danh sách xếp theo độ phù hợp. */
const WORDS = /^(?:((?:so )?day(?: so)?)|(cuon(?: day| hut| cat| dong)?)|(tiep diem)|(cuc|hang kep|kep|cau dau)|thiet bi|ro ?le|vi tri|chan|cau chi|ap ?to ?mat|den|nut an|khoa)\s+/i;
const isKind = (M, o, want) => (want === 'net' ? o.kind === 'net' : o.kind === 'el' && M.els[o.el]?.type === want);

export function search(M, text, limit = 60) {
  const raw = (text || '').trim();
  if (!raw) return [];
  let onPage = null, q = raw;
  const m = /^(.*?)[\s,;]*(?:trang|tr\.?|tờ|to)\s*(\d{1,3})$/i.exec(raw);
  if (m) { onPage = +m[2] - 1; q = m[1].trim(); if (!q) return M.pages[onPage] ? [{ kind: 'page', p: onPage, label: `Trang ${onPage + 1}`, what: 'mở trang', s: 0 }] : []; }
  // "dây 133", "cuộn K1", "tiếp điểm 52a": từ chỉ loại đứng trước tên chỉ để chọn loại, không phải tên
  let want = null;
  const w = WORDS.exec(fold(q.normalize('NFC')));
  if (w && q.normalize('NFC').length > w[0].length) { want = w[1] ? 'net' : w[2] ? 'coil' : w[3] ? 'contact' : w[4] ? 'terminal' : null; q = q.normalize('NFC').slice(w[0].length).trim(); }
  // "X1 5" nghĩa là hàng kẹp X1 cực 5; đồng thời thử cả "X15"
  const ks = [...new Set([key(q.replace(/\s+/g, ':')), key(q)])].filter(Boolean), f = fold(q).trim(), ts = ks.map(twin), pol = poleOf(q);
  const out = [];
  for (const o of M.index) {
    if (onPage !== null && o.p !== onPage || pol && o.pol && o.pol !== pol) continue; // gõ -110VDC thì không đưa ra +110VDC
    let s = Infinity;
    ks.forEach((k, i) => {
      if (o.k === k) s = Math.min(s, i * 0.5);
      else if (o.t === ts[i] && k.length > 1) s = Math.min(s, 6 + i); // BO1 và B01
      else if (o.k.startsWith(k + ':')) s = Math.min(s, 10 + i);
      else if (k.length > 1 && o.k.endsWith(':' + k)) s = Math.min(s, 14 + i);
      else if (k.length > 1 && o.k.startsWith(k)) s = Math.min(s, 20 + o.k.length - k.length);
      else if (k.length > 2 && o.k.includes(k)) s = Math.min(s, 40 + o.k.length - k.length);
    });
    if (s === Infinity && f.length > 1 && o.f.includes(f)) s = 30 + Math.min(20, o.f.length - f.length);
    if (s < Infinity) out.push({ ...o, s: s + o.w * 0.1 - (want && isKind(M, o, want) ? 3 : 0), exact: s < 1 });
  }
  out.sort((a, b) => a.s - b.s || (a.k === b.k ? 0 : a.label.localeCompare(b.label, 'en', { numeric: true })) || a.p - b.p || a.y - b.y || a.x - b.x);
  // chân thiết bị chỉ hiện khi gõ đúng, để danh sách gọn
  const seen = new Set();
  return out.filter(o => {
    if (o.kind === 'pin' && !o.exact) return false;
    const k = o.kind === 'el' ? 'e' + o.el : o.kind === 'net' ? `n${o.p}:${o.k}${o.pol}` : `${o.kind}${o.p}:${o.k}:${Math.round(o.x)}:${Math.round(o.y)}`;
    if (seen.has(k)) return false; seen.add(k); return true;
  }).slice(0, limit);
}

/** Vị trí tại điểm chạm trên bản vẽ. */
export function hitTest(M, p, x, y, tolU = 1.2) {
  const an = M.pages[p]; if (!an) return null;
  let best = null, bs = Infinity;
  for (const e of M.els) {
    if (e.p !== p || e.type === 'textgap') continue;
    const d = distPointBox(x, y, e.box) / an.u;
    if (d > tolU) continue;
    const area = (e.box[2] - e.box[0]) * (e.box[3] - e.box[1]) / (an.u * an.u);
    const s = d * 3 + Math.min(4, area * 0.02) - (e.type === 'terminal' ? 0.4 : 0);
    if (s < bs) { bs = s; best = { kind: 'el', el: e.id }; }
  }
  const w = nearestNode(M, p, x, y, tolU);
  if (w && (!best || (best.kind === 'el' && M.els[best.el].big && w.d < 0.8 * an.u) || (w.d / an.u) * 3 + 0.6 < bs)) return { kind: 'net', net: M.nodes[w.n].net, n: w.n, p, x: w.x, y: w.y };
  return best ? { ...best, p, x, y } : null;
}
