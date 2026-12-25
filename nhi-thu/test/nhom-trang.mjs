// Bộ bản vẽ nhiều ngăn lộ cho phần kiểm thử: mỗi ngăn là một nhóm (=E01, =E02, =E03), số tờ đánh lại từ đầu trong từng nhóm.
// Dây sang tờ khác kết thúc bằng mũi tên đặc, cạnh đó là địa chỉ viết dọc "TÍN HIỆU=NHÓM/TỜ.CỘT". Hai ngăn E01, E02 vẽ giống hệt nhau:
// cùng tên thiết bị, cùng hàng kẹp, cùng số dây. Mọi tên và số đều tự đặt.
import { Pen } from '../src/app/sample.js';
import { net, widthOf } from './phong-net.mjs';

const SHEETS = [['E01', 25], ['E01', 26], ['E02', 25], ['E02', 26], ['E03', 7]], W = 400 / 8, colX = c => 10 + W * (c - 0.5);
// tên tín hiệu, [trang, cột] đầu đi, [trang, cột] đầu đến. Đích ghi bằng chữ là tờ không có trong file
const SIGNALS = [['Q1.K50_2.1', [0, 2], [1, 3]], ['Q2.K50_2.1', [2, 2], [3, 3]], ['Q1.TRIP_8', [0, 5], [2, 6]], ['Q2.TRIP_8', [2, 5], [0, 6]], ['Q2.F21.3', [3, 6], [4, 2]], ['Q1.L9+', [1, 6], [4, 5]], ['Q3.KT6_A1', [4, 7], '=E02/31.4']];

/** Trả về { sheets, ends }: trang thô như khi đọc PDF, và các đầu dây { p, x, y, name, text, to } với to là số thứ tự đầu dây bên kia hoặc null. */
export function baysOf(ref = r => `${r.name}=${r.g}/${r.no}.${r.col}`) {
  const pens = SHEETS.map(([g, no]) => {
    const p = new Pen(); p.rect(10, 10, 410, 287, { lw: 0.6 }); p.line(10, 16, 410, 16); p.line(10, 258, 410, 258, { lw: 0.6 }); p.line(330, 258, 330, 287); p.line(330, 272, 410, 272);
    for (let i = 0; i < 8; i++) { if (i) p.line(10 + W * i, 10, 10 + W * i, 16); p.text(String(i + 1), colX(i + 1), 14.3, { a: 'm' }); }
    p.text('SECONDARY DIAGRAM', 15, 268, { h: 2.6 }); p.text('TEST DATA ONLY', 15, 276, { h: 2.2 }); p.text('=' + g, 335, 267, { h: 3 }); p.text(String(no), 383, 281, { h: 3.5 });
    return p;
  }), ends = [];
  const label = (p, s, x, y, up) => p.texts.push({ s, x: x + 1, y: up ? y : y + widthOf(s, 2.2), w: widthOf(s, 2.2), h: 2.2, ang: -Math.PI / 2 }); // sát đáy mũi tên, đọc từ dưới lên
  const goal = (name, to, from) => (typeof to === 'string' ? name + to : ref({ name, g: '=' + SHEETS[to[0]][0], no: SHEETS[to[0]][1], col: to[1], own: SHEETS[to[0]][0] === SHEETS[from[0]][0] }).replace('==', '=')); // own: hai tờ cùng một nhóm
  for (const [name, a, b] of SIGNALS) {
    { const p = pens[a[0]], c = a[1], x = colX(c), t = goal(name, b, a);
      p.text('+110VDC', x, 58, { a: 'm', h: 2 }); p.column(x, 60, 170, [['term', 72, 'X1:' + c], ['no', 95, 'S' + c, '13', '14'], ['term', 130, 'X1:' + (c + 10)]]); p.wire(String(120 + c), x, 150);
      p.poly([[x, 170], [x - 1.1, 173], [x + 1.1, 173]], { fill: true }); label(p, t, x, 173.4, false); ends.push({ p: a[0], x, y: 170, name, text: t, to: typeof b === 'string' ? null : ends.length + 1 }); }
    if (typeof b === 'string') continue;
    const p = pens[b[0]], c = b[1], x = colX(c), t = goal(name, a, b);
    p.column(x, 100, 215, [['term', 120, 'X1:' + (c + 20)], ['no', 140, 'Q' + c, '33', '34'], ['coil', 170, 'K' + (30 + c)], ['term', 192, 'X1:' + (c + 30)]]); p.text('-110VDC', x, 220, { a: 'm', h: 2 });
    p.poly([[x, 100], [x - 1.1, 97], [x + 1.1, 97]], { fill: true }); label(p, t, x, 96.6, true); ends.push({ p: b[0], x, y: 100, name, text: t, to: ends.length - 1 });
  }
  pens[4].text('Q1.TRIP_8=E02/25.6', 150, 240, { h: 2.2 }); pens[4].text('CONTACT LIST', 150, 235, { h: 2.2 }); // địa chỉ ở bảng tra, không nằm cạnh dây nào
  return { sheets: pens.map(p => ({ w: 420, h: 297, dxf: true, paths: p.paths, texts: p.texts })), ends };
}

/** Thay mọi chữ bằng nét vẽ, như PDF in từ phần mềm CAD dùng phông nét: trong file không còn chữ nào. */
export const asStrokes = (r, gap) => ({ ...r, dxf: undefined, texts: [], paths: [...r.paths, ...r.texts.flatMap(t => { const w = widthOf(t.s, t.h), k = Math.min(1, t.w / w), q = net(t.s, { x: 0, y: 0, h: t.h, gap: (typeof gap === 'function' && gap(t.s)) || 2 }), c = Math.cos(t.ang), z = Math.sin(t.ang); return q.paths.map(l => ({ pts: l.map(([a, b]) => [t.x + a * k * c - b * z, t.y + a * k * z + b * c]), closed: false, curve: false, stroke: true, fill: false, lw: 0.2, dash: false })); })] });

/** PDF tối thiểu chỉ gồm nét và vùng tô. */
export function strokePdf(sheets) {
  const K = 72 / 25.4, f = v => String(Math.round(v * K * 1000) / 1000), O = ['<< /Type /Catalog /Pages 2 0 R >>', ''], kids = [];
  for (const s of sheets) {
    const c = '1 J 1 j\n' + s.paths.map(p => `${f(p.lw)} w ` + p.pts.map(([x, y], i) => `${f(x)} ${f(s.h - y)} ${i ? 'l' : 'm'}`).join(' ') + (p.fill ? ' f' : p.closed ? ' s' : ' S')).join('\n'), at = O.push(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
    kids.push(O.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(s.w)} ${f(s.h)}] /Resources << >> /Contents ${at} 0 R >>`));
  }
  O[1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.5\n'; const off = O.map((b, i) => { const a = out.length; out += `${i + 1} 0 obj\n${b}\nendobj\n`; return a; }), x = out.length;
  return out + `xref\n0 ${O.length + 1}\n0000000000 65535 f \n${off.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${O.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
