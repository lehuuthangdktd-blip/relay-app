// Bộ đọc nhãn: mạng tích chập nhỏ, huấn luyện riêng cho nhãn bản vẽ điện (tên thiết bị, số chân, số dây).
// Trọng số nằm trong reader-data.js, tính toán hoàn toàn trên máy người dùng.
import DATA from './reader-data.js';

export const LINE = { h: 24, pad: 2, side: 4 }; // cỡ ảnh đầu vào: dòng chữ cao 20 điểm, chừa lề 2 điểm trên dưới, 4 điểm hai bên
const nets = new Map();

function load(DATA) {
  const bin = atob(DATA.w), q = new Int8Array(bin.length); for (let i = 0; i < q.length; i++) q[i] = (bin.charCodeAt(i) << 24) >> 24;
  let at = 0;
  // mỗi lớp: trọng số nguyên 8 bit nhân hệ số riêng của từng kênh ra
  const L = DATA.layers.map(d => { const [kh, kw, ci, co] = d.k, n = kh * kw * ci * co, w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = q[at + i] * d.s[Math.floor(i / (kh * kw * ci))]; at += n; return { ...d, kh, kw, ci, co, w, b: Float32Array.from(d.b) }; });
  const net = { L, ch: DATA.ch }; nets.set(DATA, net); return net;
}

/** Tích chập: x xếp theo [kênh][hàng][cột], w xếp theo [ra][vào][kh][kw]. */
function conv(x, H, W, l) {
  const { kh, kw, ci, co, w, b, vp, dil } = l, hp = (kw >> 1) * dil, oh = H + 2 * vp - kh + 1, y = new Float32Array(co * oh * W);
  for (let o = 0; o < co; o++) {
    const y0 = o * oh * W; y.fill(b[o], y0, y0 + oh * W);
    for (let c = 0; c < ci; c++) for (let j = 0; j < kh; j++) for (let i = 0; i < kw; i++) {
      const v = w[((o * ci + c) * kh + j) * kw + i]; if (v === 0) continue;
      const dx = i * dil - hp, a = Math.max(0, -dx), z = Math.min(W, W - dx);
      for (let r = 0; r < oh; r++) { const sr = r + j - vp; if (sr < 0 || sr >= H) continue; const S = (c * H + sr) * W + dx, D = y0 + r * W; for (let t = a; t < z; t++) y[D + t] += v * x[S + t]; }
    }
    if (l.relu) for (let i = y0; i < y0 + oh * W; i++) if (y[i] < 0) y[i] = 0;
  }
  return [y, oh, W];
}
function pool(x, C, H, W, ph, pw) {
  const h = Math.floor(H / ph), w = Math.floor(W / pw), y = new Float32Array(C * h * w).fill(-Infinity);
  for (let c = 0; c < C; c++) for (let r = 0; r < h * ph; r++) for (let t = 0; t < w * pw; t++) { const d = (c * h + Math.floor(r / ph)) * w + Math.floor(t / pw), v = x[(c * H + r) * W + t]; if (v > y[d]) y[d] = v; }
  return [y, h, w];
}

/** Đọc một ảnh dòng chữ {data,w,h}, nền 255, mực 0. Trả về { s, c, at }: chữ, độ tin cậy 0..100, vị trí từng ký tự (điểm ảnh). data: bộ trọng số, mặc định là bộ đọc bản scan. */
export function readLine(im, data = DATA) {
  const net = nets.get(data) || load(data);
  let H = im.h, W = im.w + (im.w & 1), x = new Float32Array(H * W); // số cột phải chẵn
  for (let r = 0; r < H; r++) for (let t = 0; t < im.w; t++) x[r * W + t] = (255 - im.data[r * im.w + t]) / 255;
  for (const l of net.L) { [x, H, W] = conv(x, H, W, l); if (l.pool) [x, H, W] = pool(x, l.co, H, W, ...l.pool); }
  const C = net.ch.length + 1; let s = '', p = 0, lp = 0, n = 0, worst = 1; const at = [];
  for (let t = 0; t < W; t++) {
    let m = -Infinity, k = 0, z = 0; for (let c = 0; c < C; c++) { const v = x[c * W + t]; if (v > m) { m = v; k = c; } }
    for (let c = 0; c < C; c++) z += Math.exp(x[c * W + t] - m);
    const q = 1 / z;
    if (k && k === p) { if (q > at[at.length - 1].q) at[at.length - 1].q = q; } else if (k) { s += net.ch[k - 1]; at.push({ x: 2 * t + 1, q }); }
    p = k;
  }
  for (const a of at) { lp += a.q; n++; worst = Math.min(worst, a.q); }
  return { s, c: n ? Math.round(100 * Math.min(worst + 0.15 * (lp / n - worst), 1)) : 0, at };
}
