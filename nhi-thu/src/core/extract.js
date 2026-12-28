// Trích mạch: gộp mọi nhánh từ nguồn đến một vị trí, đường về cực âm và mạch cuộn của các rơ le trên đường đi thành một mạch duy nhất.
// Kết quả là đồ thị gồm điểm (đoạn dây cùng điện thế, không qua cực nào) và phần tử nối hai điểm, sẵn sàng để vẽ lại trên một tờ.
import { trace, condition, doubt, jumpText, sameWire } from './trace.js';
import { isLoad, describe } from './model.js';
import { key, wireName } from './labels.js';
import { roleOf, driverOf, coilRole, isRelay, COILS } from './roles.js';
import { gridOf } from './naming.js';

class Sets { // gộp các khóa dạng chữ thành từng nhóm
  constructor() { this.m = new Map(); }
  find(k) { let r = k; while (this.m.has(r) && this.m.get(r) !== r) r = this.m.get(r); while (k !== r) { const n = this.m.get(k) ?? r; this.m.set(k, r); k = n; } if (!this.m.has(r)) this.m.set(r, r); return r; }
  union(a, b) { const x = this.find(a), y = this.find(b); if (x !== y) this.m.set(y, x); return x; }
}

/** Các bước của một đường, theo chiều từ nguồn dương xuống. flip: đường về, đang ghi từ cực âm lên nên phải đảo lại. */
const downward = (path, flip) => (flip ? [...path.steps].reverse().map(s => (s.kind === 'el' ? { ...s, pinIn: s.pinOut, pinOut: s.pinIn, n1: s.n2, n2: s.n1 } : s.kind === 'jump' ? { ...s, na: s.nb, nb: s.na, p: s.from, from: s.p, label: s.label2, label2: s.label } : s)) : path.steps);

/**
 * Trích mạch của vị trí hit. drives: kèm mạch cuộn của các rơ le có tiếp điểm nằm trên đường mạch.
 * Trả về { points, parts, circuits, drives, reason } hoặc { reason } khi không dò được gì.
 */
export function extract(M, hit, { drives = true, branches = 40, most = 8 } = {}) {
  const circuits = [], had = new Set(), maybe = [];
  const add = (hit, by) => { const R = trace(M, hit, { branches, all: true }); if (!R.feed.length && !R.back.length) return R; circuits.push({ hit, R, by }); if (R.el) had.add(R.el.id); return R; };
  const first = add(hit, null); if (!circuits.length) return { reason: first.reason || 'khong-co-day' };
  if ([...first.feed, ...first.back].some(r => r.steps.every(s => s.kind === 'source' || s.kind === 'target'))) return { reason: 'tai-nguon' }; // chính là cực nguồn
  // rơ le nào kéo các tiếp điểm trên đường mạch, và cái gì cấp điện cho cuộn của nó
  for (let i = 0; i < circuits.length; i++) for (const r of [...circuits[i].R.feed, ...circuits[i].R.back]) for (const s of r.steps) {
    if (s.kind !== 'el' && !(s.kind === 'target' && s.el != null)) continue; const d = driverOf(M, M.els[s.el]); if (!d || d.far || had.has(d.el.id)) continue;
    had.add(d.el.id); maybe.push(d.el); if (!drives || circuits.length > most) continue;
    const b = d.el.box; add({ kind: 'el', el: d.el.id, p: d.el.p, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 }, s.el);
  }

  // ---- 1. Đường đi của từng nhánh thành chuỗi: dây, phần tử, dây, phần tử... ----
  const same = new Sets(), walks = [], bar = new Map(); // bar: nút dây có cực đấu dây nằm trên đường mạch
  const T = id => 't' + same.find('t' + id).slice(1);
  circuits.forEach((c, ci) => { const { R } = c; [...R.feed.map(r => [r, false]), ...R.back.map(r => [r, true])].forEach(([r, flip], bi) => walks.push({ c: ci, b: bi, r, flip, side: flip ? 'back' : 'feed', st: downward(r, flip) })); });
  for (const w of walks) w.st.forEach((s, i) => {
    if (s.kind === 'term' || s.kind === 'target' && s.el != null && ['terminal', 'pinbox'].includes(M.els[s.el].type)) bar.set(s.kind === 'term' ? s.n1 : s.n, s.el);
    // cùng một cực vẽ ở hai tờ, nối với nhau vì trùng tên: trên sơ đồ mới chỉ là một cực
    if (s.kind === 'jump' && s.how === 'terminal') { const a = w.st[i - 1], b = w.st[i + 1]; if (a?.el != null && b?.el != null && a.kind !== 'el' && b.kind !== 'el') { same.union('t' + Math.min(a.el, b.el), 't' + Math.max(a.el, b.el)); s.fused = true; } }
  });

  // ---- 2. Điểm: các nút dây nối liền nhau mà không phải đi qua một cực trên đường mạch ----
  const P = new Sets(), nets = new Set(), netOf = n => M.nodes[n].net, nk = n => 'n' + n;
  for (const w of walks) for (const s of w.st) for (const n of [s.n1, s.n2, s.na, s.nb, s.n, s.kind === 'source' ? s.src.n : undefined]) if (n !== undefined) nets.add(netOf(n));
  M.edges.forEach(e => { if (!e.cut && !bar.has(e.a) && !bar.has(e.b) && nets.has(netOf(e.a))) P.union(nk(e.a), nk(e.b)); });

  const parts = new Map(), info = new Map(), order = { n: 0 }; // info: khóa điểm -> số dây, nguồn, ghi chú
  const note = (k, f) => { const o = info.get(k) || info.set(k, []).get(k); o.push(f); };
  const partOf = (k, make) => { let q = parts.get(k); if (!q) { q = { id: k, order: order.n++, on: [], places: [], ...make() }; parts.set(k, q); } return q; };
  const at = s => ({ p: s.p, x: s.x, y: s.y, at: s.at });
  const seen = (q, s) => { if (!q.places.some(z => z.p === s.p && z.at === s.at)) q.places.push(at(s)); };

  for (const w of walks) {
    const c = circuits[w.c], R = c.R; let run = { keys: [], wires: [], soft: false }, prev = null, ended = false;
    const close = q => { // kết thúc một đoạn dây khi gặp phần tử q, hoặc đầu mút
      if (prev?.out !== undefined && !bar.has(prev.out)) run.keys.push(nk(prev.out)); if (q?.in !== undefined && !bar.has(q.in)) run.keys.push(nk(q.in));
      if (!run.keys.length) run.keys.push('v' + [prev?.key || 'dau' + w.c + w.side, q?.key || 'cuoi' + w.c + w.side].sort().join('|')); // hai phần tử chạm nhau, không có dây ở giữa
      for (const k of run.keys) P.union(run.keys[0], k);
      const k = run.keys[0]; for (const s of run.wires) note(k, { wire: s }); if (q || w.flip || !prev?.part?.goal) note(k, { side: w.side }); for (const f of run.notes || []) note(k, f);
      if (prev?.part) prev.part.on.at(-1).b = k; run = { keys: [], wires: [], soft: false }; return k;
    };
    const place = (q, key, a, b, s) => { const k = close({ key, in: a }); q.on.push({ a: k, b: null, w, c: w.c, side: w.side }); if (s) seen(q, s); prev = { key, out: b, part: q }; };
    w.st.forEach((s, i) => {
      if (s.kind === 'source') (run.notes ||= []).push({ src: { s: s.s, pol: s.pol, kind: s.src.kind, ref: s.src.ref, side: w.side, ...at(s) } });
      if (s.kind === 'seg') { for (const g of [s.seg, ...(s.more || [])]) for (const h of w.r.segs[g].edges) { const e = M.edges[h.i]; const l = [e.a, e.b].filter(n => !bar.has(n)); if (l.length) l.forEach(n => run.keys.push(nk(n))); else run.keys.push('e' + h.i); } if (s.wire) run.wires.push(s.wire); if (s.manual) (run.notes ||= []).push({ hand: true }); }
      else if (s.kind === 'jump') {
        if (s.fused) { const t = prev?.part; if (t && !s.sure) { t.soft = true; t.doubt = doubt(s); } return; }
        if (s.sure) { for (const n of [s.na, s.nb]) if (!bar.has(n)) run.keys.push(nk(n)); return; }
        const k = 'j' + [s.na, s.nb].sort((x, y) => x - y).join('-'), q = partOf(k, () => ({ style: 'jump', tag: '', name: jumpText(s), doubt: doubt(s), soft: true, els: [], from: s.from, to: s.p, pins: ['', ''] }));
        place(q, k, s.nb, s.na, s);
      } else if (s.kind === 'term' || s.kind === 'el' || s.kind === 'target' && s.el != null) {
        const e = M.els[s.el], goal = s.kind === 'target', what = s.what || describe(e), pole = s.kind === 'term' || goal && bar.has(s.n), elKey = (els, a, b) => 'e' + els.join('+') + ':' + [a, b].sort((x, y) => x - y).join('-');
        const goalKey = goal && !pole && elKey([s.el], R.feedPin?.n ?? s.n, R.back.length ? R.backPin.n : -1);
        if (goal && (w.flip ? R.feed.length > 0 : w.b > 0) && !pole) { // đường về bắt đầu, hoặc các nhánh sau kết thúc, ngay tại vị trí đã có trên sơ đồ
          const q = parts.get(goalKey); if (w.flip) prev = { key: goalKey, out: s.n, part: { on: [{}] } }; else { const k = close({ key: goalKey, in: s.n }); P.union(q.on[0].a, k); ended = true; } return;
        }
        const k = pole ? T(s.el) : goal ? goalKey : elKey(s.els || [s.el], s.n1, s.n2);
        const q = partOf(k, () => { const r = roleOf(M, e, what); return { style: r.style, name: r.name, plain: r.plain, tag: s.s && s.s !== what ? s.s : '', zone: e.zone || '', els: [...(s.els || [s.el])], pins: goal ? [R.feedPin?.name || '', R.backPin && R.backPin !== R.feedPin ? R.backPin.name || '' : ''] : [s.pinIn || '', s.pinOut || ''], contact: s.contact || '', what, guess: !!s.guess, need: condition(s), load: isLoad(e) }; });
        if (goal) { if (q.goal !== 'main') q.goal = w.c === 0 ? 'main' : 'drive'; (q.goalOf ||= new Set()).add(w.c); } if (pole && !q.els.includes(s.el)) q.els.push(s.el);
        if (pole) place(q, k, undefined, undefined, s);
        else if (goal) { // cuộn dây: phía cấp là chân của đường cấp, phía về là chân của đường về
          const o = w.flip ? { in: R.feedPin?.n, out: s.n } : { in: s.n, out: R.back.length ? R.backPin.n : undefined };
          place(q, k, w.flip ? undefined : o.in, o.out, s); q.goalOut = o.out;
        } else place(q, k, s.n1, s.n2, s);
      } else if (s.kind === 'target') (run.notes ||= []).push({ goal: true, s: s.s, ...at(s) });
    });
    if (!ended) close(null);
  }
  return finish(M, circuits, maybe, parts, info, P, T);
}

/** Gộp các điểm trùng nhau, sắp chiều phần tử và gắn nhãn cho từng điểm. */
function finish(M, circuits, maybe, parts, info, P, T) {
  const list = [...parts.values()];
  // cuộn dây cần xem: chân ra nằm ở đoạn đầu của đường về
  for (const q of list) if (q.goal) { const o = q.on[0]; if (q.goalOut !== undefined && !q.on.some(z => z.b)) o.b = 'n' + q.goalOut; o.b ??= 'x' + q.id; }
  // cực đấu dây có nhiều dây tới: gộp các dây phía trên với nhau, các dây phía dưới với nhau
  for (const q of list) {
    if (q.style !== 'term') continue; const on = q.on.filter(o => o.a && o.b), all = new Set(on.flatMap(o => [P.find(o.a), P.find(o.b)]));
    if (all.size > 2) { on.forEach(o => { P.union(on[0].a, o.a); }); on.forEach(o => { P.union(on[0].b, o.b); }); }
  }
  const pts = new Map(), pt = k => { const r = P.find(k); let o = pts.get(r); if (!o) pts.set(r, (o = { id: r, wires: [], src: [], sides: new Set(), parts: [], marks: [] })); return o; };
  for (const [k, l] of info) { const o = pt(k); for (const f of l) { if (f.wire && wireName(f.wire) && !o.wires.some(w => key(w) === key(f.wire))) o.wires.push(f.wire); if (f.src && !o.src.some(s => key(s.s || '') === key(f.src.s || '') && s.p === f.src.p)) o.src.push(f.src); if (f.side) o.sides.add(f.side); if (f.hand) o.hand = true; if (f.goal) o.goal = f; } }
  const out = [];
  for (const q of list.sort((a, b) => a.order - b.order)) {
    const o = q.on.find(z => z.a && z.b) || q.on[0]; if (!o?.a) continue; q.a = pt(o.a); q.b = o.b ? pt(o.b) : pt('x' + q.id); q.side = o.side; q.c = o.c; q.walk = o.w.b;
    if (q.a === q.b) { if (q.style !== 'jump') q.a.marks.push(q); continue; } // hai đầu cùng một dây: chỉ là một cực nằm trên dây
    q.a.parts.push(q); q.b.parts.push(q); out.push(q);
  }
  for (const c of circuits) c.name = c.R.el ? [c.R.el.full || c.R.el.tag].filter(Boolean)[0] || describe(c.R.el) : c.hit.label || '';
  const role = circuits[0].R.el && COILS.has(circuits[0].R.el.type) ? coilRole(M, circuits[0].R.el).role : '';
  if (!out.length) return { reason: 'tai-nguon' }; // vị trí nằm ngay trên dây nguồn, không có thiết bị nào ở giữa để vẽ
  const G = { points: [...pts.values()], parts: out, circuits, role, drives: maybe, marks: [...pts.values()].flatMap(o => o.marks) };
  // cuộn kéo tiếp điểm này; far: cuộn cùng tên chỉ có ở nhóm bản vẽ khác; alone: rơ le trung gian mà không thấy cuộn ở tờ nào
  for (const q of G.parts) if (q.style !== 'term' && q.els.length) {
    const e = M.els[q.els[0]], d = driverOf(M, e), b = d?.el.box, z = b && { el: d.el.id, p: d.el.p, at: gridOf(M.pages[d.el.p].grid, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2) };
    if (z) q[d.far ? 'far' : 'coil'] = z; else if (e.type === 'contact' && !q.zone && q.name === 'tiếp điểm rơ le' && isRelay(q.tag)) q.alone = true;
  }
  // phía nào chưa lần ra được thì ghi rõ ở đầu dây đó
  circuits.forEach((c, ci) => { const q = out.find(z => z.goalOf?.has(ci)), at = ci ? null : G.points.find(p => p.goal); for (const side of ['feed', 'back']) if (!c.R[side].length) { const p = at || q && (side === 'feed' ? q.a : q.b); if (p) p.lost = side; } });
  // màu dây theo điện thế: đỏ là phần nối tới nguồn cấp, xanh là phần nối tới đường về, tính đến chỗ có phụ tải
  // hai phía cùng lan ra một lượt: mạch không có phụ tải ở giữa thì mỗi đoạn dây lấy màu của đầu gần nó hơn
  const Q = ['feed', 'back'].flatMap(side => G.points.filter(p => !p.pole && p.src.some(s => s.side === side)).map(p => ((p.pole = side), p)));
  for (let i = 0; i < Q.length; i++) for (const q of Q[i].parts) if (!q.load) for (const o of [q.a, q.b]) if (!o.pole) { o.pole = Q[i].pole; Q.push(o); }
  for (const p of G.points) p.pole ||= p.lost === 'feed' || p.sides.has('feed') || !p.sides.has('back') ? 'feed' : 'back';
  others(M, G); return G;
}

/** Trên mỗi dây còn thiết bị nào khác đấu chung mà sơ đồ trích không vẽ: phải biết trước khi tách dây hoặc cô lập. */
function others(M, G) {
  const used = new Set([...G.parts, ...G.marks].flatMap(q => q.els)), drawn = new Set([...G.parts, ...G.marks].map(q => key(q.tag)).filter(Boolean));
  const nets = new Map(); // điện thế (các lưới nối liền qua chuyển trang) -> điểm trên sơ đồ
  for (const o of G.points) { const n = /^n(\d+)$/.exec(o.id) || G.parts.flatMap(q => (q.a === o || q.b === o ? q.on : [])).flatMap(z => [z.a, z.b]).map(k => /^n(\d+)$/.exec(k || '')).find(Boolean); if (n) { const w = sameWire(M, [M.nodes[+n[1]].net]), k = Math.min(...w); o.net = k; if (!nets.has(k)) nets.set(k, { w, o: [] }); nets.get(k).o.push(o); } }
  G.more = [];
  for (const { w, o } of nets.values()) {
    const l = new Map();
    for (const n of w) for (const id of M.nets[n].els) {
      const e = M.els[id]; if (used.has(id) || ['textgap', 'offpage', 'pinbox'].includes(e.type) || !(e.full || e.tag)) continue;
      const q = e.pins.find(z => M.nodes[z.n].net === n), s = e.full || [e.tag, q?.name].filter(Boolean).join(':'); if (drawn.has(key(s))) continue; if (!l.has(key(s))) l.set(key(s), { s, p: e.p, el: id });
    }
    if (l.size) G.more.push({ wire: o.flatMap(z => z.wires)[0] || o.flatMap(z => z.src)[0]?.s || '', rail: o.some(z => z.src.length) || l.size > 8, list: [...l.values()] });
  }
}
