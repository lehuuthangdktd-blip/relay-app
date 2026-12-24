// Bản vẽ thử kiểu nằm ngang: hai thanh nguồn dọc +KM, -KM, tiếp điểm đặt ngang, con nối, khung rơ le có chân đánh số.
import { Pen } from '../src/app/sample.js';

export class PenNgang extends Pen {
  hno(x, y, tag, a, b) { this.line(x - 5, y, x - 3, y); this.line(x + 5, y, x + 3, y); this.line(x - 3, y, x + 2.8, y - 2.5); this.text(tag, x, y - 4, { a: 'm' }); this.pins(x, y, a, b); }
  hnc(x, y, tag, a, b) { this.line(x - 5, y, x - 3, y); this.line(x + 5, y, x + 3, y); this.line(x + 3, y, x + 3, y - 2.4); this.line(x - 3, y, x + 3.7, y - 2); this.text(tag, x, y - 4, { a: 'm' }); this.pins(x, y, a, b); }
  pins(x, y, a, b) { this.text(a, x - 4.4, y + 2.6, { h: 1.6, a: 'm' }); this.text(b, x + 4.4, y + 2.6, { h: 1.6, a: 'm' }); }
  hterm(x, y, s) { this.circle(x, y, 0.9); this.text(s, x, y - 2, { h: 1.8, a: 'm' }); }
  /** Con nối (liên kết): hai vòng tròn nhỏ, thanh nối nghiêng khi vẽ ở trạng thái mở. */
  link(x, y, tag) { this.line(x - 5, y, x - 3.9, y); this.line(x + 5, y, x + 3.9, y); this.circle(x - 3, y, 0.9); this.circle(x + 3, y, 0.9); this.line(x - 2.4, y - 0.7, x + 3, y - 2.6); this.text(tag, x, y - 4, { a: 'm' }); }
  hcoil(x, y, tag, inside) { this.rect(x - 5, y - 2.5, x + 5, y + 2.5); this.text(tag, x, inside ? y + 0.9 : y - 4, { a: 'm' }); }
  hres(x, y, tag) { this.rect(x - 4, y - 1.2, x + 4, y + 1.2); this.text(tag, x, y - 2.6, { a: 'm' }); }
  hlamp(x, y, tag) { const k = 3 * Math.SQRT1_2; this.circle(x, y, 3); this.line(x - k, y - k, x + k, y + k); this.line(x - k, y + k, x + k, y - k); this.text(tag, x, y - 4.4, { a: 'm' }); }
  /** Chân rơ le trên cạnh khung: vòng tròn nhỏ, tên chân ghi phía trong. */
  pin(x, y, s, inner) { this.circle(x, y, 0.8); this.text(s, x + inner * 1.8, y - 1, { h: 1.6, a: inner > 0 ? 'l' : 'r' }); }
  row(y, x0, x1, items) {
    let x = x0;
    for (const [kind, xc, ...r] of items) { const half = { hno: 5, hnc: 5, link: 5, hterm: 0.9, hcoil: 5, hres: 4, hlamp: 3, pin: 0.8 }[kind]; this.line(x, y, xc - half, y); this[kind](xc, y, ...r); x = xc + half; }
    this.line(x, y, x1, y);
  }
}

export function ngang() {
  const p = new PenNgang(), L = 60, R = 330; p.rect(10, 10, 410, 287, { lw: 0.6 }); p.line(10, 258, 410, 258);
  // nguồn: hai cực vào áp tô mát rồi xuống thanh
  for (const [x, s, a, b] of [[L, '+KM', '1', '2'], [R, '-KM', '3', '4']]) { p.text(s, x, 22, { a: 'm', h: 2.6 }); p.line(x, 24, x, 32); p.no(x, 37, '1ZKK', a, b); p.line(x, 42, x, 205); }
  // đóng
  p.dot(L, 60); p.dot(R, 60); p.row(60, L, R, [['hterm', 75, '1D1'], ['hno', 105, 'KK', '5', '8'], ['hnc', 165, '1TBJ', '11', '12'], ['hterm', 190, '1D30'], ['hnc', 225, 'QF', '1', '2'], ['hcoil', 270, 'HC']]); p.text('101', 90, 59, { h: 1.8, a: 'm' }); p.text('103', 205, 59, { h: 1.8, a: 'm' });
  p.dot(L, 82); p.line(135, 82, 135, 60); p.dot(135, 60); p.row(82, L, 135, [['hterm', 75, '1D2'], ['pin', 88, 'n101', 1], ['hno', 105, 'HJ', '1', '3'], ['pin', 122, 'n103', -1]]);
  // cắt
  p.dot(L, 110); p.dot(R, 110); p.row(110, L, R, [['hterm', 75, '1D3'], ['hno', 105, 'KK', '6', '7'], ['hterm', 190, '1D40'], ['hno', 225, 'QF', '3', '4'], ['hcoil', 270, 'TQ']]); p.text('133', 205, 109, { h: 1.8, a: 'm' });
  p.dot(L, 132); p.line(160, 132, 160, 110); p.dot(160, 110); p.row(132, L, 160, [['hterm', 75, '1D4'], ['pin', 88, 'n110', 1], ['hno', 105, 'TJ', '5', '7'], ['pin', 122, 'n112', -1], ['link', 142, '1LP1']]);
  // đèn báo mạch cắt
  p.dot(L, 156); p.line(178, 156, 178, 110); p.dot(178, 110); p.row(156, L, 178, [['hlamp', 105, 'HD'], ['hres', 140, '1R']]);
  // rơ le vị trí, tên ghi trong ô cuộn dây
  p.dot(L, 185); p.dot(R, 185); p.row(185, L, R, [['hterm', 75, '1D8'], ['hnc', 150, 'QF', '5', '6'], ['hcoil', 270, 'TWJ', true]]);
  // khung rơ le bảo vệ
  p.rect(88, 72, 122, 142, { dash: true }); p.text('1n', 90, 70.5, { h: 2.6 });
  for (const [y, s] of [[60, 'Mạch đóng'], [110, 'Mạch cắt'], [156, 'Đèn báo'], [185, 'Vị trí cắt']]) p.text(s, 345, y + 1, { h: 2.2 });
  p.text('Mạch điều khiển máy cắt, bản vẽ thử', 20, 270, { h: 3 });
  return [{ w: 420, h: 297, paths: p.paths, texts: p.texts, scale: 1, name: 'ngang' }];
}
