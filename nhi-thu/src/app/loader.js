// Mở file bản vẽ (PDF, DXF, ảnh) thành danh sách trang dùng chung. Mọi việc chạy trong trình duyệt, không gửi file đi đâu.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import { extractPdfPage } from '../core/pdf.js';
import { decodeDxf, parseDxf } from '../core/dxf.js';
import { paintRaw } from './paint.js';
import { SAMPLE_NAME, sampleSheets } from './sample.js';
import PDF_WORKER from 'embed:pdf-worker';
import PDF_DATA from 'embed:pdf-data';

pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([PDF_WORKER], { type: 'text/javascript' }));
const bytesOf = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
// bảng mã chữ Trung Quốc và bộ giải nén ảnh scan nhúng sẵn, không phải tải từ mạng
class CMaps { async fetch({ name }) { const d = PDF_DATA[name + '.bcmap']; if (!d) throw new Error('CMap ' + name); return { cMapData: bytesOf(d), isCompressed: true }; } }
class Wasm { async fetch({ filename }) { const d = PDF_DATA[filename]; if (!d) throw new Error('wasm ' + filename); return bytesOf(d); } }

export class FileError extends Error {}

const ext = n => (/\.([a-z0-9]+)$/i.exec(n) || ['', ''])[1].toLowerCase();
const MSG = {
  dwg: 'File DWG chưa đọc trực tiếp được. Trong AutoCAD, dùng lệnh DXFOUT để lưu thành DXF, hoặc in bằng máy in "DWG To PDF.pc3" rồi mở file đó.',
  tif: 'Trình duyệt không đọc được ảnh TIFF. Hãy chuyển sang PDF hoặc PNG rồi mở lại.',
  heic: 'Trình duyệt không đọc được ảnh HEIC. Hãy chuyển sang JPG rồi mở lại.',
};
MSG.dwt = MSG.dwg; MSG.tiff = MSG.tif; MSG.heif = MSG.heic;

/** Mã nhận dạng của nội dung file, để nhớ các chỉnh sửa tay theo đúng bản vẽ. */
export function hashOf(list) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const u8 of list) for (let i = 0; i < u8.length; i++) { const c = u8[i]; a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36) + '-' + list.reduce((s, x) => s + x.length, 0).toString(36);
}

/** Phép xoay trang scan quanh tâm để nét vẽ nằm ngang, thẳng đứng. page.rot tính bằng độ, do bước nhận dạng ảnh đặt. */
function turn(p, t) { const a = -p.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), X = p.w / 2 * t.s + t.x, Y = p.h / 2 * t.s + t.y; return [c, s, -s, c, X - c * X + s * Y, Y - s * X - c * Y]; }

/** files: [{ name, bytes }]. Trả về { id, name, files, pages, close }. */
export async function openFiles(files, { askPassword } = {}) {
  files = [...files].sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
  const pages = [], closers = [], many = files.length > 1;
  for (const f of files) {
    const e = ext(f.name), head = String.fromCharCode(...f.bytes.slice(0, 1024));
    const label = many ? f.name.replace(/\.[^.]+$/, '') : '';
    if (head.includes('%PDF-')) await openPdf(f, label, pages, closers, askPassword);
    else if (/^AC10\d\d/.test(head) || e === 'dwg' || e === 'dwt') throw new FileError(MSG.dwg);
    else if (e === 'dxf' || /^\s*0\s*[\r\n]+SECTION/.test(head) || /^AutoCAD Binary DXF/.test(head)) openDxf(f, label, pages);
    else if (MSG[e]) throw new FileError(MSG[e]);
    else await openImage(f, label, pages);
  }
  if (!pages.length) throw new FileError('File không có trang nào.');
  return { id: hashOf(files.map(f => f.bytes)), name: many ? `${files[0].name} và ${files.length - 1} file khác` : files[0].name, files, pages, close: () => closers.forEach(c => c()) };
}

async function openPdf(f, label, pages, closers, askPassword) {
  const task = pdfjs.getDocument({ data: f.bytes.slice(), isEvalSupported: false, enableXfa: false, CMapReaderFactory: CMaps, WasmFactory: Wasm, verbosity: 0 });
  let asked = 0;
  task.onPassword = (update, why) => { if (!askPassword || asked++ > 4) { task.destroy(); return; } askPassword(f.name, why === 2).then(p => (p == null ? task.destroy() : update(p))); };
  let pdf;
  try { pdf = await task.promise; } catch (e) {
    if (/password|destroy|abort/i.test(e?.name + e?.message)) throw new FileError('File PDF có mật khẩu, chưa mở được.');
    throw new FileError('Không đọc được file PDF này. File có thể bị hỏng hoặc tải chưa xong.');
  }
  closers.push(() => task.destroy());
  const oc = await pdf.getOptionalContentConfig().catch(() => null);
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i), vp = pg.getViewport({ scale: 1 });
    pages.push({
      kind: 'pdf', w: vp.width, h: vp.height, label,
      async paint(ctx, t, signal) {
        const r = pg.render({ canvasContext: ctx, canvas: ctx.canvas, viewport: pg.getViewport({ scale: t.s, offsetX: t.x, offsetY: t.y }), transform: this.rot ? turn(this, t) : undefined, optionalContentConfigPromise: Promise.resolve(oc) });
        signal?.addEventListener('abort', () => r.cancel()); await r.promise;
      },
      async read() { const raw = await extractPdfPage(pdfjs, pg, oc); return raw; },
    });
  }
}

function openDxf(f, label, pages) {
  let sheets;
  try { sheets = parseDxf(decodeDxf(f.bytes)); } catch (e) { throw new FileError(e.message === 'dxf-binary' ? 'Đây là DXF nhị phân. Trong AutoCAD, khi lưu DXF hãy chọn kiểu ASCII.' : 'Không đọc được file DXF này.'); }
  if (!sheets.length) throw new FileError('File DXF không có nét vẽ nào trong không gian model hoặc layout.');
  for (const raw of sheets) pages.push(rawPage(raw, label, 'dxf'));
}
const rawPage = (raw, label, kind) => ({ kind, w: raw.w, h: raw.h, label: [label, raw.label].filter(Boolean).join(', '), async paint(ctx, t) { paintRaw(ctx, raw, t); }, async read() { return raw; } });

async function openImage(f, label, pages) {
  let bmp;
  try { bmp = await createImageBitmap(new Blob([f.bytes]), { imageOrientation: 'from-image' }); } catch (e) { throw new FileError(`Không mở được "${f.name}". Ứng dụng đọc được PDF, DXF và ảnh PNG, JPG.`); }
  pages.push({
    kind: 'image', w: bmp.width, h: bmp.height, label, scan: true,
    async paint(ctx, t) { ctx.save(); if (this.rot) ctx.setTransform(...turn(this, t)); else ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.transform(t.s, 0, 0, t.s, t.x, t.y); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, 0, 0); ctx.restore(); },
    async read() { return { w: bmp.width, h: bmp.height, paths: [], texts: [], imageRatio: 1 }; },
  });
}

export function openSample() {
  return { id: 'mau', name: SAMPLE_NAME, sample: true, files: [], pages: sampleSheets().map(r => rawPage(r, '', 'mau')), close() {} };
}
