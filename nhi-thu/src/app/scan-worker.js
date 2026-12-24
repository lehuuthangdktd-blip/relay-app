// Nhận dạng ảnh scan ở luồng riêng để giao diện không bị đứng.
import { binarize, skewOf, rotateGray, vectorize } from '../core/raster.js';
import { findFlat, warp, turnGray } from '../core/flat.js';
import { findTextLines, readTexts, wayUp } from '../core/textscan.js';
import { readLine } from '../core/reader.js';

self.onmessage = ({ data: { id, g, w, h, only, turn, H } }) => {
  const say = (s, f) => self.postMessage({ id, say: s, f });
  try {
    if (H) { g = warp(g, w, h, H, 4); self.postMessage({ id, ok: { g } }, [g.buffer]); return; }
    say('làm sạch ảnh', 0.05);
    let b = binarize(g, w, h), rot = 0; H = null;
    if (!only) {
      const f = findFlat(b, w, h); H = f?.H || null; rot = f ? f.rot : skewOf(b, w, h) || 0;
      if (H) say('nắn phẳng ảnh chụp', 0.12);
      if (H || rot) { g = H ? warp(g, w, h, H) : rotateGray(g, w, h, rot); b = binarize(g, w, h); }
    }
    say('tìm chữ', 0.2);
    let F = findTextLines(b, w, h); turn ??= wayUp(g, F, w, h, readLine);
    if (turn) { g = turnGray(g, w, h, turn); b = turnGray(b, w, h, turn); if (turn & 1) [w, h] = [h, w]; F = findTextLines(b, w, h); }
    const T = readTexts(g, F, w, h, readLine, f => say('đọc chữ', 0.25 + 0.55 * f));
    let v = null; if (!only) { say('dò nét vẽ', 0.85); v = vectorize(b, w, h, { boxes: T.map(t => t.box), unit: F.u }); }
    self.postMessage({ id, ok: { rot, turn, H, texts: T, u: F.u, paths: v?.paths || [], slack: v?.slack || 0 } });
  } catch (e) { self.postMessage({ id, err: String(e?.stack || e) }); }
};
