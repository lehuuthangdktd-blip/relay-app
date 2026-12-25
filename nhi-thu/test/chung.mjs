// Hàm dùng chung cho các bài kiểm thử: đưa bản vẽ qua đúng luồng nhận dạng của ứng dụng.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalize } from '../src/core/prims.js';
import { analyze } from '../src/core/analyze.js';
import { nameEverything } from '../src/core/naming.js';
import { buildModel, search } from '../src/core/model.js';
import { trace } from '../src/core/trace.js';
import { extractPdfPage } from '../src/core/pdf.js';
import { decodeDxf, parseDxf } from '../src/core/dxf.js';
import { sampleSheets } from '../src/app/sample.js';

export const MAU = join(import.meta.dirname, '..', 'mau');
export const edits = (e = {}) => ({ joins: [], cuts: [], tags: [], sources: [], ...e });
export const model = (raws, e) => buildModel(raws.map(r => nameEverything(analyze(normalize(structuredClone(r))))), edits(e));

export const fromSample = () => sampleSheets();
export const fromDxf = () => parseDxf(decodeDxf(new Uint8Array(readFileSync(join(MAU, 'ban-ve-mau.dxf')))));
export async function fromPdf() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(join(MAU, 'ban-ve-mau.pdf'))), verbosity: 0 }).promise, out = [];
  for (let i = 1; i <= doc.numPages; i++) out.push(await extractPdfPage(pdfjs, await doc.getPage(i), null));
  return out;
}

/** Các phần tử trên một đường, bỏ dây và cực không tên: "+110VDC > X1:1 > 1QF:1-2 > ... > YT1" */
export const line = p => p.steps.filter(s => s.kind !== 'seg').map(s => (s.kind === 'jump' ? `sang trang ${s.p + 1}` : (s.s || s.what || '?') + (s.pinIn && s.pinOut ? `:${s.pinIn}-${s.pinOut}` : ''))).join(' > ');
export function find(M, q) { const r = search(M, q); if (!r.length) throw new Error(`không tìm thấy ${q}`); return r[0]; }
export const run = (M, q) => trace(M, typeof q === 'string' ? find(M, q) : q, {});

/** DXF R12 dạng ASCII, chữ có dấu ghi theo kiểu \\U+XXXX của AutoCAD. Mỗi tờ đặt cạnh nhau trong model. */
export function dxfOf(sheets) {
  const R = v => Math.round(v * 1000) / 1000, L = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1015', '9', '$DWGCODEPAGE', '3', 'ANSI_1258', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'], put = (...a) => L.push(...a.map(String));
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
