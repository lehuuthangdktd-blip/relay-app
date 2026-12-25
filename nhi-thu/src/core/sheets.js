// Mỗi trang trong file là tờ số mấy, và mỗi tham chiếu trên bản vẽ trỏ tới trang nào.
// Quy tắc đọc: số tờ lấy ở khung tên; chữ ở đầu dây là tham chiếu khi hai tờ chỉ qua lại lẫn nhau theo cùng một kiểu ghi.
import { DSU, distBoxBox } from './geom.js';
import { key, norm, wireKey, sourceOf, isRating } from './labels.js';
import { clean, readRef, splitRefs, byRule, places, pageLabel, LEAD } from './refs.js';
import { titleGroups, nameVotes, groupOf, signalKey, agree } from './groups.js';
import { gridOf, MARK } from './naming.js';
import { variants, nearly, akin } from './respell.js';

/**
 * Bộ bản vẽ nhiều ngăn lộ, nhiều tủ thường lặp lại cùng một sơ đồ với cùng số dây: dây 101 của tủ này không phải
 * dây 101 của tủ kia. Chia các trang thành cụm và chỉ nối số dây, cực trùng tên trong cùng một cụm.
 * group[trang] là số cụm, -1 là trang dùng chung, nối được với mọi cụm. want do người dùng khai báo.
 */
export function groupPages(ans, want) {
  const n = ans.length, R = { group: new Array(n).fill(0), groups: [] };
  const set = list => { if (list.length < 2) return R; R.group.fill(-1); R.groups = list; list.forEach((l, i) => l.forEach(p => { R.group[p] = i; })); return R; };
  if (want) return set(want.map(l => l.filter(p => p >= 0 && p < n)).filter(l => l.length));
  if (n < 2) return R;
  const W = ans.map(() => new Set()), E = ans.map(() => new Set()), P = ans.map(() => []); // nhãn dây và cực, tên thiết bị, chỗ đặt ký hiệu
  ans.forEach((an, p) => {
    if (!an) return;
    const wire = s => { if (!sourceOf(s)) W[p].add(wireKey(s)); };
    for (const w of an.wireLabels) wire(w.s); for (const l of an.loose) for (const s of l.labels || []) wire(s);
    for (const e of an.elements) {
      if (e.type === 'terminal') { if (e.full || e.tag) W[p].add('T' + key(e.full || e.tag)); continue; }
      if (e.type === 'textgap' || e.type === 'pinbox') continue;
      if (e.tag) E[p].add(key(e.tag)); P[p].push([e.type, (e.box[0] + e.box[2]) / 2 / an.w, (e.box[1] + e.box[3]) / 2 / an.h]);
    }
  });
  const jac = (a, b) => { let c = 0; for (const x of a) if (b.has(x)) c++; return c / Math.max(1, a.size + b.size - c); };
  const place = (a, b) => { const used = new Set(); let c = 0; for (const [t, x, y] of a) { const i = b.findIndex((z, i) => !used.has(i) && z[0] === t && Math.abs(z[1] - x) < 0.012 && Math.abs(z[2] - y) < 0.017); if (i >= 0) { used.add(i); c++; } } return c / Math.max(1, a.length, b.length); };
  const same = (p, q) => { if (Math.min(W[p].size, W[q].size) < 3) return false; const w = jac(W[p], W[q]); if (w < 0.6) return false; return Math.max(E[p].size, E[q].size) < 3 ? w >= 0.8 : jac(E[p], E[q]) >= 0.6 || place(P[p], P[q]) >= 0.7; };
  const cls = [];
  for (let p = 0; p < n; p++) { const c = cls.find(c => same(c[0], p)); if (c) c.push(p); else cls.push([p]); }
  const multi = cls.filter(c => c.length > 1); if (!multi.length) return R;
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
  return set(list);
}

// ---------------------------------------------------------------- số tờ ở khung tên

const CUE = /(?:^|[^A-Z])(?:SHEETS?|SHTS?|SH|PAGES?|PG|TRANG|TO|FOLIO|BLATT|BL|SEITE|LEAF|FEUILLE)(?![A-Z])|[\u9875\u9801\u5F20]/;
const NOTSELF = /(?:^|[^A-Z])(?:NEXT|SAU|KE TIEP|FOLG\w*|SUIV\w*|PREV\w*|TRUOC|VORH\w*|PREC\w*|REV\w*|LAN|DATE|NGAY|SCALE|TY LE|TI LE|TOTAL|TONG|SO TRANG|SO TO|SHEETS|OF|VON|TREN)(?![A-Z])|[\u4E0B\u4E0A\u5171]/;

/**
 * Tìm số tờ: chữ nằm cùng một chỗ trên các trang mà con số thay đổi theo trang. Trả về các phương án { no: [số tờ từng trang], cue },
 * cùng mã bản vẽ riêng của từng trang (ids: mã -> các trang) và tên tủ, ngăn lộ ghi ở khung tên (locs).
 */
export function titleNumbers(ans) {
  const n = ans.length, G = new Map(), ids = new Map(), locs = ans.map(() => new Set()), atEnd = ans.map(an => new Set((an?.refs || []).flatMap(r => (r.where === 'over' || !r.opt.some(o => o.tpl[0] !== '~') ? [] : r.t))));
  const addId = (s, p) => { const k = key(s); if (k.length < 3 || !/[A-Z]/.test(k)) return; if (!ids.has(k)) ids.set(k, new Set()); ids.get(k).add(p); };
  ans.forEach((an, p) => {
    if (!an) return;
    an.texts.forEach(t => {
      const y = t.cy / an.h, x = t.cx / an.w; if (!(y > 0.72 || x > 0.74 || y < 0.1) || t.s.length > 48 || t.use === 'grid') return;
      const c = clean(t.s); if (/^(?:[=+&][A-Z0-9][A-Z0-9._-]*)+$/.test(c) && !sourceOf(c) && !(t.c != null && an.refs?.some(r => r.t.includes(t.i)))) for (const m of c.matchAll(/[=+&][^=+&]+/g)) locs[p].add(m[0]);
      const nums = [...c.matchAll(/\d+/g)]; if (!nums.length || nums.length > 6) return;
      const shape = c.replace(/ ?\d+ ?/g, '#'); // khoảng trắng cạnh con số hay bị mất khi đọc bản scan
      nums.forEach((m, k) => { if (m[0].length > 4) return; const g = shape + '\n' + k; if (!G.has(g)) G.set(g, []); G.get(g).push({ p, x, y, x0: t.box[0] / an.w, x1: t.box[2] / an.w, v: +m[0], c, t }); });
    });
  });
  const clusters = [];
  for (const [g, list] of G) {
    list.sort((a, b) => a.y - b.y || a.x - b.x); const ds = new DSU(list.length);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && list[j].y - list[i].y <= 0.009; j++) if (Math.min(Math.abs(list[i].x - list[j].x), Math.abs(list[i].x0 - list[j].x0), Math.abs(list[i].x1 - list[j].x1)) <= 0.008) ds.union(i, j);
    const by = new Map(); list.forEach((q, i) => { const r = ds.find(i); if (!by.has(r)) by.set(r, []); by.get(r).push(q); });
    for (const l of by.values()) { const seen = new Set(), at = l.filter(q => !seen.has(q.p) && seen.add(q.p)).sort((a, b) => a.p - b.p); clusters.push({ at, shape: g.split('\n')[0], k: +g.split('\n')[1] }); }
  }
  for (const c of clusters) {
    const { at } = c, near = at.slice(1).map((q, i) => [at[i], q]).filter(([a, b]) => b.p === a.p + 1);
    const inc = near.filter(([a, b]) => b.v === a.v + 1).length / Math.max(1, near.length), diff = near.filter(([a, b]) => b.v !== a.v).length / Math.max(1, near.length);
    c.uniq = new Set(at.map(q => q.c)).size === at.length; c.wired = at.filter(q => atEnd[q.p].has(q.t.i)).length > at.length / 2; // chữ ở đầu dây là tham chiếu, không phải khung tên
    const before = c.shape.split('#').slice(0, c.k + 1).join('#'), after = c.shape.split('#').slice(c.k + 1).join('#');
    let cue = CUE.test(before.split('#').pop()) ? 2 : 0; if (NOTSELF.test(before.split('#').pop())) cue = -2;
    if (cue >= 0 && c.k === 0 && /^ ?(?:\/|OF|TREN|VON|DE|-) ?#/.test(after)) { const tot = at.map(q => +(q.c.match(/\d+/g)[1] || 0)); if (new Set(tot).size <= Math.max(1, at.length / 3) && at.every((q, i) => q.v <= tot[i])) cue += 1.5; }
    if (cue === 0 && at.every(q => pageLabel(q.c)?.page === q.v)) cue = 2.5; // khung tên ghi cả nhóm lẫn số tờ: =E02/25
    if (cue === 0) cue = at.slice(0, 3).map(q => cellCue(ans[q.p], q.t)).sort((a, b) => a - b)[Math.floor(Math.min(3, at.length) / 2)];
    Object.assign(c, { cue, inc, diff, near: near.length, score: 2 * inc + cue + at.length / n - (c.wired ? 1.5 : 0) });
  }
  // mã bản vẽ: chữ có cả chữ cái và số, khác nhau trên mọi trang
  const code = new Map(); for (const c of clusters) if (c.k === 0 && c.uniq && c.at.length > 1 && !c.wired && /[A-Z]/.test(c.shape) && !/ .* /.test(c.shape)) { const b = code.get(c.shape); if (!b || c.at.length > b.at.length) code.set(c.shape, c); }
  for (const c of code.values()) for (const q of c.at) addId(q.c, q.p);
  // mở nhiều file cùng lúc: tên file thường là mã bản vẽ
  ans.forEach((an, p) => { if (an?.file) for (const w of [an.file, ...an.file.split(/[\s,]+/)]) if (/\d/.test(w)) addId(clean(w), p); });
  const good = clusters.filter(c => c.cue > -1 && !(c.wired && c.cue < 1.5) && (c.at.length > 1 ? c.diff >= 0.8 && c.near > 0 && (c.inc >= 0.5 || c.cue >= 1.5) || !c.near && c.cue >= 1.5 : c.cue >= 1.5)).sort((a, b) => b.score - a.score);
  const hyps = [];
  for (const c of good.slice(0, 6)) {
    const no = new Array(n).fill(null); for (const q of c.at) no[q.p] = q.v;
    // trang khác cỡ giấy có khung tên ở chỗ khác: lấy thêm từ các chỗ cũng ghi số tờ
    if (c.cue >= 1.5) for (const d of good) if (d !== c && d.cue >= 1.5 && d.at.every(q => no[q.p] === null)) for (const q of d.at) no[q.p] = q.v;
    for (let p = 1; p < n - 1; p++) if (no[p] === null && no[p - 1] !== null && no[p + 1] === no[p - 1] + 2) no[p] = no[p - 1] + 1;
    if (!hyps.some(h => h.no.every((v, p) => v === no[p]))) hyps.push({ no, cue: c.cue });
  }
  return { hyps, ids, locs, atEnd, flat: clusters.filter(c => c.cue > -1 && !c.wired && c.at.length > 1 && c.diff < 0.8) };
}
/** Chữ chú thích của ô khung tên: nằm bên trái cùng dòng, hoặc ngay phía trên. */
function cellCue(an, t) {
  let best = 0, bd = Infinity;
  for (const q of an.texts) {
    if (q === t || /\d/.test(q.s) && !/\p{L}{3}/u.test(q.s)) continue;
    const dx = t.box[0] - q.box[2], dy = t.box[1] - q.box[3], row = Math.abs(q.cy - t.cy) < 0.9 * Math.max(t.h, q.h) && dx > -0.5 * t.h && dx < 14 * t.h, col = dy > -0.5 * t.h && dy < 3.5 * Math.max(t.h, q.h) && q.box[0] < t.box[2] + t.h && q.box[2] > t.box[0] - 6 * t.h;
    if (!row && !col) continue;
    const c = clean(q.s), d = row ? Math.max(0, dx) : dy + 0.3 * Math.abs(q.box[0] - t.box[0]) + t.h; if (d >= bd) continue;
    const v = NOTSELF.test(c) && !/TRANG SO|TO SO|SHEET NO/.test(c) ? -2 : CUE.test(c) ? 1.5 : 0; if (v || d < 2 * t.h) { bd = d; best = v; }
  }
  return best;
}

// ---------------------------------------------------------------- tham chiếu trỏ tới trang nào

const rowOf = g => (g.match(/^[A-Z]/) || [''])[0], colOf = g => +(g.match(/\d+$/) || [NaN])[0];
/** Tọa độ ô ghi trong tham chiếu o so với ô thật g của đầu dây bên kia, chấp nhận lệch 1 ô. */
export function zoneFit(o, g) {
  let s = 0;
  if (o.row && rowOf(g)) s += rowOf(g) === o.row ? 1 : Math.abs(rowOf(g).charCodeAt(0) - o.row.charCodeAt(0)) === 1 ? 0.3 : -0.7;
  if (o.col != null && !isNaN(colOf(g))) s += Math.abs(colOf(g) - o.col) <= 1 ? 1 : -0.5;
  return s;
}

/**
 * ans: kết quả từng trang. edits.sheets: số tờ do người dùng khai báo { trang: số tờ }.
 * edits.refs: chữ người dùng đã chỉ { s, to, loc, p, x, y, rx, rg } nghĩa là chữ s ở trang p chỉ sang tờ to (của nhóm loc), rx là khuôn để hiểu các chữ cùng kiểu, rg: khuôn có cả nhóm;
 * { not: s } nghĩa là chữ s không phải tham chiếu.
 * Trả về { refs, marks, sheet, place, byGroup, how, skip, off, group, groups }: place[trang] là nhóm bản vẽ (=E01), byGroup: địa chỉ trong bộ bản vẽ có ghi nhóm; refs là các tham chiếu ở đầu dây, mỗi cái có goals là các trang có thể là đích;
 * marks[trang] là các tham chiếu khác (vị trí tiếp điểm, cuộn dây) chỉ dùng để mở trang; skip[trang] là các chữ không còn được coi là số dây;
 * off[trang] là các ký hiệu chuyển trang bị nhận nhầm thành thiết bị.
 */
export function resolveRefs(ans, edits = {}) {
  const N = ans.length, G = groupPages(ans, edits.groups), { group } = G, T = titleNumbers(ans);
  // ---- ứng viên: mỗi chữ ở đầu dây kèm các cách hiểu ----
  const scan = ans.map(an => !!an?.texts.some(t => t.c != null)), lost = []; // trang đọc từ ảnh, và các chữ ở đầu dây trên trang đó mà chưa hiểu được
  const taughtBy = latest(edits.refs || []), E = [], rules = taughtBy.filter(r => r.rx).map(r => ({ ...r, bare: /^[A-Z]?[\d .]*[A-Z]?$/.test(clean(r.s || '')) })), dead = new Set(taughtBy.filter(r => r.not).map(r => clean(r.not))), said = pointed(ans, taughtBy);
  // một con số trần chỉ là số tờ khi nằm ở chỗ giống chỗ người dùng đã chỉ (trong vòng tròn, cạnh mũi tên...)
  const spot = r => r.where + (r.arrow ? '>' : '') + (r.el >= 0 ? 'o' : ''), like = q => (q.at ||= (() => { const m = said[q.p]; if (!m) return new Set(); return new Set(ans[q.p].refs.filter(r => r.t.some(i => m.get(i)?.s === q.s)).map(spot)); })());
  const suits = (q, r) => !q.bare || like(q).has(spot(r));
  ans.forEach((an, p) => {
    if (!an) return;
    const list = (an.refs || []).flatMap(r => { const l = r.t.length === 1 && !said[p].has(r.t[0]) && splitRefs(r.text); return l ? l.map(s => ({ ...r, opt: readRef(s) })) : [r]; });
    for (const [i, z] of said[p]) if (!list.some(r => r.t.includes(i))) { const e = nearEnd(an, an.texts[i]); if (e) list.push({ n: e.n, el: e.el, term: !!e.term, arrow: e.arrow, t: [i], text: z.s, where: 'far', opt: [], dx: e.dx, dy: e.dy }); }
    for (const r of list) {
      if (dead.has(clean(r.text))) continue;
      const mine0 = r.t.map(i => said[p].get(i)).find(Boolean); const said1 = mine0 && [{ ...(readRef(r.text).find(o => o.page === mine0.to) || mine0.rx && byRule(r.text, mine0) || { row: null, col: null, name: '', loc: '', doc: '', term: '' }), page: mine0.to, ...(mine0.loc && { loc: mine0.loc }), sure: 3, tpl: '=' }];
      const taught = said1 || rules.filter(q => suits(q, r)).map(q => { const o = byRule(r.text, q); if (o) o.bare = q.bare; return o; }).filter(Boolean), own = r.t.map(i => an.texts[i]);
      // chữ đã được dùng làm tên thiết bị, số chân khác thì không phải tham chiếu
      if (!taught.length && own.some(t => /^(?:tag|pin|terminal|zone|grid)$/.test(t.use || '') && !(r.el >= 0 && t.on?.e === r.el))) continue;
      const opt = taught.length ? taught : r.opt.filter(o => o.sure >= 1 || !sourceOf(r.text)); if (!opt.length && !scan[p]) continue;
      const nd = an.nodes[r.n], mine = new Set(own.map(t => t.s)), labels = (an.netLabels.get(nd.net) || []).filter(s => !mine.has(s));
      (opt.length ? E : lost).push({ ...r, p, opt: opt.map(o => ({ ...o })), x: nd.x, y: nd.y, grid: gridOf(an.grid, nd.x, nd.y), keys: new Set(labels.filter(s => !/^\d$/.test(s)).map(wireKey)), sym: r.where === 'in' || r.arrow });
    }
  });
  const idCache = new Map(), regions = named(), V = nameVotes(E, N);
  /** Trên bản scan, tên nhóm y ở khung tên có thể là tên z bị đọc nhầm một ký tự. Cả hai tên cùng có thật trong bộ bản vẽ (=E01, =E02) thì là hai nhóm khác nhau. */
  const titled = new Set(T.locs.flatMap(set => [...set])), cited = new Map(); for (const e of E) for (const z of new Set(e.opt.flatMap(o => places(o.loc || '')))) cited.set(z, (cited.get(z) || 0) + 1);
  const grouped = [...cited.keys()].some(z => z[0] === '=');
  const slip = (y, z) => nearly(y, z) && !titled.has(z) && !(cited.get(z) > 1 && cited.has(y)), slips = (h, q, z) => scan[q] && !h.locs[q].has(z) && [...h.locs[q]].some(y => slip(y, z));
  /** Trang q có đúng nhóm loc không: 0 khác nhóm, 1 chưa biết nhóm của trang, 2 trở lên là đúng nhóm; vị trí (+R01) chỉ dùng để chọn trang hợp hơn. */
  const fits = (h, q, loc) => {
    let s = 3; for (const z of places(loc)) { const l = [...h.locs[q]].filter(y => y[0] === z[0]); if (l.includes(z)) continue; if (slips(h, q, z)) { s = Math.min(s, 2.8); continue; } if (z[0] === '=') { if (l.length) return 0; s = 1; } else s = Math.min(s, l.length ? 2 : 2.5); }
    return s;
  };
  const idOf = d => { // các trang có mã bản vẽ d; mã có thể được ghi tắt: NT-05 thay cho PH-NT-05
    const k = key(d); if (idCache.has(k)) return idCache.get(k); let r = T.ids.get(k);
    if (!r && k.length > 3) { const l = [...T.ids].filter(([id]) => id.endsWith(':' + k)); if (l.length === 1) r = l[0][1]; }
    const v = r ? [...r] : []; idCache.set(k, v); return v;
  };
  // cụm trang và phần của file mà số tờ được đánh lại từ đầu
  const partOf = no => { let k = 0, last = 0; return no.map(v => { if (v !== null) { if (v <= last) k++; last = v; } return k; }); };
  const goals = (h, e, o) => {
    o.id = o.near = false; if (o.doc && o.sure < 3) { const q = idOf(o.doc); if (q.length) { o.id = true; return q; } if (o.sure < 1) return []; }
    let l = h.off ? [o.page + h.off[e.p] - 1].filter(q => q >= 0 && q < N) : h.no.flatMap((v, q) => (v === o.page ? [q] : []));
    if (o.loc && places(o.loc).length) { const f = l.map(q => [q, fits(h, q, o.loc)]), m = Math.max(0, ...f.map(z => z[1])), got = f.filter(z => m && z[1] === m).map(z => z[0]); o.near = got.some(q => places(o.loc).some(z => slips(h, q, z))); if (m || groupOf(places(o.loc)) || regions) return got; }
    else if (groupOf(h.locs[e.p])) { // không ghi nhóm thì là cùng nhóm. Bộ bản vẽ đã ghi nhóm ở chỗ khác mà nhóm này không có tờ đó thì tờ đó không có trong file
      const f = l.filter(q => groupOf(h.locs[q]) === groupOf(h.locs[e.p])); if (f.length) return f; if (grouped) l = l.filter(q => !groupOf(h.locs[q]));
    }
    if (G.groups.length && group[e.p] >= 0) { const f = l.filter(q => group[q] === group[e.p]); l = f.length ? f : l.filter(q => group[q] < 0); }
    if (l.length > 1 && h.part) { const f = l.filter(q => h.part[q] === h.part[e.p]); if (f.length) l = f; }
    return l;
  };
  // ---- chấm điểm một phương án số tờ ----
  const meet = (e, o, x, z) => { // hai chữ chỉ qua lại nhau: có thêm bằng chứng cùng tên dây hoặc đúng ô không
    const name = o.name && z.name && key(o.name) === key(z.name), fit = zoneFit(o, x.grid) + zoneFit(z, e.grid);
    if (!name && signalKey(o.name) && signalKey(z.name) && !(scan[e.p] || scan[x.p] ? akin : nearly)(signalKey(o.name), signalKey(z.name))) return 0; // hai tên tín hiệu khác nhau là hai mạch
    return name || [...e.keys].some(k => x.keys.has(k)) || o.name && x.keys.has(wireKey(o.name)) || fit >= 1.3 || o.term && o.term === z.term ? 2 : fit < 0 ? 0 : 1;
  };
  const judge = h => {
    if (h.no) h.part = partOf(h.no);
    const to = new Map(), S = new Map();
    for (const e of E) for (const o of e.opt) { o.g = goals(h, e, o); for (const q of o.g) { const k = e.p * N + q; if (!to.has(k)) to.set(k, []); to.get(k).push([e, o]); } }
    for (const e of E) for (const o of e.opt) {
      const t = S.get(o.tpl) || S.set(o.tpl, { n: 0, file: 0, self: 0, c: 0, cs: 0, sym: 0, id: 0, sure: o.sure, pq: new Map() }).get(o.tpl), zone = o.row || o.col != null;
      if (o.g.length === 1) { const w = e.p * N + o.g[0]; t.pq.set(w, (t.pq.get(w) || 0) + 1); }
      t.n++; if (o.g.length) t.file++; if (o.g.length && o.g.every(q => q === e.p) && !zone) t.self++; if (e.sym) t.sym++; if (o.id) t.id++;
      o.v = 0; for (const q of o.g) for (const [x, z] of to.get(q * N + e.p) || []) if (x !== e && (z.tpl === o.tpl || z.sure >= 2 && o.sure >= 2) && (q !== e.p || zone)) o.v = Math.max(o.v, meet(e, o, x, z));
      if (o.v) t.c++; if (o.v === 2) t.cs++;
    }
    const ok = new Set();
    for (const [k, t] of S) {
      const share = t.c / t.n, many = new Set(E.filter(e => e.opt.some(o => o.tpl === k)).map(e => e.p)).size;
      if (t.sure >= 3 || /W|\//.test(k[0]) || / W/.test(k) || /\|W/.test(k) || /^\(?W/.test(k) || t.sure >= 2 && /^N?L/.test(k)) { ok.add(k); continue; } // NL: có tên nhóm =E02/25
      // tờ 1 có mấy chỗ ghi 2 thì tờ 2 cũng có bấy nhiêu chỗ ghi 1: đủ tin dù chữ không kèm số dây hay tọa độ ô
      let lo = 0, hi = 0; for (const [w, c] of t.pq) { const a = Math.floor(w / N), b = w % N, d = t.pq.get(b * N + a) || 0; lo += Math.min(c, d); hi += Math.max(c, d); }
      if (t.sure === 0 && !t.self && t.c >= 4 && share >= 0.8 && lo >= 0.8 * hi) { ok.add(k); continue; }
      if (k[0] === '~' && (t.cs < 3 || many < 2)) continue; // kiểu lạ: phải có vài cặp vừa chỉ qua lại nhau vừa trùng số dây hoặc đúng ô
      if (t.self > 0.15 * t.n) continue; // chỉ về chính trang của mình thì không phải tham chiếu sang tờ khác
      if (t.id >= 0.6 * t.n && t.c) { ok.add(k); continue; } // đúng mã bản vẽ của tờ kia, tờ kia cũng chỉ ngược lại
      if (t.sure >= 2 ? t.c > 0 || t.file >= 0.3 * t.n || t.sym >= 0.5 * t.n || t.n >= 3 && N === 1
        : t.sure >= 1 ? t.cs > 0 && share >= 0.4 || t.c > 1 && share >= 0.5 || t.sym >= 0.6 * t.n && t.file >= 0.6 * t.n
          : t.sure > 0 ? t.cs > 0 && share >= 0.5 || t.c > 1 && share >= 0.6 || t.sym >= 0.7 * t.n && t.file >= 0.7 * t.n && t.c > 0
            : t.cs > 1 && share >= 0.6 || t.sym >= 0.7 * t.n && t.c > 1 && share >= 0.6 || t.c > 5 && share >= 0.8 && many > 3) ok.add(k);
    }
    let score = (h.cue || 0) * 0.3, pairs = 0, met = 0; // pairs, met: chỉ tính các chỗ hai tờ chỉ qua lại nhau
    for (const e of E) {
      e.pick = null; let b = -1;
      for (const o of e.opt) if (ok.has(o.tpl)) { const t = S.get(o.tpl), v = o.v * 2 + o.sure + t.c / t.n + (o.g.length ? 0.5 : 0); if (v > b) { b = v; e.pick = o; } }
      if (!e.pick) continue; const s = e.pick.v === 2 ? 1.5 : e.pick.v ? 1 : 0; pairs += s; if (s) met++; score += s || (e.pick.g.some(q => q !== e.p) ? 0.1 : 0);
    }
    return { h, score, pairs, met, S, ok, pick: E.map(e => e.pick && { ...e.pick }) };
  };
  // ---- các phương án: khung tên, tên tín hiệu trùng nhau ở hai tờ, tên file, hoặc lệch đều so với thứ tự trang ----
  let hyps = [];
  const gT = T.locs.map(groupOf), gV = V.loc.map(z => (z ? groupOf(places(z)) : '')), titleFirst = agree(gT, gV) >= 0.6, L0 = T.locs.map((set, p) => new Set(gV[p] && (!gT[p] || !titleFirst && gT[p] !== gV[p]) ? [...places(V.loc[p]), ...[...set].filter(z => z[0] !== '=' && !V.loc[p].includes(z[0]))] : set));
  const fill = (a, b) => (agree(a, b) >= 0.6 ? a.map((v, p) => v ?? b[p]) : a);
  for (const t of T.hyps) hyps.push({ how: 'title', no: fill(t.no, V.no), cue: t.cue });
  // mỗi nhóm đánh số tờ lại từ đầu nên hai trang liền nhau có thể cùng số tờ (=E01/25, =E02/25): vẫn là số tờ nếu nhóm khác nhau và đầu dây có nhắc tới số đó
  const g0 = L0.map(groupOf), called = new Set(E.flatMap(e => e.opt.filter(o => /=/.test(o.loc)).map(o => o.page)));
  const plain = T.hyps.some(t => t.cue >= 1.5 && t.no.every(v => v !== null)); // khung tên đã ghi rõ số tờ của mọi trang
  if (!plain) for (const { at, cue } of T.flat) if (at.every(q => g0[q.p]) && new Set(at.map(q => g0[q.p] + '/' + q.v)).size === at.length && (cue >= 1.5 || at.filter(q => called.has(q.v)).length >= 0.5 * at.length)) { const no = new Array(N).fill(null); for (const q of at) no[q.p] = q.v; hyps.push({ how: 'title', no: fill(no, V.no), cue }); }
  if (V.no.some(v => v !== null)) hyps.push({ how: 'names', no: T.hyps.reduce((a, t) => fill(a, t.no), V.no), cue: 0.4 });
  const names = ans.map(an => (/(\d+)\D*$/.exec(an?.file || '') || [])[1]); if (N > 1 && names.every(Boolean) && new Set(names).size === N) hyps.push({ how: 'file', no: names.map(Number), cue: 0.5 });
  for (const off of offsets(E, N, group, G.groups)) hyps.push({ how: 'order', off, cue: off.every(d => d === 0) ? 0.2 : 0 });
  for (const h of hyps) h.locs = L0;
  // trang người dùng đã khai báo thì theo khai báo (số tờ, hoặc cả nhóm: "=E02/25"), các trang còn lại theo từng phương án trên
  const own = edits.sheets; if (own) { const said = p => { const v = String(own[p]), m = pageLabel(v); return m || { page: +(/\d+/.exec(v) || [0])[0] || null, loc: '' }; };
    const L1 = L0.map((set, p) => { const z = p in own && said(p).loc; return z ? new Set([...places(z), ...[...set].filter(y => !z.includes(y[0]))]) : set; }); hyps = hyps.map(h => ({ how: 'user', cue: h.cue, locs: L1, no: ans.map((_, p) => (p in own ? said(p).page : h.no ? h.no[p] : p + 1 - h.off[p])) })); }
  let best = null, title = null; for (const h of hyps) { const r = judge(h); if (!best || r.score > best.score + 1e-9) best = r; if (h.how === 'title' && h.cue >= 1.5 && h.no.filter(v => v !== null).length >= 0.8 * N && (!title || r.score > title.score)) title = r; }
  if (best.h.how === 'order' && title && (best.pairs < title.pairs + 2 || best.met < 0.6 * E.length)) best = title; // chỉ mở vài tờ trong bộ: số tờ ghi rõ ở khung tên vẫn đúng dù không tờ nào chỉ tới nhau, không đếm theo thứ tự trang
  if (scan.some(Boolean)) reread();
  // ---- kết quả ----
  const skip = ans.map(() => new Set()), off = ans.map(() => new Set()), refs = [];
  const sheet = best.h.no ? best.h.no : ans.map((_, p) => p + 1 - best.h.off[p]);
  E.forEach((e, i) => {
    const o = best.pick[i]; if (!o || o.bare && !o.g.length) return;
    if (o.g.length && !o.row && o.col == null && o.g.every(q => q === e.p)) return; // "Tờ 1 trên 3" ở khung tên của chính tờ 1
    if (!o.g.length && o.sure < 2 && isRating(e.text)) return; // 100/5A là tỷ số biến dòng
    for (const t of e.t) skip[e.p].add(t); if (e.el >= 0 && !e.term) off[e.p].add(e.el); else if (e.el >= 0 && e.where === 'in') off[e.p].add(e.el);
    refs.push({ p: e.p, ln: e.n, fixed: o.tpl === '=', el: e.el, x: e.x, y: e.y, dx: e.dx, dy: e.dy, grid: e.grid, text: (o.fix || e.text).replace(/\|/g, ' '), ...(o.soft || o.near ? { soft: 'read' } : {}), t: e.t, where: e.where, sym: e.sym, page: o.page, row: o.row, col: o.col, name: o.name, loc: o.loc, doc: o.doc, term: o.term, tpl: o.tpl, goals: o.g });
  });
  for (const c of sameMarks(ans, group, refs, dead)) {
    const an = ans[c.p]; if (MARK.test(norm(c.s))) skip[c.p].add(c.t); if (c.el >= 0) off[c.p].add(c.el);
    refs.push({ p: c.p, ln: c.n, fixed: false, el: c.el, x: c.x, y: c.y, dx: c.dx, dy: c.dy, grid: gridOf(an.grid, c.x, c.y), text: c.s, t: [c.t], where: c.kind === 'arrow' ? 'along' : 'in', sym: true, page: sheet[c.goals[0]], row: null, col: null, name: '', loc: '', doc: '', term: '', tpl: 'M', goals: c.goals, sign: c.s, soft: c.soft });
  }
  // các tham chiếu khác trên bản vẽ (bảng tra tiếp điểm, vị trí cuộn dây): không phải chỗ dây sang tờ, chỉ để bấm mở trang
  const marks = ans.map((an, p) => (an ? an.texts.flatMap((t, i) => {
    const o = t.opt?.[0]; if (!o || o.sure < 2 || skip[p].has(i) || dead.has(clean(t.s)) || !(o.word || best.ok.has(o.tpl) || o.tpl[0] === '/')) return [];
    o.g = goals(best.h, { p }, o); const g = o.g.filter(q => q !== p || o.row || o.col != null); if (!g.length && (o.g.length || !/=/.test(o.loc))) return []; // địa chỉ ghi đủ nhóm mà tờ đó không có trong file thì vẫn giữ, để báo đúng tờ nào thiếu
    return [{ t: i, page: o.page, row: o.row, col: o.col, name: o.name, loc: o.loc, goals: g }];
  }) : []));
  // ngăn lộ này không dùng chung số dây, tên hàng kẹp với ngăn lộ khác: đã đọc được nhóm (=E01, =E02) thì chia cụm trang theo nhóm
  const place = best.h.locs.map(groupOf), kinds = [...new Set(place.filter(Boolean))], own2 = !edits.groups && kinds.length > 1 && { group: place.map(z => kinds.indexOf(z)), groups: kinds.map(k => place.flatMap((z, p) => (z === k ? [p] : []))) };
  const byGroup = kinds.length > 1 || refs.some(r => /=/.test(r.loc)) || marks.some(l => l.some(m => /=/.test(m.loc)));
  return { ...G, ...own2, refs, marks, sheet, place, byGroup, how: best.h.how, skip, off, locs: best.h.locs, titles: T.hyps };

  /** Bổ sung tên nhóm cho khung tên, và hiểu lại "TRIP E02/25.4", "E02/25.4": E02 là nhóm bản vẽ chứ không phải tên dây. Trả về true khi bộ bản vẽ có chia nhóm. */
  function named() {
    const want = new Map(), last = /^(?:(.*) )?([A-Z]{1,4}\d{1,3}[A-Z]?)$/;
    for (const set of T.locs) for (const z of set) if (z[0] === '=') want.set(z.slice(1), true);
    for (const e of E) for (const o of e.opt) { for (const z of places(o.loc || '')) if (z[0] === '=') want.set(z.slice(1), true); }
    const sure = new Set(want.keys()); for (const e of E) for (const o of e.opt) if (/^N\//.test(o.tpl)) { const m = last.exec(o.name); if (m && !want.has(m[2])) want.set(m[2], false); }
    if (want.size) titleGroups(ans, T.locs, want, T.atEnd);
    const have = new Set(T.locs.flatMap(set => [...set].filter(z => z[0] === '=').map(z => z.slice(1)))); if (!have.size) return false;
    for (const e of E) for (const o of [...e.opt]) { const m = /^N\//.test(o.tpl) && last.exec(o.name); if (m && (have.has(m[2]) || sure.has(m[2]))) e.opt.unshift({ ...o, name: m[1] || '', loc: '=' + m[2], sure: 2, tpl: (m[1] ? 'N' : '') + 'L' + o.tpl.slice(1) }); }
    return true;
  }

  /**
   * Bản scan: tờ 2 có ba chỗ chỉ về tờ 1 mà tờ 1 chỉ có hai chỗ chỉ sang tờ 2 thì còn một chữ ở tờ 1 bị đọc sai.
   * Thử đọc lại các chữ chưa hiểu ở đầu dây, chỉ nhận khi ra đúng kiểu ghi chung của bộ bản vẽ và đúng tờ đang thiếu.
   */
  function reread() {
    for (const e of lost) { E.push(e); best.pick.push(null); }
    const n = (a, b) => E.filter((e, i) => e.p === a && best.pick[i]?.g.length === 1 && best.pick[i].g[0] === b), use = new Map(); best.pick.forEach(o => { if (o) use.set(o.tpl, (use.get(o.tpl) || 0) + 1); });
    const want = new Map(), cand = []; // trang a -> trang b còn thiếu mấy chỗ
    for (let a = 0; a < N; a++) if (scan[a]) for (const b of new Set(E.flatMap((e, i) => (best.pick[i]?.g.length === 1 && best.pick[i].g[0] === a && e.p !== a ? [e.p] : [])))) { const d = n(b, a).length - n(a, b).length; if (d > 0) want.set(a + '>' + b, { d, back: n(b, a).map(e => [e, best.pick[E.indexOf(e)]]) }); }
    if (!want.size) return;
    // đầu dây đã có chữ chỉ sang tờ rồi thì chữ còn lại cạnh đó là chữ lạc, hoặc là viền ô bị đọc thành số 1
    const netOf = e => e.p + ':' + ans[e.p].nodes[e.n].net, busy = new Set(E.filter((e, i) => best.pick[i]?.g.length).map(netOf)), done = new Set(), ends = new Set(E.filter((e, i) => best.pick[i]?.g.length).map(e => e.p + ':' + e.n));
    E.forEach((e, i) => {
      if (!scan[e.p] || best.pick[i]?.g.length || best.pick[i]?.sure >= 3 || ends.has(e.p + ':' + e.n)) return;
      const tried = [...variants(e.text).map(s => [s, readRef(s), 0]), [e.text, e.opt, 1]];
      for (const [s, l, raw] of tried) for (const o of l) {
        if (!raw && !(use.get(o.tpl) >= 2) || raw && (/\d/.test(o.name || '') || !o.page)) continue;
        for (const b of goals(best.h, e, o)) { const w = want.get(e.p + '>' + b); if (!w || raw && busy.has(netOf(e))) continue; const v = Math.max(...w.back.map(([x, z]) => meet(e, o, x, z))); cand.push({ i, w, b, v, raw, s: v * 2 - raw * 1.5 + (o.word ? 0.5 : 0) - (o.name && v < 2 ? 0.6 : 0), o: { ...o, g: [b], v, fix: raw ? '' : s, soft: raw || v < 2 } }); }
      }
    });
    cand.sort((a, b) => b.s - a.s);
    for (const c of cand) { const k = E[c.i].p + ':' + E[c.i].n; if (!done.has(k) && c.w.d > 0) { done.add(k); c.w.d--; best.pick[c.i] = c.o; } }
  }
}

// chữ ở đầu mũi tên nhưng chỉ nói nơi đến hoặc loại dây, nhiều dây khác nhau cùng ghi được
const PLAIN = /(?:^|[^A-Z])(?:SPARE|DU PHONG|RESERVE|COMMON|SCADA|RTU|PLC|BCU|DCS|CABLE|CAP|TU|PANEL|CUBICLE|CABINET|MARSHALLING|INTERFACE|EARTH|GROUND|TIEP DIA)(?![A-Z])/;
/**
 * Đầu nối trang không ghi số tờ: hai đầu dây ở hai tờ mang cùng một ký hiệu (chữ A trong khung mũi tên hay vòng tròn) hoặc cùng tên tín hiệu ở mũi tên.
 * Ký hiệu ngắn chỉ nhận khi có mặt ở đúng hai đầu dây. Đầu dây đã có tham chiếu số tờ thì ký hiệu dùng để ghép cho đúng cặp.
 */
function sameMarks(ans, group, refs, dead) {
  const have = new Map(refs.map(r => [r.p + ':' + r.ln, r])), by = new Map(), kinds = new Map(), out = [];
  ans.forEach((an, p) => (an?.conns || []).forEach(c => {
    const r = have.get(p + ':' + c.n); if (r) { if (!r.t.includes(c.t)) r.sign = c.s; return; }
    const s = clean(c.s); if (dead.has(s) || sourceOf(c.s) && s.length > 1 || LEAD.test(s) && LEAD.exec(s)[0].length < s.length || PLAIN.test(s) || c.kind === 'ring' && /^\d+$/.test(s)) return;
    const k = [group[p], c.kind, key(c.s)].join('|'); if (!by.has(k)) by.set(k, []); by.get(k).push({ ...c, p });
  }));
  const meets = (a, b) => a.p !== b.p && a.dx * b.dx + a.dy * b.dy < 0.3; // dây ra khỏi tờ này rồi vào tờ kia: hai đầu không cùng chiều
  for (const l of by.values()) {
    const short = MARK.test(norm(l[0].s)), good = l.length === 2 ? meets(l[0], l[1]) : !short && l.length <= 10 && l.every(a => l.some(b => meets(a, b))), k = l[0].kind + short; if (!kinds.has(k)) kinds.set(k, { ok: 0, all: 0 });
    const K = kinds.get(k), pole = !!sourceOf(l[0].s); if (!pole) K.all++; // chữ N, L, E đứng một mình thường là trung tính, pha, tiếp địa: chỉ nhận khi các chữ A, B, C khác cũng là đầu nối
    if (good) { if (!pole) K.ok++; out.push({ l, K, need: pole || short && l[0].kind !== 'flag' ? 2 : 1, short }); }
  }
  return out.filter(({ K, need, short }) => K.ok >= need && (!short || K.ok >= 0.5 * K.all)).flatMap(({ l, K }) => l.map(c => ({ ...c, soft: K.ok < 3 || K.ok < 0.8 * K.all, goals: [...new Set(l.filter(b => meets(c, b)).map(b => b.p))].sort((a, b) => Math.abs(a - c.p) - Math.abs(b - c.p)) })));
}

/** Khai báo sau thay cho khai báo trước của cùng một chữ. Khai báo cũ vẫn nằm trong danh sách nên hoàn tác thì có lại. */
export const latest = list => list.filter((a, i) => { const k = clean(a.not || a.s || ''); return !list.slice(i + 1).some(b => clean(b.not || b.s || '') === k && (a.not || b.not || b.p === a.p && Math.abs(b.x - a.x) + Math.abs(b.y - a.y) < 1e-3)); });
/** Các chữ người dùng đã chỉ tận nơi: trang -> Map(chỉ số chữ -> khai báo). */
function pointed(ans, list) {
  const out = ans.map(() => new Map());
  for (const z of list) { const an = ans[z.p]; if (!an || !z.to) continue; let b = -1, bd = 1.5 * an.u; an.texts.forEach((t, i) => { const d = Math.hypot(t.cx - z.x, t.cy - z.y); if (d < bd && (t.s === z.s || d < 0.6 * an.u)) { bd = d; b = i; } }); if (b >= 0) out[z.p].set(b, z); }
  return out;
}
/** Đầu dây gần chữ t nhất, dùng khi người dùng khẳng định chữ này ghi ở đầu dây. */
function nearEnd(an, t) {
  let b = null, bd = 14 * an.u; for (const e of an.ends || []) { if (e.el >= 0 && !e.term && !e.flag) continue; const d = distBoxBox(t.box, e.box); if (d < bd) { bd = d; b = e; } }
  return b;
}

/**
 * Bản vẽ không ghi số tờ ở khung tên: trang trong file = số tờ + d. Tìm d được nhiều cặp tham chiếu qua lại xác nhận nhất.
 * Mỗi tủ có thể đánh số tờ lại từ 1 nên xét thêm phương án mỗi cụm trang một độ lệch, mỗi trang một độ lệch.
 */
function offsets(E, N, group, groups) {
  const by = new Map(); // trang, khuôn -> các số tờ được nhắc tới
  for (const e of E) for (const o of e.opt) { const k = e.p + '\n' + o.tpl; if (!by.has(k)) by.set(k, { p: e.p, tpl: o.tpl, sure: o.sure, a: new Map() }); const m = by.get(k).a; m.set(o.page, (m.get(o.page) || 0) + 1); }
  const L = new Map(); for (const v of by.values()) { if (!L.has(v.tpl)) L.set(v.tpl, []); L.get(v.tpl).push(v); }
  const names = new Map(); E.forEach(e => { for (const k of e.keys) { if (!names.has(k)) names.set(k, new Set()); names.get(k).add(e.p); } });
  const votes = (from, among) => {
    const v = new Map(), add = (d, c) => v.set(d, (v.get(d) || 0) + c);
    for (const l of L.values()) { const w = 0.3 + Math.min(1, l[0].sure); for (const a of l) if (from(a.p)) for (const b of l) if (b.p !== a.p && among(b.p)) for (const [pg, c] of a.a) { const d = b.p + 1 - pg; if (b.a.has(a.p + 1 - d)) add(d, w * Math.min(c, b.a.get(a.p + 1 - d))); } }
    for (const e of E) if (from(e.p) && e.opt[0].sure >= 1) for (const k of [...e.keys, ...(e.opt[0].name ? [wireKey(e.opt[0].name)] : [])]) { const at = [...(names.get(k) || [])].filter(q => q !== e.p && among(q)); for (const q of at) add(q + 1 - e.opt[0].page, 0.3 / at.length); }
    return v;
  };
  const top = (v, d0) => { let b = d0; for (const [d, c] of v) { const m = v.get(b) || 0; if (c > m || (c === m && b !== d0 && Math.abs(d) < Math.abs(b))) b = d; } return b; };
  const yes = () => true, all = votes(yes, yes), d0 = top(all, 0), out = [new Array(N).fill(0)];
  for (const [d] of [...all].sort((a, b) => b[1] - a[1]).slice(0, 3)) if (d) out.push(new Array(N).fill(d));
  if (groups.length) { const dg = groups.map((_, g) => { const mine = q => group[q] === g; return top(votes(mine, mine), d0); }); out.push(group.map(g => (g >= 0 ? dg[g] : d0))); }
  if (![...all].every(([d, c]) => d === d0 || 1.6 * c <= all.get(d0))) out.push(Array.from({ length: N }, (_, p) => top(votes(q => q === p, yes), d0)));
  return out;
}
