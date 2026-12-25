// Bản vẽ scan (ảnh, PDF chỉ chứa ảnh) và PDF có chữ vẽ bằng nét: đọc nét, đọc chữ từ hình ảnh rồi đưa vào chung luồng nhận dạng.
import { scaleFlat, turnRaw } from '../core/flat.js';
import SCAN_WORKER from 'embed:scan-worker';

const letters = raw => raw.texts.filter(t => /[A-Za-z0-9]/.test(t.s)).length;
/** 'anh': cả trang là ảnh; 'chu': nét vẽ có sẵn nhưng không có chữ nào đọc được; false: không cần đọc ảnh. */
export function wantsScan(raw, page) {
  if (page.kind === 'dxf' || page.kind === 'mau') return false;
  if (page.scan || (raw.imageRatio > 0.45 && raw.paths.length < 120)) return 'anh';
  return letters(raw) < 8 && raw.paths.length > 150 ? 'chu' : false;
}

const phone = () => Math.min(screen.width, screen.height) < 700;
/** Số trang scan đọc cùng lúc: chừa một nhân cho giao diện, điện thoại ít bộ nhớ nên tối đa hai trang. */
export const lanes = () => Math.max(1, Math.min(phone() ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1));
let pool = [], pen = null, seq = 0;
function start() {
  const w = { t: new Worker(URL.createObjectURL(new Blob([SCAN_WORKER], { type: 'text/javascript' }))), wait: new Map() };
  w.t.onmessage = ({ data: d }) => { const q = w.wait.get(d.id); if (!q) return; if (d.say) return q.say?.(d.say, d.f); w.wait.delete(d.id); if (d.ok) q.ok(d.ok); else q.no(new Error(d.err)); };
  w.t.onerror = e => { for (const q of w.wait.values()) q.no(new Error(e.message || 'luồng đọc ảnh bị dừng')); w.wait.clear(); pool = pool.filter(z => z !== w); if (pen === w) pen = null; w.t.terminate(); };
  return w;
}
const send = (w, msg, say, move = []) => new Promise((ok, no) => { const id = ++seq; w.wait.set(id, { ok, no, say }); w.t.postMessage({ id, ...msg }, move); });
function ask(msg, say) {
  const free = pool.reduce((a, b) => (!a || b.wait.size < a.wait.size ? b : a), null); let w = free && (!free.wait.size || pool.length >= lanes()) ? free : null; if (!w) pool.push(w = start());
  return send(w, msg, say, [msg.g.buffer]);
}
/**
 * Đọc chữ vẽ bằng nét trên trang vector. Chỉ dùng một luồng, giữ bảng nhớ ký tự chung cho cả bản vẽ; memo là bảng nhớ đã lưu lần trước.
 * Trả về { texts, drop } hoặc null khi trang không có chữ kiểu này. last: đọc lại lần cuối theo bảng nhớ đầy đủ.
 */
export async function readNet(raw, page, { memo, last } = {}) {
  const fresh = !pen; pen ||= start(); const paths = raw.paths.map(p => ({ pts: p.pts, closed: p.closed, fill: p.fill, stroke: p.stroke, lw: p.lw, dash: p.dash }));
  return (await send(pen, { net: { raw: { w: raw.w, h: raw.h, paths, texts: raw.texts }, page, last, memo: fresh ? memo : null } })).r || null;
}
/** Sau khi đọc hết các trang: { redo: các trang cần viết lại chữ, book: bảng nhớ để lưu }. */
export const endNet = async () => (pen ? send(pen, { net: {} }) : { redo: [], book: null });
/** Trả lại bộ nhớ khi đã đọc xong bản vẽ hoặc người dùng mở bản vẽ khác. */
export function stopScan() { const old = pen ? [...pool, pen] : pool; pool = []; pen = null; for (const w of old) { w.t.terminate(); for (const q of w.wait.values()) q.no(new Error('dừng')); } }

/** Vẽ trang ra ảnh xám theo từng dải ngang, để không vượt giới hạn canvas của điện thoại. */
async function render(page, s) {
  const w = Math.round(page.w * s), h = Math.round(page.h * s), g = new Uint8Array(w * h), band = 1024, c = document.createElement('canvas');
  c.width = w; c.height = Math.min(band, h); const x = c.getContext('2d', { alpha: false, willReadFrequently: true });
  for (let y = 0; y < h; y += band) {
    const n = Math.min(band, h - y); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, w, c.height);
    await page.paint(x, { s, x: 0, y: -y }, new AbortController().signal); x.setTransform(1, 0, 0, 1, 0, 0);
    const d = x.getImageData(0, 0, w, n).data; for (let i = 0, k = y * w; i < n * w; i++, k++) g[k] = (d[4 * i] * 77 + d[4 * i + 1] * 151 + d[4 * i + 2] * 28) >> 8;
  }
  c.width = c.height = 0; return { g, w, h };
}

const inside = (b, t, m) => b[0] >= t[0] - m && b[1] >= t[1] - m && b[2] <= t[2] + m && b[3] <= t[3] + m;

const VER = 5; // đổi khi cách đọc ảnh thay đổi, để kết quả đã nhớ từ bản cũ được đọc lại
const limit = () => (phone() ? 12 : 24) * 1e6; // số điểm ảnh tối đa đem đi đọc

/** Ảnh chụp bị méo phối cảnh: dựng ảnh đã nắn để hiển thị khớp với nét và chữ đọc được. */
async function flatten(page, H) {
  const s = Math.min(page.kind === 'pdf' ? 300 / 72 : 1, Math.sqrt(limit() / (page.w0 * page.h0))), w = Math.round(page.w0 * s), h = Math.round(page.h0 * s), c = document.createElement('canvas');
  c.width = w; c.height = h; const x = c.getContext('2d', { alpha: false, willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  await page.paint(x, { s, x: 0, y: 0 }, new AbortController().signal); x.setTransform(1, 0, 0, 1, 0, 0);
  const q = await ask({ g: x.getImageData(0, 0, w, h).data, w, h, H: scaleFlat(H, s) }); x.putImageData(new ImageData(q.g, w, h), 0, 0);
  const blob = await new Promise(k => c.toBlob(k, 'image/jpeg', 0.92)); c.width = c.height = 0; if (!blob) throw new Error('không dựng được ảnh đã nắn');
  return { blob, k: s };
}

/** Đọc trang bằng hình ảnh. turn: chiều xoay người dùng chọn, bỏ trống thì tự nhận theo chiều đọc của chữ. */
export async function readScan(page, raw, { saved, keep, say, turn } = {}) {
  const how = wantsScan(raw, page); let r = saved;
  page.rot = page.turn = 0; page.flat = null;
  if (!r || r.v !== VER || r.how !== how || (turn != null && r.turn !== turn)) {
    // PDF: 300 điểm ảnh mỗi inch; ảnh: giữ cỡ gốc, ảnh nhỏ thì phóng lên tối đa gấp đôi cho nét đủ dày
    const side = Math.max(page.w, page.h); let s = page.kind === 'pdf' ? 300 / 72 : side < 2800 ? Math.min(2, 3900 / side) : 1; s = Math.min(s, Math.sqrt(limit() / (page.w * page.h)));
    say?.('chuẩn bị ảnh', 0.02);
    const im = await render(page, s), q = await ask({ ...im, only: how === 'chu', turn }, say), k = 1 / s, R = v => Math.round(v * k * 100) / 100;
    r = {
      v: VER, how, turn: q.turn, rot: Math.round(q.rot * 1000) / 1000, flat: q.H && scaleFlat(q.H, k), unit: q.u * k, slack: q.slack * k,
      texts: q.texts.map(t => { const [x0, y0, x1, y1] = t.box, w = R(x1 - x0), h = R(y1 - y0); return t.up ? (t.down ? { s: t.s, x: R(x0), y: R(y0), w: h, h: w, ang: Math.PI / 2, c: t.c } : { s: t.s, x: R(x1), y: R(y1), w: h, h: w, ang: -Math.PI / 2, c: t.c }) : { s: t.s, x: R(x0), y: R(y1), w, h, ang: 0, c: t.c }; }),
      marks: how === 'chu' ? q.texts.flatMap(t => (t.marks || []).map(b => b.map(R))) : undefined, // dấu gạch dưới, nằm ngoài ô chữ
      paths: q.paths.map(p => ({ ...p, pts: p.pts.map(([x, y]) => [R(x), R(y)]), lw: p.lw ? R(p.lw) : p.lw })),
    };
    keep?.(r);
  }
  if (r.flat) page.flat = await flatten(page, r.flat);
  page.rot = r.rot; page.turn = r.turn;
  if (how === 'anh') return { ...raw, w: page.w, h: page.h, paths: r.paths, texts: r.texts, unit: r.unit, slack: r.slack, imageRatio: 1, read: 'anh' };
  raw = turnRaw(raw, r.turn);
  // chữ vẽ bằng nét: bỏ các nét nằm gọn trong ô chữ, giữ nguyên nét vẽ còn lại
  const box = r.texts.map(t => (t.ang ? (t.ang > 0 ? [t.x, t.y, t.x + t.h, t.y + t.w] : [t.x - t.h, t.y - t.w, t.x, t.y]) : [t.x, t.y - t.h, t.x + t.w, t.y])).concat(r.marks || []);
  const cell = 20 * r.unit, G = new Map(); box.forEach((b, i) => { for (let X = Math.floor(b[0] / cell); X <= Math.floor(b[2] / cell); X++) for (let Y = Math.floor(b[1] / cell); Y <= Math.floor(b[3] / cell); Y++) { const k = X + ',' + Y; if (!G.has(k)) G.set(k, []); G.get(k).push(i); } });
  const paths = raw.paths.filter(p => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of p.pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return !(G.get(Math.floor((a + c) / 2 / cell) + ',' + Math.floor((b + d) / 2 / cell)) || []).some(i => inside([a, b, c, d], box[i], 0.2 * r.unit)); });
  return { ...raw, paths, texts: [...raw.texts, ...r.texts], unit: r.unit, read: 'chu' };
}
