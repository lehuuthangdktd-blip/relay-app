// Mạch cắt ngẫu nhiên kiểu nối tiếp, song song, vẽ rải ra nhiều tờ, dây sang tờ khác bằng mũi tên có địa chỉ.
// Vì tự sinh ra nên biết trước mạch đúng, dùng để kiểm tra sơ đồ trích không thiếu, không thừa, không nối sai. Mọi tên là tự đặt.
import { Pen } from '../src/app/sample.js';

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const H = { no: 17, nc: 17, term: 9, coil: 20, lamp: 20 }, HALF = { no: 5, nc: 5, coil: 3, lamp: 4, term: 0.9 };
const COLS = 8, X0 = 52, DX = 46, TOP = 58, BOT = 236, W = 420, HT = 297;
/** Cách ghi địa chỉ ở đầu dây. up: chữ đứng dọc theo dây như bản vẽ in từ E3, EPLAN. */
export const GHI = {
  nhom: { up: true, group: true, s: r => `${r.name}=${r.g}/${r.no}.${r.col}` },
  'nhom ngang': { group: true, s: r => `${r.name}=${r.g}/${r.no}.${r.col}` },
  day: { s: r => `${r.wire}/${r.no}.${r.col}` },
  to: { s: r => `/${r.no}.${r.col}` },
};

/**
 * o: { ghi: tên cách ghi, wide: số nhánh song song tối đa, most: số phần tử tối đa của một đoạn, decoy: số mạch khác đấu chung }.
 * Trả về { sheets, goal: tên cuộn, truth: [{ k: 'tên chân-chân', a, b }] } với a, b là số thứ tự điểm nối.
 */
export function circuit(seed, o = {}) {
  const R = rng(seed), pick = l => l[Math.floor(R() * l.length)], int = (a, b) => a + Math.floor(R() * (b - a + 1)), hit = p => R() < p, G = GHI[o.ghi || 'nhom'];
  // ---- mạch: chuỗi các phần tử và các cụm song song ----
  let term = 0, relay = 0, wire = 100, dev = 0; const strip = pick(['X1', 'X2', '-X3', 'XT1']), relays = [];
  const contact = () => { const nc = hit(0.3), n = int(1, 4); if (relays.length < 3 && hit(0.22)) { const tag = 'K' + (++relay); relays.push(tag); return { t: nc ? 'nc' : 'no', tag, p: nc ? [`${n}1`, `${n}2`] : [`${n}3`, `${n}4`] }; } const tag = pick(['SB', 'S', 'SF', '52A', 'LS', '43LR', 'SQ']) + (++dev); return { t: nc ? 'nc' : 'no', tag, p: nc ? [`${n}1`, `${n}2`] : [`${n}3`, `${n}4`] }; };
  const terminal = () => ({ t: 'term', tag: `${strip}:${++term}`, p: ['', ''] });
  const series = (n, deep) => { const l = []; while (l.length < n) l.push(deep < 2 && hit(deep ? 0.12 : 0.34) ? { t: 'par', br: Array.from({ length: int(2, o.wide || 3) }, () => series(int(1, 2), deep + 1)) } : hit(0.42) ? terminal() : contact()); if (deep && l.every(z => z.t === 'term')) l.push(contact()); return l; }; // nhánh song song toàn cực đấu dây là dây nối tắt, bản vẽ thật không có
  const goal = pick(['YT1', 'TC1', 'YT2']), load = tag => ({ t: 'coil', tag, p: ['A1', 'A2'] }), tail = () => (hit(0.6) ? [terminal()] : []);
  const rungs = [{ l: [...series(int(3, o.most || 6), 0), load(goal), ...tail()], main: true }];
  for (let i = 0; i < relays.length; i++) rungs.push({ l: [...series(int(1, 3), relays.length > 2 ? 2 : 1), load(relays[i]), ...tail()], main: true }); // cuộn của rơ le có tiếp điểm nằm trên đường mạch
  for (let i = 0; i < (o.decoy ?? int(0, 3)); i++) { const c = contact(); if (/^K/.test(c.tag) && relays[relays.length - 1] === c.tag) relays.pop(); c.tag = 'D' + (i + 1); rungs.push({ l: [terminal(), c, { t: 'lamp', tag: 'H' + (i + 1), p: ['X1', 'X2'] }, ...tail()] }); }
  const head = [terminal(), { t: 'no', tag: '1QF', p: ['1', '2'], cb: true }], foot = [terminal(), { t: 'no', tag: '1QF', p: ['3', '4'], cb: true }];

  // ---- mạch đúng: mỗi phần tử nối hai điểm ----
  let node = 0; const truth = [], NO = [], point = () => { NO[++node] = null; return node; };
  const walk = (l, a, b, keep) => l.forEach((z, i) => { const c = i === l.length - 1 ? b : point(); if (z.t === 'par') for (const br of z.br) walk(br, a, c, keep); else { z.a = a; z.b = c; if (keep) truth.push({ k: [z.tag, z.p.filter(Boolean).join('-')].filter(Boolean).join(' '), t: z.t, a, b: c }); } z.na = a; z.nb = c; a = c; });
  const plus = point(), N1 = point(), N2 = point(), minus = point(); walk(head, plus, N1, true); walk(foot, minus, N2, true); for (const r of rungs) walk(r.l, N1, N2, r.main);
  // số dây: hai phía của một cực đấu dây là cùng một dây
  const up = Array.from({ length: node + 1 }, (_, i) => i), root = i => (up[i] === i ? i : (up[i] = root(up[i]))); const each = (l, f) => { for (const z of l) z.t === 'par' ? z.br.forEach(b => each(b, f)) : f(z); };
  for (const l of [head, foot, ...rungs.map(r => r.l)]) each(l, z => { if (z.t === 'term') up[root(z.a)] = root(z.b); }); const wires = {}, wireOf = n => (wires[root(n)] ||= ++wire);

  // ---- đặt lên các tờ ----
  const S = [], sheet = () => { const s = { p: new Pen(), col: 0, i: S.length, stub: [] }; S.push(s); return s; }, X = c => X0 + DX * c, sig = {}, name = n => (sig[root(n)] ||= `Q${int(1, 3)}.${pick(['K86', 'K50', 'TRIP', 'F27'])}_${root(n)}`);
  const lead = G.up ? 36 : 14, FULL = BOT - TOP - 6, away = new Set(), ends = [];
  const size = l => l.reduce((s, z) => { if (z.t !== 'par') return { w: s.w, h: s.h + H[z.t] }; let w = 0, h = 0; z.br.forEach((b, i) => { const q = away.has(b) ? { w: 1, h: 2 * lead + 6 } : size(b); w += q.w; h = Math.max(h, q.h); }); return { w: Math.max(s.w, w), h: s.h + h + 8 }; }, { w: 1, h: 0 });
  const mark = (s, x, y, d, n, id) => { ends.push({ s, x, y, d, n, id, col: Math.min(8, Math.floor((x - 28) / DX) + 1) }); }; // d: 1 dây đi xuống tới mũi tên, -1 mũi tên ở đầu trên của dây
  let link = 0; const later = [];
  const draw = (s, l, c, y0, y1) => { // vẽ chuỗi l ở cột c, từ y0 tới y1
    const x = X(c), p = s.p, room = (y1 - y0 - size(l).h) / (l.length + 1); let y = y0; if (room < 0 || c + size(l).w > COLS) throw new Error('mạch quá lớn, không vẽ vừa tờ');
    l.forEach((z, i) => {
      if (z.t !== 'par') { const v = y + room + H[z.t] / 2, r = HALF[z.t]; p.line(x, y, x, v - r); if (hit(0.35) && v - r - y > 6) p.wire(String(wireOf(z.na)), x, (y + v - r) / 2); if (z.t === 'term' || z.t === 'coil' || z.t === 'lamp') p[z.t](x, v, z.tag); else p[z.t](x, v, z.tag, ...z.p); y = v + r; return; }
      const h = size([z]).h - 8, a = y + room + 2, b = a + h + 4; p.line(x, y, x, a); p.line(x, b, x, b + 2); let k = c;
      z.br.forEach((br, j) => { const X1 = X(k); if (j) { p.line(X(k - 1), a, X1, a); p.line(X(k - 1), b, X1, b); if (j < z.br.length - 1) { p.dot(X1, a); p.dot(X1, b); } } if (!j) { p.dot(x, a); p.dot(x, b); }
        if (away.has(br)) { const id = ++link, m = (a + b) / 2; p.line(X1, a, X1, a + 3); mark(s, X1, a + 3, 1, z.na, id + 'a'); p.line(X1, b - 3, X1, b); mark(s, X1, b - 3, -1, z.nb, id + 'b'); later.push({ l: br, a: id + 'a', b: id + 'b', na: z.na, nb: z.nb }); k++; } else { const w = size(br).w; if (w > 1) for (let q = 1; q < w; q++) if (j < z.br.length - 1) { p.line(X(k + q - 1), a, X(k + q), a); p.line(X(k + q - 1), b, X(k + q), b); } draw(s, br, k, a, b); k += w; } });
      y = b + 2;
    });
    p.line(x, y, x, y1);
  };
  const choose = l => { for (const z of l) if (z.t === 'par') z.br.forEach((b, i) => { if (!i || !hit(0.35)) return; away.add(b); if (size([z]).h > FULL - 2 * lead) away.delete(b); }); }; // nhánh vẽ ở tờ khác chỉ để lại hai mũi tên
  const chunks = (l, full) => { // cắt chuỗi thành các đoạn vừa một cột
    const out = [[]]; for (const z of l) { const cur = out.at(-1), q = size([...cur, z]), room = full - (out.length > 1 ? lead : 0) - lead; if (cur.length && (q.h > room || hit(0.08))) out.push([z]); else cur.push(z); } return out;
  };
  const put = (w) => { let s = S.at(-1); if (!s || s.col + w > COLS) s = sheet(); const c = s.col; s.col += w; return [s, c]; };
  const rails = [];
  { const [s, c] = [sheet(), 0]; s.col = 1; const p = s.p, x = X(c); p.text('+110VDC', x, 24, { a: 'm', h: 2.4 }); draw(s, head, c, 26, TOP); p.text('-110VDC', x, 176, { a: 'm', h: 2.4 }); draw(s, foot, c, 178, BOT); rails.push({ s, top: [0], bot: [0] }); }
  const railOf = s => { let r = rails.find(z => z.s === s); if (!r) rails.push((r = { s, top: [], bot: [] })); return r; };
  const lay = (l, na, nb, a, b) => { // a, b: mã mũi tên ở hai đầu, để trống là treo vào thanh cái
    choose(l); const C = chunks(l, FULL); let prev = a;
    C.forEach((q, i) => { const last = i === C.length - 1, { w } = size(q), [s, c] = put(w), x = X(c), id = ++link; let y0 = TOP, y1 = BOT; const n0 = q[0].na, n1 = q.at(-1).nb;
      if (i || a) { y0 = TOP + 3 + lead - (a || i ? 0 : 0); mark(s, x, y0, -1, n0, i ? prev : a); } else { railOf(s).top.push(c); }
      if (!last || b) { y1 = BOT - 3 - lead; prev = 'c' + id; mark(s, x, y1, 1, n1, last ? b : prev); } else railOf(s).bot.push(c);
      draw(s, q, c, y0, y1); });
  };
  for (const r of rungs) lay(r.l, N1, N2); while (later.length) { const z = later.shift(); lay(z.l, z.na, z.nb, z.a, z.b); }
  // thanh cái của các tờ nối nhau bằng mũi tên ngang ở mép
  const use = rails.filter(r => r.top.length || r.bot.length); for (const [k, y, n] of [['top', TOP, N1], ['bot', BOT, N2]]) { const l = use.filter(r => r[k].length); l.forEach((r, i) => { const xs = r[k].map(X), p = r.s.p, a = Math.min(...xs), b = Math.max(...xs), x1 = i ? 30 : a, x2 = i < l.length - 1 ? 396 : b; if (x2 > x1) p.line(x1, y, x2, y); for (const x of new Set(xs)) if ((x > x1 && x < x2)) p.dot(x, y); if (i) ends.push({ s: r.s, x: 30, y, flat: -1, n, id: k + i, col: 1 }); if (i < l.length - 1) ends.push({ s: r.s, x: 396, y, flat: 1, n, id: k + (i + 1), col: 8 }); if (hit(0.7) && b > a) p.text(String(wireOf(n)), a + 9, y - 1.2, { h: 1.9 }); }); }

  // ---- số tờ, địa chỉ ----
  const first = pick([1, 1, 25, 40]); // rơ le chỉ được dò sang cuộn cùng nhóm bản vẽ nên mạch có rơ le thì để chung một nhóm
  S.forEach((s, i) => { s.g = 'E0' + (G.group && !relays.length && i >= S.length / 2 && S.length > 2 ? 2 : 1); s.no = G.group && s.g === 'E02' ? i - Math.ceil(S.length / 2) + first : i + first; });
  for (const e of ends) { const m = ends.find(z => z !== e && z.id === e.id), r = { name: name(e.n), wire: wireOf(e.n), g: m.s.g, no: m.s.no, col: m.col }, t = G.s(r), p = e.s.p;
    if (e.flat) { p.poly(e.flat > 0 ? [[e.x, e.y - 1], [e.x + 2.6, e.y], [e.x, e.y + 1]] : [[e.x - 2.6, e.y - 1], [e.x, e.y], [e.x - 2.6, e.y + 1]], { fill: true }); if (G.up) p.text(t, e.x + (e.flat > 0 ? 4.6 : -3.4), e.y + (e.y > 200 ? -14 : 14), { h: 2, up: true, a: 'm' }); // địa chỉ ở thanh cái dưới viết ngược lên để không đè khung tên
     else p.text(t, e.flat > 0 ? e.x + 2 : e.x - 2, e.y - 3, { h: 2, a: e.flat > 0 ? 'r' : 'l' }); continue; }
    const y2 = e.y + e.d * 3; p.poly([[e.x - 1.15, e.y], [e.x + 1.15, e.y], [e.x, y2]], { fill: true });
    if (G.up) { p.text(t, e.x + 0.8, y2 + (e.d > 0 ? 1.2 : -1.2), { h: 2, up: true }); const q = p.texts.at(-1); if (e.d > 0) q.y += q.w; } else p.text(t, e.x, e.d > 0 ? y2 + 3.4 : y2 - 1.4, { h: 2, a: 'm' }); }
  const sheets = S.map(s => { const p = s.p; p.rect(10, 10, 410, 287, { lw: 0.6 }); p.line(10, 16, 410, 16); for (let i = 0; i < 8; i++) { const a = 28 + DX * i; if (i) p.line(a, 10, a, 16); p.text(String(i + 1), a + DX / 2, 14.3, { a: 'm' }); } p.line(10, 258, 410, 258, { lw: 0.6 }); p.line(130, 258, 130, 287); p.line(330, 258, 330, 287); p.text('BẢN VẼ TỰ SINH ĐỂ THỬ', 15, 268, { h: 2.6 }); if (G.group) p.text('=' + s.g, 335, 266, { h: 3 }); p.text(`Tờ ${s.no}`, 335, 281, { h: 3 }); return { w: W, h: HT, dxf: true, paths: p.paths, texts: p.texts }; });
  return { sheets, goal, truth, relays, paths: rungs.map(r => count(r.l)) };
}
const count = l => l.reduce((n, z) => n * (z.t === 'par' ? z.br.reduce((s, b) => s + count(b), 0) : 1), 1);

/** Chữ ký của mạch: mỗi điểm nối là tập các đầu phần tử gặp nhau ở đó. Hai mạch giống nhau khi và chỉ khi chữ ký giống nhau. */
export function signature(list) {
  const N = new Map(), add = (n, s) => N.set(n, [...(N.get(n) || []), s]); for (const z of list) { add(z.a, z.k); add(z.b, z.k); }
  return [...N.values()].map(l => l.sort().join(' + ')).sort();
}
/** Mạch trích được, ghi theo cùng kiểu với mạch đúng. Chỗ nối suy luận (màu vàng) coi như dây liền. */
export function drawn(G) {
  const up = new Map(), top = p => { while (up.has(p)) p = up.get(p); return p; }; for (const q of G.parts) if (q.style === 'jump') { const a = top(q.a), b = top(q.b); if (a !== b) up.set(a, b); }
  return G.parts.filter(q => q.style !== 'jump').map(q => ({ k: [q.tag, q.pins.filter(Boolean).filter((s, i, l) => q.style !== 'term').sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join('-')].filter(Boolean).join(' '), t: q.style, a: top(q.a).id, b: top(q.b).id }));
}
