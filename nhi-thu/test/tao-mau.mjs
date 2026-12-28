// Tạo file mẫu để dùng thử và để kiểm thử: PDF nét, DXF, ảnh scan giả lập, sơ đồ trích của cuộn cắt YT1.
// Chạy: node test/tao-mau.mjs (cần Playwright). Chỉ tạo lại sơ đồ trích: node test/tao-mau.mjs trich
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { sampleSheets } from '../src/app/sample.js';
import { dxfOf, find, fromSample, model } from './chung.mjs';
import { extract } from '../src/core/extract.js';
import { headOf, sketch } from '../src/core/sketch.js';
import { toPdf } from '../src/core/out-pdf.js';
import { toDxf } from '../src/core/out-dxf.js';

const out = join(import.meta.dirname, '..', 'mau'), sheets = sampleSheets(), R = v => Math.round(v * 1000) / 1000;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const svg = r => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r.w} ${r.h}" width="${r.w}mm" height="${r.h}mm">${r.paths.map(p => `<path d="M${p.pts.map(q => q.map(R).join(' ')).join('L')}${p.closed ? 'Z' : ''}" fill="${p.fill ? '#111' : 'none'}" ${p.stroke ? `stroke="#111" stroke-width="${p.lw || 0.25}" stroke-linecap="round"` : ''} ${p.dash ? 'stroke-dasharray="3 2"' : ''}/>`).join('')}${r.texts.map(t => `<text transform="translate(${R(t.x)} ${R(t.y)}) rotate(${R(t.ang * 180 / Math.PI)})" font-family="Liberation Sans, Arial" font-size="${R(t.h / 0.716)}" textLength="${R(t.w)}" lengthAdjust="spacingAndGlyphs" fill="#111">${esc(t.s)}</text>`).join('')}</svg>`;

{ // sơ đồ trích: đúng như bấm "Vẽ sơ đồ trích" trong ứng dụng
  const M = model(fromSample()), G = extract(M, find(M, 'YT1')), H = headOf(M, G), d = new Date(), z = n => String(n).padStart(2, '0');
  const S = sketch(M, G, { ...H, file: 'Bản vẽ mẫu, số liệu tự đặt', date: `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()}` });
  writeFileSync(join(out, 'so-do-trich-yt1.pdf'), await toPdf(S, { title: H.title })); writeFileSync(join(out, 'so-do-trich-yt1.dxf'), toDxf(S), 'latin1');
}
if (process.argv[2] === 'trich') { console.log('Đã tạo sơ đồ trích trong', out); process.exit(); }

writeFileSync(join(out, 'ban-ve-mau.dxf'), dxfOf(sheets), 'latin1');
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
