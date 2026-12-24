// Khung xem bản vẽ: kéo, phóng to, chụm hai ngón. Bản vẽ được vẽ lại sắc nét sau mỗi lần dừng thao tác.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Viewer {
  constructor(stage, { overlay, onTap, onView }) {
    this.el = stage; this.base = stage.querySelector('#base'); this.over = stage.querySelector('#over');
    this.cb = { overlay, onTap, onView };
    this.t = { s: 1, x: 0, y: 0 }; this.inset = { l: 0, t: 0, r: 0, b: 0 };
    this.low = new Map(); this.page = null; this.fitted = true;
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(stage);
    this.bind(); this.resize();
  }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight, d = Math.min(3, window.devicePixelRatio || 1);
    if (!w || !h) return;
    const cx = this.W ? (this.W / 2 - this.t.x) / this.t.s : 0, cy = this.H ? (this.H / 2 - this.t.y) / this.t.s : 0;
    this.W = w; this.H = h; this.d = d;
    for (const c of [this.base, this.over]) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    if (this.fitted) this.fit(this.lastBox, { ...this.lastOpt, ms: 0 }); else { this.t.x = w / 2 - cx * this.t.s; this.t.y = h / 2 - cy * this.t.s; }
    this.changed();
  }

  setPage(page) {
    if (this.page === page) return;
    this.page = page; this.hi = null; this.job?.abort(); this.anim = null;
    this.lastBox = null;
    if (page) this.makeLow(page);
    this.changed();
  }

  /** Ảnh toàn trang độ phân giải vừa, dùng làm nền trong lúc kéo và phóng. */
  async makeLow(page) {
    if (this.low.has(page)) { const v = this.low.get(page); this.low.delete(page); this.low.set(page, v); return; }
    const s = Math.min(1800 / Math.max(page.w, page.h), 4), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(page.w * s)); c.height = Math.max(1, Math.round(page.h * s));
    const g = c.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    const it = { canvas: c, s, ready: false }; this.low.set(page, it);
    while (this.low.size > 6) this.low.delete(this.low.keys().next().value);
    try { await page.paint(g, { s, x: 0, y: 0 }, new AbortController().signal); it.ready = true; } catch (e) { this.low.delete(page); }
    if (this.page === page) this.changed();
  }

  /** Trang vừa được nắn, xoay: bỏ ảnh cũ và vẽ lại. */
  drop(page) { this.low.delete(page); if (this.page !== page) return; this.job?.abort(); this.hi = null; this.makeLow(page); if (page.turn) this.fit(null, { ms: 0 }); }

  changed() {
    if (!this.raf) this.raf = requestAnimationFrame(now => { this.raf = 0; if (this.anim) this.tick(now); this.draw(); this.cb.onView?.(this.t); });
    clearTimeout(this.idle); this.idle = setTimeout(() => this.sharpen(), 140);
  }

  draw() {
    const g = this.base.getContext('2d', { alpha: false }), d = this.d, { s, x, y } = this.t, p = this.page;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = getComputedStyle(this.el).backgroundColor; g.fillRect(0, 0, this.base.width, this.base.height);
    const o = this.over.getContext('2d'); o.setTransform(d, 0, 0, d, 0, 0); o.clearRect(0, 0, this.W, this.H);
    if (!p) return;
    const X = x * d, Y = y * d, w = p.w * s * d, h = p.h * s * d;
    g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 14 * d; g.shadowOffsetY = 3 * d; g.fillStyle = '#fff'; g.fillRect(X, Y, w, h); g.restore();
    g.save(); g.beginPath(); g.rect(X, Y, w, h); g.clip(); g.imageSmoothingQuality = 'high';
    const l = this.low.get(p); if (l) g.drawImage(l.canvas, X, Y, w, h);
    const q = this.hi; if (q && q.page === p) { const k = s / q.t.s; g.drawImage(q.canvas, Math.round((x - q.t.x * k) * d * 100) / 100, Math.round((y - q.t.y * k) * d * 100) / 100, q.canvas.width * k, q.canvas.height * k); }
    g.restore();
    this.cb.overlay?.(o, this.t, this.W, this.H);
  }

  /** Vẽ lại phần đang nhìn ở đúng độ phân giải màn hình. */
  async sharpen() {
    const p = this.page, d = this.d; if (!p || this.anim) return;
    const t = { ...this.t }, l = this.low.get(p);
    if (l?.ready && t.s * d <= l.s * 1.02) return;
    if (this.hi && this.hi.page === p && this.hi.t.s === t.s && this.hi.t.x === t.x && this.hi.t.y === t.y && this.hi.canvas.width === this.base.width && this.hi.canvas.height === this.base.height) return;
    this.job?.abort(); const job = (this.job = new AbortController());
    const c = document.createElement('canvas'); c.width = this.base.width; c.height = this.base.height;
    const g = c.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    try { await p.paint(g, { s: t.s * d, x: t.x * d, y: t.y * d }, job.signal); } catch (e) { return; }
    if (job.signal.aborted || this.page !== p) return;
    this.hi = { page: p, canvas: c, t }; if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
  }

  // ---- phép biến đổi ----
  limit() { const p = this.page; return p ? [0.4 * Math.min(this.W / p.w, this.H / p.h), 60 * Math.max(this.W / p.w, this.H / p.h)] : [0.1, 10]; }
  keep() { // không để bản vẽ trôi hẳn ra ngoài
    const p = this.page; if (!p) return; const m = 60, t = this.t;
    t.x = Math.min(this.W - m, Math.max(m - p.w * t.s, t.x)); t.y = Math.min(this.H - m, Math.max(m - p.h * t.s, t.y));
  }
  zoomAt(f, cx, cy) {
    const [a, b] = this.limit(), s = Math.min(b, Math.max(a, this.t.s * f)), k = s / this.t.s;
    this.t.x = cx - (cx - this.t.x) * k; this.t.y = cy - (cy - this.t.y) * k; this.t.s = s; this.fitted = false; this.anim = null; this.keep(); this.changed();
  }
  zoom(f) { const i = this.inset; this.zoomAt(f, (i.l + this.W - i.r) / 2, (i.t + this.H - i.b) / 2); }
  /** Đưa vùng box (đơn vị bản vẽ) vào giữa phần nhìn thấy. */
  fit(box, { pad = 18, max = Infinity, min = 0, ms = 280 } = {}) {
    const p = this.page; if (!p || !this.W) return;
    const i = this.inset, W = Math.max(60, this.W - i.l - i.r - 2 * pad), H = Math.max(60, this.H - i.t - i.b - 2 * pad), b = box || [0, 0, p.w, p.h];
    const s = Math.max(min, Math.min(max, W / Math.max(1e-6, b[2] - b[0]), H / Math.max(1e-6, b[3] - b[1])));
    this.fitted = true; this.lastBox = box; this.lastOpt = { pad, max, min };
    this.go({ s, x: i.l + pad + W / 2 - (b[0] + b[2]) / 2 * s, y: i.t + pad + H / 2 - (b[1] + b[3]) / 2 * s }, ms);
  }
  go(t, ms) {
    if (!ms || calm() || document.hidden) { this.t = t; this.anim = null; this.changed(); return; }
    this.anim = { a: { ...this.t }, b: t, t0: performance.now(), ms }; this.changed();
  }
  tick(now) {
    const { a, b, t0, ms } = this.anim, k = Math.min(1, Math.max(0, (now - t0) / ms)), e = 1 - (1 - k) ** 3;
    const s = a.s * (b.s / a.s) ** e, f = Math.abs(b.s - a.s) < 1e-9 ? e : (s - a.s) / (b.s - a.s); // giữ tâm chuyển động đều khi vừa phóng vừa kéo
    this.t = { s, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    if (k >= 1) { this.t = b; this.anim = null; }
    this.changed();
  }
  toPage(x, y) { return [(x - this.t.x) / this.t.s, (y - this.t.y) / this.t.s]; }

  // ---- thao tác ----
  bind() {
    const el = this.over, P = new Map(); let start = null, moved = false, last = null;
    const pos = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    el.addEventListener('pointerdown', e => {
      if (e.button > 1) return;
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* con trỏ đã nhả */ }
      P.set(e.pointerId, pos(e)); if (P.size === 1) { start = { ...pos(e), t: Date.now() }; moved = false; } else moved = true;
      last = null; this.anim = null;
    });
    el.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return;
      const q = pos(e), o = P.get(e.pointerId);
      if (P.size === 1) {
        if (!moved && Math.hypot(q.x - start.x, q.y - start.y) < 6) return;
        if (!moved) { moved = true; P.set(e.pointerId, q); el.classList.add('drag'); return; }
        this.t.x += q.x - o.x; this.t.y += q.y - o.y; this.fitted = false; this.keep(); this.changed(); P.set(e.pointerId, q); return;
      }
      P.set(e.pointerId, q);
      const [a, b] = [...P.values()], c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
      if (last) { this.t.x += c.x - last.x; this.t.y += c.y - last.y; this.zoomAt(c.d / last.d, c.x, c.y); }
      last = c;
    });
    const up = e => {
      if (!P.has(e.pointerId)) return;
      const q = pos(e); P.delete(e.pointerId); last = null; el.classList.remove('drag');
      if (!moved && e.type === 'pointerup' && Date.now() - start.t < 700) { const [x, y] = this.toPage(q.x, q.y); this.cb.onTap?.(x, y, q); }
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => {
      e.preventDefault(); const q = pos(e);
      // bàn di chuột: vuốt hai ngón để kéo, chụm để phóng; con lăn chuột: phóng tại vị trí trỏ như phần mềm CAD
      const pad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || (Math.abs(e.deltaY) < 40 && !Number.isInteger(e.deltaY / 4)));
      if (pad) { this.t.x -= e.deltaX; this.t.y -= e.deltaY; this.fitted = false; this.anim = null; this.keep(); this.changed(); }
      else this.zoomAt(Math.exp(-(e.deltaMode ? e.deltaY * 33 : e.deltaY) * (e.ctrlKey ? 0.01 : 0.0018)), q.x, q.y);
    }, { passive: false });
  }
}
