// Ghép các trang đã nhận dạng thành một mô hình mạch thống nhất: lưới điện toàn bộ bản vẽ,
// liên kết giữa các trang, điểm nguồn, chỉ mục tìm kiếm. Có tính đến các chỉnh sửa tay.
import { DSU, hyp, distPointSeg, distPointBox, boxUnion } from './geom.js';
import { PASS_COST } from './analyze.js';
import { key, wireKey, poleOf, twin, sourceOf, kindByTag, switchName, looksTag, isLinkPlate } from './labels.js';
import { fold } from './viet.js';
import { gridOf, zoneBox } from './naming.js';
import { resolveRefs, zoneFit } from './sheets.js';
import { clean, readRef } from './refs.js';
import { signalKey } from './groups.js';
import { linkPages, labelNode } from './crosslink.js';

export const TYPE_NAME = {
  terminal: 'cực đấu dây', pinbox: 'chân thiết bị', contact: 'tiếp điểm', coil: 'cuộn dây', lamp: 'đèn', fuse: 'cầu chì', resistor: 'điện trở', link: 'cầu nối',
  device: 'thiết bị', motor: 'động cơ', transformer: 'máy biến áp', winding: 'cuộn dây biến dòng, biến áp', load: 'phụ tải', symbol: 'phần tử', textgap: 'số dây', manual: 'nối tay', offpage: 'ký hiệu sang trang khác',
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
    if (k === 'mcb' || k === 'fuse') return e.pins.some(q => /^[1-9][1-4]$/.test(q.name || '')) ? 'tiếp điểm phụ' : k === 'mcb' ? 'áp tô mát' : 'cầu chì';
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
 * edits: { joins, cuts, tags, sources, groups, sheets, refs, unlinks } do người dùng chỉnh tay.
 */
export function buildModel(ans, edits = {}) {
  const X = resolved(ans, edits), M = { pages: ans, nodes: [], edges: [], els: [], firstNode: [], firstEl: [], links: [], edits, X, group: X.group, groups: X.groups, sheet: X.sheet };
  ans.forEach((an, p) => {
    M.firstNode[p] = M.nodes.length; M.firstEl[p] = M.els.length;
    if (!an) return;
    const N = M.nodes.length;
    for (const n of an.nodes) M.nodes.push({ p, x: n.x, y: n.y, dot: n.dot });
    for (const e of an.edges) M.edges.push({ a: e.a + N, b: e.b + N, len: e.len / an.u, pts: e.pts, p });
    for (const e of an.elements) M.els.push({ ...e, p, id: M.els.length, local: e.id, pins: e.pins.map(q => ({ ...q, n: q.n + N })), ...(X.off[p].has(e.id) ? { type: 'offpage', tag: '', full: '', strip: null, txt: '', links: null, big: false } : null) });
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
  M.endLabels = []; // chữ ghi ở đầu dây hở, trừ các chữ đã hiểu là tham chiếu trang
  ans.forEach((an, p) => {
    if (!an) return;
    const lab = (n, s) => { const a = M.nets[local(p, n).net].labels; if (!a.includes(s)) a.push(s); };
    for (const l of an.loose) (l.labels || []).forEach((s, i) => { if (X.skip[p].has(l.lt?.[i])) return; lab(l.n, s); M.endLabels.push({ p, n: M.firstNode[p] + l.n, s, k: wireKey(s) }); });
    for (const r of X.refs) if (r.p === p && r.name) lab(r.ln, r.name);
    // trang đã ghi +110VDC mà mạch khác chỉ ghi 110VDC, không thấy -110VDC ở đâu: gần như chắc là dấu trừ bị mờ, không được coi là cực dương thứ hai
    const volt = s => (/\d+/.exec(s.s) || [''])[0], has = pol => an.sources.filter(s => !s.vague && s.pol === pol), lost = s => s.vague && s.pol === '+' && volt(s) && has('+').some(z => volt(z) === volt(s) && z.net !== s.net) && !has('-').some(z => volt(z) === volt(s));
    for (const s of an.sources) if (lost(s)) s.pol = '-';
    for (const s of an.sources) if (!s.vague || s.end) addSource(M, { p, n: (s.edge !== undefined ? wn.get(p + ':' + s.t) : undefined) ?? M.firstNode[p] + s.n, x: s.x ?? an.nodes[s.n].x, y: s.y ?? an.nodes[s.n].y, s: s.s, pol: s.pol, strong: s.strong, vague: s.vague, edge: s.edge });
    // tên cực tự nó là nguồn, ví dụ cực ghi "+" hoặc "L"
    for (const e of an.elements) if (e.type === 'terminal' && e.tag && !e.full) { const s = sourceOf(e.tag); if (s && !s.vague) addSource(M, { p, n: M.firstNode[p] + e.pins[0].n, x: (e.box[0] + e.box[2]) / 2, y: (e.box[1] + e.box[3]) / 2, s: e.tag, ...s }); }
  });
  for (const s of edits.sources || []) { const h = nearestNode(M, s.p, s.x, s.y, 3); if (h) addSource(M, { p: s.p, n: h.n, x: h.x, y: h.y, s: s.s || (s.pol === '-' ? 'Nguồn (-)' : 'Nguồn (+)'), pol: s.pol, strong: true, user: true }); }

  linkPages(M);
  indexAll(M);
  // một mạch mang cả hai cực là dấu hiệu nối nhầm, trên bản vẽ hoặc do nhận dạng
  M.conflicts = [];
  M.nets.forEach((n, i) => { for (const [a, b] of [['+', '-'], ['L', 'N']]) { const x = n.src.find(s => s.pol === a && !s.vague), y = n.src.find(s => s.pol === b && !s.vague); if (x && y) M.conflicts.push({ net: i, a: x, b: y }); } });
  return M;
}

/** Kết quả hiểu tham chiếu chỉ phụ thuộc các trang và vài phần khai báo, nên được giữ lại khi người dùng nối, cắt dây. */
let memo = null;
function resolved(ans, ed) {
  const k = JSON.stringify([ed.groups, ed.sheets, ed.refs]);
  if (!memo || memo.k !== k || memo.ans.length !== ans.length || memo.ans.some((a, i) => a !== ans[i])) memo = { k, ans: [...ans], X: resolveRefs(ans, ed) };
  return memo.X;
}

/** Đặt một nút đúng chỗ ghi số dây, để vị trí cần xem và điểm nguồn nằm đúng nơi có chữ. */
function splitAtLabels(M) {
  M.labelAt = []; M.edgeLabel = new Map(); let base = 0;
  const parts = new Map();
  M.pages.forEach((an, p) => {
    if (!an) return;
    for (const w of an.wireLabels) {
      if (M.X.skip[p].has(w.t)) continue;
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

// ---------------------------------------------------------------- tìm kiếm

function indexAll(M) {
  const I = M.index = [];
  const add = o => { o.k = key(o.label); o.pol = poleOf(o.label); o.t = twin(o.k); o.f = fold(o.label); if (o.k || o.f) I.push(o); };
  const at = (p, x, y) => gridOf(M.pages[p].grid, x, y);
  M.pages.forEach((an, p) => { if (an) an._ref = new Map(); });
  for (const e of M.els) {
    if (e.type === 'textgap' || e.type === 'offpage') continue;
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
  const names = new Set(M.refs.filter(r => signalKey(r.name)).map(r => key(r.name))); // tên tín hiệu ghi ở các địa chỉ sang tờ khác
  M.nets.forEach((n, i) => {
    for (const s of n.labels) {
      const nd = labelNode(M, i, s), N = M.nodes[nd];
      add({ kind: 'net', net: i, n: nd, p: N.p, x: N.x, y: N.y, at: at(N.p, N.x, N.y), label: s, w: 3, what: names.has(key(s)) ? 'tín hiệu' : 'số dây' });
    }
  });
  for (const r of M.refs) if (names.has(key(r.name)) && !M.nets[r.net].labels.some(s => key(s) === key(r.name))) add({ kind: 'net', net: r.net, n: r.n, p: r.p, x: r.x, y: r.y, at: r.grid, label: r.name, w: 2.5, what: 'tín hiệu' });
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
  const a = addressOf(M, raw); if (a) return atAddress(M, a, raw);
  let onPage = null, q = raw;
  const m = /^(.*?)[\s,;]*(trang|tr\.?|tờ|to|sh\.?|sheet)\s*(\d{1,3})$/iu.exec(raw.normalize('NFC'));
  if (m) {
    // "trang 5" là trang thứ 5 của file, "tờ 5" là tờ ghi số 5 ở khung tên
    const byNo = M.sheet.flatMap((v, p) => (v === +m[3] ? [p] : [])), l = /^tr/i.test(m[2]) || !byNo.length ? [+m[3] - 1] : byNo;
    onPage = l[0]; q = m[1].trim(); if (!q) return l.filter(p => M.pages[p]).map(p => ({ kind: 'page', p, label: `Trang ${p + 1}`, what: M.sheet[p] != null && M.sheet[p] !== p + 1 ? `mở trang, tờ ${M.sheet[p]}` : 'mở trang', s: 0 }));
  }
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
    if (e.p !== p || e.type === 'textgap' || e.type === 'offpage') continue;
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

/**
 * Hiểu một địa chỉ gõ vào ô tìm theo đúng cách ghi trên bản vẽ: "=E02/25", "=E02/25.6", "Q1.K50=E02/25.6". Bỏ dấu = cũng được nếu E02 là một nhóm trong file.
 * Trả về { page, row, col, name, loc, goals } hoặc null khi không phải địa chỉ.
 */
export function addressOf(M, raw) {
  const s = clean(raw), full = z => readRef(z).find(o => /=/.test(o.loc)), m = /^(?:(.*[ =]))?([A-Z]{1,4}\d{0,3}[A-Z]?)( ?[/.] ?\d.*)$/.exec(s);
  const o = full(s) || (m && M.X.place.includes('=' + m[2]) ? full(`${m[1] || ''}=${m[2]}${m[3].replace(/^ ?\. ?/, '/')}`) : null); if (!o) return null;
  const g = /=[^+&]+/.exec(o.loc)[0]; return { ...o, goals: M.sheet.flatMap((v, p) => (v === o.page && M.X.place[p] === g && M.pages[p] ? [p] : [])) };
}
/** Các vị trí ứng với một địa chỉ: chỗ được chỉ tới trước, rồi tới các đầu dây đang ghi đúng địa chỉ đó. */
function atAddress(M, a, raw) {
  const out = [], hit = (r, s) => out.push({ kind: 'net', net: r.net, n: r.n, p: r.p, x: r.x, y: r.y, at: r.grid, label: r.name || r.text, what: 'tín hiệu', k: key(r.name || r.text), pol: '', s, exact: true });
  for (const p of a.goals) {
    const g = goalOf(M, { ...a, goals: [p] }), l = g.ref || a.name || a.col == null ? [] : M.refs.filter(r => r.p === p && +(/\d+$/.exec(r.grid || '') || [NaN])[0] === a.col + (M.colShift || 0) && (!a.row || r.grid[0] === a.row)); // không ghi tên tín hiệu mà ô đó chỉ có một đầu dây thì chính là nó
    if (g.ref || l.length === 1) hit(g.ref || l[0], 0); else out.push({ kind: 'page', p, box: g.box, at: (a.row || '') + (a.col == null ? '' : a.col + (M.colShift || 0)), label: clean(raw), what: 'địa chỉ trên bản vẽ', s: 0, exact: true });
  }
  for (const r of M.refs) if (key(r.text) === key(raw) && !out.some(o => o.n === r.n)) hit(r, 1);
  return out;
}
/** Nơi một địa chỉ chỉ tới: đầu dây hoặc chữ cùng tên tín hiệu ở tờ kia, không có thì ô được ghi. from: trang đang ghi địa chỉ đó. */
export function goalOf(M, m, from) {
  const k = signalKey(m.name), fit = r => (r.goals.includes(from) ? 4 : 0) + zoneFit(m, r.grid);
  if (k) for (const p of m.goals) {
    const r = M.refs.filter(r => r.p === p && signalKey(r.name) === k).sort((a, b) => fit(b) - fit(a))[0]; if (r) return { p, box: refBox(M, r), ref: r };
    const t = M.X.marks[p].filter(z => signalKey(z.name) === k).map(z => M.pages[p].texts[z.t])[0] || M.pages[p].texts.find(t => key(t.s) === key(m.name)); if (t) return { p, box: t.box, text: t.s };
  }
  const p = m.goals[0]; return { p, box: M.pages[p] && zoneBox(M.pages[p], m.row, m.col == null ? null : m.col + (M.colShift || 0)) };
}

/** Khung chữ của một tham chiếu trang, gồm cả vòng tròn hoặc mũi tên bao quanh chữ. */
export function refBox(M, r) {
  const T = M.pages[r.p].texts, b = r.t.map(i => T[i].box).reduce(boxUnion), e = r.sym && r.el >= 0 ? M.els[M.firstEl[r.p] + r.el] : null;
  return e && e.type === 'offpage' ? boxUnion(b, e.box) : b;
}
/**
 * Tham chiếu tại điểm chạm: { ref } là chỗ dây sang tờ khác, { mark } là chữ chỉ vị trí tiếp điểm, cuộn dây ở tờ khác.
 * d là khoảng cách tới khung chữ, tính theo cỡ chữ.
 */
export function refAt(M, p, x, y, tolU = 1) {
  const an = M.pages[p]; if (!an) return null;
  let b = null; const see = (o, box) => { const d = distPointBox(x, y, box) / an.u; if (d <= tolU && (!b || d < b.d)) b = { ...o, d }; };
  for (const r of M.refs) if (r.p === p) see({ ref: r }, refBox(M, r));
  for (const m of M.X.marks[p]) see({ mark: m }, an.texts[m.t].box);
  return b;
}
