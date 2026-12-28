// Vẽ sơ đồ trích trên một tờ: mỗi nhánh một cột dọc, cực dương ở trên, cực âm ở dưới, dây chung là thanh ngang.
// Cạnh mỗi thiết bị ghi tên, loại, vị trí trên bản vẽ gốc. Bên phải có bảng thiết bị để đối chiếu tại tủ.
import { Ink, textWidth, wrap, clip } from './ink.js';
import { sheetName, missText } from './trace.js';
import { key, sourceOf } from './labels.js';
import { describe } from './model.js';

/** Chiều cao ô và nửa chiều cao ký hiệu, theo kiểu ký hiệu. */
const CELL = { term: 8.8, contact: 15, mcb: 15, limit: 15, button: 15, switch: 15, fuse: 15, link: 14, coil: 17, lamp: 17, motor: 18, device: 21, trafo: 21, symbol: 16, jump: 15 };
const HALF = { term: 0.9, contact: 5, mcb: 5, limit: 5, button: 5, switch: 5, fuse: 4, link: 3.4, coil: 3, lamp: 4, motor: 5, device: 6, trafo: 5.4, symbol: 3, jump: 5 };
const cell = q => Math.max(CELL[q.style] + (q.zone && HALF[q.style] >= 4 ? 2.6 : 0), q.tall + 1.8); // có khung nét đứt bao quanh thì chừa thêm chỗ, nhiều dòng chữ thì ô cao thêm
const tallOf = l => l.reduce((h, t) => h + t.h, 0) + 1.3 * (l.length - 1);
/** Ký hiệu có số chân ghi bên ngoài, phía trên và phía dưới: số dây phải tránh chỗ này. */
const OUT = new Set(['coil', 'device', 'symbol', 'trafo', 'lamp', 'motor']), pinRoom = (q, j) => (OUT.has(q.style) && pinsOf(q)[j] ? 2.7 : 0);
const LEAD = 2.6, GAP = 5; // dây chừa ở hai đầu cột, khoảng hở giữa hai cột
/** Khoảng từ dây tới khối chữ bên trái: chữ đứng sát ký hiệu của nó để không lẫn với số dây. */
const SIDE = { term: 2.4, contact: 4.4, mcb: 4.4, limit: 4.8, button: 5.6, switch: 5.6, fuse: 3.2, link: 2.6, coil: 6.4, lamp: 5.4, motor: 6.4, device: 6.4, trafo: 4.8, symbol: 5.4, jump: 2.6 };
const sideOf = q => Math.max(SIDE[q.style] + (q.zone && q.style !== 'term' && q.style !== 'coil' && SIDE[q.style] < 5.4 ? 1 : 0), q.contact === 'NC' ? 2.3 + Math.max(...pinsOf(q).map(s => textWidth(s, 1.8))) : 0); // tiếp điểm thường đóng ghi số chân ở bên trái
const NAVY = 'mute';

/** "tờ 1, ô B5"; bản vẽ chia nhóm thì ghi như địa chỉ trên bản vẽ: "=E02/25.6". */
export function placeName(M, z) {
  const s = sheetName(M, z.p) || `trang ${z.p + 1}`; if (!z.at) return s;
  return /^\d+$/.test(z.at) && s.startsWith('=') ? `${s}.${z.at}` : `${s}, ô ${z.at}`;
}
/** Tiêu đề, dòng mô tả và danh sách tờ gốc để ghi vào khung tên khi người dùng chưa sửa. */
export function headOf(M, G) {
  const c = G.circuits[0], q = G.parts.find(q => q.goal === 'main'), uniq = l => [...new Set(l.filter(Boolean))], ends = l => uniq(l.map(r => (r.source.kind === 'ref' ? 'chỗ ghi ' : '') + (r.source.s || 'nguồn chưa rõ tên'))).slice(0, 3).join(', ');
  const tag = c.R.el ? c.R.el.full || c.R.el.tag || '' : c.hit.label || '', what = c.R.el ? q?.name || describe(c.R.el) : 'dây', name = `${what} ${tag || 'không ghi tên'}`, from = ends(c.R.feed), to = ends(c.R.back);
  const ps = uniq([...G.parts, ...G.marks].flatMap(q => q.places.map(z => z.p + 1)).concat(G.points.flatMap(p => p.src.map(s => s.p + 1)))).sort((a, b) => a - b).map(p => sheetName(M, p - 1) || `trang ${p}`);
  return {
    title: `SƠ ĐỒ TRÍCH ${{ trip: 'MẠCH CẮT', close: 'MẠCH ĐÓNG' }[G.role] || 'MẠCH'} ${c.R.el ? tag : name}`.trim().toUpperCase(),
    sub: `${from ? `Từ ${from} đến ${name}` : `Đến ${name}, chưa lần ra nguồn`}${to ? `, về ${to}` : ''}`,
    sheets: ps.map((s, i) => (/^tờ \d+$/.test(s) ? s.slice(3) : i && s.includes('/') && ps[i - 1].split('/')[0] === s.split('/')[0] ? s.split('/')[1] : s)).join(', '),
  };
}
const placesOf = (M, q) => q.places.slice(0, 2).map(z => placeName(M, z)).join('; ') + (q.places.length > 2 ? '...' : '');
/** Tên đầy đủ của một phần tử: kèm tên thiết bị chứa nó, ví dụ "F21 BO1". */
export const nameOf = q => (q.zone && !q.tag.startsWith(q.zone) ? q.zone + ' ' : '') + q.tag;
/** Thiết bị hai chân mà bản vẽ gốc chỉ cho thấy một số chân: chỗ thiếu ghi dấu hỏi, vì để trống thì người đọc tưởng là đủ. */
const TWO = new Set(['contact', 'mcb', 'limit', 'button', 'switch', 'fuse', 'coil']), half = q => TWO.has(q.style) && !q.pins[0] !== !q.pins[1];
const pinsOf = q => { const [a, b] = q.flip ? [q.pins[1], q.pins[0]] : q.pins, t = q.tag; return [a, b].map(p => (!p ? (half(q) ? '?' : '') : t.endsWith(':' + p) ? '' : p)); };

// ---------------------------------------------------------------- xếp cột

/** Đồ thị đã gộp thành các chuỗi phần tử nối giữa các thanh ngang, mỗi chuỗi nằm gọn trong một cột. */
function arrange(G) {
  const I = new Map(), O = new Map(), E = [...G.parts].sort((a, b) => a.order - b.order), link = () => { for (const p of G.points) { I.set(p, []); O.set(p, []); } for (const q of E) { O.get(q.a).push(q); I.get(q.b).push(q); } };
  link();
  // bản vẽ có tiếp điểm bắc cầu thì dòng có thể đi hai chiều: đảo chiều phần tử tạo thành vòng để xếp được từ trên xuống
  const st = new Map(), dfs = p => { st.set(p, 1); for (const q of O.get(p)) { if (st.get(q.b) === 1) { [q.a, q.b] = [q.b, q.a]; q.flip = !q.flip; } else if (!st.has(q.b)) dfs(q.b); } st.set(p, 2); };
  const starts = () => G.points.filter(p => O.get(p).length && !I.get(p).length).sort((a, b) => O.get(a)[0].order - O.get(b)[0].order);
  for (const p of starts()) if (!st.has(p)) dfs(p); for (const q of E) if (!st.has(q.a)) dfs(q.a); link();
  const inline = p => I.get(p).length === 1 && O.get(p).length === 1 && !p.src.length && !p.marks.length && !p.goal;
  const bars = G.points.filter(p => !inline(p) && (I.get(p).length || O.get(p).length)), chains = [];
  for (const p of bars) { p.in = []; p.out = []; }
  for (const p of bars) for (const q of O.get(p)) { const l = [q]; while (inline(l.at(-1).b)) l.push(O.get(l.at(-1).b)[0]); const c = { from: p, to: l.at(-1).b, list: l, order: Math.min(...l.map(z => z.order)) }; chains.push(c); p.out.push(c); c.to.in.push(c); }
  for (const c of chains) { const i = c.list.findIndex(q => q.load || q.side === 'back'); c.cut = i < 0 ? c.list.length : i; c.len = 2 * LEAD + c.list.reduce((s, q) => s + cell(q), 0); } // từ cuộn dây trở xuống dồn về phía dưới để các cuộn thẳng hàng
  for (const p of bars) p.out.sort((a, b) => a.order - b.order);
  // độ cao từng thanh: đường dài nhất tính từ nguồn
  const extra = new Map(), rows = () => { const y = new Map(bars.map(p => [p, 0])), left = new Map(bars.map(p => [p, p.in.length])), Q = bars.filter(p => !p.in.length); for (let i = 0; i < Q.length; i++) { const p = Q[i]; y.set(p, y.get(p) + (extra.get(p) || 0)); for (const c of p.out) { y.set(c.to, Math.max(y.get(c.to), y.get(p) + c.len)); left.set(c.to, left.get(c.to) - 1); if (!left.get(c.to)) Q.push(c.to); } } for (const p of bars) p.y = y.get(p); for (const c of chains) spread(c); };
  rows();
  // cột: đi theo nhánh thứ nhất từ trên xuống, nhánh khác tách ra cột mới
  const strands = [], seen = new Set(), go = (p, s) => { seen.add(p); p.out.forEach((c, i) => { let t = s; if (i || !t) strands.push((t = { id: strands.length, chains: [] })); t.chains.push(c); if (!seen.has(c.to)) go(c.to, t); }); };
  for (const p of bars.filter(p => !p.in.length).sort((a, b) => (a.out[0]?.order ?? 1e9) - (b.out[0]?.order ?? 1e9))) if (!seen.has(p)) go(p, null);
  for (const c of chains) if (!strands.some(s => s.chains.includes(c))) strands.push({ id: strands.length, chains: [c] });
  let cols = strands.map(s => [s]);
  // đầu nguồn và cuối mạch còn có nhãn lớn nhô ra ngoài cột, phải tính cả chỗ của nhãn
  const tip = p => p.src.length || p.lost ? 13 : 0, head = c => c.from.y - (c.from.in.length ? 0 : tip(c.from)), foot = c => c.to.y + (c.to.out.length ? 0 : tip(c.to));
  const meet = (s, t) => s.chains.some(a => t.chains.some(b => a.from.y < b.to.y + 12 && b.from.y < a.to.y + 12 || head(a) < foot(b) && head(b) < foot(a)));
  const price = l => {
    l.forEach((k, i) => k.forEach(s => (s.col = i))); for (const s of strands) for (const c of s.chains) c.col = s.col;
    let v = 8 * l.length + (l[0].includes(strands[0]) ? 0 : 60);
    for (const p of bars) { const x = [...p.in, ...p.out].map(c => c.col), a = Math.min(...x), b = Math.max(...x); v += b - a; for (const c of chains) if (c.col > a && c.col < b && head(c) < p.y - 0.1 && foot(c) > p.y + 0.1) v += 1000; }
    l.flat().forEach((s, i, z) => { for (let j = 0; j < i; j++) if (z[j].id > s.id) v += 0.05; }); return v;
  };
  let best = price(cols);
  for (let turn = 0; turn < 30 && strands.length < 60; turn++) { // dời từng nhánh sang chỗ khác khi bớt được dây cắt nhau hoặc bớt cột
    let top = null;
    for (const s of strands) {
      const rest = cols.map(k => k.filter(t => t !== s)).filter(k => k.length);
      for (let i = 0; i <= rest.length; i++) {
        const tries = [[...rest.slice(0, i), [s], ...rest.slice(i)]]; if (i < rest.length && !rest[i].some(t => meet(s, t))) tries.push(rest.map((k, j) => (j === i ? [...k, s] : k)));
        for (const l of tries) { const v = price(l); if (v < best - 1e-6 && (!top || v < top.v - 1e-9)) top = { v, l }; }
      }
    }
    if (!top) break; cols = top.l; best = top.v;
  }
  price(cols);
  // hai thanh ngang khác điện thế không được nằm trùng nhau, thanh ngang không được cắt qua thân ký hiệu
  const span = p => { const x = [...p.in, ...p.out].map(c => c.col); return [Math.min(...x), Math.max(...x)]; };
  for (let k = 0; k < 80; k++) {
    let hit = null; const B = bars.filter(p => { const [a, b] = span(p); return b > a; });
    for (const p of B) { const [a, b] = span(p); for (const o of B) if (o !== p && Math.abs(o.y - p.y) < 5) { const [c, d] = span(o); if (c <= b && a <= d && bars.indexOf(p) > bars.indexOf(o)) hit = p; } for (const c of chains) if (c.col > a && c.col < b && c.list.some((q, i) => Math.abs(c.ys[i] - p.y) < HALF[q.style] + 2)) hit = p; }
    if (!hit) break; extra.set(hit, (extra.get(hit) || 0) + 3); rows();
  }
  return { bars, chains, cols: cols.length };
}
/** Đặt các phần tử của một chuỗi: phần trên tính từ đầu cột, phần từ cuộn dây trở xuống dồn về cuối cột. */
function spread(c) {
  c.ys = []; let y = c.from.y + LEAD; c.list.forEach((q, i) => { if (i < c.cut) { c.ys[i] = y + cell(q) / 2; y += cell(q); } });
  y = c.to.y - LEAD; for (let i = c.list.length - 1; i >= c.cut; i--) { const h = cell(c.list[i]); c.ys[i] = y - h / 2; y -= h; }
}

// ---------------------------------------------------------------- ký hiệu

/** Vẽ ký hiệu theo IEC 60617, tâm (x, y), dây đi dọc. Trả về nửa bề rộng hai bên. */
function symbol(I, q, x, y) {
  const c = q.guess || q.soft && q.style !== 'jump' ? 'warn' : undefined, k = { c }, nc = q.contact === 'NC';
  const blade = () => { // tiếp điểm: chân dưới là trục quay, lưỡi dao nghiêng trái khi thường mở, chạm má phải khi thường đóng
    I.line(x, y - 5, x, y - 3, k); I.line(x, y + 5, x, y + 3, k);
    if (nc) { I.line(x, y - 3, x + 2.4, y - 3, k); I.line(x, y + 3, x + 2, y - 3.6, k); } else I.line(x, y + 3, x - 2.5, y - 2.7, k);
  }, mid = nc ? x + 0.95 : x - 1.2, my = nc ? y - 0.1 : y + 0.27;
  switch (q.style) {
    case 'term': I.circle(x, y, 0.9, k); break;
    case 'contact': blade(); break;
    case 'mcb': blade(); I.line(x - 0.9, y - 3.9, x + 0.9, y - 2.1, k); I.line(x - 0.9, y - 2.1, x + 0.9, y - 3.9, k); break;
    case 'limit': { blade(); const s = nc ? 1 : -1, d = nc ? 2 / 6.6 : 2.5 / 5.7, p = t => [x + s * t * d, y + 3 - t]; const [a, b] = [p(1.6), p(3.8)]; I.poly([a, [(a[0] + b[0]) / 2 - 2.1, (a[1] + b[1]) / 2 - 0.9], b], { ...k, open: true }); break; }
    case 'button': blade(); I.line(mid, my, x - 4.4, my, { ...k, dash: true }); I.poly([[x - 3.5, my - 1.4], [x - 4.4, my - 1.4], [x - 4.4, my + 1.4], [x - 3.5, my + 1.4]], { ...k, open: true }); break;
    case 'switch': blade(); I.line(mid, my, x - 4, my, { ...k, dash: true }); I.poly([[x - 4.8, my - 1.4], [x - 4, my - 1.4], [x - 4, my + 1.4], [x - 3.2, my + 1.4]], { ...k, open: true }); break;
    case 'fuse': I.rect(x - 1.5, y - 4, x + 1.5, y + 4, k); if (!q.plain) I.line(x, y - 4, x, y + 4, k); break;
    case 'link': I.circle(x, y - 2.5, 0.9, k); I.circle(x, y + 2.5, 0.9, k); I.line(x, y - 1.6, x, y + 1.6, { ...k, lw: 0.7 }); break;
    case 'coil': I.rect(x - 5, y - 3, x + 5, y + 3, { ...k, lw: q.goal === 'main' ? 0.7 : 0.35 }); break;
    case 'lamp': { const d = 4 * Math.SQRT1_2; I.circle(x, y, 4, k); I.line(x - d, y - d, x + d, y + d, k); I.line(x - d, y + d, x + d, y - d, k); break; }
    case 'motor': I.circle(x, y, 5, k); I.text('M', x, y + 1.3, { h: 2.6, a: 'm', b: true }); break;
    case 'jump': I.line(x, y - 5, x, y + 5, { lw: 0.5, c: 'warn', dash: true }); break;
    case 'trafo': I.circle(x, y - 2.2, 3.2, k); I.circle(x, y + 2.2, 3.2, k); break;
    case 'device': I.rect(x - 5, y - 6, x + 5, y + 6, { ...k, lw: 0.35 }); I.line(x, y - 6, x, y + 6, { c: 'warn', dash: true }); break;
    default: I.rect(x - 4, y - 3, x + 4, y + 3, k);
  }
  if (q.zone && q.style !== 'term' && q.style !== 'coil') I.rect(x - 4.2, y - 6.4, x + 6.6, y + 6.4, { lw: 0.2, dash: true });
}
/** Các dòng chữ bên trái ký hiệu: tên, loại, vị trí trên bản vẽ gốc. */
function lines(M, q, far) {
  const big = q.goal === 'main', t = nameOf(q), L = [];
  if (t) L.push({ s: t, h: big ? 3.2 : 2.5, b: true });
  if (q.style === 'jump') { for (const s of wrap('Suy luận ' + q.name, 1.9, 34)) L.push({ s, h: 1.9, c: 'warnt' }); }
  else if (q.style !== 'term') L.push({ s: t ? q.name : `${q.name} không ghi tên`, h: 1.9 });
  if (far) L.push({ s: far, h: 1.9 });
  if (q.guess) for (const s of wrap('bên trong không vẽ mạch, cần kiểm tra', 1.9, 34)) L.push({ s, h: 1.9, c: 'warnt' }); else if (q.soft && q.style !== 'jump') for (const s of wrap(q.doubt || 'cần kiểm tra', 1.9, 34)) L.push({ s, h: 1.9, c: 'warnt' });
  if (q.places.length) L.push({ s: placesOf(M, q), h: 1.9, c: NAVY }); return L;
}
/** Tham chiếu chéo: tiếp điểm rơ le ghi cuộn nằm ở đâu, cuộn rơ le ghi các tiếp điểm của nó ở cột nào. */
function crossRef(M, q, all) {
  const cols = l => 'cột ' + [...new Set(l.map(z => z.col + 1))].sort((a, b) => a - b).join(', ');
  if (q.coil) { const c = all.find(z => z.goal && z.els.includes(q.coil.el)); return c ? 'cuộn ở ' + cols([c]) : 'cuộn ở ' + placeName(M, q.coil); }
  const l = q.goal ? all.filter(z => z.coil && q.els.includes(z.coil.el)) : []; return l.length ? 'tiếp điểm ở ' + cols(l) : '';
}
const colorOf = p => p.pole;
const wiresOf = (p, skip) => p.wires.filter(s => !skip.has(key(s)) || !sourceOf(s)).slice(0, 2).join(', ');

/** Vẽ phần mạch, gốc tọa độ ở góc trên bên trái. Trả về bút vẽ, bề rộng, bề cao, vùng chạm và danh sách phần tử theo cột. */
function circuit(M, G, wide = 0) {
  for (const q of G.parts) q.tall = tallOf(lines(M, q, q.coil || q.goal ? 'x' : ''));
  const A = arrange(G), I = new Ink(), hot = [], n = A.cols, all = A.chains.flatMap(c => c.list.map(q => ((q.col = c.col), q))), L = new Array(n).fill(16), R = new Array(n).fill(6), skip = new Set(G.points.flatMap(p => p.src.map(s => key(s.s || ''))));
  for (const c of A.chains) c.list.forEach((q, i) => {
    q.txt = lines(M, q, crossRef(M, q, all)); L[c.col] = Math.max(L[c.col], sideOf(q) + Math.max(0, ...q.txt.map(t => textWidth(t.s, t.h, t.b)))); R[c.col] = Math.max(R[c.col], 2 + Math.max(...pinsOf(q).map(p => textWidth(p, 1.8))), q.style === 'coil' ? 6.5 : 0, q.zone ? 8 : 0);
    if (i) R[c.col] = Math.max(R[c.col], 1.6 + textWidth(wiresOf(q.a, skip), 2, true));
  });
  for (const p of A.bars) { // đầu nguồn và cuối mạch: nhãn lớn, tính trước bề rộng để không đè lên cột bên cạnh
    const up = !p.in.length, down = !p.out.length, side = !up && !down; if (!p.src.length && (side || p.lost !== (up ? 'feed' : 'back'))) continue;
    const src = p.src.find(s => s.side === (down ? 'back' : 'feed')) || p.src[0], ref = src?.kind === 'ref' && M.refs[src.ref], col = side ? Math.min(...[...p.in, ...p.out].map(c => c.col)) : (down ? p.in : p.out)[0].col;
    p.tip = { down, side, src, ref, col, text: src ? wrap(src.s || (down ? 'cực âm' : 'nguồn'), 3, 40, true) : ['chưa lần ra ' + (p.lost === 'feed' ? 'nguồn' : 'đường về')], say: ref ? wrap(missText(M, ref), 1.9, 40) : src?.kind === 'el' ? ['lấy điện từ thiết bị này'] : [], at: src && src.p !== undefined ? placeName(M, src) : '' };
    const t = p.tip, h = src ? 3 : 2.1; if (side) { L[col] = Math.max(L[col], 8 + Math.max(...t.text.map(v => textWidth(v, h, true)), textWidth([...t.say, t.at].filter(Boolean).join(', '), 1.9))); continue; } // nguồn nằm giữa mạch: nhãn ghi bên trái
    L[col] = Math.max(L[col], 5 + textWidth(t.at, 1.9)); R[col] = Math.max(R[col], ...t.text.map(v => textWidth(v, h, true) - 2), ...t.say.map(v => 6 + textWidth(v, 1.9)));
  }
  const xs = []; let w = 0; for (let i = 0; i < n; i++) { xs.push(w + L[i]); w += L[i] + R[i] + (i < n - 1 ? GAP + wide : 0); }
  const top = 21, X = c => xs[c.col], Y = v => v + top, later = []; let low = 0;
  for (const p of A.bars) {
    const l = [...p.in, ...p.out], x = l.map(X), a = Math.min(...x), b = Math.max(...x), y = Y(p.y), c = colorOf(p); low = Math.max(low, y);
    if (b > a) { I.line(a, y, b, y, { lw: 0.5, c }); const s = wiresOf(p, skip); if (s) I.text(s, a + 2, y - 1.2, { h: 2.1, b: true, c }); }
    for (const v of new Set(x)) if (l.filter(z => X(z) === v).length + (v > a) + (v < b) >= 3) I.circle(v, y, 0.8, { fill: true, c });
    if (b > a) for (const q of p.marks) later.push({ q, a, b, y });
    if (p.goal) { I.circle(a, y, 1.6, { lw: 0.6 }); I.text('vị trí cần xem', a + 3, y + 3.4, { h: 1.9, b: true }); }
    if (!p.tip) continue;
    if (p.tip.side) {
      const { src, ref, text, say, at } = p.tip, x0 = a - 6, k = ref ? 'warn' : c; I.line(a, y, x0, y, { lw: 0.5, c }); I.line(x0, y - 3, x0, y + 3, { lw: 0.9, c: k }); let v = y - (4.2 * text.length + 1.9) / 2;
      for (const s of text) { v += 3; I.text(s, x0 - 1.4, v, { h: 3, b: true, a: 'r', c: ref ? 'warnt' : c }); v += 1.2; } v += 1.9; I.text([...say, at].filter(Boolean).join(', '), x0 - 1.4, v, { h: 1.9, a: 'r', c: ref ? 'warnt' : NAVY });
      if (src.p !== undefined) hot.push({ box: [x0 - 18, y - 4, a - 1, Math.max(v, y + 4)], at: src, s: text.join(' ') }); continue;
    }
    const { down, src, ref, text, say, at } = p.tip, d = down ? 1 : -1, x0 = xs[p.tip.col], y1 = y + d * 5, odd = !src || ref, h = src ? 3 : 2.1;
    I.line(x0, y, x0, y1, { lw: 0.5, c }); I.line(x0 - 3, y1, x0 + 3, y1, { lw: 0.9, c: odd ? 'warn' : c });
    text.forEach((v, i) => I.text(v, x0 - 3, down ? y1 + 1.6 + (h + 1.2) * (i + 1) - 1.2 : y1 - 1.8 - (h + 1.2) * (text.length - 1 - i), { h, b: true, c: odd ? 'warnt' : c }));
    say.forEach((v, i) => I.text(v, x0 + 5, y1 + (down ? 0.6 - 3 * (say.length - 1 - i) : 1.2 + 3 * i), { h: 1.9, c: 'warnt' })); if (at) I.text(at, x0 - 4.4, y1 + (down ? 0.4 : 1.6), { h: 1.9, a: 'r', c: NAVY });
    const H = 3 + (h + 1.2) * text.length; low = Math.max(low, y1 + (down ? H : 0)); if (src && src.p !== undefined) hot.push({ box: [x0 - 18, down ? y1 - 3 : y1 - H, x0 + 14, down ? y1 + H : y1 + 3], at: src, s: text.join(' ') });
  }
  for (const c of A.chains) {
    const x = X(c); let y = Y(c.from.y);
    c.list.forEach((q, i) => {
      const v = Y(c.ys[i]), r = HALF[q.style], p = q.a, col = colorOf(p); I.line(x, y, x, v - r, { lw: 0.5, c: col });
      const s = i && wiresOf(p, skip); if (s) I.text(s, x + 1.6, (y + pinRoom(c.list[i - 1], 1) + v - r - pinRoom(q, 0)) / 2 + 1, { h: 2, b: true, c: col });
      if (!i && p.in.length + p.out.length < 3 && !p.src.length) { const z = wiresOf(p, skip); if (z) I.text(z, x + 1.6, y + 3, { h: 2, b: true, c: col }); }
      symbol(I, q, x, v); q.x = x; q.y = v; y = v + r;
      const P = pinsOf(q), side = q.contact === 'NC' ? -1 : 1, al = side < 0 ? 'r' : 'l', o = q.style === 'lamp' || q.style === 'motor' ? [v - r - 0.3, v + r + 2] : OUT.has(q.style) ? [v - r - 0.7, v + r + 2.4] : [v - r + 1.7, v + r + 0.2];
      P.forEach((t, j) => t && I.text(t, x + side * (q.style === 'mcb' && !j ? 1.9 : q.style === 'fuse' ? 2.1 : 1.3), o[j], { h: 1.8, a: al, c: t === '?' ? 'warnt' : undefined }));
      const off = sideOf(q), T = q.txt, H = tallOf(T); let yy = v - H / 2; for (const t of T) { yy += t.h; I.text(t.s, x - off, yy, { h: t.h, b: t.b, a: 'r', c: t.c }); yy += 1.3; }
      hot.push({ box: [x - Math.max(off + 2, ...T.map(t => off + textWidth(t.s, t.h, t.b))), v - Math.max(r, H / 2) - 0.6, x + 7, v + Math.max(r, H / 2) + 0.6], mid: [x, v], q });
    });
    I.line(x, y, x, Y(c.to.y), { lw: 0.5, c: colorOf(c.to) });
  }
  // cực nằm trên thanh ngang, mạch chỉ đi ngang qua: đặt vào khoảng trống giữa các cột, không còn chỗ thì ghi ở phần ghi chú
  const lost = []; for (const { q, a, b, y } of later) {
    const s = nameOf(q) || q.name, w = Math.max(2, textWidth(s, 1.9) / 2) + 0.8, box = v => [v - w, y - 2, v + w, y + 5.4], free = z => !xs.some(x => x > z[0] - 1.5 && x < z[2] + 1.5) && !I.texts.some(t => t.x < z[2] && t.x + t.w > z[0] && t.y - t.h < z[3] && t.y + 0.4 > z[1]) && !hot.some(h => h.dot && h.box[0] < z[2] && h.box[2] > z[0] && h.box[1] < z[3] && h.box[3] > z[1]);
    let v = a + 8 + w; while (v < b - w - 3 && !free(box(v))) v += 1; if (v >= b - w - 3) { lost.push(s); continue; }
    I.circle(v, y, 0.9); I.text(s, v, y + 4.4, { h: 1.9, a: 'm' }); hot.push({ box: box(v), mid: [v, y], q, dot: true });
  }
  if (n > 1) xs.forEach((x, i) => { I.circle(x, 3.2, 3, { lw: 0.25, c: NAVY }); I.text(String(i + 1), x, 4.3, { h: 2.3, a: 'm', b: true, c: NAVY }); });
  const list = Array.from({ length: n }, (_, i) => A.chains.filter(c => c.col === i).sort((a, b) => a.from.y - b.from.y).flatMap(c => c.list));
  return { I, w, h: low + 2, hot, list, n, lost };
}

// ---------------------------------------------------------------- bảng, ghi chú, khung tên

const ROW = 5.3, H1 = 1.9;
/** Số dây ở hai đầu phần tử, để so với đầu cốt tại hàng kẹp. */
const wiresAt = q => [...new Set([q.a, q.b].map(p => p.wires[0] || p.src[0]?.s || '').filter(Boolean))].join(', ');
/** Bảng thiết bị theo từng cột, ô cuối để trống cho người đối chiếu tại tủ đánh dấu. */
function table(M, C) {
  const rows = C.list.flatMap((l, i) => l.map(q => { const c = q.need, P = pinsOf(q).filter(Boolean); return { q, t: [C.n > 1 ? String(i + 1) : '', nameOf(q) || (q.style === 'jump' ? 'dây nối' : 'không ghi tên'), q.style === 'jump' ? 'suy luận' : q.name, [...new Set(P)].join('-'), wiresAt(q), q.style === 'jump' || q.guess || q.soft ? 'cần kiểm tra' : [c?.state, c?.need].filter(Boolean).join(', '), placesOf(M, q), ''] }; }));
  const head = ['Cột', 'Ký hiệu', 'Thiết bị', 'Chân', 'Dây', 'Để mạch thông', 'Vị trí gốc', 'Đối chiếu'], lim = [9, 40, 40, 20, 34, 44, 44, 16];
  const w = head.map((s, i) => Math.min(lim[i], Math.max(textWidth(s, H1, true), ...rows.map(r => textWidth(r.t[i], H1, i === 1))) + 3)); w[0] = C.n > 1 ? 8 : 0; w[7] = 15;
  return { rows, head, w, W: w.reduce((a, b) => a + b, 0) };
}
function drawTable(I, T, rows, x, y, hot, k) {
  const X = T.w.reduce((a, v) => [...a, a.at(-1) + v * k], [x]), r = ROW * k, h = H1 * k, n = T.w.length, end = y + r * (rows.length + 1);
  T.head.forEach((s, i) => T.w[i] && I.text(s, X[i] + 1.5 * k, y + 3.6 * k, { h, b: true }));
  rows.forEach((q, j) => { const v = y + r * (j + 1); q.t.forEach((s, i) => T.w[i] && I.text(clip(s, h, (T.w[i] - 2.4) * k, i === 1), X[i] + 1.5 * k, v + 3.6 * k, { h, b: i === 1, c: i === 6 ? NAVY : (i === 5 && s === 'cần kiểm tra') || (i === 3 && s.includes('?')) ? 'warnt' : undefined })); hot.push({ box: [x, v, X[n], v + r], q: q.q }); });
  for (let j = 0; j <= rows.length + 1; j++) { const same = j > 1 && j <= rows.length && rows[j - 1].t[0] === rows[j - 2].t[0]; I.line(x, y + r * j, X[n], y + r * j, { lw: same ? 0.12 : 0.3, frame: true }); }
  X.forEach((v, i) => (i === 0 || i === n || T.w[i - 1]) && I.line(v, y, v, end, { lw: i === 0 || i === n ? 0.3 : 0.12, frame: true }));
}
/** Mạch này có thiết bị nằm trên tờ đọc từ hình (bản scan, ảnh chụp) hay không. */
export const fromScan = (M, G) => [...new Set([...G.parts, ...G.marks].flatMap(q => q.places.map(z => z.p)))].some(p => M.pages[p]?.texts.some(t => t.c != null));
export const SCANNED = 'Tờ gốc là bản scan hoặc ảnh chụp, máy đọc từ hình nên có thể sót thiết bị, sai tên hoặc sai số. Phải so từng thiết bị với bản gốc.';
/** Những điều người đọc phải biết trước khi dùng tờ này. */
function remarks(M, G, lost = []) {
  const N = ['Trích tự động, chưa đối chiếu thực tế. Trước khi thao tác phải đối chiếu tại tủ, đo kiểm tra không còn điện.'];
  if (fromScan(M, G)) N.push(SCANNED);
  const rail = G.more.filter(m => m.rail && m.wire).map(m => m.wire), few = G.more.filter(m => !m.rail && m.wire);
  for (const m of few) N.push(`Dây ${m.wire} còn đấu tới ${m.list.slice(0, 6).map(z => z.s).join(', ')}${m.list.length > 6 ? ` và ${m.list.length - 6} chỗ khác` : ''}, không vẽ ở đây.`);
  if (rail.length) N.push(`Dây ${rail.join(', ')} còn cấp cho các mạch khác, không vẽ ở đây.`);
  if (lost.length) N.push(`Cực ${lost.join(', ')} nằm trên các thanh dây chung.`);
  const by = f => { const m = new Map(); for (const q of G.parts) { const v = f(q); if (v) m.set(q.tag, v); } return [...m]; };
  for (const [tag, z] of by(q => q.far)) N.push(`${tag}: có cuộn cùng tên ở ${placeName(M, z)}, chưa chắc cùng một rơ le nên không vẽ.`);
  const alone = by(q => q.alone).map(([tag]) => tag); if (alone.length) N.push(`Không thấy cuộn của ${alone.join(', ')} trong bản vẽ đã mở.`);
  const miss = [...new Set(G.parts.filter(half).map(q => nameOf(q) || q.name))]; if (miss.length) N.push(`Dấu ? là số chân không thấy trên bản vẽ gốc hoặc máy chưa đọc được: ${miss.slice(0, 8).join(', ')}${miss.length > 8 ? ` và ${miss.length - 8} thiết bị khác` : ''}. Phải xem lại bản gốc.`);
  const soft = [...G.parts, ...G.marks].filter(q => q.soft || q.guess).length; if (soft) N.push(`${soft} chỗ màu vàng là suy luận, bản vẽ gốc không thể hiện rõ.`);
  N.push('Dây đỏ: phía nguồn cấp. Dây xanh: phía đường về. Tiếp điểm vẽ theo trạng thái trên bản vẽ gốc.'); return N;
}
const SIZES = [['A3', 420, 297], ['A2', 594, 420], ['A1', 841, 594], ['A0', 1189, 841]], M0 = 10, FOOT = 25;

/**
 * Dựng tờ sơ đồ trích. o: { title, sub, file, date, sheets }.
 * Trả về trang thô { w, h, paths, texts, size, hot } với hot là các vùng chạm: { box, q } hoặc { box, at }.
 */
export function sketch(M, G, o = {}) {
  let C = circuit(M, G); const T = table(M, C), N = remarks(M, G, C.lost), total = T.rows.length, side = 8;
  const say = (W, k = 1) => N.flatMap((s, i) => wrap(`${i + 1}. ${s}`, H1 * k, W, !i).map(t => ({ s: t, b: !i }))), noteH = (W, k = 1) => (6 + say(W, k).length * 3.4) * k;
  const wideOf = (n, k = 1) => (n * T.W + (n - 1) * 4) * k; let P = null;
  for (const [name, w, h] of SIZES) {
    const W = w - 2 * M0 - 8, H = h - 2 * M0 - FOOT - 8;
    for (let n = 1; n <= 3 && !P; n++) { const per = Math.ceil(total / n); if (C.w + side + wideOf(n) <= W && C.h <= H && ROW * (per + 1) + 4 + noteH(T.W) <= H) P = { name, w, h, W, H, n, per, right: true }; } // bảng ở bên phải mạch
    for (let n = 1; n <= 6 && !P; n++) { const per = Math.ceil(total / n); if (wideOf(n) + 4 + 90 <= W && C.w <= W && C.h + 6 + Math.max(ROW * (per + 1), noteH(90)) <= H) P = { name, w, h, W, H, n, per, right: false }; } // bảng ở dưới mạch
    if (P) break;
  }
  if (!P) { const n = Math.max(1, Math.ceil(C.w / (T.W + 4)) - 1), per = Math.ceil(total / n), W = Math.max(C.w, n * (T.W + 4) + 94), H = C.h + 6 + Math.max(ROW * (per + 1), noteH(90)); P = { name: '', w: W + 2 * M0 + 8, h: H + 2 * M0 + FOOT + 8, W, H, n, per, right: false }; } // mạch quá lớn: tờ vừa đủ chứa
  // còn chỗ thì phóng to mạch và bảng cho dễ đọc, sau đó giãn cột
  const tall = (k, W) => Math.max(ROW * (P.per + 1) * k, noteH(W, k)), room = k => (P.right ? [P.W - side - wideOf(P.n, k), P.H] : [P.W, P.H - 6 - tall(k, P.W - wideOf(P.n, k) - 4)]);
  const zoom = k => { const [W, H] = room(k); return Math.min(1.35, W / C.w, H / C.h); }; let tk = 1;
  for (const k of [1.25, 1.2, 1.15, 1.1, 1.05]) if ((P.right ? (ROW * (P.per + 1) + 4) * k + noteH(T.W * k, k) <= P.H : P.W - wideOf(P.n, k) - 4 >= 90 * k) && zoom(k) >= Math.min(1.2, zoom(1))) { tk = k; break; }
  const ck = zoom(tk), free = room(tk)[0] / ck - C.w; if (C.n > 1 && free > 6) C = circuit(M, G, Math.min(10, free / (C.n - 1)));
  const slack = P.right ? room(tk)[0] - C.w * ck : 0, I = new Ink(), hot = [], ox = M0 + 4 + Math.max(0, slack / 2 - 4), left = M0 + 4, oy = M0 + 4, { w, h } = P, at = ([x, y]) => [x * ck + ox, y * ck + oy];
  for (const p of C.I.paths) I.paths.push({ ...p, lw: p.lw * Math.min(ck, 1.15), pts: p.pts.map(at), ...(p.circle && { circle: [...at(p.circle), p.circle[2] * ck] }) });
  for (const t of C.I.texts) { const [x, y] = at([t.x, t.y]); I.texts.push({ ...t, x, y, ax: at([t.ax, 0])[0], w: t.w * ck, h: t.h * ck }); } for (const z of C.hot) hot.push({ ...z, box: [...at(z.box), ...at(z.box.slice(2))], ...(z.mid && { mid: at(z.mid) }) });
  const tw = wideOf(P.n, tk), tx = P.right ? w - M0 - 4 - tw : left, ty = P.right ? oy : h - M0 - FOOT - 4 - ROW * tk * (P.per + 1);
  for (let i = 0; i < P.n; i++) { const l = T.rows.slice(i * P.per, (i + 1) * P.per); if (l.length) drawTable(I, T, l, tx + i * (T.W + 4) * tk, ty, hot, tk); }
  const nw = P.right ? tw : w - M0 - 4 - (tx + tw + 4), nx = P.right ? tx : tx + tw + 4; let ny = P.right ? h - M0 - FOOT - 4 - noteH(nw, tk) + 6 * tk : ty + 3 * tk;
  I.text('Ghi chú', nx, ny, { h: 2.2 * tk, b: true }); for (const t of say(nw, tk)) I.text(t.s, nx, (ny += 3.4 * tk), { h: H1 * tk, b: t.b });
  // khung và khung tên
  const b = h - M0, y = b - FOOT, x1 = M0 + (w - 2 * M0) * 0.44, x2 = M0 + (w - 2 * M0) * 0.7, x3 = w - M0 - 34; I.rect(M0, M0, w - M0, b, { lw: 0.6, frame: true }); I.line(M0, y, w - M0, y, { lw: 0.6, frame: true }); for (const x of [x1, x2, x3]) I.line(x, y, x, b, { lw: 0.3, frame: true });
  I.text(clip(o.title || 'SƠ ĐỒ TRÍCH', 4, x1 - M0 - 8, true), M0 + 4, y + 9.5, { h: 4, b: true }); wrap(o.sub || '', 2.3, x1 - M0 - 8).slice(0, 2).forEach((s, i) => I.text(s, M0 + 4, y + 16 + 4.4 * i, { h: 2.3 }));
  [['Trích từ', o.file], ['Tờ gốc', o.sheets], ['Ngày trích', o.date]].forEach(([k, v], i) => { I.text(k, x1 + 3, y + 6.5 + 6.5 * i, { h: 2 }); I.text(clip(v || '', 2.2, x2 - x1 - 26, true), x1 + 23, y + 6.5 + 6.5 * i, { h: 2.2, b: true }); });
  I.text('Đối chiếu tại tủ', x2 + 3, y + 6.5, { h: 2.2, b: true }); I.text('Họ tên', x2 + 3, y + 13, { h: 2 }); I.text('Ngày, ký', x2 + 3, y + 19.5, { h: 2 }); for (const v of [13.6, 20.1]) I.line(x2 + 19, y + v, x3 - 4, y + v, { lw: 0.12, frame: true });
  I.text('Tờ', x3 + 3, y + 6.5, { h: 2 }); I.text('1/1', x3 + 17, y + 13.5, { h: 4, b: true, a: 'm' }); if (P.name) I.text('Khổ ' + P.name, x3 + 17, y + 20, { h: 2, a: 'm' });
  return { w, h, paths: I.paths, texts: I.texts, size: P.name, hot, dxf: true, face: true, cols: C.list.map(l => l.length) };
}
