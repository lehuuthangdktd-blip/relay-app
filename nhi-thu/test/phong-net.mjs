// Phông chữ nét tự vẽ cho phần kiểm thử (chữ hoa, chữ số, dấu), kiểu góc vát như chữ mặc định của phần mềm CAD đời cũ.
// Mỗi ký tự nằm trên lưới rộng 4 cao 6; mỗi nét là một chuỗi điểm "x,y". Số 0 và chữ O cố ý giống hệt nhau.
const G = {
  0: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', 1: '1,5 2,6 2,0|1,0 3,0', 2: '0,5 1,6 3,6 4,5 4,4 0,0 4,0', 3: '0,5 1,6 3,6 4,5 4,4 3,3 2,3|3,3 4,2 4,1 3,0 1,0 0,1', 4: '3,0 3,6 0,2 4,2',
  5: '4,6 0,6 0,4 3,4 4,3 4,1 3,0 1,0 0,1', 6: '3,6 2,6 0,4 0,1 1,0 3,0 4,1 4,2 3,3 0,3', 7: '0,6 4,6 4,5 1.5,0', 8: '1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3 1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3', 9: '4,3 1,3 0,4 0,5 1,6 3,6 4,5 4,2 2,0 1,0',
  A: '0,0 0,4 2,6 4,4 4,0|0,2 4,2', B: '0,0 0,6 3,6 4,5 4,4 3,3 0,3|3,3 4,2 4,1 3,0 0,0', C: '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1', D: '0,0 0,6 3,6 4,5 4,1 3,0 0,0', E: '4,0 0,0 0,6 4,6|0,3 3,3', F: '0,0 0,6 4,6|0,3 3,3',
  G: '4,5 3,6 1,6 0,5 0,1 1,0 4,0 4,3 2,3', H: '0,0 0,6|4,0 4,6|0,3 4,3', I: '1,0 3,0|2,0 2,6|1,6 3,6', J: '0,1 1,0 2,0 3,1 3,6', K: '0,0 0,6|4,6 0,2|1.5,3.5 4,0', L: '0,6 0,0 4,0', M: '0,0 0,6 2,4 4,6 4,0', N: '0,0 0,6 4,0 4,6',
  O: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', P: '0,0 0,6 3,6 4,5 4,4 3,3 0,3', Q: '1,0 2,0 4,2 4,5 3,6 1,6 0,5 0,1 1,0|2,2 4,0', R: '0,0 0,6 3,6 4,5 4,4 3,3 0,3|2,3 4,0', S: '4,5 3,6 1,6 0,5 0,4 1,3 3,3 4,2 4,1 3,0 1,0 0,1', T: '2,0 2,6|0,6 4,6',
  U: '0,6 0,1 1,0 3,0 4,1 4,6', V: '0,6 2,0 4,6', W: '0,6 1,0 2,3 3,0 4,6', X: '0,0 4,6|0,6 4,0', Y: '0,6 2,3 4,6|2,3 2,0', Z: '0,6 4,6 0,0 4,0',
  '+': '2,1 2,5|0,3 4,3', '-': '0,3 4,3', _: '0,-0.4 4,-0.4', '=': '0,2 4,2|0,4 4,4', '/': '0,0 4,6', '.': '0.2,0 0.2,0.3', ':': '0.2,1 0.2,1.3|0.2,4 0.2,4.3',
};
const L = Object.fromEntries(Object.entries(G).map(([c, s]) => [c, s.split('|').map(l => l.split(' ').map(p => p.split(',').map(Number)))]));
const wide = c => (c === '.' || c === ':' ? 0.4 : c === 'J' ? 3 : 4);

/** Các nét của một chuỗi: chân chữ bắt đầu ở (x, y), chữ hoa cao h, đọc theo góc ang (y hướng xuống). gap: khoảng hở giữa hai chữ theo lưới, hoặc hàm (vị trí) => khoảng hở. */
export function net(s, { x, y, h, ang = 0, gap = 2 }) {
  const k = h / 6, c = Math.cos(ang), z = Math.sin(ang), out = []; let at = 0, sp = 0;
  for (const [i, ch] of [...s].entries()) { sp = typeof gap === 'function' ? gap(i) : gap; if (ch === ' ') { at += 4 + sp; continue; } const l = L[ch]; if (!l) throw new Error('phông thử không có ký tự ' + ch); for (const q of l) out.push(q.map(([a, b]) => { const u = (at + a) * k, v = -b * k; return [x + u * c - v * z, y + u * z + v * c]; })); at += wide(ch) + sp; }
  return { paths: out, w: Math.max(0, at - sp) * k };
}
/** Bề rộng của chuỗi khi viết bằng phông này. */
export const widthOf = (s, h, gap = 2) => net(s, { x: 0, y: 0, h, gap }).w;
