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
