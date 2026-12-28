// Sơ đồ trích dưới dạng trang để xem trong khung nhìn, và các file để lưu: PDF, DXF, ảnh PNG.
import { toPdf } from '../core/out-pdf.js';
import { toDxf } from '../core/out-dxf.js';
import { other } from '../core/ink.js';
import { paintRaw } from './paint.js';

/** Chờ phông của ứng dụng sẵn sàng, nếu không chữ tiếng Việt vẽ lần đầu sẽ sai phông. */
const faces = () => Promise.all([400, 600].map(w => document.fonts?.load(`${w} 20px "Be Vietnam Pro"`, 'Aơđ'))).catch(() => {});
/** Trang cho khung nhìn. */
export const sheetPage = R => ({ w: R.w, h: R.h, kind: 'trich', label: 'Sơ đồ trích', async paint(ctx, t, signal) { await faces(); if (!signal?.aborted) paintRaw(ctx, R, t); } });

/** Nét của một chữ không có trong phông nhúng (chữ Hán), chụp từ phông của máy: mỗi điểm một bit, dùng cho PDF. */
function glyphBits(ch, bold) {
  const N = 96, wide = other(ch) / 1000, w = Math.ceil(N * wide), up = 0.86, c = document.createElement('canvas'); c.width = w; c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true }); g.font = `${bold ? 600 : 400} ${N}px sans-serif`; g.textBaseline = 'alphabetic'; const m = g.measureText(ch).width || w; g.setTransform(Math.min(1, w / m), 0, 0, 1, 0, 0); g.fillText(ch, 0, N * up);
  const d = g.getImageData(0, 0, w, N).data, row = Math.ceil(w / 8), bits = new Uint8Array(row * N); for (let y = 0; y < N; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 110) bits[y * row + (x >> 3)] |= 128 >> (x & 7);
  return { w, h: N, bits, up, wide };
}

export const pdfOf = async (R, title) => new Blob([await toPdf(R, { title, bitmap: glyphBits })], { type: 'application/pdf' });

/** Ảnh khoảng 200 điểm trên inch, giới hạn 16 triệu điểm vì điện thoại không tạo được ảnh lớn hơn. */
export async function pngOf(R) {
  await faces(); const s = Math.min(200 / 25.4, Math.sqrt(16e6 / (R.w * R.h))), c = document.createElement('canvas'); c.width = Math.round(R.w * s); c.height = Math.round(R.h * s);
  const g = c.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); paintRaw(g, R, { s, x: 0, y: 0 }); return new Promise(k => c.toBlob(k, 'image/png'));
}

/** File DXF. Khung của claude.ai không cho lưu đuôi .dxf nên ở đó phải bọc trong file ZIP. */
export function dxfOf(R, name, boxed) {
  const u8 = new TextEncoder().encode(toDxf(R)); return boxed ? [name + '.zip', new Blob([zipOf(name + '.dxf', u8)], { type: 'application/zip' })] : [name + '.dxf', new Blob([u8], { type: 'application/dxf' })];
}

let table;
function crc32(u8) { table ||= Uint32Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1; return i; }); let c = -1; for (const b of u8) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
/** ZIP chứa một file, không nén. */
export function zipOf(name, u8) {
  const N = new TextEncoder().encode(name), d = new Date(), crc = crc32(u8), le = (v, n) => Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** i) & 255);
  const same = [...le(20, 2), ...le(0x800, 2), ...le(0, 2), ...le(d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, 2), ...le(d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate(), 2), ...le(crc, 4), ...le(u8.length, 4), ...le(u8.length, 4), ...le(N.length, 2), ...le(0, 2)];
  const head = [...le(0x04034b50, 4), ...same, ...N], dir = [...le(0x02014b50, 4), ...le(20, 2), ...same, ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(0, 4), ...N];
  const end = [...le(0x06054b50, 4), ...le(0, 4), ...le(1, 2), ...le(1, 2), ...le(dir.length, 4), ...le(head.length + u8.length, 4), ...le(0, 2)], out = new Uint8Array(head.length + u8.length + dir.length + end.length);
  out.set(head); out.set(u8, head.length); out.set(dir, head.length + u8.length); out.set(end, head.length + u8.length + dir.length); return out;
}
