// Nhận dạng ảnh scan ở luồng riêng để giao diện không bị đứng.
import { binarize, skewOf, rotateGray, vectorize } from '../core/raster.js';
import { findTextLines, readTexts } from '../core/textscan.js';
import { readLine } from '../core/reader.js';

self.onmessage = ({ data: { id, g, w, h, only } }) => {
  const say = (s, f) => self.postMessage({ id, say: s, f });
  try {
    say('làm sạch ảnh', 0.05);
    let b = binarize(g, w, h), rot = 0;
    if (!only) { rot = skewOf(b, w, h) || 0; if (rot) { g = rotateGray(g, w, h, rot); b = binarize(g, w, h); } }
    say('tìm chữ', 0.2);
    const F = findTextLines(b, w, h), T = readTexts(g, F, w, h, readLine, f => say('đọc chữ', 0.25 + 0.55 * f));
    let v = null; if (!only) { say('dò nét vẽ', 0.85); v = vectorize(b, w, h, { boxes: T.map(t => t.box), unit: F.u }); }
    self.postMessage({ id, ok: { rot, texts: T, u: F.u, paths: v?.paths || [], slack: v?.slack || 0 } });
  } catch (e) { self.postMessage({ id, err: String(e?.stack || e) }); }
};
