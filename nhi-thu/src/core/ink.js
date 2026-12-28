// Bút vẽ cho sơ đồ trích: tạo cùng cấu trúc nét và chữ như khi đọc PDF, DXF, thêm màu (c) và nét đậm (b). Đơn vị mm.
import { FONT, CAP } from './font-data.js';

/** Màu trên sơ đồ trích: đường cấp đỏ, đường về xanh, chỗ suy luận vàng. warnt: chữ nâu đi cùng màu vàng, mute: chữ phụ. */
export const INKS = { line: '#111111', feed: '#d5201a', back: '#0a50dc', warn: '#ffa800', warnt: '#a35b00', mute: '#55606e' };

const maps = {};
/** Bảng ký tự của phông: ký tự -> [số thứ tự nét chữ, bề rộng trên 1000]. */
export function glyphs(bold) { const k = bold ? 'dam' : 'thuong'; return (maps[k] ||= (f => new Map([...f.chars].map((c, i) => [c, [f.gid[i], f.adv[i]]])))(FONT[k])); }
/** Bề rộng trên 1000 của chữ không có trong phông: chữ Hán rộng bằng cao. */
export const other = c => (/[\u2e80-\uffef]/.test(c) ? 1000 : 600);
/** Bề rộng dòng chữ cao h (chiều cao chữ hoa). */
export function textWidth(s, h, bold = false) { const g = glyphs(bold); let w = 0; for (const c of s) w += g.get(c)?.[1] ?? other(c); return w * h / CAP; }

/** Cắt đoạn văn thành các dòng không rộng quá w. */
export function wrap(s, h, w, bold) {
  const out = []; let l = '';
  for (const t of s.split(' ')) { const n = l ? l + ' ' + t : t; if (l && textWidth(n, h, bold) > w) { out.push(l); l = t; } else l = n; }
  if (l) out.push(l); return out;
}
/** Rút ngắn chữ quá dài, thay phần đuôi bằng dấu chấm lửng. */
export function clip(s, h, w, bold) { if (textWidth(s, h, bold) <= w) return s; let t = s; while (t.length > 1 && textWidth(t + '…', h, bold) > w) t = t.slice(0, -1); return t.trimEnd() + '…'; }

export class Ink {
  constructor() { this.paths = []; this.texts = []; }
  line(x1, y1, x2, y2, o = {}) { return this.poly([[x1, y1], [x2, y2]], { ...o, open: true }); }
  poly(pts, { lw = 0.3, c, dash = false, fill = false, open = false, frame } = {}) { this.paths.push({ pts, closed: !open, curve: false, stroke: !fill, fill, lw, dash, c, frame }); return this; }
  rect(x1, y1, x2, y2, o) { return this.poly([[x1, y1], [x2, y1], [x2, y2], [x1, y2]], o); }
  circle(x, y, r, { lw = 0.3, c, fill = false } = {}) { const p = []; for (let i = 0; i < 32; i++) p.push([x + r * Math.cos(i * Math.PI / 16), y + r * Math.sin(i * Math.PI / 16)]); this.paths.push({ pts: p, closed: true, curve: true, circle: [x, y, r], stroke: !fill, fill, lw, dash: false, c }); return this; }
  /** Chữ có chân ở y; a: canh trái l, giữa m, phải r. Trả về khung chữ. */
  text(s, x, y, { h = 1.9, a = 'l', b = false, c } = {}) {
    if (!s) return null; const w = textWidth(s, h, b), k = a === 'r' ? w : a === 'm' ? w / 2 : 0;
    this.texts.push({ s, x: x - k, y, w, h, ang: 0, b, c, a, ax: x }); return [x - k, y - h, x - k + w, y];
  }
}
