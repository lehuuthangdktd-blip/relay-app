// Bản vẽ scan (ảnh, PDF chỉ chứa ảnh) và PDF có chữ vẽ bằng nét: đọc nét, đọc chữ từ hình ảnh rồi đưa vào chung luồng nhận dạng.
import SCAN_WORKER from 'embed:scan-worker';

const letters = raw => raw.texts.filter(t => /[A-Za-z0-9]/.test(t.s)).length;
/** 'anh': cả trang là ảnh; 'chu': nét vẽ có sẵn nhưng chữ là nét rời; false: không cần đọc ảnh. */
export function wantsScan(raw, page) {
  if (page.kind === 'dxf' || page.kind === 'mau') return false;
  if (page.scan || (raw.imageRatio > 0.45 && raw.paths.length < 120)) return 'anh';
  return letters(raw) < 8 && raw.paths.length > 150 ? 'chu' : false;
}

const phone = () => Math.min(screen.width, screen.height) < 700;
/** Số trang scan đọc cùng lúc: chừa một nhân cho giao diện, điện thoại ít bộ nhớ nên tối đa hai trang. */
export const lanes = () => Math.max(1, Math.min(phone() ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1));
let pool = [], seq = 0;
function hire() {
  const w = { t: new Worker(URL.createObjectURL(new Blob([SCAN_WORKER], { type: 'text/javascript' }))), wait: new Map() };
  w.t.onmessage = ({ data: d }) => { const q = w.wait.get(d.id); if (!q) return; if (d.say) return q.say?.(d.say, d.f); w.wait.delete(d.id); if (d.ok) q.ok(d.ok); else q.no(new Error(d.err)); };
  w.t.onerror = e => { for (const q of w.wait.values()) q.no(new Error(e.message || 'luồng đọc ảnh bị dừng')); w.wait.clear(); pool = pool.filter(z => z !== w); w.t.terminate(); };
  pool.push(w); return w;
}
function ask(msg, say) {
  const free = pool.reduce((a, b) => (!a || b.wait.size < a.wait.size ? b : a), null), w = free && (!free.wait.size || pool.length >= lanes()) ? free : hire();
  return new Promise((ok, no) => { const id = ++seq; w.wait.set(id, { ok, no, say }); w.t.postMessage({ id, ...msg }, [msg.g.buffer]); });
}
/** Trả lại bộ nhớ khi đã đọc xong bản vẽ hoặc người dùng mở bản vẽ khác. */
export function stopScan() { const old = pool; pool = []; for (const w of old) { w.t.terminate(); for (const q of w.wait.values()) q.no(new Error('dừng')); } }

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

export async function readScan(page, raw, { saved, keep, say } = {}) {
  const how = wantsScan(raw, page); let r = saved;
  if (!r || r.how !== how) {
    const cap = (phone() ? 12 : 24) * 1e6, area = page.w * page.h;
    // PDF: 300 điểm ảnh mỗi inch; ảnh: giữ cỡ gốc, ảnh nhỏ thì phóng gấp đôi cho nét đủ dày
    let s = page.kind === 'pdf' ? 300 / 72 : Math.max(page.w, page.h) < 2300 ? 2 : 1; s = Math.min(s, Math.sqrt(cap / area));
    page.rot = 0; say?.('chuẩn bị ảnh', 0.02);
    const im = await render(page, s), q = await ask({ ...im, only: how === 'chu' }, say), k = 1 / s, R = v => Math.round(v * k * 100) / 100;
    r = {
      how, rot: Math.round(q.rot * 1000) / 1000, unit: q.u * k, slack: q.slack * k,
      texts: q.texts.map(t => { const [x0, y0, x1, y1] = t.box, w = R(x1 - x0), h = R(y1 - y0); return t.up ? (t.down ? { s: t.s, x: R(x0), y: R(y0), w: h, h: w, ang: Math.PI / 2, c: t.c } : { s: t.s, x: R(x1), y: R(y1), w: h, h: w, ang: -Math.PI / 2, c: t.c }) : { s: t.s, x: R(x0), y: R(y1), w, h, ang: 0, c: t.c }; }),
      paths: q.paths.map(p => ({ ...p, pts: p.pts.map(([x, y]) => [R(x), R(y)]), lw: p.lw ? R(p.lw) : p.lw })),
    };
    keep?.(r);
  }
  if (r.how === 'anh') { page.rot = r.rot; return { ...raw, paths: r.paths, texts: r.texts, unit: r.unit, slack: r.slack, imageRatio: 1, read: 'anh' }; }
  // chữ vẽ bằng nét: bỏ các nét nằm gọn trong ô chữ, giữ nguyên nét vẽ còn lại
  const box = r.texts.map(t => (t.ang ? (t.ang > 0 ? [t.x, t.y, t.x + t.h, t.y + t.w] : [t.x - t.h, t.y - t.w, t.x, t.y]) : [t.x, t.y - t.h, t.x + t.w, t.y]));
  const cell = 20 * r.unit, G = new Map(); box.forEach((b, i) => { for (let X = Math.floor(b[0] / cell); X <= Math.floor(b[2] / cell); X++) for (let Y = Math.floor(b[1] / cell); Y <= Math.floor(b[3] / cell); Y++) { const k = X + ',' + Y; if (!G.has(k)) G.set(k, []); G.get(k).push(i); } });
  const paths = raw.paths.filter(p => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of p.pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return !(G.get(Math.floor((a + c) / 2 / cell) + ',' + Math.floor((b + d) / 2 / cell)) || []).some(i => inside([a, b, c, d], box[i], 0.2 * r.unit)); });
  return { ...raw, paths, texts: [...raw.texts, ...r.texts], unit: r.unit, read: 'chu' };
}
