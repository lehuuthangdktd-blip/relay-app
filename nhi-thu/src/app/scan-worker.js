// Nhận dạng ảnh scan và đọc chữ vẽ bằng nét ở luồng riêng để giao diện không bị đứng.
import { binarize, skewOf, rotateGray, vectorize } from '../core/raster.js';
import { findFlat, warp, turnGray } from '../core/flat.js';
import { findTextLines, readTexts, wayUp, pickReader } from '../core/textscan.js';
import { readLine } from '../core/reader.js';
import NET from '../core/reader-net.js';
import { newBook, openBook, packBook, learned, moreStrokes, spellStrokes } from '../core/strokes.js';

// Chữ vẽ bằng nét: bảng nhớ ký tự dùng chung cho cả bộ bản vẽ. Trang đọc đầu tiên khi bảng nhớ còn ít có thể sai, nên đọc hết rồi soát lại
let book = newBook(); const pages = new Map(), said = new Map(), tell = r => r.texts.map(t => t.s).join('\n');
function pen({ raw, page, memo, last }) {
  if (memo) book = openBook(memo);
  if (raw) { const H = learned(raw, book, last); pages.delete(page); if (!H) return {}; const r = spellStrokes(H); if (!last) { pages.set(page, H); said.set(page, tell(r)); } return { r: { ...r, drop: [...r.drop] } }; }
  return { redo: [...pages.keys()].filter(p => moreStrokes(pages.get(p), book) || tell(spellStrokes(pages.get(p))) !== said.get(p)), book: pages.size ? packBook(book) : null };
}

self.onmessage = ({ data: { id, g, w, h, only, turn, H, net } }) => {
  const say = (s, f) => self.postMessage({ id, say: s, f });
  try {
    if (net) { self.postMessage({ id, ok: pen(net) }); return; }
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
    const read = pickReader(g, F, w, h, [readLine, im => readLine(im, NET)]), T = readTexts(g, F, w, h, read, f => say('đọc chữ', 0.25 + 0.55 * f));
    let v = null; if (!only) { say('dò nét vẽ', 0.85); v = vectorize(b, w, h, { boxes: T.flatMap(t => [t.box, ...(t.marks || [])]), unit: F.u }); }
    self.postMessage({ id, ok: { rot, turn, H, texts: T, u: F.u, paths: v?.paths || [], slack: v?.slack || 0 } });
  } catch (e) { self.postMessage({ id, err: String(e?.stack || e) }); }
};
