// Bản vẽ mẫu: mạch đóng cắt một máy cắt 22kV, nguồn 110VDC. Toàn bộ tên, số dây, số cực là tự đặt.
// Tạo ra đúng cấu trúc thô như khi đọc PDF hoặc DXF nên đi qua cùng một luồng nhận dạng.

const LW = 0.3, EM = 1 / 0.716;
const wide = { i: .24, l: .24, j: .24, t: .3, f: .3, r: .35, I: .28, ' ': .28, '.': .28, ',': .28, ':': .28, '/': .28, '-': .34, '+': .58, m: .85, w: .74, M: .83, W: .94 };
const widthOf = (s, h) => [...s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')].reduce((a, c) => a + (wide[c] ?? (/[A-ZĐ]/.test(c) ? .7 : .556)), 0) * h * EM;

export class Pen {
  constructor() { this.paths = []; this.texts = []; }
  line(x1, y1, x2, y2, o = {}) { this.paths.push({ pts: [[x1, y1], [x2, y2]], closed: false, curve: false, stroke: true, fill: false, lw: o.lw || LW, dash: !!o.dash }); }
  poly(pts, o = {}) { this.paths.push({ pts, closed: !o.open, curve: false, stroke: !o.fill, fill: !!o.fill, lw: o.lw || LW, dash: !!o.dash }); }
  rect(x1, y1, x2, y2, o) { this.poly([[x1, y1], [x2, y1], [x2, y2], [x1, y2]], o); }
  circle(x, y, r, o = {}) { const p = []; for (let i = 0; i < 24; i++) p.push([x + r * Math.cos(i * Math.PI / 12), y + r * Math.sin(i * Math.PI / 12)]); this.paths.push({ pts: p, closed: true, curve: true, stroke: !o.fill, fill: !!o.fill, lw: LW, dash: false }); }
  text(s, x, y, { h = 2.2, a = 'l', up = false } = {}) {
    const w = widthOf(s, h), k = a === 'r' ? w : a === 'm' ? w / 2 : 0;
    this.texts.push(up ? { s, x, y: y + k, w, h, ang: -Math.PI / 2 } : { s, x: x - k, y, w, h, ang: 0 });
  }
  dot(x, y) { this.circle(x, y, 0.8, { fill: true }); }
  // ---- ký hiệu đặt dọc, tâm (x, y), cao 10 ----
  no(x, y, tag, a, b) { this.line(x, y - 5, x, y - 3); this.line(x, y + 5, x, y + 3); this.line(x, y + 3, x - 2.5, y - 2.7); this.text(tag, x - 4.5, y + 1, { a: 'r' }); this.text(a, x + 1, y - 3, { h: 1.7 }); this.text(b, x + 1, y + 4.7, { h: 1.7 }); }
  nc(x, y, tag, a, b) { this.line(x, y - 5, x, y - 3); this.line(x, y - 3, x + 2.4, y - 3); this.line(x, y + 5, x, y + 3); this.line(x, y + 3, x + 2, y - 3.6); this.text(tag, x - 4.5, y + 1, { a: 'r' }); this.text(a, x - 1, y - 3, { h: 1.7, a: 'r' }); this.text(b, x - 1, y + 4.7, { h: 1.7, a: 'r' }); }
  term(x, y, s) { this.circle(x, y, 0.9); this.text(s, x + 2, y + 0.9, { h: 1.9 }); }
  coil(x, y, tag) { this.rect(x - 5, y - 3, x + 5, y + 3); this.text(tag, x - 6.5, y + 1.1, { a: 'r', h: 2.4 }); this.text('A1', x + 1, y - 4, { h: 1.7 }); this.text('A2', x + 1, y + 5.7, { h: 1.7 }); }
  lamp(x, y, tag) { this.circle(x, y, 4); const k = 4 * Math.SQRT1_2; this.line(x - k, y - k, x + k, y + k); this.line(x - k, y + k, x + k, y - k); this.text(tag, x - 6, y + 1.1, { a: 'r', h: 2.4 }); this.text('X1', x + 1, y - 5, { h: 1.7 }); this.text('X2', x + 1, y + 6.7, { h: 1.7 }); }
  /** Dây dọc đi qua các điểm y đã cho, chừa chỗ cho ký hiệu cao 10 (c), cuộn dây (k), đèn (l), cực (t). */
  column(x, y0, y1, items) {
    let y = y0;
    for (const [kind, yc, ...r] of items) {
      const half = { no: 5, nc: 5, coil: 3, lamp: 4, term: 0.9 }[kind];
      this.line(x, y, x, yc - half); this[kind](x, yc, ...r); y = yc + half;
    }
    this.line(x, y, x, y1);
  }
  wire(s, x, y) { this.text(s, x - 1, y, { h: 1.9, up: true, a: 'm' }); }
  /** Mũi tên ở đầu dây ngang kèm tham chiếu "số dây /tờ.cột". */
  ref(x, y, dir, s) { this.poly(dir > 0 ? [[x, y - 1], [x + 2.6, y], [x, y + 1]] : [[x - 2.6, y - 1], [x, y], [x - 2.6, y + 1]], { fill: true }); this.text(s, dir > 0 ? x + 4 : x - 4, y + 0.9, { a: dir > 0 ? 'l' : 'r', h: 2 }); }
}

function frame(p, no, title) {
  p.rect(10, 10, 410, 287, { lw: 0.6 }); p.line(10, 16, 410, 16); p.line(16, 10, 16, 258);
  for (let i = 0; i < 8; i++) { if (i) p.line(10 + 50 * i, 10, 10 + 50 * i, 16); p.text(String(i + 1), 35 + 50 * i, 14.3, { a: 'm' }); }
  for (let i = 0; i < 6; i++) { if (i) p.line(10, 16 + 40 * i, 16, 16 + 40 * i); p.text('ABCDEF'[i], 13, 37 + 40 * i, { a: 'm' }); }
  p.line(10, 258, 410, 258, { lw: 0.6 }); p.line(130, 258, 130, 287); p.line(330, 258, 330, 287); p.line(330, 272, 410, 272);
  p.text('BẢN VẼ MẪU, số liệu tự đặt', 15, 268, { h: 2.6 }); p.text('Không dùng để thi công, đấu nối', 15, 276, { h: 2.2 });
  p.text('Sơ đồ mạch nhị thứ ngăn máy cắt 22kV', 135, 268, { h: 2.6 }); p.text(title, 135, 279, { h: 3.2 });
  p.text('Nguồn điều khiển 110 VDC', 335, 267); p.text('Tờ ' + no + ' trên 3', 335, 281, { h: 3 });
}
/** Dòng chú thích chức năng ở cuối mỗi cột. */
const foot = (p, list) => { p.line(16, 240, 410, 240); for (const [x, a, b] of list) { p.text(a, x, 247, { a: 'm', h: 2 }); if (b) p.text(b, x, 252, { a: 'm', h: 2 }); } };

function sheet1(P) {
  const p = new P(); frame(p, 1, 'Mạch đóng, cắt máy cắt');
  const T = 66, B = 230;
  // nguồn vào qua áp tô mát hai cực
  p.text('+110VDC', 45, 26, { a: 'm', h: 2.4 }); p.column(45, 28, T, [['term', 34, 'X1:1'], ['no', 48, '1QF', '1', '2']]);
  p.line(45, T, 392, T); p.ref(392, T, 1, '101/2.1'); p.text('101', 70, T - 1.2, { h: 1.9 });
  p.text('-110VDC', 45, 177, { a: 'm', h: 2.4 }); p.column(45, 179, B, [['term', 186, 'X1:2'], ['no', 202, '1QF', '3', '4']]);
  p.line(45, B, 392, B); p.ref(392, B, 1, '102/2.1'); p.text('102', 70, B - 1.2, { h: 1.9 });
  // mạch đóng
  p.dot(105, T); p.column(105, T, 118, [['no', 80, '43LR', '1', '2'], ['no', 102, 'SB1', '13', '14']]);
  p.dot(150, T); p.column(150, T, 118, [['no', 80, '43LR', '3', '4'], ['no', 102, 'K1', '13', '14']]);
  p.line(150, 118, 105, 118); p.dot(105, 118); p.text('103', 126, 116.8, { h: 1.9 });
  p.column(105, 118, B, [['term', 126, 'X1:3'], ['nc', 140, '86', '21', '22'], ['no', 158, 'LS1', '13', '14'], ['nc', 176, '52b', '21', '22'], ['term', 191, 'X1:4'], ['coil', 206, 'YC'], ['term', 221, 'X1:5']]);
  p.wire('105', 105, 149); p.wire('107', 105, 167); p.wire('109', 105, 185); p.dot(105, B);
  // mạch cắt
  p.dot(235, T); p.column(235, T, 118, [['no', 80, '43LR', '5', '6'], ['no', 102, 'SB2', '13', '14']]);
  p.dot(285, T); p.column(285, T, 118, [['no', 80, '43LR', '7', '8'], ['no', 102, 'K2', '13', '14']]);
  p.line(330, 118, 235, 118); p.dot(235, 118); p.dot(285, 118); p.ref(330, 118, 1, '133/2.2'); p.text('133', 255, 116.8, { h: 1.9 });
  p.column(235, 118, B, [['term', 126, 'X1:6'], ['no', 158, '52a', '13', '14'], ['term', 191, 'X1:7'], ['coil', 206, 'YT1'], ['term', 221, 'X1:8']]);
  p.wire('135', 235, 176); p.dot(235, B);
  foot(p, [[45, 'Nguồn', 'điều khiển'], [105, 'Đóng', 'tại chỗ'], [150, 'Đóng', 'từ xa'], [235, 'Cắt', 'tại chỗ'], [285, 'Cắt', 'từ xa'], [350, 'Cắt do', 'rơ le bảo vệ']]);
  return p;
}

function sheet2(P) {
  const p = new P(); frame(p, 2, 'Rơ le bảo vệ, rơ le trung gian');
  const T = 50, B = 230;
  p.line(50, T, 392, T); p.ref(50, T, -1, '101/1.8'); p.ref(392, T, 1, '101/3.1');
  p.line(50, B, 392, B); p.ref(50, B, -1, '102/1.8'); p.ref(392, B, 1, '102/3.1');
  // đầu ra rơ le bảo vệ
  p.rect(72, 78, 190, 112, { dash: true }); p.text('F21', 75, 84, { h: 3 }); p.text('Rơ le bảo vệ quá dòng', 88, 84, { h: 2.2 });
  p.dot(105, T); p.column(105, T, 160, [['term', 66, 'X2:1'], ['no', 97, 'BO1', '21', '22'], ['term', 128, 'X2:2']]);
  p.line(105, 160, 82, 160); p.ref(82, 160, -1, '133/1.7');
  p.dot(165, T); p.column(165, T, B, [['term', 66, 'X2:3'], ['no', 97, 'BO2', '23', '24'], ['term', 128, 'X2:4'], ['coil', 190, '86'], ['term', 210, 'X2:5']]); p.wire('141', 165, 150); p.dot(165, B);
  // rơ le trung gian nhận lệnh từ xa
  p.dot(245, T); p.column(245, T, B, [['term', 66, 'X2:6'], ['no', 97, 'DO1', '1', '2'], ['term', 128, 'X2:7'], ['coil', 190, 'K1'], ['term', 210, 'X2:8']]); p.wire('151', 245, 150); p.dot(245, B);
  p.dot(325, T); p.column(325, T, B, [['term', 66, 'X2:9'], ['no', 97, 'DO2', '1', '2'], ['term', 128, 'X2:10'], ['coil', 190, 'K2'], ['term', 210, 'X2:11']]); p.wire('153', 325, 150); p.dot(325, B);
  foot(p, [[105, 'Bảo vệ', 'cắt máy cắt'], [165, 'Rơ le', 'khóa đóng'], [245, 'Lệnh đóng', 'từ xa'], [325, 'Lệnh cắt', 'từ xa']]);
  return p;
}

function sheet3(P) {
  const p = new P(); frame(p, 3, 'Mạch tín hiệu');
  const T = 50, B = 230;
  p.line(50, T, 360, T); p.ref(50, T, -1, '101/2.8');
  p.line(50, B, 360, B); p.ref(50, B, -1, '102/2.8');
  p.dot(100, T); p.column(100, T, B, [['term', 66, 'X3:1'], ['no', 97, '52a', '33', '34'], ['term', 128, 'X3:2'], ['lamp', 190, 'H1'], ['term', 210, 'X3:3']]); p.wire('161', 100, 150); p.dot(100, B);
  p.dot(180, T); p.column(180, T, B, [['term', 66, 'X3:4'], ['nc', 97, '52b', '41', '42'], ['term', 128, 'X3:5'], ['lamp', 190, 'H2'], ['term', 210, 'X3:6']]); p.wire('163', 180, 150); p.dot(180, B);
  p.dot(260, T); p.column(260, T, B, [['term', 66, 'X3:7'], ['no', 97, '86', '33', '34'], ['term', 128, 'X3:8'], ['lamp', 190, 'H3'], ['term', 210, 'X3:9']]); p.wire('165', 260, 150); p.dot(260, B);
  p.column(340, T, B, [['term', 66, 'X3:10'], ['nc', 97, 'LS1', '21', '22'], ['term', 128, 'X3:11'], ['lamp', 190, 'H4'], ['term', 210, 'X3:12']]); p.wire('167', 340, 150); p.dot(340, T); p.dot(340, B);
  foot(p, [[100, 'Đèn đỏ', 'máy cắt đóng'], [180, 'Đèn xanh', 'máy cắt cắt'], [260, 'Đèn vàng', 'rơ le khóa đã tác động'], [340, 'Đèn vàng', 'lò xo chưa căng']]);
  return p;
}

export const SAMPLE_NAME = 'Bản vẽ mẫu, máy cắt 22kV';
/** P: lớp bút vẽ, các bài kiểm thử thay lớp này để vẽ cùng bộ tờ đó theo cách ghi chuyển trang khác. */
export function sampleSheets(P = Pen) { return [sheet1(P), sheet2(P), sheet3(P)].map(p => ({ w: 420, h: 297, dxf: true, paths: p.paths, texts: p.texts })); }
