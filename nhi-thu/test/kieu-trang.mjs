// Cùng một bộ 3 tờ, vẽ theo nhiều cách ghi chuyển trang thường gặp trên bản vẽ nhị thứ.
import { Pen, sampleSheets } from '../src/app/sample.js';

// ô của đầu dây ở tờ bên kia: chữ cái là hàng, số là cột
const ROW = { '101/2.1': 'A', '102/2.1': 'F', '133/2.2': 'D', '101/1.8': 'B', '102/1.8': 'F', '133/1.7': 'C', '101/3.1': 'A', '102/3.1': 'F', '101/2.8': 'A', '102/2.8': 'F' };
const two = n => String(n).padStart(2, '0'), three = n => String(n).padStart(3, '0');

/** Bút vẽ theo một kiểu: o.ref(r) trả về chữ ở đầu dây, o.arrow là hình đầu dây, o.wires: có ghi số dây 101, 102, 133 hay không. */
export function penOf(o) {
  return class extends Pen {
    text(s, x, y, a) {
      let m;
      if ((m = /^Tờ (\d) trên 3$/.exec(s))) { if (o.title) o.title(this, +m[1]); else super.text(s, x, y, a); return; }
      if (!o.wires && /^(?:101|102|133)$/.test(s)) return;
      super.text(s, x, y, a);
    }
    ref(x, y, dir, s) {
      const [name, at] = s.split('/'), [page, col] = at.split('.').map(Number), r = { name, page, col, row: ROW[s], dir, two: two(page), three: three(page), out: dir > 0 };
      if (o.draw) return o.draw(this, x, y, r);
      let gap = 1.4; const a = o.arrow ?? 'tri';
      if (a === 'tri') { this.poly(dir > 0 ? [[x, y - 1], [x + 2.6, y], [x, y + 1]] : [[x - 2.6, y - 1], [x, y], [x - 2.6, y + 1]], { fill: true }); gap = 4; }
      if (a === 'open') { this.line(x, y, x - 2 * dir, y - 1.2); this.line(x, y, x - 2 * dir, y + 1.2); }
      if (a === 'double') { for (const k of [0, 1.6]) { this.line(x + dir * k, y, x + dir * (k - 1.6), y - 1.2); this.line(x + dir * k, y, x + dir * (k - 1.6), y + 1.2); } gap = 3; }
      const t = o.ref(r), al = dir > 0 ? 'l' : 'r';
      if (o.put === 'tren') super.text(t, x, y - 1.7, { a: dir > 0 ? 'r' : 'l', h: 2 });          // viết trên dây, sát đầu dây
      else if (Array.isArray(t)) { super.text(t[0], x + dir * gap, y - 0.7, { a: al, h: 2 }); super.text(t[1], x + dir * gap, y + 2.7, { a: al, h: 2 }); } // hai dòng
      else super.text(t, x + dir * gap, y + 0.9, { a: al, h: 2 });
    }
  };
}
const flag = (p, x, y, r, s, w = 16) => { const d = r.dir, h = 2.4; p.poly(d > 0 ? [[x, y - h], [x + w, y - h], [x + w + 3, y], [x + w, y + h], [x, y + h]] : [[x, y - h], [x - w, y - h], [x - w - 3, y], [x - w, y + h], [x, y + h]]); p.text(s, x + d * (w / 2 + 0.4), y + 0.9, { a: 'm', h: 2 }); };

/** Các kiểu ghi. Tên kiểu là ví dụ chữ thấy trên bản vẽ. */
export const KIEU = {
  '101/2.1': { ref: r => `${r.name}/${r.page}.${r.col}` },
  '/2.1': { ref: r => `/${r.page}.${r.col}` },
  '/2.1.A': { ref: r => `/${r.page}.${r.col}.${r.row}` },
  '101 / 2.1': { ref: r => `${r.name} / ${r.page}.${r.col}` },
  '2.1/101 (EPLAN, chữ trước tên)': { ref: r => `${r.page}.${r.col}/${r.name}` },
  '2/101 (EPLAN, chỉ ghi trang)': { ref: r => `${r.page}/${r.name}` },
  '=D01+R01/2.1': { ref: r => `=D01+R01/${r.page}.${r.col}` },
  '2/A1 (IEC)': { ref: r => `${r.page}/${r.row}${r.col}` },
  '2-A1': { ref: r => `${r.page}-${r.row}${r.col}` },
  '2.A1 mũi tên hở': { ref: r => `${r.page}.${r.row}${r.col}`, arrow: 'open' },
  '002.1A (tờ.cột hàng)': { ref: r => `${r.three}.${r.col}${r.row}` },
  '02/1A': { ref: r => `${r.two}/${r.col}${r.row}` },
  '02-1A không mũi tên': { ref: r => `${r.two}-${r.col}${r.row}`, arrow: '' },
  '101 (2.1)': { ref: r => `${r.name} (${r.page}.${r.col})` },
  '(2/A1)': { ref: r => `(${r.page}/${r.row}${r.col})` },
  'SH.2': { ref: r => `SH.${r.page}` },
  'SH.02/A1': { ref: r => `SH.${r.two}/${r.row}${r.col}` },
  'SHEET 2 (A1)': { ref: r => `SHEET ${r.page} (${r.row}${r.col})` },
  'TO SH. 2 / FROM SH. 1': { ref: r => `${r.out ? 'TO' : 'FROM'} SH. ${r.page}` },
  '101 TO SHT 02': { ref: r => `${r.name} ${r.out ? 'TO' : 'FROM'} SHT ${r.two}` },
  'TO 2-A1': { ref: r => `${r.out ? 'TO' : 'FROM'} ${r.page}-${r.row}${r.col}` },
  'Đến tờ 2 / Từ tờ 1': { ref: r => `${r.out ? 'Đến tờ' : 'Từ tờ'} ${r.page}` },
  'ĐẾN TỜ SỐ 02': { ref: r => `${r.out ? 'ĐẾN' : 'TỪ'} TỜ SỐ ${r.two}` },
  'Sang trang 2, ô A1': { ref: r => `${r.out ? 'Sang' : 'Từ'} trang ${r.page}, ô ${r.row}${r.col}` },
  'Xem trang 2': { ref: r => `Xem trang ${r.page}` },
  'Tr.2/A1': { ref: r => `Tr.${r.page}/${r.row}${r.col}` },
  'T2/A1': { ref: r => `T${r.page}/${r.row}${r.col}` },
  'S02-A1': { ref: r => `S${r.two}-${r.row}${r.col}` },
  '→ 2.1': { ref: r => `${r.out ? '→' : '←'} ${r.page}.${r.col}`, arrow: '' },
  'hai dòng: 101 / SH.2': { ref: r => [r.name, `SH.${r.page}`] },
  'hai dòng: 101 / 2.1': { ref: r => [r.name, `${r.page}.${r.col}`] },
  'hai dòng: TO SHEET / 2': { ref: r => [`${r.out ? 'TO' : 'FROM'} SHEET`, String(r.page)] },
  'viết trên dây: /2.1': { ref: r => `/${r.page}.${r.col}`, put: 'tren', arrow: '' },
  'viết trên dây: SH.2': { ref: r => `SH.${r.page}`, put: 'tren', arrow: 'open' },
  'trong khung mũi tên: 2/A1': { draw: (p, x, y, r) => flag(p, x, y, r, `${r.page}/${r.row}${r.col}`) },
  'trong khung mũi tên: 101 SH.2': { draw: (p, x, y, r) => flag(p, x, y, r, `${r.name} SH.${r.page}`, 20) },
  'trong ô chữ nhật: 2/A1': { draw: (p, x, y, r) => { const d = r.dir; p.rect(Math.min(x, x + d * 12), y - 2.4, Math.max(x, x + d * 12), y + 2.4); p.text(`${r.page}/${r.row}${r.col}`, x + d * 6, y + 0.9, { a: 'm', h: 2 }); } },
  'vòng tròn chia đôi: 2 trên A1': { draw: (p, x, y, r) => { const c = x + r.dir * 5; p.circle(c, y, 5); p.line(c - 5, y, c + 5, y); p.text(r.two, c, y - 1, { a: 'm', h: 2 }); p.text(r.row + r.col, c, y + 3.3, { a: 'm', h: 2 }); } },
  'vòng tròn ghi số tờ, tên dây bên cạnh': { draw: (p, x, y, r) => { const c = x + r.dir * 3.2; p.circle(c, y, 3.2); p.text(r.two, c, y + 0.9, { a: 'm', h: 2 }); p.text(r.name, x - r.dir * 6, y - 1, { a: 'm', h: 2 }); } },
  '至2/A1 (Trung Quốc)': { ref: r => `${r.out ? '至' : '来自'}${r.page}/${r.row}${r.col}` },
  'mã bản vẽ: NT-02': { ref: r => `NT-${r.two}`, title: (p, n) => p.text('NT-' + two(n), 335, 281, { h: 3 }) },
  'mã bản vẽ: XEM BV NT-02/A1': { ref: r => `XEM BV NT-${r.two}/${r.row}${r.col}`, title: (p, n) => p.text('NT-' + two(n), 335, 281, { h: 3 }) },
};
/** Kiểu ghi lạ, không theo quy ước nào quen thuộc: chỉ hiểu được nhờ các tờ chỉ qua lại nhau, hoặc nhờ người dùng chỉ một chữ. */
export const KIEU_LA = {
  '02 (số trần)': { ref: r => r.two },
  '2 (số trần)': { ref: r => String(r.page) },
  '2 (số trần, không mũi tên)': { ref: r => String(r.page), arrow: '' },
  'S2': { ref: r => 'S' + r.page },
  '#2': { ref: r => '#' + r.page },
  'P2': { ref: r => 'P' + r.page },
  'BV2': { ref: r => 'BV' + r.page },
  'BV.02': { ref: r => 'BV.' + r.two },
  '[2]': { ref: r => `[${r.page}]` },
  '(02)': { ref: r => `(${r.two})` },
  'B2-A1': { ref: r => `B${r.page}-${r.row}${r.col}` },
  'K-2': { ref: r => 'K-' + r.page },
  'HV02': { ref: r => 'HV' + r.two },
  '101.2': { ref: r => `${r.name}.${r.page}` },
  '101-2': { ref: r => `${r.name}-${r.page}` },
  '2*A1': { ref: r => `${r.page}*${r.row}${r.col}` },
  'A1.2 (ô trước, tờ sau)': { ref: r => `${r.row}${r.col}.${r.page}` },
  'A1-2 (ô trước, tờ sau)': { ref: r => `${r.row}${r.col}-${r.page}` },
  'M02A1': { ref: r => `M${r.two}${r.row}${r.col}` },
  '101_2': { ref: r => `${r.name}_${r.page}` },
};
/** Đầu nối trang: hai đầu dây ở hai tờ mang cùng một chữ. Mỗi cặp trong 5 cặp của bộ 3 tờ có chữ riêng A đến E. */
const cap = r => ({ '101/2.1': 'A', '101/1.8': 'A', '102/2.1': 'B', '102/1.8': 'B', '133/2.2': 'C', '133/1.7': 'C', '101/3.1': 'D', '101/2.8': 'D', '102/3.1': 'E', '102/2.8': 'E' })[`${r.name}/${r.page}.${r.col}`];
const ring = (p, x, y, r, s) => { const c = x + r.dir * 3.2; p.circle(c, y, 3.2); p.text(s, c, y + 0.9, { a: 'm', h: 2 }); };
export const KIEU_CHU = {
  'A trong khung mũi tên': { draw: (p, x, y, r) => flag(p, x, y, r, cap(r), 8) },
  'T1 trong khung mũi tên': { draw: (p, x, y, r) => flag(p, x, y, r, 'T' + 'ABCDE'.indexOf(cap(r)), 8) },
  'A trong vòng tròn': { draw: (p, x, y, r) => ring(p, x, y, r, cap(r)) },
  'A trong vòng tròn, SH.2 bên cạnh': { draw: (p, x, y, r) => { ring(p, x, y, r, cap(r)); p.text('SH.' + r.page, x + r.dir * 8, y + 0.9, { a: r.dir > 0 ? 'l' : 'r', h: 2 }); } },
  'mũi tên, A': { ref: r => cap(r) },
  'mũi tên, A SH.2': { ref: r => cap(r) + ' SH.' + r.page },
  'mũi tên, hai dòng: A / SH.2': { ref: r => [cap(r), 'SH.' + r.page] },
  'mũi tên, TRIP /2.1': { ref: r => ({ 101: 'L1+', 102: 'L1-', 133: 'TRIP' })[r.name] + ' /' + r.page + '.' + r.col },
  'mũi tên, tên tín hiệu có số TRIP1': { ref: r => ({ 101: 'P1', 102: 'N1', 133: 'TRIP1' })[r.name] + (r.page + (r.dir > 0 ? -1 : 0)) },
  'mũi tên, tên tín hiệu dài': { ref: r => ({ A: 'CTRL SUPPLY POS', B: 'CTRL SUPPLY NEG', C: 'PROT TRIP CB', D: 'LAMP SUPPLY POS', E: 'LAMP SUPPLY NEG' })[cap(r)] },
};
/** Cách ghi bằng lời và bằng dấu khác. {n}: số tờ, {nn}: số tờ hai chữ số, {o}: ô, {c}: cột, {d}: tên dây, ~đi|đến~: chữ khác nhau ở hai đầu, xuống dòng bằng \n. */
const LOI = ['XEM TỜ {nn}', '~SANG|TỪ~ TỜ {n}', 'TIẾP TỜ {n}', 'TIẾP THEO TỜ {n}', 'NỐI TỜ {n}', '~Đi tờ|Đến từ tờ~ {n}', '~ĐẾN|TỪ~ BV SỐ {nn}', 'XEM BẢN VẼ SỐ {nn}', 'Xem BV {n}', '~Tới|Từ~ trang {n}', 'Trang {n}', 'trang {n}/{o}', 'tờ {n} cột {c}', 'Tờ {n} ({o})', '{d} - Tờ {n}', '{d} (Tờ {n})', '{d} → Tờ {n}', 'Tờ {n} - {d}',
  'CONT. ~ON|FROM~ SH.{n}', 'CONTINUED ~ON|FROM~ SHEET {n}', 'SEE SHEET {n}', 'SEE DWG {nn}', 'REF. SH {n}', 'FOR CONT. SEE SH.{n}', 'PAGE {n}', 'PG.{n}', 'P.{n}', 'SHT-{nn}', 'SH-{n}/{o}', 'SH{n}-{o}', 'SH.{n}-{c}', 'FOLIO {n}',
  '见第{n}页', '接第{n}页', '~至|来自~第{n}页', '第{n}页{o}', '~去|来自~{nn}/{o}', '见图{nn}', '转{n}页',
  '{n}:{o}', '{n},{o}', '{n} {o}', '{n}{o}', '[{n}/{o}]', '<{n}/{o}>', '{n}/{c}', '{n}-{c}', '{d}: {n}/{o}', '{d} [{n}.{c}]', '{d}>{n}.{c}', '{d}@{n}.{c}', '{d} {n}/{o}', '{l} /{n}.{c}', '{n}.{c}/{l}', '~ĐẾN TỜ|TỪ TỜ~\n{nn}', '{n}\n{o}', '{d}\n({n}/{o})'];
const POLE = { 101: 'L+', 102: 'L-', 133: '33' };
export const KIEU_LOI = Object.fromEntries(LOI.map(m => [m.replace('\n', ' xuống dòng '), { ref: r => { const s = m.replace(/~([^|]*)\|([^~]*)~/, r.out ? '$1' : '$2').replace(/\{(\w+)\}/g, (_, k) => ({ n: r.page, nn: r.two, o: r.row + r.col, c: r.col, d: r.name, l: POLE[r.name] })[k]); return s.includes('\n') ? s.split('\n') : s; } }]));
const plain = k => ({ w: 420, h: 297, dxf: true, paths: k.paths, texts: k.texts });

/**
 * Bộ 3 tờ theo một kiểu. cover: số trang bìa chèn ở đầu file.
 */
export function sheetsOf(o, { cover = 0 } = {}) {
  const l = sampleSheets(penOf(o));
  for (let i = 0; i < cover; i++) { const p = new Pen(); p.rect(10, 10, 410, 287, { lw: 0.6 }); p.text('DANH MỤC BẢN VẼ', 150, 40 + i, { h: 5 }); p.line(60, 60, 360, 60); p.line(60, 70, 360, 70); p.line(60, 60, 60, 70); p.line(360, 60, 360, 70); p.text('Mạch đóng, cắt máy cắt', 70, 67); l.unshift(plain(p)); }
  return l;
}
