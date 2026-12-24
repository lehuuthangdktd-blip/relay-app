// Đọc nét vẽ và chữ từ một trang PDF vector (qua pdf.js) về cấu trúc thô dùng chung với DXF.
// Cấu trúc thô: { w, h, paths: [{pts, closed, curve, stroke, fill, lw, dash}], texts: [...], imageArea }

const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const isWhite = c => typeof c === 'string' && /^#f[a-f0-9]f[a-f0-9]f[a-f0-9]$/i.test(c);

/** Tách chuỗi lệnh vẽ thành các đường con, đường cong được chia nhỏ thành điểm. */
function subpaths(buf, m, out) {
  const px = (x, y) => m[0] * x + m[2] * y + m[4], py = (x, y) => m[1] * x + m[3] * y + m[5];
  let cur = null, cx = 0, cy = 0, sx = 0, sy = 0;
  const flush = () => { if (cur && cur.pts.length) out.push(cur); cur = null; };
  const open = () => { if (!cur) cur = { pts: [[px(cx, cy), py(cx, cy)]], closed: false, curve: false, line: false }; };
  for (let i = 0; i < buf.length;) {
    const op = buf[i++];
    if (op === 0) { flush(); cx = sx = buf[i++]; cy = sy = buf[i++]; open(); }
    else if (op === 1) { open(); cx = buf[i++]; cy = buf[i++]; cur.pts.push([px(cx, cy), py(cx, cy)]); cur.line = true; }
    else if (op === 2 || op === 3) {
      open();
      let x1 = buf[i++], y1 = buf[i++], x2 = buf[i++], y2 = buf[i++], x3, y3;
      if (op === 3) { // bậc hai -> bậc ba
        x3 = x2; y3 = y2;
        const qx = x1, qy = y1;
        x1 = cx + 2 / 3 * (qx - cx); y1 = cy + 2 / 3 * (qy - cy);
        x2 = x3 + 2 / 3 * (qx - x3); y2 = y3 + 2 / 3 * (qy - y3);
      } else { x3 = buf[i++]; y3 = buf[i++]; }
      const N = 6;
      for (let k = 1; k <= N; k++) {
        const t = k / N, s = 1 - t;
        const x = s * s * s * cx + 3 * s * s * t * x1 + 3 * s * t * t * x2 + t * t * t * x3;
        const y = s * s * s * cy + 3 * s * s * t * y1 + 3 * s * t * t * y2 + t * t * t * y3;
        cur.pts.push([px(x, y), py(x, y)]);
      }
      cx = x3; cy = y3; cur.curve = true;
    } else if (op === 4) { if (cur) cur.closed = true; flush(); cx = sx; cy = sy; }
    else break;
  }
  flush();
}

export async function extractPdfPage(pdfjs, page, ocConfig) {
  const { OPS } = pdfjs;
  const vp = page.getViewport({ scale: 1 });
  const [ol, tc, annots] = await Promise.all([
    page.getOperatorList(), page.getTextContent(), page.getAnnotations().catch(() => []),
  ]);
  const strokeOps = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const fillOps = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke, OPS.rawFillPath]);

  const paths = [];
  let st = { m: vp.transform.slice(), lw: 1, dash: false, sc: '#000000', fc: '#000000', clip: null };
  const stack = [];
  let pendingClip = false, annot = 0, imageArea = 0, hidden = 0;
  const mc = [];
  const push = () => stack.push({ ...st });
  const pop = () => { if (stack.length) st = stack.pop(); };

  const { fnArray, argsArray } = ol;
  for (let i = 0; i < fnArray.length; i++) {
    const a = argsArray[i];
    switch (fnArray[i]) {
      case OPS.save: push(); break;
      case OPS.restore: pop(); break;
      case OPS.transform: st.m = mul(st.m, a); break;
      case OPS.paintFormXObjectBegin: push(); if (a[0]) st.m = mul(st.m, a[0]); break;
      case OPS.paintFormXObjectEnd: pop(); break;
      case OPS.beginAnnotation: annot++; push(); break;
      case OPS.endAnnotation: annot--; pop(); break;
      case OPS.setLineWidth: st.lw = a[0]; break;
      case OPS.setDash: st.dash = !!(a[0] && a[0].length && Math.max(...a[0]) > 0 && (a[0].length === 1 || a[0][1] > 0)); break;
      case OPS.setStrokeRGBColor: st.sc = a[0]; break;
      case OPS.setFillRGBColor: st.fc = a[0]; break;
      case OPS.setGState:
        for (const [k, v] of a[0] || []) { if (k === 'LW') st.lw = v; else if (k === 'D') st.dash = !!(v && v[0] && v[0].length && Math.max(...v[0]) > 0); }
        break;
      case OPS.beginMarkedContentProps: {
        let hide = false;
        if (a[0] === 'OC' && ocConfig) { try { hide = !ocConfig.isVisible(a[1]); } catch { hide = false; } }
        mc.push(hide); if (hide) hidden++;
        break;
      }
      case OPS.beginMarkedContent: mc.push(false); break;
      case OPS.endMarkedContent: if (mc.pop()) hidden--; break;
      case OPS.clip: case OPS.eoClip: pendingClip = true; break;
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject:
        imageArea += Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2]); break;
      case OPS.constructPath: {
        const op = a[0], buf = a[1] && a[1][0];
        const isClip = pendingClip; pendingClip = false;
        if (!buf || !buf.length) break;
        const subs = [];
        if (isClip) {
          subpaths(buf, st.m, subs);
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const s of subs) for (const [x, y] of s.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
          const c = st.clip;
          st.clip = c ? [Math.max(c[0], x0), Math.max(c[1], y0), Math.min(c[2], x1), Math.min(c[3], y1)] : [x0, y0, x1, y1];
        }
        const stroke = strokeOps.has(op) && !isWhite(st.sc), fill = fillOps.has(op) && !isWhite(st.fc);
        if (annot || hidden || (!stroke && !fill)) break;
        if (!isClip) subpaths(buf, st.m, subs);
        const k = Math.sqrt(Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2]));
        const c = st.clip;
        for (const s of subs) {
          if (c) {
            let out = true;
            for (const [x, y] of s.pts) if (x >= c[0] - 1 && x <= c[2] + 1 && y >= c[1] - 1 && y <= c[3] + 1) { out = false; break; }
            // đoạn thẳng dài có thể cắt ngang vùng nhìn dù hai đầu ở ngoài
            if (out) {
              let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
              for (const [x, y] of s.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
              if (x1 < c[0] || x0 > c[2] || y1 < c[1] || y0 > c[3]) continue;
            }
          }
          paths.push({ pts: s.pts, closed: s.closed, curve: s.curve, mixed: s.curve && s.line, stroke, fill, lw: st.lw * k, dash: st.dash && stroke });
        }
        break;
      }
      default: break;
    }
  }

  const texts = [];
  for (const it of tc.items) {
    const s = it.str;
    if (!s || !s.trim()) continue;
    const m = mul(vp.transform, it.transform);
    const fs = Math.hypot(m[2], m[3]) || Math.hypot(m[0], m[1]);
    const ang = Math.atan2(m[1], m[0]);
    texts.push({ s, x: m[4], y: m[5], w: it.width, h: fs * 0.72, ang });
  }
  // AutoCAD kèm chữ SHX dưới dạng ghi chú (annotation) khi in PDF.
  for (const an of annots) {
    const title = an.titleObj?.str || an.title || '';
    const s = an.contentsObj?.str || an.contents || '';
    if (!s || !/AutoCAD SHX Text/i.test(title) || !an.rect) continue;
    const p = vp.convertToViewportRectangle(an.rect);
    const x0 = Math.min(p[0], p[2]), x1 = Math.max(p[0], p[2]), y0 = Math.min(p[1], p[3]), y1 = Math.max(p[1], p[3]);
    const vert = s.trim().length > 1 && (y1 - y0) > 1.3 * (x1 - x0);
    texts.push(vert
      ? { s, x: x1, y: y1, w: y1 - y0, h: x1 - x0, ang: -Math.PI / 2, shx: true }
      : { s, x: x0, y: y1, w: x1 - x0, h: y1 - y0, ang: 0, shx: true });
  }
  return { w: vp.width, h: vp.height, paths, texts, imageRatio: imageArea / (vp.width * vp.height) };
}
