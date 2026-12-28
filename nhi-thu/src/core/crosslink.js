// Nối mạch giữa các trang theo quy tắc đọc bản vẽ nhị thứ, từ chắc đến kém chắc:
//   1. tham chiếu trang ở đầu dây, hai tờ chỉ qua lại nhau
//   2. tham chiếu một chiều: tìm cùng số dây, cùng cực, hoặc đầu dây nằm đúng ô được chỉ ở tờ kia
//   3. cùng một cực đấu dây (X1:7) hoặc cùng một chân thiết bị vẽ ở hai tờ: là một điểm điện
//   4. cùng số dây hoặc cùng tên điện thế
//   5. đầu dây ghi địa chỉ đầu kia (X2:5), hoặc hai đầu dây hở cùng tên (TRIP)
// Chỗ không đủ bằng chứng được đánh dấu sure = false để người xem kiểm tra, chỗ có bằng chứng ngược lại thì không nối.
import { PASS_COST } from './analyze.js';
import { key, wireKey, sourceOf, sameWire, wireName, norm } from './labels.js';
import { zoneFit } from './sheets.js';
import { gridOf } from './naming.js';
import { nearly, akin } from './respell.js';
import { signalKey } from './groups.js';

const pairKey = (a, b) => (a < b ? a + '-' + b : b + '-' + a);

export function linkPages(M) {
  const byLabel = M.byLabel = new Map(); // nhãn dây -> các mạch mang nhãn đó
  M.nets.forEach((n, i) => n.labels.forEach(s => { const k = wireKey(s); if (!byLabel.has(k)) byLabel.set(k, new Set()); byLabel.get(k).add(i); }));
  M.netNode = []; M.nodes.forEach((n, i) => { if (M.netNode[n.net] === undefined) M.netNode[n.net] = i; });
  M.refs = M.X.refs.map((r, id) => { const n = M.firstNode[r.p] + r.ln, net = M.nodes[n].net; return { ...r, id, n, net, labels: M.nets[net].labels, to: null, goal: r.goals[0] ?? null }; });
  const pageOf = i => M.nodes[M.netNode[i]].p;
  const poles = i => { const s = new Set(); for (const z of M.nets[i].src) if (!z.vague && !z.user) s.add(z.pol); return s; };
  /** Một bên là cực dương, bên kia là cực âm: không bao giờ nối. */
  const opposed = (a, b) => { const x = poles(a), y = poles(b); return [['+', '-'], ['-', '+'], ['L', 'N'], ['N', 'L']].some(([p, q]) => x.has(p) && !x.has(q) && y.has(q) && !y.has(p)); };
  const reach = spread(M, poles);
  /** Lần theo tiếp điểm, áp tô mát, cầu chì trong trang: bên này dính cực dương, bên kia dính cực âm. Nối lại là chập nguồn. */
  const shorted = (a, b) => { const x = reach[a], y = reach[b]; return x.size === 1 && y.size === 1 && ['+-', '-+', 'LN', 'NL'].includes([...x][0] + [...y][0]); };
  const together = (p, q) => M.group[p] < 0 || M.group[q] < 0 || M.group[p] === M.group[q];
  const C = { M, byLabel, pageOf, opposed, shorted, together };
  handRefs(M); pairRefs(C); oneWayRefs(C); sameTerminals(C); sameNumbers(C); namedEnds(C);
  dropLinks(M);
}

/** Cực tính của từng mạch, lan từ nguồn qua các phần tử không phải tải. Dừng ở tải nên không vượt qua cuộn dây, đèn, khối thiết bị. */
function spread(M, poles) {
  const P = M.nets.map((_, i) => poles(i)), q = P.flatMap((s, i) => (s.size ? [i] : []));
  while (q.length) { const i = q.pop(); for (const id of M.nets[i].els) { const e = M.els[id]; if (!/^(?:contact|fuse|link|terminal)$/.test(e.type)) continue; for (const [a, b] of e.links || []) { const x = M.nodes[e.pins[a].n].net, y = M.nodes[e.pins[b].n].net, j = x === i ? y : y === i ? x : i; if (j === i) continue; const n = P[j].size; for (const s of P[i]) P[j].add(s); if (P[j].size > n) q.push(j); } } }
  return P;
}

/** Người dùng đã nối tay một đầu dây sang trang khác: coi như chỗ chuyển trang đó đã xong. */
function handRefs(M) {
  for (const l of M.links) {
    if (l.type !== 'manual') continue;
    for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) { const r = M.refs.filter(r => !r.to && r.net === M.nodes[a].net).sort((x, y) => dist(M, x.n, a) - dist(M, y.n, a))[0]; if (r) { r.to = { p: M.nodes[b].p, n: b }; r.goal = r.to.p; r.hand = true; } }
  }
}
const dist = (M, a, b) => Math.hypot(M.nodes[a].x - M.nodes[b].x, M.nodes[a].y - M.nodes[b].y);

/** Bỏ các liên kết người dùng đã báo là sai: { p, x, y, p2, x2, y2 } là hai đầu của liên kết. */
function dropLinks(M) {
  const list = M.edits.unlinks || []; if (!list.length) return;
  const near = (n, p, x, y) => M.nodes[n].p === p && Math.hypot(M.nodes[n].x - x, M.nodes[n].y - y) < 0.6 * M.pages[p].u;
  const bad = l => l.type !== 'manual' && list.some(z => near(l.a, z.p, z.x, z.y) && near(l.b, z.p2, z.x2, z.y2) || near(l.b, z.p, z.x, z.y) && near(l.a, z.p2, z.x2, z.y2));
  M.links = M.links.filter(l => { if (!bad(l)) return true; for (const r of M.refs) if (r.to && (r.n === l.a && r.to.n === l.b || r.n === l.b && r.to.n === l.a)) { r.to = null; r.miss = 'cut'; r.goal = r.goals[0] ?? null; } return false; });
}

const numbersOf = labels => labels.filter(s => sameWire(s) && !sourceOf(s)).map(wireKey);
const alike = (a, b) => { const B = new Set(b.map(wireKey)); return a.some(s => B.has(wireKey(s))); };

/** Hai tham chiếu chỉ qua lại nhau. */
function pairRefs({ M, opposed, shorted, byLabel, pageOf, together }) {
  const seen = [], scan = p => (seen[p] ??= M.pages[p].texts.some(t => t.c != null));
  const R = M.refs, by = new Map(); R.forEach((r, i) => { if (!by.has(r.p)) by.set(r.p, []); by.get(r.p).push(i); });
  const cand = [], count = new Int32Array(R.length);
  /** Trên trang p còn mạch khác mang đúng số dây của r: hai số dây khác nhau thì phải theo số dây. */
  const elsewhere = (r, p, but) => numbersOf(r.labels).some(k => [...(byLabel.get(k) || [])].some(i => i !== r.net && i !== but && pageOf(i) === p));
  // nhiều dây song song cùng ghi một tham chiếu giống hệt nhau: nối theo thứ tự từ trên xuống, từ trái sang
  const bunch = new Map(); R.forEach((r, i) => { const k = [r.p, Math.abs(r.dx) > 0.7 ? 'h' : 'v', r.page, r.row, r.col, r.doc, r.loc].join('|'); if (!bunch.has(k)) bunch.set(k, []); bunch.get(k).push(i); });
  const rank = R.map(() => 0), size = R.map(() => 1); for (const l of bunch.values()) { const H = Math.abs(R[l[0]].dx) > 0.7; l.sort((a, b) => (H ? R[a].y - R[b].y || R[a].x - R[b].x : R[a].x - R[b].x || R[a].y - R[b].y)); l.forEach((i, k) => { rank[i] = k; size[i] = l.length; }); }
  // tọa độ ô đọc đúng ở đa số tham chiếu thì chỗ lệch ô là bằng chứng ngược
  const full = r => (r.row ? 1 : 0) + (r.col != null ? 1 : 0); let zoned = 0, exact = 0;
  R.forEach(r => { if (!full(r)) return; const l = r.goals.flatMap(g => (by.get(g) || []).map(j => R[j])).filter(q => q.goals.includes(r.p)); if (!l.length) return; zoned++; if (l.some(q => zoneFit(r, q.grid) >= full(r))) exact++; });
  // cột đúng tuyệt đối đáng tin hơn cột lệch một ô. Có bộ đếm cột từ 0 trong khi lề bản vẽ đếm từ 1, nên lấy độ lệch gặp nhiều nhất làm chuẩn
  const colAt = g => +(/\d+$/.exec(g) || [NaN])[0], dev = new Map(); R.forEach(r => { if (r.col != null) for (const g of r.goals) for (const j of by.get(g) || []) { const d = colAt(R[j].grid) - r.col; if (R[j].goals.includes(r.p) && Math.abs(d) <= 1) dev.set(d, (dev.get(d) || 0) + 1); } });
  const usual = [...dev].sort((a, b) => b[1] - a[1] || Math.abs(a[0]) - Math.abs(b[0]))[0]?.[0] ?? 0, onCol = (r, q) => r.col != null && colAt(q.grid) - r.col === usual, onSpot = (r, q) => onCol(r, q) && (!r.row || q.grid[0] === r.row);
  // hầu hết địa chỉ trong bộ bản vẽ đều có một đầu dây nằm đúng cột được ghi: cột đáng tin, đúng cột thắng trùng số dây ở ngăn khác
  let wide = 0, crisp = 0; R.forEach(r => { if (r.col == null) return; const l = r.goals.flatMap(g => (by.get(g) || []).map(j => R[j])).filter(q => q.goals.includes(r.p)); if (l.length) { wide++; if (l.some(q => onCol(r, q))) crisp++; } }); crisp = wide > 3 && crisp >= 0.8 * wide;
  const dead = (r, q) => (onCol(r, q) ? (crisp ? 0.6 : 0.35) : 0) + (r.row && q.grid[0] === r.row ? 0.15 : 0);
  const signal = new Set(R.filter(r => signalKey(r.name)).map(r => wireKey(r.name)));
  const strict = zoned > 1 && exact >= 0.7 * zoned, fitOf = (r, q) => { const f = zoneFit(r, q.grid); return strict && f < full(r) - 1 ? f - 3 : f; };
  R.forEach((r, i) => {
    for (const g of r.goals) for (const j of by.get(g) || []) {
      const q = R[j]; if (j <= i || !q.goals.includes(r.p) || r.net === q.net || opposed(r.net, q.net)) continue;
      const same = alike(r.labels, q.labels), named = r.name && q.name && key(r.name) === key(q.name) || r.sign && q.sign && key(r.sign) === key(q.sign), a = numbersOf(r.labels), b = numbersOf(q.labels);
      const blur = !same && !named && (scan(r.p) || scan(q.p)) && (a.some(x => b.some(y => nearly(x, y))) || !!r.name && !!q.name && akin(key(r.name), key(q.name))), clash = !same && !named && !blur && a.some(x => b.some(y => signal.has(x) === signal.has(y))); // số dây so với số dây, tên tín hiệu so với tên tín hiệu. 133 và 139 trên bản scan: nhiều khả năng là một số bị đọc sai
      const near = together(r.p, q.p), w = near ? 1 : 0.3; // hai ngăn lộ thường dùng lại cùng số dây, nên khác ngăn thì số dây giống hay khác đều nói lên rất ít
      if (clash && near && (elsewhere(r, q.p, q.net) || elsewhere(q, r.p, r.net))) continue;
      const pole = shorted(r.net, q.net); if (pole && !same && !named) continue;
      const term = r.term && q.term && key(r.term) === key(q.term), facing = r.dx * q.dx + r.dy * q.dy < -0.7;
      const order = size[i] > 1 && size[i] === size[j] ? (rank[i] === rank[j] ? 0.6 : 0) : 0, zone = fitOf(r, q) + fitOf(q, r) + dead(r, q) + dead(q, r);
      const s = (same ? 2.5 * w : 0) + (named ? 3 : 0) + (term ? 2 : 0) - (clash ? 1.6 * w : 0) + zone + order + (facing ? 0.15 : 0) - Math.abs(r.y / M.pages[r.p].h - q.y / M.pages[q.p].h) * 0.8 - (r.sign && q.sign ? 0.3 * Math.abs(r.p - q.p) : 0) + 0.2;
      if (r.p === q.p && zone < 1.2 || clash && s < 0) continue; // hai đầu dây trên cùng một trang: phải khớp cả ô tọa độ
      if (strict && zone < -1 && !same && !named && !term) continue; // cả bộ ghi đúng ô mà riêng cặp này lệch hẳn ô: không phải một dây
      if (r.to || q.to) continue;
      count[i]++; count[j]++; cand.push({ i, j, s: s + (blur ? 1 : 0), clash, blur, spot: crisp && onSpot(r, q) && onSpot(q, r), proof: same && near || !!named || !!term });
    }
  });
  cand.sort((a, b) => b.s - a.s);
  for (const c of cand) {
    const r = R[c.i], q = R[c.j]; if (r.to || q.to) continue;
    // nhiều dây cùng ghi một chỗ mà không có số dây để so thì chỉ là nối theo thứ tự
    const rival = cand.some(z => z !== c && (z.i === c.i || z.j === c.j || z.i === c.j || z.j === c.i) && !(c.spot && !z.spot) && c.s - z.s < 0.9 && z.s > 0), soft = c.blur ? 'blur' : r.soft || q.soft, sure = !c.clash && !soft && (c.proof || !rival && (c.s >= 0.5 || count[c.i] === 1 && count[c.j] === 1));
    r.to = { p: q.p, n: q.n, ref: q.id }; q.to = { p: r.p, n: r.n, ref: r.id }; r.goal = q.p; q.goal = r.p;
    r.sure = q.sure = sure; r.why = q.why = c.clash ? 'clash' : soft ? (soft === true ? 'mark' : soft) : sure ? 'pair' : 'order';
    M.links.push({ a: r.n, b: q.n, type: 'xref', cost: PASS_COST.xref + (sure ? 0 : 2), sure, label: r.text, la: r.text, lb: q.text, why: r.why, ref: r.id });
  }
  // cột ghi trong tham chiếu có thể đếm từ 0 trong khi lề bản vẽ đếm từ 1
  const shift = new Map(); for (const r of R) if (r.to?.ref !== undefined && r.col != null) { const c = +(/\d+$/.exec(R[r.to.ref].grid) || [NaN])[0] - r.col; if (!isNaN(c)) shift.set(c, (shift.get(c) || 0) + 1); }
  M.colShift = [...shift].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/** Tham chiếu một chiều: tờ kia không ghi ngược lại. */
function oneWayRefs({ M, byLabel, pageOf, opposed, shorted, together }) {
  const terms = new Map(); // cực đấu dây theo trang
  for (const e of M.els) if ((e.type === 'terminal' || e.type === 'pinbox') && (e.full || e.tag)) { const k = e.p + '|' + key(e.full || e.tag); if (!terms.has(k)) terms.set(k, []); terms.get(k).push(e.pins[0].n); }
  const free = M.pages.map(() => null), taken = new Set(M.refs.filter(r => r.to).map(r => r.n));
  const inside = (p, l) => { const b = M.pages[p].grid.inner, u = M.pages[p].u; return l.x > b[0] + u && l.x < b[2] - u && l.y > b[1] + u && l.y < b[3] - u; }; // vạch chia ô ở lề không phải đầu dây
  const ends = p => (free[p] ||= [...M.pages[p].loose.filter(l => inside(p, l)).map(l => M.firstNode[p] + l.n), ...M.els.filter(e => e.p === p && e.type === 'terminal' && M.adj[e.pins[0].n].length <= 1).map(e => e.pins[0].n), ...(M.pages[p].ends || []).filter(e => e.flag || e.ring || e.box1).map(e => M.firstNode[p] + e.n)]); // khung, vòng tròn ở cuối dây mà không đọc được chữ bên trong
  for (const r of M.refs) {
    if (r.to) continue;
    const link = (b, ok, why, by) => { const sure = ok && !r.soft; r.to = { p: M.nodes[b].p, n: b }; r.goal = r.to.p; r.sure = sure; r.why = why; r.by = by; taken.add(b); M.links.push({ a: r.n, b, type: 'xref', cost: PASS_COST.xref + (sure ? 0.5 : 2.5), sure, label: r.text, la: r.text, why, by, ref: r.id }); return true; };
    const near = (l, q) => l.map(n => ({ n, f: zoneFit(r, gridOf(M.pages[q].grid, M.nodes[n].x, M.nodes[n].y)) })).sort((a, b) => b.f - a.f)[0].n;
    const done = r.goals.some(q => {
      if (!M.pages[q]) return false;
      const ok = i => i !== r.net && !opposed(r.net, i);
      for (const s of [...(r.name ? [r.name] : []), ...r.labels]) {
        if (!wireName(s)) continue;
        const far = s !== r.name && !together(r.p, q), hit = [...(byLabel.get(wireKey(s)) || [])].filter(i => { if (!ok(i) || pageOf(i) !== q) return false; const n = M.nodes[labelNode(M, i, s)]; return !far || zoneFit(r, gridOf(M.pages[q].grid, n.x, n.y)) >= 1; }); if (!hit.length) continue; // tờ kia ở ngăn khác: cùng số dây chưa đủ, phải đúng cả ô
        return link(near(hit.map(i => labelNode(M, i, s)), q), hit.length === 1 || sameWire(s), 'label', s);
      }
      const mine = r.term ? [r.term] : !together(r.p, q) ? [] : M.nets[r.net].els.map(i => M.els[i]).filter(e => e.type === 'terminal' && e.pins[0].n === r.n && e.full).map(e => e.full);
      for (const t of mine) { const l = (terms.get(q + '|' + key(t)) || []).filter(n => ok(M.nodes[n].net)); if (l.length) return link(near(l, q), true, 'terminal', t); }
      if (r.col == null && !r.row) return false;
      // đầu dây còn hở nằm đúng ô được chỉ
      const col = r.col == null ? null : r.col + M.colShift, at = ends(q).filter(n => { const g = gridOf(M.pages[q].grid, M.nodes[n].x, M.nodes[n].y); return !taken.has(n) && ok(M.nodes[n].net) && !shorted(r.net, M.nodes[n].net) && g && (!r.row || !/^[A-Z]/.test(g) || g[0] === r.row) && (col === null || +(g.match(/\d+$/) || [NaN])[0] === col); });
      const a = numbersOf(r.labels), fit = at.filter(n => { const b = numbersOf(M.nets[M.nodes[n].net].labels); return !a.length || !b.length; });
      return fit.length === 1 && link(fit[0], false, 'zone');
    });
    if (!done) r.miss = r.goals.length ? 'end' : 'page';
  }
}

/** Cùng một cực đấu dây, cùng một chân thiết bị vẽ ở nhiều chỗ. */
function sameTerminals({ M, opposed, shorted, together }) {
  const strips = new Map(), loc = p => [...M.X.locs[p]].filter(z => z[0] === '+').sort().join('');
  for (const e of M.els) {
    if (e.type !== 'terminal' && e.type !== 'pinbox' && !(e.type === 'device' && !e.big)) continue;
    const m = /^([A-Z][A-Z0-9]*(?::[A-Z0-9]+)*):(\d{1,3}[A-Z]?)$/.exec(key(e.full || e.tag || '')); if (!m || e.type === 'device' && !/^X/.test(m[1])) continue;
    if (!strips.has(m[1])) strips.set(m[1], new Map()); const S = strips.get(m[1]); if (!S.has(m[2])) S.set(m[2], []);
    const n = e.pins[0].n, net = M.nodes[n].net, l = S.get(m[2]); if (!l.some(z => z.net === net)) l.push({ n, net, p: e.p, el: e.id, zone: e.zone || '', name: e.full || e.tag });
  }
  for (const [, S] of strips) {
    // hai trang nói về cùng một hàng kẹp hay hai hàng kẹp trùng tên ở hai tủ: so số dây, cực tính, tên khung ở các cực chung
    const E = new Map(), ev = (p, q) => { const k = pairKey(p, q); if (!E.has(k)) E.set(k, { yes: 0, no: 0 }); return E.get(k); };
    const test = (a, b) => { if (opposed(a.net, b.net)) return -2; if (a.zone && b.zone && key(a.zone) !== key(b.zone)) return -2; const x = numbersOf(M.nets[a.net].labels), y = numbersOf(M.nets[b.net].labels); if (x.length && y.length) return x.some(k => y.includes(k)) ? 1 : -1; const u = M.nets[a.net].labels.filter(sourceOf).map(wireKey), v = M.nets[b.net].labels.filter(sourceOf).map(wireKey); return u.some(k => v.includes(k)) ? 1 : 0; };
    for (const l of S.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const t = test(l[i], l[j]), z = ev(l[i].p, l[j].p); if (t > 0) z.yes += t; else z.no -= t; }
    for (const l of S.values()) {
      if (l.length < 2 || l.length > 60) continue;
      const tie = (a, b) => {
        if (!together(a.p, b.p)) return; const t = test(a, b), z = ev(a.p, b.p); if (t < 0 || z.no > 0 && z.no >= z.yes) return;
        const la = loc(a.p), lb = loc(b.p), far = la && lb && la !== lb; if (t <= 0 && (far || shorted(a.net, b.net))) return; // khung tên ghi hai tủ khác nhau, hoặc nối lại thì chập nguồn
        const sure = t > 0 || z.yes > 0 && z.no === 0;
        M.links.push({ a: a.n, b: b.n, type: 'terminal', cost: sure ? 0.9 : 2.2, sure, label: a.name });
      };
      l.sort((a, b) => a.p - b.p);
      if (l.length <= 6) { for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) tie(l[i], l[j]); } else for (let i = 1; i < l.length; i++) tie(l[i - 1], l[i]);
    }
  }
}

/** Các mạch đã nối liền nhau bằng mũi tên hoặc cực đấu dây, là cùng một dây. Trả về hàm cho biết mạch thuộc dây nào. */
function wiresOf(M) {
  const up = M.nets.map((_, i) => i), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, tie = (a, b) => { up[top(M.nodes[a].net)] = top(M.nodes[b].net); };
  for (const l of M.links) if (l.sure !== false) tie(l.a, l.b);
  for (const e of M.els) if (e.type === 'terminal') for (const [i, j] of e.links || []) tie(e.pins[i].n, e.pins[j].n);
  return top;
}

/** Cùng số dây ở chỗ khác. Số có 1-2 chữ số, tên chỉ một chữ cái (pha A, B, C) quá phổ biến nên không tự nối. */
function sameNumbers({ M, byLabel, pageOf, opposed, shorted }) {
  const wire = wiresOf(M); // hai bên cực X1:5 cùng số 133: đã nối qua cực rồi, nối thêm theo số dây sẽ đi tắt qua cực đó
  const digits = i => M.nets[i].labels.filter(s => /\d{2}/.test(s) && sameWire(s) && !sourceOf(s)).map(wireKey);
  /** Hai mạch đều có số dây riêng mà không số nào trùng nhau, hoặc một bên là dây tiếp địa: không phải một dây. */
  const differ = (a, b) => { const x = digits(a), y = digits(b); if (x.length && y.length && !x.some(k => y.includes(k))) return true; const e = i => M.nets[i].labels.some(s => sourceOf(s)?.pol === 'E'); return e(a) !== e(b); };
  for (const [w, set] of byLabel) {
    const k = w.split('|')[0];
    if (set.size < 2 || /^(?:\d{1,2}|[A-Z])$/.test(k) || /^(?:PE|GND|\+|-|\u2212)$/.test(k)) continue;
    const own = i => M.nets[i].labels.find(s => wireKey(s) === w), src = sourceOf(own([...set][0]));
    if (src && src.pol === 'E' || ![...set].every(i => sameWire(own(i)))) continue;
    const cost = PASS_COST.samelabel + (src ? 1 : 0), by = new Map();
    for (const i of set) { const g = M.group[pageOf(i)]; if (!by.has(g)) by.set(g, []); by.get(g).push({ s: own(i), net: i, n: labelNode(M, i, own(i)) }); }
    const tie = (a, b, g) => { if (wire(a.net) !== wire(b.net) && !opposed(a.net, b.net) && !shorted(a.net, b.net) && !differ(a.net, b.net)) M.links.push({ a: a.n, b: b.n, type: 'samelabel', sure: false, cost, label: b.s, g }); };
    for (const l of by.values()) if (l.length <= 5) { for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) tie(l[i], l[j]); } else if (l.length <= 40) for (let i = 1; i < l.length; i++) tie(l[i - 1], l[i]);
    if (by.has(-1)) for (const [g, l] of by) if (g >= 0) tie(by.get(-1)[0], l[0], g); // g: chỉ dùng khi vị trí cần xem nằm trong cụm g hoặc ở trang dùng chung
  }
}

const COMMON = /^(?:SPARE|DU ?PHONG|RESERVE|DP|NC|NO|COM|COMMON|SHIELD|SCREEN|GND|PE|PEN|EARTH|SUPPLY|SOURCE|CAP|CABLE|WIRE|OUT|IN|OPEN|CLOSE|ON|OFF|A|B|C|N|L|M|S|R|T|U|V|W|BK|BU|BN|GY|RD|YE|GN|WH|OG|VT|PK|GNYE|BLACK|BLUE|BROWN|GREY|RED|YELLOW|GREEN|WHITE)$/;
/** Dây bị ngắt, hai đầu ghi cùng một tên chữ (TRIP, KTA), hoặc đầu dây ghi địa chỉ của đầu kia (X2:5). */
function namedEnds({ M, opposed, shorted, together }) {
  const have = new Set(M.links.map(l => pairKey(M.nodes[l.a].net, M.nodes[l.b].net))), addr = new Map(), by = new Map(), marks = [];
  for (const e of M.els) { const name = e.full || e.tag; if (!name || e.type === 'textgap') continue; const put = (k, n) => { if (!addr.has(k)) addr.set(k, new Map()); addr.get(k).set(M.nodes[n].net, n); }; if (e.type === 'terminal' || e.type === 'pinbox') put(key(name), e.pins[0].n); else for (const q of e.pins) if (q.name) put(key(name + ':' + q.name), q.n); }
  for (const z of M.endLabels) marks.push({ n: z.n, s: z.s }); for (const r of M.refs) if (!r.to && r.name) marks.push({ n: r.n, s: r.name });
  const differ = (a, b) => { const x = numbersOf(M.nets[a].labels), y = numbersOf(M.nets[b].labels); return x.length && y.length && !x.some(k => y.includes(k)); };
  const add = (a, b, type, s, sure) => { const x = M.nodes[a].net, y = M.nodes[b].net, k = pairKey(x, y); if (x === y || have.has(k) || type === 'samename' && differ(x, y) || opposed(x, y) || shorted(x, y) || !together(M.nodes[a].p, M.nodes[b].p)) return; have.add(k); M.links.push({ a, b, type, cost: 3.5, sure, label: s }); };
  for (const m of marks) {
    const net = M.nodes[m.n].net, k = key(m.s);
    if (/^[A-Z0-9]*[A-Z][A-Z0-9]*:[A-Z0-9]{1,4}$/.test(k)) {
      const at = [...(addr.get(k) || [])].filter(([i]) => i !== net); if (at.length !== 1 || addr.get(k).has(net)) continue;
      // tờ kia cũng ghi địa chỉ ngược lại thì chắc chắn
      const back = marks.some(z => M.nodes[z.n].net === at[0][0] && addr.get(key(z.s))?.has(net)); add(m.n, at[0][1], 'address', m.s, back);
    } else if (/[A-Z]{3}/.test(k) && !/\d/.test(k) && !COMMON.test(norm(m.s)) && !sourceOf(m.s)) { if (!by.has(k)) by.set(k, new Map()); by.get(k).set(net, m); }
  }
  for (const l of by.values()) { const a = [...l.values()]; if (a.length === 2) add(a[0].n, a[1].n, 'samename', a[1].s, false); }
}

export function labelNode(M, net, s) {
  const k = wireKey(s);
  for (const z of M.endLabels) if (z.k === k && M.nodes[z.n].net === net) return z.n;
  for (const z of M.labelAt) if (z.k === k && M.nodes[z.n].net === net) return z.n;
  return M.netNode[net];
}
