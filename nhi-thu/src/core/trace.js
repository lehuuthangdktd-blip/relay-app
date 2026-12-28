// Dò đường từ nguồn đến một vị trí. Tìm trên đồ thị lưới điện (net), sau đó dựng lại từng đoạn dây trên bản vẽ.
import { PASS_COST } from './analyze.js';
import { isFeed, isReturn, opposite, polName, key, wireName } from './labels.js';
import { isLoad, describe, contactState } from './model.js';
import { gridOf } from './naming.js';

const LOAD_COST = 50, GUESS_COST = 14;

class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, t = a[0], l = a.pop(); if (a.length) { a[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[i][0] <= a[c][0]) break; [a[i], a[c]] = [a[c], a[i]]; i = c; } } return t; }
  get size() { return this.a.length; }
}

/** Cạnh của đồ thị lưới điện: phần tử nối hai net, hoặc liên kết sang trang khác. */
function netGraph(M) {
  if (M.G) return M.G;
  const G = M.nets.map(() => []);
  const add = (na, nb, cost, ref) => {
    const a = M.nodes[na].net, b = M.nodes[nb].net;
    if (a === b) return;
    G[a].push({ to: b, na, nb, cost, ...ref }); G[b].push({ to: a, na: nb, nb: na, cost, ...ref });
  };
  for (const e of M.els) {
    if (e.type === 'device' && e.big) { // bên trong thiết bị không vẽ: chỉ là phỏng đoán, ưu tiên cặp chân gần nhau
      const u = M.pages[e.p].u, ps = e.pins.filter(q => !q.inside);
      if (ps.length > 80) continue;
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const a = M.nodes[ps[i].n], b = M.nodes[ps[j].n];
        add(ps[i].n, ps[j].n, GUESS_COST + Math.min(10, 0.05 * Math.hypot(a.x - b.x, a.y - b.y) / u), { el: e.id, i: e.pins.indexOf(ps[i]), j: e.pins.indexOf(ps[j]), guess: true });
      }
      continue;
    }
    if (!e.links) { // máy biến áp, động cơ nhiều chân: chỉ đi qua khi không còn cách khác
      if (e.type === 'transformer') for (let i = 0; i < e.pins.length; i++) for (let j = i + 1; j < e.pins.length; j++) add(e.pins[i].n, e.pins[j].n, PASS_COST.transformer, { el: e.id, i, j });
      continue;
    }
    e.links.forEach(([i, j], li) => add(e.pins[i].n, e.pins[j].n, e.type === 'device' ? 4 : PASS_COST[e.type] ?? 1, { el: e.id, i, j, li }));
  }
  for (const l of M.links) add(l.a, l.b, l.cost, { link: l });
  return (M.G = G);
}

/** Dijkstra trên lưới điện. ban: net, phần tử, cạnh bị cấm. goal(net) trả về chi phí cộng thêm nếu là đích, ngược lại null. */
function shortest(M, starts, goal, { banNet, banEl, banEdge, side, maxCost = 400 } = {}) {
  const G = netGraph(M), dist = new Map(), prev = new Map(), H = new Heap();
  let best = null, bc = Infinity;
  for (const s of starts) if (!dist.has(s.net) || dist.get(s.net) > (s.cost || 0)) { dist.set(s.net, s.cost || 0); H.push(s.cost || 0, s.net); prev.set(s.net, { start: s }); }
  const done = new Set();
  while (H.size) {
    const [d, n] = H.pop();
    if (d >= bc || d > maxCost) break;
    if (done.has(n)) continue; done.add(n);
    const g = goal(n);
    if (g !== null && d + g < bc) { bc = d + g; best = n; }
    if (goal.stop && goal.stop(n) && !prev.get(n).start) continue;
    for (const e of G[n]) {
      if (done.has(e.to) || (e.el !== undefined && banEl && banEl.has(e.el)) || (banNet && banNet(e.to)) || (banEdge && banEdge(n, e)) || (e.link?.g !== undefined && M.home >= 0 && e.link.g !== M.home)) continue;
      // đường về cực âm đi qua phụ tải là bình thường; đường từ nguồn đi qua phụ tải khác là bất thường
      const c = d + (side === 'return' && e.el !== undefined && (e.guess || isLoad(M.els[e.el])) ? 6 + (e.guess ? e.cost - GUESS_COST : 0) : e.cost);
      if (c < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, c); prev.set(e.to, { from: n, e }); H.push(c, e.to); }
    }
  }
  if (best === null) return { path: null, cost: Infinity, seen: done };
  const hops = []; let n = best;
  while (prev.get(n).e) { const q = prev.get(n); hops.push({ from: q.from, to: n, e: q.e }); n = q.from; }
  hops.reverse();
  return { path: hops, start: prev.get(n).start, end: best, cost: bc, seen: done };
}

/** Đích là nguồn cấp (+, L) hoặc nguồn về (-, N). Trả về hàm chi phí theo net. */
function goalFor(M, side, { prefer, userOnly } = {}) {
  const want = side === 'feed' ? isFeed : isReturn;
  const hasUser = (M.sources || []).some(s => s.user && want(s.pol));
  const up = new Set(); // net có liên kết sang trang trước hoặc nhãn trùng: có thể còn nguồn phía trên
  for (const l of M.links) { const a = M.nodes[l.a], b = M.nodes[l.b]; if (l.type === 'xref') up.add(a.p > b.p ? a.net : b.net); else { up.add(a.net); up.add(b.net); } }
  const cost = new Map();
  M.nets.forEach((n, i) => {
    let c = null;
    for (const s of n.src) {
      if (!want(s.pol)) continue;
      let v = s.user ? 0 : (s.strong ? 0 : 1.2) + (up.has(i) ? 5 : 0) + (hasUser ? 30 : 0);
      if (prefer && s.pol !== prefer) v += 8;
      if (c === null || v < c) c = v;
    }
    if (c !== null) cost.set(i, c);
  });
  if (!userOnly) {
    // cuộn thứ cấp biến dòng, biến điện áp cũng là nguồn của mạch đo lường và bảo vệ
    for (const e of M.els) if (e.type === 'winding' || e.type === 'transformer') for (const q of e.pins) { const i = M.nodes[q.n].net; if (!cost.has(i)) cost.set(i, e.type === 'winding' ? 45 : 30); }
    // dây đi sang trang không có trong file
    for (const r of M.refs) if (!r.to && !cost.has(r.net) && r.goal !== r.p) cost.set(r.net, 32 + (r.page > (M.sheet[r.p] ?? r.p + 1) ? 3 : 0));
  }
  const g = n => cost.get(n) ?? null;
  g.cost = cost;
  g.stop = n => cost.get(n) <= 1.3 && M.nets[n].src.length > 0; // tới nguồn thật thì dừng, không đi xuyên qua thanh cái nguồn
  return g;
}

const banFor = (M, side, startNets) => {
  const bad = side === 'feed' ? p => isReturn(p) || p === 'E' : p => isFeed(p) || p === 'E';
  return n => !startNets.has(n) && M.nets[n].src.some(s => bad(s.pol)) && !M.nets[n].src.some(s => !bad(s.pol));
};

/** Chuẩn hóa vị trí cần tìm thành các điểm bắt đầu. */
function startsOf(M, target) {
  if (target.kind === 'el' || target.kind === 'pin') {
    const e = M.els[target.el];
    const pins = target.kind === 'pin' ? [target.pin] : e.pins.map((_, i) => i);
    return { el: e, pins: pins.map(i => ({ i, n: e.pins[i].n, net: M.nodes[e.pins[i].n].net, name: e.pins[i].name })) };
  }
  if (target.kind === 'net') return { el: null, pins: [{ i: 0, n: target.n, net: M.nodes[target.n].net }] };
  return null;
}

/**
 * Dò mạch đến vị trí target.
 * Trả về { feed:[đường...], back:[đường...], note, target } trong đó mỗi đường gồm source, steps, segs, needs, cost.
 */
export function trace(M, target, { branches = 10, all: every = false } = {}) {
  const S = startsOf(M, target); M.home = M.group[target.p ?? (S?.pins[0] ? M.nodes[S.pins[0].n].p : 0)] ?? -1; // cụm trang đang xét
  if (!S || !S.pins.length) return { feed: [], back: [], reason: 'khong-co-day' };
  const banEl = new Set(S.el && S.el.type !== 'terminal' && S.el.type !== 'pinbox' ? [S.el.id] : []);
  const gf = goalFor(M, 'feed'), gb = goalFor(M, 'return');
  const nets = new Set(S.pins.map(q => q.net));
  const one = (q, side, g) => {
    const start = [{ net: q.net, n: q.n, pin: q.i }];
    return shortest(M, start, g, { banEl, side, banNet: banFor(M, side, new Set([q.net])) });
  };
  // Chọn chân phía nguồn và chân phía về sao cho tổng chi phí nhỏ nhất
  const F = S.pins.map(q => one(q, 'feed', gf)), B = S.pins.map(q => one(q, 'return', gb));
  let pick = null;
  S.pins.forEach((q, i) => S.pins.forEach((r, j) => {
    if (S.pins.length > 1 && i === j) return;
    const c = Math.min(F[i].cost, 500) + Math.min(B[j].cost, 500) * 0.98;
    if (!pick || c < pick.c) pick = { c, i, j };
  }));
  if (S.pins.length > 2 || S.el?.type === 'device') { // thiết bị nhiều chân: chân gần nguồn nhất, chân gần cực về nhất
    const i = F.reduce((b, z, k) => (z.cost < F[b].cost ? k : b), 0);
    let j = -1; B.forEach((z, k) => { if (k !== i && (j < 0 || z.cost < B[j].cost)) j = k; });
    pick = { i, j: j < 0 ? i : j };
  }
  // Mạch xoay chiều không ghi L, N: hai chân đều dẫn về cùng nguồn. Phía có nhiều tiếp điểm điều khiển là phía cấp.
  if (S.pins.length === 2 && (S.el && isLoad(S.el) || !B.some(r => r.path))) {
    const clean = r => r.path && !r.path.some(h => h.e.el !== undefined && isLoad(M.els[h.e.el])), nc = r => r.path.filter(h => h.e.el !== undefined && M.els[h.e.el].type === 'contact').length;
    if (clean(F[0]) && clean(F[1])) { const i = nc(F[0]) === nc(F[1]) ? pick.i : nc(F[0]) > nc(F[1]) ? 0 : 1; pick = { i, j: 1 - i }; }
  }
  const res = { target, el: S.el, feed: [], back: [] };
  const fp = S.pins[pick.i], bp = S.pins[pick.j];
  let all = F[pick.i].path ? kShortest(M, fp, F[pick.i], gf, { banEl, side: 'feed', k: branches, every }) : [];
  // đường về không dùng lại phần tử đã đi qua ở đường cấp
  if (F[pick.i].path) {
    const usedEl = new Set([...banEl, ...F[pick.i].path.filter(h => h.e.el !== undefined).map(h => h.e.el)]);
    // và không quay ngược lên các dây phía nguồn: dòng đã xuống tới vị trí thì chỉ đi tiếp xuống cực về
    // (dây chung với vị trí thì được đi, và chỉ tính tới chỗ phải đoán đầu tiên vì phía trên chỗ đó chưa chắc đã là phía nguồn)
    const up = F[pick.i].path, one = up.findIndex(h => h.e.el !== undefined && M.els[h.e.el].type !== 'textgap'), odd = up.findIndex(h => h.e.guess), to = (i, j) => up.slice(i, j < 0 ? up.length : j).map(h => h.to);
    const above = one < 0 ? new Set() : sameWire(M, to(one, odd)); for (const n of sameWire(M, [...S.pins.map(q => q.net), ...to(0, one)])) above.delete(n);
    const ban = banFor(M, 'return', new Set([bp.net])), go = (banNet, banEdge) => shortest(M, [{ net: bp.net, n: bp.n }], gb, { banEl: usedEl, side: 'return', banNet, banEdge });
    // vị trí nằm trên dây: đường về phải rời đi ở phía khác với phía nguồn cấp tới
    const D = S.pins.length === 1 ? beyond(M, F[pick.i], bp) : null;
    const past = D && ((n, e) => n === bp.net && !D.has(e.na)), down = n => above.has(n) || ban(n); let again = null;
    for (const [net, edge] of [past && [down, past], [down], past && [ban, past], [ban]].filter(Boolean)) { again = go(net, edge); if (again.path) break; }
    if (again.path || bp.net !== fp.net) B[pick.j] = again;
    else if (B[pick.j].path && B[pick.j].path.length) B[pick.j] = again;
  }
  // vị trí là cực hoặc dây: bỏ nhánh đi vòng rồi quay ngược lên từ phía phụ tải, nếu còn nhánh đi xuôi
  if (all.length > 1 && fp.net === bp.net) {
    const near = r => { const h = (r.path || []).find(h => h.e.el === undefined || M.els[h.e.el].type !== 'textgap'); return h && (h.e.el !== undefined ? 'e' + h.e.el : 'l' + [h.e.na, h.e.nb].sort((x, y) => x - y)); };
    const down = near(B[pick.j]), ok = all.filter(r => near(r) !== down); if (down && ok.length) all = ok;
  }
  res.feed = all.map(r => render(M, r, 'feed', S, fp));
  if (B[pick.j].path) res.back = [render(M, B[pick.j], 'return', S, bp)];
  res.feedPin = fp; res.backPin = bp;
  res.pins = S.pins.map((q, i) => ({ ...q, feed: F[i].cost, back: B[i].cost }));
  if (!res.feed.length) { res.reason = 'khong-thay-nguon'; res.ends = openEnds(M, F[pick.i].seen); }
  // vị trí nằm sau tải: đường từ cực dương phải đi qua cuộn dây hoặc đèn
  const f0 = res.feed[0], b0 = res.back[0];
  if (f0 && f0.loads.length && b0 && !b0.loads.length && b0.cost < f0.cost) res.side = 'return';
  else if (b0 && !b0.steps.some(s => s.kind === 'el') && f0 && f0.cost > LOAD_COST) res.side = 'return';
  return res;
}

/** Các lưới dây cùng điện thế với các lưới đã cho: gồm cả phần vẽ ở tờ khác, nối qua chỗ chuyển trang chắc chắn. */
export function sameWire(M, nets) {
  const by = (M.linkedNets ||= M.links.reduce((m, l) => { if (l.sure !== false) for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) { const n = M.nodes[a].net; if (!m.has(n)) m.set(n, []); m.get(n).push(M.nodes[b].net); } return m; }, new Map()));
  const s = new Set(nets), q = [...s]; while (q.length) for (const n of by.get(q.pop()) || []) if (!s.has(n)) { s.add(n); q.push(n); } return s;
}

/** Các nút dây nằm phía bên kia của vị trí, nhìn từ nguồn cấp. */
function beyond(M, r, pin) {
  const from = r.path.length ? r.path[0].e.na : M.nets[pin.net].src.find(s => isFeed(s.pol))?.n; if (from === undefined) return null;
  const up = new Set((wirePath(M, from, pin.n) || []).map(z => z.i)); if (!up.size) return null;
  const D = new Set([pin.n]), Q = [pin.n];
  while (Q.length) { const n = Q.pop(); for (const i of M.adj[n]) { if (up.has(i)) continue; const e = M.edges[i], o = e.a === n ? e.b : e.a; if (!D.has(o)) { D.add(o); Q.push(o); } } }
  return D;
}

/** Các nhánh song song: thuật toán Yen, bỏ nhánh phải đi qua phụ tải khác. */
function kShortest(M, pin, full, goalAll, { banEl, side, k, every }) {
  // qua máy biến áp thì chỉ xét nhánh ở phía thứ cấp, phần sơ cấp giữ nguyên
  const isT = h => h.e.el !== undefined && M.els[h.e.el].type === 'transformer';
  const cut = full.path.findIndex(isT);
  const first = cut < 0 ? full : { ...full, path: full.path.slice(0, cut), end: full.path[cut].from };
  const tail = cut < 0 ? [] : full.path.slice(cut);
  const real = M.nets[full.end].src.length > 0;
  const goal = cut >= 0 ? n => (n === first.end ? 0 : null) : n => (real === M.nets[n].src.length > 0 ? goalAll(n) : null);
  goal.stop = cut >= 0 ? n => n === first.end : goalAll.stop;
  if (!first.path.length) return [full];
  first.cost = first.path.reduce((s, h) => s + h.e.cost, 0);
  const A = [first], cand = [], sig = r => r.path.map(h => (h.e.el !== undefined ? 'e' + h.e.el + ':' + (h.e.li ?? '') : 'l' + h.e.na + '-' + h.e.nb)).join('>');
  const seen = new Set([sig(first)]);
  const base = first.cost;
  const t0 = Date.now();
  let done = false;
  while (A.length < k && Date.now() - t0 < 600) {
    const last = A[A.length - 1];
    for (let i = 0; i < last.path.length; i++) {
      const root = last.path.slice(0, i), spurNet = last.path[i].from;
      const used = new Set(root.map(h => h.from)); used.delete(spurNet);
      const banned = [];
      for (const r of A) if (r.path.length > i && sameRoot(r.path, root)) banned.push(r.path[i].e);
      const rootCost = root.reduce((s, h) => s + h.e.cost, 0);
      const usedEl = new Set([...banEl, ...root.filter(h => h.e.el !== undefined).map(h => h.e.el)]);
      const r = shortest(M, [{ net: spurNet, n: i ? root[i - 1].e.nb : pin.n }], goal, {
        banEl: usedEl, banNet: (f => n => used.has(n) || f(n))(banFor(M, side, new Set([spurNet]))),
        side, banEdge: (n, e) => n === spurNet && banned.some(b => b.to === e.to && b.el === e.el && b.link === e.link && b.i === e.i && b.j === e.j),
        maxCost: base + 30 - rootCost,
      });
      if (!r.path || r.path.some(h => h.e.el !== undefined && (isLoad(M.els[h.e.el]) || M.els[h.e.el].type === 'transformer')) && !first.path.some(h => h.e.el !== undefined && (isLoad(M.els[h.e.el]) || M.els[h.e.el].type === 'transformer'))) continue;
      const c = { path: [...root, ...r.path], start: first.start, end: r.end, cost: rootCost + r.cost };
      const s = sig(c), els = c.path.filter(h => h.e.el !== undefined).map(h => h.e.el);
      if (new Set(els).size < els.length) continue; // đi lại cùng một phần tử hai lần là vô nghĩa
      if (!seen.has(s)) { seen.add(s); cand.push(c); }
    }
    cand.sort((a, b) => a.cost - b.cost);
    if (!cand.length || cand[0].cost > base + 30) { done = true; break; }
    A.push(cand.shift());
  }
  if (every && !done) cover(M, pin, A, goal, { banEl, side, most: base + 30 });
  return dropDetours(M, A).map(r => ({ ...r, path: [...r.path, ...tail], end: full.end, cost: r.cost + full.cost - base }));
}
/**
 * Nhiều cụm song song mắc nối tiếp thì số tổ hợp nhánh rất lớn, không liệt kê hết được (6 cụm, mỗi cụm 3 nhánh đã là 729 đường).
 * Hàm này bổ sung cho mỗi phần tử chưa có mặt một đường đi qua nó, để không thiết bị nào trên mạch bị bỏ sót.
 */
function cover(M, pin, A, goal, { banEl, side, most }) {
  const G = netGraph(M), ban = banFor(M, side, new Set([pin.net])), end = n => n !== pin.net && goal(n) !== null && !!goal.stop?.(n), t0 = Date.now();
  const plain = e => !e.guess && (e.el === undefined || !banEl.has(e.el) && !isLoad(M.els[e.el]) && M.els[e.el].type !== 'transformer') && !(e.link?.g !== undefined && M.home >= 0 && e.link.g !== M.home) && !ban(e.to);
  const Z = new Set([pin.net]), Q = [pin.net]; while (Q.length) { const n = Q.pop(); if (!end(n)) for (const e of G[n]) if (plain(e) && !Z.has(e.to)) { Z.add(e.to); Q.push(e.to); } }
  // cành cụt không nằm trên đường nào từ nguồn đến vị trí: tỉa dần từ ngọn
  const deg = new Map([...Z].map(n => [n, G[n].filter(e => plain(e) && Z.has(e.to)).length])), cut = [...Z].filter(n => deg.get(n) < 2 && n !== pin.net && goal(n) === null);
  while (cut.length) { const n = cut.pop(); if (!Z.delete(n)) continue; for (const e of G[n]) if (Z.has(e.to) && plain(e)) { deg.set(e.to, deg.get(e.to) - 1); if (deg.get(e.to) < 2 && e.to !== pin.net && goal(e.to) === null) cut.push(e.to); } }
  const id = e => e.el + ':' + (e.li ?? ''), have = new Set(A.flatMap(r => r.path.filter(h => h.e.el !== undefined).map(h => id(h.e)))), sum = l => l.reduce((s, h) => s + h.e.cost, 0);
  const part = (net, n, goal, nets, els) => shortest(M, [{ net, n }], goal, { banEl: new Set([...banEl, ...els]), banNet: x => nets.has(x) || !Z.has(x) || ban(x), side, maxCost: most }).path;
  const elsOf = l => l.filter(h => h.e.el !== undefined).map(h => h.e.el), netsOf = l => l.flatMap(h => [h.from, h.to]);
  for (const a of Z) for (const e of G[a]) {
    if (e.el === undefined || !Z.has(e.to) || !plain(e) || have.has(id(e)) || end(a) || Date.now() - t0 > 1500) continue;
    const b = e.to, to = Object.assign(n => (n === a ? 0 : null), { stop: n => n === a || end(n) }); let up, down;
    // hai nửa đường không được đụng nhau: tìm nửa này trước, không được thì tìm nửa kia trước
    down = part(pin.net, pin.n, to, new Set([b]), [e.el]); up = down && part(b, e.nb, goal, new Set([pin.net, a, ...netsOf(down)]), [e.el, ...elsOf(down)]);
    if (!up) { up = part(b, e.nb, goal, new Set([pin.net, a]), [e.el]); down = up && part(pin.net, pin.n, to, new Set([b, ...netsOf(up)]), [e.el, ...elsOf(up)]); }
    if (!up || !down) continue; const path = [...down, { from: a, to: b, e }, ...up], cost = sum(path); if (cost > most) continue;
    A.push({ path, start: A[0].start, end: path.at(-1).to, cost }); for (const h of path) if (h.e.el !== undefined) have.add(id(h.e));
  }
}
const sameRoot = (p, root) => root.every((h, i) => p[i] && p[i].from === h.from && p[i].to === h.to && p[i].e.el === h.e.el);

/** Bỏ nhánh đi vòng thừa: chứa trọn mọi phần tử của một nhánh ngắn hơn cộng thêm phần tử khác. */
function dropDetours(M, A) {
  const set = r => new Set(r.path.filter(h => h.e.el !== undefined && M.els[h.e.el].type !== 'textgap').map(h => h.e.el + (h.e.guess ? ':' + Math.min(h.e.i, h.e.j) + '-' + Math.max(h.e.i, h.e.j) : '')));
  const keep = [], names = new Set();
  // các pha của cùng một dãy thiết bị (áp tô mát ba cực, công tắc tơ) không phải nhánh khác nhau
  const nm = r => r.path.map(h => (h.e.el !== undefined ? M.els[h.e.el] : null)).filter(e => e && e.type !== 'textgap').map(e => (e.tag && e.sharedTag ? e.tag : 'e' + e.id)).join('>');
  const tagSig = r => r.path.map(h => (h.e.el !== undefined ? M.els[h.e.el].tag || 'e' + h.e.el : 'l')).join('>') + '|' + M.nodes[r.path[0].e.na].net;
  const poles = A.length > 4 && A.every(r => /./.test(nm(r))) && new Set(A.map(tagSig)).size <= A.length / 2;
  if (poles) A = A.filter(r => { const t = tagSig(r); if (names.has(t)) return false; names.add(t); return true; });
  for (const r of A) { const s = set(r); if (!keep.some(q => { const z = set(q); return z.size <= s.size && [...z].every(x => s.has(x)); })) keep.push(r); }
  return keep;
}

/** Đường ngắn nhất theo dây dẫn giữa hai nút trong cùng một net. Trả về danh sách cạnh. */
export function wirePath(M, a, b) {
  if (a === b) return [];
  const dist = new Map([[a, 0]]), prev = new Map(), H = new Heap(); H.push(0, a);
  while (H.size) {
    const [d, n] = H.pop();
    if (n === b) break;
    if (d > dist.get(n)) continue;
    for (const i of M.adj[n]) { const e = M.edges[i], o = e.a === n ? e.b : e.a, c = d + e.len + 0.01; if (c < (dist.get(o) ?? Infinity)) { dist.set(o, c); prev.set(o, { n, i }); H.push(c, o); } }
  }
  if (!prev.has(b)) return null;
  const r = []; let n = b;
  while (n !== a) { const q = prev.get(n); r.push({ i: q.i, from: q.n, to: n }); n = q.n; }
  return r.reverse();
}

const termAt = M => (M.termAt ||= new Map(M.els.filter(e => e.type === 'terminal').map(e => [e.pins[0].n, e.id])));

/** Dựng danh sách bước và các đoạn dây, theo chiều từ nguồn đến vị trí. */
function render(M, r, side, S, pin) {
  // r.path đi từ vị trí ra nguồn, đảo lại cho đúng chiều nguồn -> vị trí
  const T = termAt(M);
  const goalNet = r.end, wantsFeed = side === 'feed';
  const srcs = M.nets[goalNet].src.filter(s => (wantsFeed ? isFeed(s.pol) : isReturn(s.pol)));
  const lastNode = r.path.length ? r.path[r.path.length - 1].e.nb : pin.n;
  let source = null, bestLen = Infinity;
  for (const s of srcs) { const w = wirePath(M, s.n, lastNode); if (!w) continue; const len = w.reduce((x, h) => x + M.edges[h.i].len, 0) - (s.end ? 5 : 0) - (s.user ? 1000 : 0) + (s.strong ? 0 : 3); if (len < bestLen) { bestLen = len; source = { ...s, kind: 'label' }; } }
  if (!source) {
    const el = M.els.find(e => (e.type === 'transformer' || e.type === 'winding') && e.pins.some(q => M.nodes[q.n].net === goalNet));
    const ref = M.refs.find(z => !z.to && z.net === goalNet && z.goal !== z.p);
    if (ref) source = { kind: 'ref', ref: ref.id, miss: ref.miss, page: ref.page, goal: ref.goal, n: ref.n, p: ref.p, x: ref.x, y: ref.y, s: ref.text, pol: null };
    else if (el) { const q = el.pins.find(z => M.nodes[z.n].net === goalNet); source = { kind: 'el', el: el.id, n: q.n, p: el.p, x: M.nodes[q.n].x, y: M.nodes[q.n].y, s: el.tag || describe(el), pol: null }; }
    else source = { kind: 'node', n: lastNode, p: M.nodes[lastNode].p, x: M.nodes[lastNode].x, y: M.nodes[lastNode].y, s: '', pol: null };
  }
  const steps = [], segs = [], needs = [], loads = [];
  const place = n => { const N = M.nodes[n]; return { p: N.p, x: N.x, y: N.y, at: gridOf(M.pages[N.p].grid, N.x, N.y) }; };
  const labelOf = (net, edges) => wireLabelFor(M, net, edges);
  steps.push({ kind: 'source', s: source.s, pol: source.pol, src: source, ...place(source.n) });
  // đi dây trong một net từ nút a tới nút b, tách đoạn tại mỗi cực đấu dây
  const run = (a, b, stopHere) => {
    const w = wirePath(M, a, b);
    if (!w) return;
    let cur = { edges: [], from: a };
    const flush = (to, term) => {
      if (cur.edges.length) {
        const net = M.nodes[a].net;
        segs.push({ edges: cur.edges, from: cur.from, to, net, p: M.nodes[a].p });
        steps.push({ kind: 'seg', seg: segs.length - 1, wire: labelOf(net, cur.edges), len: cur.edges.reduce((s, h) => s + M.edges[h.i].len, 0), ...place(to), manual: cur.edges.some(h => M.edges[h.i].manual) });
      }
      if (term !== undefined) { const e = M.els[term]; steps.push({ kind: 'term', el: term, s: e.full || e.tag || '', n1: to, n2: to, ...place(to) }); }
      cur = { edges: [], from: to };
    };
    if (T.has(a) && !(stopHere && stopHere.has(a)) && steps[steps.length - 1].el !== T.get(a)) flush(a, T.get(a));
    w.forEach((h, k) => { cur.edges.push(h); if (T.has(h.to) && (k < w.length - 1 || !(S.el && T.get(h.to) === S.el.id))) flush(h.to, T.get(h.to)); });
    if (cur.edges.length) flush(b);
  };
  let at = source.n;
  for (let i = r.path.length - 1; i >= 0; i--) {
    const h = r.path[i].e; // na: phía vị trí, nb: phía nguồn
    run(at, h.nb);
    if (h.el !== undefined) {
      const e = M.els[h.el];
      let [pi, pj] = [h.i, h.j]; if (e.pins[pi].n !== h.nb) [pi, pj] = [pj, pi];
      const prevStep = steps[steps.length - 1];
      if (e.type === 'textgap') { /* số dây viết giữa dây: vẫn là một dây */ steps.push({ kind: 'gap', ...place(h.na) }); segs.push({ gap: [h.nb, h.na], edges: [], p: e.p }); }
      else if (prevStep.kind === 'el' && prevStep.els && sameDevice(M.els[prevStep.el], e)) { prevStep.els.push(e.id); prevStep.pinOut = e.pins[pj]?.name || prevStep.pinOut; prevStep.n2 = h.na; }
      else {
        const st = { kind: 'el', el: e.id, els: [e.id], s: e.full || e.tag || '', what: describe(e), type: e.type, contact: e.type === 'contact' ? contactNow(e, h) : null, pinIn: e.pins[pi]?.name || '', pinOut: e.pins[pj]?.name || '', n1: h.nb, n2: h.na, guess: !!h.guess, ...place(h.nb) }; // n1, n2: nút dây phía nguồn và phía vị trí
        steps.push(st);
        if (isLoad(e)) loads.push(e.id);
        if (e.type === 'contact') needs.push(st);
      }
    } else {
      const l = h.link;
      const out = l.a === h.nb ? l.la : l.lb, into = l.a === h.nb ? l.lb : l.la; // chữ ghi ở đầu dây rời đi và đầu dây tiếp nối
      steps.push({ kind: 'jump', how: l.type, why: l.why, by: l.by, label: out || (into ? '' : l.label), label2: into || '', sure: l.sure !== false, from: M.nodes[h.nb].p, na: h.na, nb: h.nb, ref: l.ref, ...place(h.na) });
      if (M.nodes[h.na].p === M.nodes[h.nb].p) segs.push({ gap: [h.nb, h.na], edges: [], p: M.nodes[h.na].p, inferred: true });
    }
    at = h.na;
  }
  run(at, pin.n);
  steps.push({ kind: 'target', pin: pin.name || '', el: S.el ? S.el.id : null, s: S.el ? S.el.full || S.el.tag || describe(S.el) : wireLabelFor(M, pin.net, []) || '', what: S.el ? describe(S.el) : 'dây', n: pin.n, ...place(pin.n) });
  const list = mergeGaps(M, steps, segs);
  return { side, source, steps: list, segs, needs, loads, cost: r.cost, pages: [...new Set(list.map(s => s.p))], inferred: list.filter(s => (s.kind === 'jump' && !s.sure) || s.guess) };
}

/** Tiếp điểm chuyển đổi: trạng thái cần để đi qua nhánh này. */
function contactNow(e, h) { return e.kind === 'CO' ? (e.kinds ? e.kinds[h.li] : 'CO') : e.kind; }

const sameDevice = (a, b) => a.p === b.p && ((a.tag && a.tag === b.tag && (b.release || a.release || b.type === 'symbol' || a.type === 'symbol')) || (b.release && (a.type === 'contact' || a.release) && (!a.tag || !b.tag)));

/** Gộp đoạn dây hai bên chỗ ngắt để viết số dây thành một đoạn. */
function mergeGaps(M, steps, segs) {
  const out = [];
  for (const s of steps) {
    if (s.kind === 'gap') { const p = out[out.length - 1]; if (p && p.kind === 'seg') { p.open = true; continue; } continue; }
    const p = out[out.length - 1];
    if (s.kind === 'seg' && p && p.kind === 'seg' && p.open) { p.more = [...(p.more || []), s.seg]; p.wire ||= s.wire; p.len += s.len; p.x = s.x; p.y = s.y; p.at = s.at; p.open = false; continue; }
    out.push(s);
  }
  // áp tô mát vẽ thành tiếp điểm + bộ nhả nối bằng dây rất ngắn: gộp làm một bước
  for (let i = 0; i + 2 < out.length;) {
    const [a, s, b] = [out[i], out[i + 1], out[i + 2]];
    if (a.kind === 'el' && s.kind === 'seg' && s.len < 1.7 && b.kind === 'el' && sameDevice(M.els[a.el], M.els[b.el])) {
      a.els = [...a.els, ...b.els]; a.pinOut = b.pinOut || a.pinOut; a.n2 = b.n2; a.inner = [...(a.inner || []), s.seg, ...(b.inner || [])];
      if (a.type === 'symbol' && b.type === 'contact') { a.what = b.what; a.contact = b.contact; a.type = b.type; }
      out.splice(i + 1, 2);
    } else i++;
  }
  let k = 0;
  for (const s of out) if (s.kind === 'seg') s.no = ++k;
  return out;
}

/** Số dây của một đoạn: ưu tiên nhãn nằm ngay trên đoạn đó, sau đó đến nhãn chung của net. */
export function wireLabelFor(M, net, edges) {
  if (net === undefined) return '';
  for (const h of edges) if (M.edgeLabel.has(h.i)) return M.edgeLabel.get(h.i);
  return M.nets[net].labels.find(wireName) || '';
}

/** Các đầu dây hở, tham chiếu trang trong vùng mạch đã quét: ứng viên để người dùng chỉ định nguồn. */
function openEnds(M, seen) {
  const r = [];
  M.pages.forEach((an, p) => {
    if (!an) return;
    for (const l of an.loose) {
      const n = M.firstNode[p] + l.n, net = M.nodes[n].net;
      if (!seen.has(net) || M.nets[net].src.some(s => s.pol === 'E')) continue;
      r.push({ p, n, net, x: l.x, y: l.y, at: gridOf(an.grid, l.x, l.y), s: (l.labels || [])[0] || M.nets[net].labels[0] || '' });
    }
  });
  return r.sort((a, b) => (b.s ? 1 : 0) - (a.s ? 1 : 0) || a.p - b.p || a.y - b.y).slice(0, 30);
}

/** Trạng thái vẽ trên bản vẽ và điều kiện để có điện đi qua một tiếp điểm. */
export function condition(s) {
  if (s.kind !== 'el') return null;
  if (s.what === 'áp tô mát' || s.what === 'cầu chì') return { state: '', need: s.what === 'cầu chì' ? 'phải còn tốt' : 'phải đang đóng' };
  if (s.what === 'con nối') return { state: '', need: 'phải đang nối' };
  if (!s.contact) return null;
  return { state: contactState(s.contact), need: s.contact === 'NO' ? 'phải đóng lại' : s.contact === 'NC' ? 'phải giữ nguyên' : 'phải nằm đúng phía' };
}

/** Cách ghi chân của một bước: "13-14", chỉ "26" khi biết một chân, để trống khi tên đã gồm số chân. */
export function pinText(s) {
  const { pinIn: a, pinOut: b } = s;
  if (a && b) return a === b ? a : `${a}-${b}`;
  const q = a || b; return !q || (s.s || '').endsWith(':' + q) ? '' : q;
}
/** Tên tờ như ghi trên bản vẽ: "=E02/25" khi bộ bản vẽ chia nhóm, "tờ 25" khi không, để trống khi không đọc được. */
export function sheetName(M, p) { const n = M.sheet?.[p], g = M.X?.byGroup && M.X.place[p]; return n == null ? '' : g ? `${g}/${n}` : `tờ ${n}`; }
/** "trang 5", kèm tên tờ ghi ở khung tên khi khác thứ tự trang trong file. */
export const pageName = (M, p) => (s => `trang ${p + 1}` + (s && s !== `tờ ${p + 1}` ? ` (${s})` : ''))(sheetName(M, p));

/** Căn cứ để đi tiếp ở chỗ khác. */
export function jumpText(s) {
  if (s.how === 'manual') return 'nối tay';
  if (s.how === 'terminal') return `cùng cực ${s.label}`;
  if (s.how === 'samelabel') return `cùng số dây ${s.label}`;
  if (s.how === 'samename') return `hai đầu dây cùng ghi ${s.label}`;
  if (s.how === 'address') return `đầu dây ghi ${s.label}`;
  const on = s.p === s.from ? '' : ` ở trang ${s.p + 1}`;
  const l = [s.label && `theo chữ ${s.label}`, s.label2 && s.label2 !== s.label && `${s.label ? 'tìm chỗ' : 'chỗ nối tiếp'} ghi ${s.label2}${on}`, s.why === 'label' && s.by && `cùng số dây ${s.by}`, s.why === 'terminal' && s.by && `cùng cực ${s.by}`];
  return l.filter(Boolean).join(', ');
}
/** Vì sao chỗ nối này chưa chắc chắn. */
export function doubt(s) {
  if (s.sure) return '';
  const w = { clash: 'số dây ghi ở hai đầu khác nhau', mark: 'hai đầu dây ghi cùng một chữ nhưng không ghi số tờ', read: 'chữ chỉ sang trang trên bản scan không rõ', blur: 'số dây ở hai đầu đọc lệch nhau một ký tự', order: 'nhiều dây cùng ghi tờ này nên nối theo thứ tự trên bản vẽ', zone: 'tờ kia không ghi ngược lại, đây là đầu dây duy nhất ở ô được chỉ', label: 'tờ kia không ghi ngược lại', terminal: 'tờ kia không ghi ngược lại' }[s.why];
  return `${w || { terminal: 'suy luận theo tên cực trùng nhau', samelabel: 'suy luận theo số dây trùng nhau', samename: 'suy luận theo tên trùng nhau', address: 'suy luận theo địa chỉ ghi ở đầu dây' }[s.how] || 'suy luận'}, cần kiểm tra`;
}
/** Tên tờ mà một địa chỉ cần tới: "tờ =E02/25" hoặc "tờ 25". Không ghi nhóm thì là cùng nhóm với trang đang xem. */
export const wanted = (M, r) => (g => `tờ ${g ? g + '/' : ''}${r.page}`)(/=[^+&]+/.exec(r.loc || '')?.[0] || (M.X.byGroup && M.X.place[r.p]) || '');
/** Các tờ của nhóm đó đang có trong file: "21 đến 24, 26". */
export function sheetsOf(M, g) { const l = [...new Set(M.sheet.filter((v, p) => v != null && M.X.place[p] === g))].sort((a, b) => a - b), o = []; for (const v of l) { const z = o[o.length - 1]; if (z && z[1] === v - 1) z[1] = v; else o.push([v, v]); } return o.map(([a, b]) => (a === b ? a : b === a + 1 ? `${a}, ${b}` : `${a} đến ${b}`)).join(', '); }
/** Vì sao một chỗ chuyển trang chưa nối được. */
export function missText(M, r) {
  if (r.miss === 'cut') return 'chỗ nối đã được bỏ bằng tay';
  if (r.miss === 'page' || r.goal == null) return `${wanted(M, r)} không có trong file này`;
  return `chưa tìm được đầu dây nối tiếp ở ${pageName(M, r.goal)}`;
}

/** Bản chữ thuần của một đường mạch, để sao chép gửi Zalo. */
export function toText(M, res, k = 0) {
  const r = res.feed[k] || res.back[0]; if (!r) return '';
  const L = [], loc = s => `${pageName(M, s.p)}${s.at ? ', ô ' + s.at : ''}`;
  const t = r.steps[r.steps.length - 1];
  L.push(`Mạch từ ${r.source.kind === 'ref' ? 'chỗ chuyển trang' : 'nguồn'} ${r.source.s || ''} đến ${t.what} ${t.s}${t.pin ? ' chân ' + t.pin : ''}`.replace(/\s+/g, ' '));
  let i = 0;
  for (const s of r.steps) {
    if (s.kind === 'source') L.push(s.src.kind === 'ref' ? `Dây đến từ chỗ ghi ${s.s} (${loc(s)}), ${missText(M, M.refs[s.src.ref])}` : `Nguồn: ${s.s || 'chưa rõ tên'} (${loc(s)})`);
    else if (s.kind === 'seg') L.push(`Đoạn ${++i}: dây ${s.wire || '(không ghi số)'}`);
    else if (s.kind === 'term') L.push(`   tới cực ${s.s || 'không ghi tên'} (${loc(s)})`);
    else if (s.kind === 'el') L.push(`   qua ${s.what} ${s.s || 'không ghi tên'}${pinText(s) ? ' chân ' + pinText(s) : ''}${(c => (c ? ', ' + [c.state, c.need].filter(Boolean).join(', ') : ''))(condition(s))} (${loc(s)})`.replace(/  +(?=\S)/g, (z, o) => (o ? ' ' : z)));
    else if (s.kind === 'jump') L.push(`   ${s.p === s.from ? 'nối sang chỗ khác cùng trang' : `chuyển sang ${pageName(M, s.p)}`}${jumpText(s) ? ', ' + jumpText(s) : ''}${s.sure ? '' : ` (${doubt(s)})`}`);
    else if (s.kind === 'target') L.push(`Vị trí: ${s.what} ${s.s}${s.pin ? ' chân ' + s.pin : ''} (${loc(s)})`);
  }
  return L.join('\n');
}
