// Danh tính từng trang trong bộ bản vẽ chia nhóm (=E01, =E02...). Mỗi nhóm đánh số tờ lại từ đầu, nên "tờ 25" chỉ rõ khi biết cả nhóm.
// Nhóm và số tờ lấy ở khung tên. Khung tên không đọc được thì suy từ các đầu dây cùng tên tín hiệu ở hai tờ:
// chữ ở tờ này nói tờ kia là =E02/25, chữ ở tờ kia nói tờ này là =E01/12.
import { DSU } from './geom.js';
import { norm, sourceOf } from './labels.js';
import { clean, places, pageLabel } from './refs.js';

export const groupOf = set => [...set].find(z => z[0] === '=') || '';
/** Tên tín hiệu đủ riêng để chỉ một mạch: K1.TRIP_2, K7.1, Q1.L+. Số trần, điện áp nguồn, từ thường gặp (TRIP, FOR) thì không. */
export const signalKey = s => { const k = norm(s || ''); return k.length >= 3 && /[A-Z]/.test(k) && /[\d._+-]/.test(k) && !(sourceOf(s)?.strong) ? k : ''; };
const inTitle = (an, t) => { const y = t.cy / an.h, x = t.cx / an.w; return (y > 0.72 || x > 0.74 || y < 0.1) && t.use !== 'grid' && t.s.length <= 60; };

/**
 * Tên nhóm ở khung tên từng trang. locs[trang] đã có các chữ ghi rõ "=E02"; hàm này bổ sung khi khung tên ghi "=E02/25", hoặc chỉ ghi E02
 * không có dấu =. want: các tên nhóm được nhắc tới ở đầu dây (tên -> true nếu ghi rõ dấu =).
 */
export function titleGroups(ans, locs, want, atEnd) {
  const list = [], n = ans.filter(Boolean).length;
  ans.forEach((an, p) => {
    if (!an) return;
    for (const t of an.texts) {
      if (!inTitle(an, t) || atEnd[p].has(t.i)) continue;
      const c = clean(t.s), l = pageLabel(c), put = (z, kind) => list.push({ p, z, kind, x0: t.box[0] / an.w, x: t.cx / an.w, x1: t.box[2] / an.w, y: t.cy / an.h });
      if (l) { put(l.loc, 4); continue; }
      const m = /^=? ?([A-Z0-9][A-Z0-9_.-]*)$/.exec(c); if (m && want.has(m[1])) { put('=' + m[1], c[0] === '=' ? 3 : 2); continue; }
      const w = [...new Set(c.split(/[^A-Z0-9_.-]+/).filter(z => want.has(z)))]; if (w.length === 1) put('=' + w[0], 1);
    }
  });
  if (!list.length) return;
  list.sort((a, b) => a.y - b.y || a.x - b.x); const ds = new DSU(list.length), by = new Map();
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && list[j].y - list[i].y <= 0.012; j++) if (list[i].kind === list[j].kind && Math.min(Math.abs(list[i].x0 - list[j].x0), Math.abs(list[i].x - list[j].x), Math.abs(list[i].x1 - list[j].x1)) <= 0.02) ds.union(i, j);
  list.forEach((q, i) => { const r = ds.find(i); if (!by.has(r)) by.set(r, []); by.get(r).push(q); });
  const slots = [...by.values()].map(l => { const P = new Set(l.map(q => q.p)).size, Z = new Set(l.map(q => q.z)), sure = l.some(q => q.kind > 2 || want.get(q.z.slice(1))); return { l, ok: sure || Z.size > 1 && P >= 0.5 * n, s: l[0].kind + 2 * P / n + (Z.size > 1 ? 2 : 0) }; }).filter(q => q.ok).sort((a, b) => b.s - a.s);
  for (const { l } of slots) for (const q of l) if (!groupOf(locs[q.p])) for (const z of places(q.z)) locs[q.p].add(z);
}

/** Danh tính từng trang suy từ tên tín hiệu trùng nhau. Trả về { no, loc, n }: số tờ, nhóm (hoặc null) và số phiếu của mỗi trang. */
export function nameVotes(E, N) {
  const by = new Map(); let id = { no: new Array(N).fill(null), loc: new Array(N).fill(null), n: new Array(N).fill(0) };
  for (const e of E) { const o = e.opt.find(o => o.sure >= 1 && signalKey(o.name)); if (!o) continue; const k = signalKey(o.name); if (!by.has(k)) by.set(k, []); by.get(k).push({ p: e.p, o }); }
  const names = [...by.values()].filter(l => { const n = new Set(l.map(z => z.p)).size; return n > 1 && n < 9; });
  for (let round = 0; round < 3; round++) {
    const no = Array.from({ length: N }, () => new Map()), loc = Array.from({ length: N }, () => new Map()), add = (m, k, w) => m.set(k, (m.get(k) || 0) + w);
    for (const l of names) {
      const P = [...new Set(l.map(z => z.p))];
      for (const { p, o } of l) {
        const g = o.loc || (round ? id.loc[p] : null), rest = P.filter(q => q !== p), hit = rest.filter(q => id.no[q] === o.page && (!g || !id.loc[q] || id.loc[q] === g)), at = hit.length ? hit : rest.filter(q => !round || id.no[q] === null || rest.length === 1), w = (hit.length ? 1 : 0.8) / Math.max(1, at.length);
        for (const q of at) { add(no[q], o.page, w); if (g) add(loc[q], g, w); }
      }
    }
    const top = m => { const l = [...m].sort((a, b) => b[1] - a[1]), sum = l.reduce((s, z) => s + z[1], 0); return l.length && l[0][1] >= 0.55 * sum && l[0][1] >= 0.5 ? l[0] : [null, 0]; };
    id = { no: no.map(m => top(m)[0]), loc: loc.map(m => top(m)[0]), n: no.map(m => top(m)[1]) };
  }
  // hai trang không thể cùng một danh tính: giữ trang nhiều phiếu hơn
  const seen = new Map(); id.no.forEach((v, p) => { if (v === null) return; const k = (id.loc[p] || '') + '/' + v, q = seen.get(k); if (q === undefined) seen.set(k, p); else { const lose = id.n[q] >= id.n[p] ? p : q; if (id.n[q] === id.n[p]) id.no[q] = null; else seen.set(k, lose === p ? q : p); id.no[lose] = null; } });
  return id;
}

/** Tỷ lệ trang mà hai nguồn cùng nói và nói giống nhau. */
export const agree = (a, b) => { let n = 0, k = 0; a.forEach((v, p) => { if (v != null && v !== '' && b[p] != null && b[p] !== '') { n++; if (v === b[p]) k++; } }); return n ? k / n : 1; };
