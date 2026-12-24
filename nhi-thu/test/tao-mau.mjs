// Tạo file mẫu để dùng thử và để kiểm thử: PDF nét, DXF, ảnh scan giả lập. Chạy: node test/tao-mau.mjs (cần Playwright).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { sampleSheets } from '../src/app/sample.js';

const out = join(import.meta.dirname, '..', 'mau'), sheets = sampleSheets(), R = v => Math.round(v * 1000) / 1000;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const svg = r => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r.w} ${r.h}" width="${r.w}mm" height="${r.h}mm">${r.paths.map(p => `<path d="M${p.pts.map(q => q.map(R).join(' ')).join('L')}${p.closed ? 'Z' : ''}" fill="${p.fill ? '#111' : 'none'}" ${p.stroke ? `stroke="#111" stroke-width="${p.lw || 0.25}" stroke-linecap="round"` : ''} ${p.dash ? 'stroke-dasharray="3 2"' : ''}/>`).join('')}${r.texts.map(t => `<text transform="translate(${R(t.x)} ${R(t.y)}) rotate(${R(t.ang * 180 / Math.PI)})" font-family="Liberation Sans, Arial" font-size="${R(t.h / 0.716)}" textLength="${R(t.w)}" lengthAdjust="spacingAndGlyphs" fill="#111">${esc(t.s)}</text>`).join('')}</svg>`;

/** DXF R12 dạng ASCII, chữ có dấu ghi theo kiểu \\U+XXXX của AutoCAD. Mỗi tờ đặt cạnh nhau trong model. */
function dxf() {
  const L = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1015', '9', '$DWGCODEPAGE', '3', 'ANSI_1258', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'], put = (...a) => L.push(...a.map(String));
  sheets.forEach((r, i) => {
    const X = x => R(x + i * (r.w + 60)), Y = y => R(r.h - y);
    for (const p of r.paths) {
      const q = p.closed ? [...p.pts, p.pts[0]] : p.pts;
      if (p.fill && p.pts.length < 5) { const a = p.pts, b = a[3] || a[2]; put(0, 'SOLID', 8, 'NET', 10, X(a[0][0]), 20, Y(a[0][1]), 11, X(a[1][0]), 21, Y(a[1][1]), 12, X(b[0]), 22, Y(b[1]), 13, X(a[2][0]), 23, Y(a[2][1])); continue; }
      put(0, 'LWPOLYLINE', 8, p.fill ? 'CHAM' : 'NET', ...(p.dash ? [6, 'DASHED'] : []), 90, p.pts.length, 70, p.closed ? 1 : 0); for (const [x, y] of p.closed ? p.pts : q) put(10, X(x), 20, Y(y));
      if (p.fill) { put(0, 'HATCH', 8, 'CHAM', 2, 'SOLID', 70, 1, 71, 0, 91, 1, 92, 2, 72, 0, 73, 1, 93, p.pts.length); for (const [x, y] of p.pts) put(10, X(x), 20, Y(y)); }
    }
    for (const t of r.texts) put(0, 'TEXT', 8, 'CHU', 10, X(t.x), 20, Y(t.y), 40, R(t.h), 50, R(-t.ang * 180 / Math.PI), 1, [...t.s].map(c => (c.charCodeAt(0) > 126 ? '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') : c)).join(''));
  });
  put(0, 'ENDSEC', 0, 'EOF'); return L.join('\r\n') + '\r\n';
}

writeFileSync(join(out, 'ban-ve-mau.dxf'), dxf(), 'latin1');
const { chromium } = createRequire(import.meta.url)('playwright'), b = await chromium.launch(), p = await b.newPage();
await p.setContent(`<!doctype html><style>@page{size:420mm 297mm;margin:0}body{margin:0}svg{display:block;break-after:page}svg:last-child{break-after:auto}</style>${sheets.map(svg).join('')}`);
await p.pdf({ path: join(out, 'ban-ve-mau.pdf'), width: '420mm', height: '297mm', printBackground: true });
// ảnh scan giả lập: 200 điểm mỗi inch, lệch 0,7 độ, nhòe và nhiễu nhẹ
const jpg = await p.evaluate(async s => {
  const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); await im.decode();
  const w = 3307, h = 2339, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { alpha: false }); g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, w, h);
  g.filter = 'blur(0.7px)'; g.translate(w / 2, h / 2); g.rotate(0.7 * Math.PI / 180); g.drawImage(im, -w / 2, -h / 2, w, h); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'none';
  const d = g.getImageData(0, 0, w, h); let z = 7; for (let i = 0; i < d.data.length; i += 4) { z = (z * 48271) % 2147483647; const n = (z / 2147483647 - 0.5) * 26; for (let k = 0; k < 3; k++) d.data[i + k] = Math.max(0, Math.min(255, d.data[i + k] + n + 6)); }
  g.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', 0.72).split(',')[1];
}, svg(sheets[0]));
writeFileSync(join(out, 'ban-ve-mau-scan-to-1.jpg'), Buffer.from(jpg, 'base64'));
await b.close(); console.log('Đã tạo file mẫu trong', out);
