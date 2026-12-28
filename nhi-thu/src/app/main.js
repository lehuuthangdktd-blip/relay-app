// Điều khiển giao diện: mở bản vẽ, tìm vị trí, hiển thị từng đoạn mạch, sửa nhận dạng.
import { normalize } from '../core/prims.js';
import { analyze } from '../core/analyze.js';
import { nameEverything, gridOf, zoneBox } from '../core/naming.js';
import { buildModel, search, addressOf, goalOf, hitTest, nearestNode, describe, isLoad, contactState, refAt, refBox } from '../core/model.js';
import { trace, toText, condition, pinText, jumpText, doubt, missText, pageName, sheetName, sheetsOf, wanted } from '../core/trace.js';
import { key, polName, wireName } from '../core/labels.js';
import { learn, pageLabel } from '../core/refs.js';
import { latest } from '../core/sheets.js';
import { distPointBox } from '../core/geom.js';
import { askedRole, coilsFor, coilRole, driverOf } from '../core/roles.js';
import { fold } from '../core/viet.js';
import { turnRaw, turnPoint, uprightTurn } from '../core/flat.js';
import { openFiles, openSample, FileError } from './loader.js';
import { wantsScan, readScan, readNet, endNet, lanes, stopScan } from './scan.js';
import { withStrokes } from '../core/strokes.js';
import { Viewer } from './viewer.js';
import { paintTrace, paintNets, paintSpot, paintRefs, paintZone, paintJumps, segPoints, INK } from './paint.js';
import { drawing } from './draw.js';
import { listDocs, getDoc, getFiles, putDoc, putFiles, dropDoc, dropAll, remember, recall } from './store.js';
import { $, h, put, toast, dialog, copyText, saveFile } from './dom.js';

/** Các loại sửa tay có thể hoàn tác từng cái. refs: chữ chỉ sang tờ khác, unlinks: chỗ nối giữa hai trang bị bỏ. */
const KINDS = ['joins', 'cuts', 'tags', 'sources', 'refs', 'unlinks'];
const blank = () => Object.fromEntries(KINDS.map(k => [k, []]));
const S = { doc: null, rec: null, ans: [], M: null, edits: blank(), page: 0, q: '', hits: [], hit: null, res: null, k: 0, side: 'feed', step: null, stack: [], nets: false, tool: null, pick1: null, busy: false, ret: null, spot: null, pills: [], draw: null };
const narrow = matchMedia('(max-width:819px)');
const where = o => `trang ${o.p + 1}${o.at ? ', ô ' + o.at : ''}`;
/** "trang 5 (tờ 3)", "trang 5 (=E02/25)" khi tên tờ ở khung tên khác thứ tự trang trong file. */
const pg = p => (S.M ? pageName(S.M, p) : `trang ${p + 1}`);

const V = new Viewer($('stage'), {
  overlay(c, t, W, H) {
    S.pills = []; if (!S.M) return; if (S.draw?.open) return D.overlay(c, t);
    const x = S.mark || S.hit, font = getComputedStyle(document.body).fontFamily;
    if (S.nets || S.tool) { paintNets(c, t, S.page, S.M); paintRefs(c, t, S.page, S.M); }
    else if (S.res && path()) { const cur = path(); paintTrace(c, t, S.page, { M: S.M, main: S.side === 'feed' ? cur : null, back: S.side === 'back' ? cur : null, others: S.side === 'feed' ? S.res.feed.filter((_, i) => i !== S.k) : [], step: S.step && { path: cur, s: S.step }, font }); paintRefs(c, t, S.page, S.M, hotRefs(cur)); S.pills = paintJumps(c, t, S.page, S.M, cur, { font, W, H }); }
    else {
      if (x?.kind === 'ref') { const r = S.M.refs[x.ref]; for (const q of [r, r.to]) if (q?.p === S.page) paintSpot(c, t, S.page, S.M, { kind: 'net', p: q.p, n: q.n, x: S.M.nodes[q.n].x, y: S.M.nodes[q.n].y }); }
      else if (x && x.kind !== 'page' && x.kind !== 'links') paintSpot(c, t, S.page, S.M, x);
      paintRefs(c, t, S.page, S.M);
    }
    if (S.spot?.p === S.page) paintZone(c, t, S.spot.box);
    if (S.pick1 && S.pick1.p === S.page) { c.beginPath(); c.arc(S.pick1.x * t.s + t.x, S.pick1.y * t.s + t.y, 11, 0, 7); c.lineWidth = 5; c.strokeStyle = INK.warn; c.stroke(); }
  },
  onTap: (x, y, q) => tap(x, y, q),
});

/** Tờ sơ đồ trích vẽ riêng mạch đang xem. */
const D = drawing({ S, V, narrow, pg, path, hitOf: e => hitOf(e), show, showPage, render, bar, inset, retrace, openSheet, canShare: () => canShare() });

// ---------------------------------------------------------------- mở bản vẽ

/** Đọc và nhận dạng một trang, theo chiều người dùng đã xoay hoặc theo chiều đọc của chữ. */
async function readPage(doc, i, say, last) {
  const page = doc.pages[i], fix = S.edits.turn?.[i]; let raw = await page.read();
  if (S.doc !== doc) return;
  if (page.kind !== 'mau' && wantsScan(raw, page) !== 'anh') { raw = withStrokes(raw, await readNet(raw, i, { memo: S.rec?.book, last })); if (S.doc !== doc) return; } // chữ vẽ bằng nét
  if (wantsScan(raw, page)) raw = await readScan(page, raw, { saved: S.rec?.ocr?.[i], keep: v => { if (S.doc === doc && S.rec) (S.rec.ocr ||= {})[i] = v; }, say, turn: fix });
  else { page.turn = fix ?? uprightTurn(raw); raw = turnRaw(raw, page.turn); }
  if (S.doc !== doc) return;
  if (page.rot || page.turn || page.flat) V.drop(page);
  S.ans[i] = nameEverything(analyze(normalize(raw))); S.ans[i].file = page.label;
}

async function begin(doc, rec, q) {
  S.doc?.close(); stopTool(); stopScan();
  Object.assign(S, { doc, rec, ans: new Array(doc.pages.length).fill(null), M: null, edits: { ...blank(), ...(rec?.edits || {}) }, page: 0, q: q || '', hits: [], hit: null, res: null, step: null, stack: [], nets: false, mark: null, ret: null, spot: null, draw: null, busy: true });
  $('q').value = S.q; $('clear').hidden = !S.q; V.low.clear(); V.page = null; V.setPage(doc.pages[0]); V.fit(null, { ms: 0 });
  openSheet(false); render(); bar();
  const n = doc.pages.length, bad = [], left = new Set(doc.pages.keys()), part = new Array(n).fill(0); let t0 = performance.now(), kept = t0, done = 0;
  const say = s => { if (n > 2 || doc.pages[0].kind !== 'mau') progress(n > 1 ? `Đang nhận dạng bản vẽ, xong ${done} trên ${n} trang` : s ? 'Đang ' + s : 'Đang nhận dạng bản vẽ', part.reduce((a, b) => a + b, 0) / n); };
  const one = async i => {
    try {
      await readPage(doc, i, (s, f) => { part[i] = f || 0; if (S.doc === doc) say(s); });
      if (S.doc !== doc) return;
    } catch (e) { if (S.doc !== doc) return; console.error('Trang', i + 1, e); bad.push(i + 1); }
    part[i] = 1; done++; say();
    if (left.size && performance.now() - t0 > 1500) { rebuild(); t0 = performance.now(); if (S.q && !S.hit) go(S.q, true); if (t0 - kept > 15000) { kept = t0; persist(); } await new Promise(r => setTimeout(r, 0)); }
  };
  // trang đang xem được đọc trước, các trang còn lại theo thứ tự; bản scan đọc nhiều trang cùng lúc
  const lane = async () => { while (left.size && S.doc === doc) { const i = left.has(S.page) ? S.page : left.values().next().value; left.delete(i); await one(i); } };
  say(); await Promise.all(Array.from({ length: Math.min(n, lanes()) }, lane));
  if (S.doc !== doc) return;
  try { // các trang đọc đầu tiên, khi ứng dụng còn chưa quen kiểu chữ của bản vẽ, được soát lại
    const end = await endNet(); if (S.doc !== doc) return; if (end.book && S.rec) S.rec.book = end.book;
    for (const i of end.redo) { progress('Đang soát lại chữ trên bản vẽ', 1); await readPage(doc, i, () => {}, true); if (S.doc !== doc) return; }
  } catch (e) { if (S.doc !== doc) return; console.error('Soát chữ', e); }
  bad.sort((a, b) => a - b); stopScan();
  S.busy = false; progress(null); rebuild();
  if (S.q && !S.hit) go(S.q, true); else render();
  if ($('poor')) openSheet(true);
  if (bad.length) toast(`Không nhận dạng được trang ${bad.join(', ')}. Vẫn xem được bản vẽ ở trang đó.`, 6000); else if (!doc.sample && n > 1) toast(linkLine(), 5000);
  persist();
}

function rebuild() {
  D.leave(); S.M = buildModel(S.ans, S.edits);
  const move = o => ({ ...o, hit: relocate(o.hit), hits: moved(o.hits), ...(o.stack && { stack: o.stack.map(move).filter(z => z.hit) }) }), moved = l => Object.assign(l.map(relocate).filter(Boolean), { asked: l.asked });
  S.hits = moved(S.hits); S.stack = S.stack.map(move).filter(z => z.hit); if (S.draw && !(S.draw.from = move(S.draw.from)).hit) S.draw = null; bar();
  if (S.hit) { const f = relocate(S.hit); if (f) { S.hit = f; retrace(); } else { S.hit = S.res = S.step = null; } }
  V.changed(); // khung tím quanh các địa chỉ bấm được hiện ngay khi vừa nhận ra
}

/** Đọc lại các trang có chiều xoay vừa đổi. */
async function reread(list) {
  const doc = S.doc, on = S.page, bad = []; D.leave(); S.busy = true; S.hit = S.res = S.step = S.mark = S.draw = null; S.stack = []; stopTool(); render();
  for (const i of list) {
    S.ans[i] = null; if (S.rec?.ocr) delete S.rec.ocr[i];
    try { await readPage(doc, i, (s, f) => { if (S.doc === doc) progress(`Đang đọc lại trang ${i + 1}${s ? ', ' + s : ''}`, f); }); } catch (e) { if (S.doc !== doc) return; console.error('Trang', i + 1, e); bad.push(i + 1); }
    if (S.doc !== doc) return;
  }
  stopScan(); S.busy = false; progress(null); rebuild(); if (S.q) go(S.q, true); else render();
  showPage(on); inset(); V.fit(null, { ms: 0 }); persist();
  if (bad.length) toast(`Không nhận dạng được trang ${bad.join(', ')}. Vẫn xem được bản vẽ ở trang đó.`, 6000);
}
/** Xoay trang đang xem k lần 90 độ theo chiều kim đồng hồ. Các chỗ đã sửa tay trên trang được xoay theo. */
function turnPage(k) {
  const i = S.page, g = S.doc.pages[i], w = g.w, h = g.h, to = (v, p, x, y) => { if (p === i && v[x] !== undefined) [v[x], v[y]] = turnPoint(v[x], v[y], w, h, k); };
  for (const l of KINDS) S.edits[l] = S.edits[l].map(z => { const v = { ...z }; to(v, v.p, 'x', 'y'); to(v, v.p, 'x1', 'y1'); to(v, v.p2 ?? v.p, 'x2', 'y2'); return v; });
  S.edits.turn = { ...S.edits.turn, [i]: (g.turn + k) % 4 };
  return reread([i]);
}
function turnDialog() {
  const b = (s, k) => h('button', { type: 'button', onclick: () => { $('dlg').close(); turnPage(k); } }, s);
  dialog(S.doc.pages.length > 1 ? `Xoay trang ${S.page + 1}` : 'Xoay trang', h('div', null, h('p', null, 'Dùng khi chữ trên trang nằm ngang hông hoặc lộn ngược. Trang được đọc lại sau khi xoay, các chỗ đã sửa tay vẫn giữ.'), h('div', { cls: 'chips' }, b('Xoay phải 90 độ', 1), b('Xoay trái 90 độ', 3), b('Xoay 180 độ', 2))), [['Hủy', null]]);
}

/** Sau khi dựng lại mô hình, số hiệu phần tử có thể đổi nên phải tìm lại vị trí đang xem theo tọa độ. */
function relocate(x) {
  if (['page', 'zone', 'text', 'links'].includes(x.kind)) return x;
  if (x.kind === 'ref') { const r = S.M.refs.filter(r => r.p === x.p).map(r => ({ r, h: refHit(r) })).map(z => ({ ...z, d: Math.hypot(z.h.tx - x.tx, z.h.ty - x.ty) + (z.r.text === x.label ? 0 : 0.3) })).sort((a, b) => a.d - b.d)[0]; return r && r.d < S.M.pages[x.p].u ? { ...r.h, far: x.far } : null; }
  const an = S.M.pages[x.p]; if (!an) return null;
  if (x.kind === 'net') { const n = nearestNode(S.M, x.p, x.x, x.y, 1); return n && { ...x, n: n.n, net: S.M.nodes[n.n].net }; }
  let best = null, bd = 1.5 * an.u;
  const cx = x.cx ?? x.x, cy = x.cy ?? x.y;
  for (const e of S.M.els) { if (e.p !== x.p || e.type === 'textgap' || e.type === 'offpage') continue; const d = Math.hypot((e.box[0] + e.box[2]) / 2 - cx, (e.box[1] + e.box[3]) / 2 - cy); if (d < bd) { bd = d; best = e; } }
  return best && { ...x, el: best.id, label: best.userTag ? best.full || best.tag : x.label };
}

async function openList(list, rec0, q) {
  progress('Đang mở bản vẽ', 0.02);
  try {
    const doc = await openFiles(list, { askPassword: (name, again) => { const i = h('input', { type: 'password', id: 'pw', autocomplete: 'off' }); const p = dialog('File PDF có mật khẩu', h('label', null, again ? 'Mật khẩu chưa đúng, nhập lại' : 'Mật khẩu mở file ' + name, i), [['Hủy', null], ['Mở', () => i.value]]); setTimeout(() => i.focus(), 0); return p; } });
    const rec = rec0 || (await getDoc(doc.id)) || { id: doc.id, name: doc.name, size: list.reduce((s, f) => s + f.bytes.length, 0), edits: blank() };
    rec.name = doc.name; rec.pages = doc.pages.length;
    begin(doc, rec, q);
    if (!rec0 && list.reduce((s, f) => s + f.bytes.length, 0) < 150e6) putFiles(doc.id, list).then(ok => { rec.kept = ok; if (S.rec === rec) persist(); });
  } catch (e) {
    progress(null);
    if (!(e instanceof FileError)) console.error(e);
    dialog('Chưa mở được bản vẽ', h('p', null, e instanceof FileError ? e.message : 'Có lỗi khi đọc file. Hãy thử xuất lại PDF từ phần mềm CAD.'));
  }
}
const takeFiles = async fl => { const l = [...(fl || [])]; if (!l.length) return; openList(await Promise.all(l.map(async f => ({ name: f.name || 'Ảnh dán.png', bytes: new Uint8Array(await f.arrayBuffer()) })))); };
const showSample = (q, edits) => begin(openSample(), { id: 'mau', edits: edits || blank() }, q);

function progress(s, f) { $('load').hidden = !s; if (s) { $('load').firstElementChild.textContent = s; $('load').lastElementChild.style.width = Math.round((f || 0) * 100) + '%'; } }
function persist() {
  if (!S.rec) return;
  remember('last', { id: S.rec.id, q: S.q });
  if (S.doc.sample) return;
  S.rec.edits = S.edits; S.rec.at = Date.now(); S.rec.q = S.q; putDoc({ ...S.rec });
}

// ---------------------------------------------------------------- tìm và dò

function go(q, quiet) {
  S.q = q.trim(); hideSug();
  if (!S.q) return;
  if (!S.M) { if (!quiet) toast('Bản vẽ đang được nhận dạng, kết quả sẽ hiện ngay khi xong.'); return; }
  const role = askedRole(S.q); let r = search(S.M, S.q); if (role && !r.some(o => o.exact && o.kind !== 'text')) r = coilsFor(S.M, role).map(roleHit); // "mạch cắt": tìm theo chức năng của cuộn
  S.nets = false; stopTool();
  if (!r.length) { if (quiet && S.busy) return; D.leave(); Object.assign(S, { hits: [], hit: null, res: null, step: null, mark: null, spot: null, draw: null, miss: S.q }); render(); bar(); V.changed(); openSheet(true); return; }
  D.leave(); S.draw = null; if (r[0].role) { S.hits = r.length > 1 ? Object.assign(r.slice(0, 40), { asked: role }) : []; pick(r[0], { fresh: true }); return; }
  // các vị trí cùng tên: cuộn dây trước, tiếp điểm sau
  const same = r.filter(o => o.exact); S.hits = same.length > 1 ? same.slice(0, 40) : r.length > 1 && !same.length ? r.slice(0, 12) : [];
  pick(r[0], { fresh: true });
}

/** Cuộn cắt hoặc cuộn đóng, tìm được nhờ chức năng chứ không nhờ tên. */
const roleHit = e => { const role = coilRole(S.M, e).role; return { ...hitOf(e), what: role === 'close' ? 'cuộn đóng' : 'cuộn cắt', role }; };

function pick(x, { fresh = false, keepHits = false } = {}) {
  D.leave();
  if (S.hit && !fresh) S.stack.push({ hit: S.hit, hits: S.hits, k: S.k, side: S.side, q: S.q });
  if (fresh) S.stack.length = 0; else if (!keepHits) S.hits = [];
  if (fresh && !keepHits) S.all = false;
  Object.assign(S, { hit: x, miss: null, res: null, step: null, k: 0, side: 'feed', mark: null, nets: false });
  if (x.kind === 'text') { const z = hitTest(S.M, x.p, x.x, x.y, 2.2); if (z) { const f = fill(z); S.hit = !f.label || key(f.label) === key(x.label) ? { ...f, label: x.label } : { ...f, label: x.label, what: `chữ cạnh ${f.kind === 'el' ? f.what : 'dây'} ${f.label}` }; } }
  if (S.hit.el != null) { const b = S.M.els[S.hit.el].box; S.hit.cx = (b[0] + b[2]) / 2; S.hit.cy = (b[1] + b[3]) / 2; }
  retrace(); render(); overview(); persist();
}
/** Bổ sung tên gọi cho vị trí chọn bằng cách chạm trên bản vẽ. */
function fill(z) {
  const M = S.M, at = gridOf(M.pages[z.p].grid, z.x, z.y);
  if (z.kind === 'el') { const e = M.els[z.el]; return { ...z, at, label: e.full || e.tag || '', what: describe(e) + (e.type === 'contact' && contactState(e.kind) ? ' ' + contactState(e.kind) : '') }; }
  const l = M.nets[z.net].labels.find(wireName); return { ...z, at, label: l || '', what: l ? 'số dây' : 'dây không ghi số' };
}

function retrace() {
  const x = S.hit; S.step = null;
  if (!x || !['el', 'pin', 'net'].includes(x.kind)) { S.res = null; if (x && x.kind !== 'ref' && x.kind !== 'links') S.mark = x; return; }
  S.res = trace(S.M, x, { branches: 12 }); S.flip = null;
  if (S.k >= S.res.feed.length) S.k = 0;
  if (!S.res.feed.length && S.res.back.length) S.side = 'back';
}

/** Đường đang xem. Đường về được đảo chiều để đọc từ vị trí ra cực âm. */
function path() {
  if (!S.res) return null;
  if (S.side === 'feed') return S.res.feed[S.k] || null;
  const b = S.res.back[0]; if (!b) return null;
  if (S.flip) return S.flip;
  let no = 0;
  const segs = b.segs.map(g => (g.gap ? { ...g, gap: [...g.gap].reverse() } : { ...g, from: g.to, to: g.from, edges: [...g.edges].reverse().map(e => ({ i: e.i, from: e.to, to: e.from })) }));
  const steps = [...b.steps].reverse().map(s => (s.kind === 'seg' ? { ...s, no: ++no } : s.kind === 'el' ? { ...s, pinIn: s.pinOut, pinOut: s.pinIn } : s.kind === 'jump' ? { ...s, p: s.from, from: s.p, na: s.nb, nb: s.na, label: s.label2, label2: s.label, ...place(s.nb) } : s)); // đi ngược thì điểm đến là đầu dây ở trang trước
  return (S.flip = { ...b, segs, steps });
}

const place = n => { const { p, x, y } = S.M.nodes[n]; return { p, x, y, at: gridOf(S.M.pages[p].grid, x, y) }; };

// ---------------------------------------------------------------- khung nhìn

function showPage(i) { S.page = Math.max(0, Math.min(S.doc.pages.length - 1, i)); S.spot = null; V.setPage(S.doc.pages[S.page]); bar(); V.changed(); }
function inset() { const b = narrow.matches ? (S.solo ? 0 : $('panel').classList.contains('open') ? 0 : $('panel').offsetHeight) : 0; document.documentElement.style.setProperty('--sheet', b + 'px'); V.inset = { l: 0, t: 0, r: 0, b: b + 58 }; }
const cap = s => s[0].toUpperCase() + s.slice(1);
const grow = (b, m) => [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
const uni = l => l.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

function boxOnPage(r, p) {
  const l = [];
  for (const g of r.segs) if (g.p === p) for (const [x, y] of segPoints(S.M, g)) l.push([x, y, x, y]);
  for (const s of r.steps) if (s.p === p) for (const id of s.els || (s.el != null ? [s.el] : [])) l.push(S.M.els[id].box);
  if (r.source.p === p) l.push([r.source.x, r.source.y, r.source.x, r.source.y]);
  if (!l.length) for (const s of r.steps) if (s.kind === 'jump') for (const n of [s.na, s.nb]) { const q = S.M.nodes[n]; if (q.p === p) l.push([q.x, q.y, q.x, q.y]); } // đường mạch chỉ vừa sang tới đầu dây ở trang này
  return l.length ? uni(l) : null;
}
/** Nhìn toàn bộ đường mạch trên trang có vị trí cần tìm. */
function overview() {
  inset(); const x = S.hit, r = path(); S.step = null; mark();
  if (!x || x.kind === 'links') return;
  if (x.kind === 'ref') return viewRef(x);
  showPage(x.p);
  const an = S.M.pages[x.p]; if (!an) { V.fit(null); return; }
  const b = r && boxOnPage(r, x.p); if (b && Math.max(b[2] - b[0], b[3] - b[1]) > an.u) V.fit(grow(b, 5 * an.u), { max: 30 / an.u });
  else if (x.box) { if (x.kind === 'page') S.spot = { p: x.p, box: x.box }; V.fit(grow(x.box, 4 * an.u), { max: 24 / an.u }); } else if (x.kind === 'page') V.fit(null);
  else V.fit([x.x - 26 * an.u, x.y - 16 * an.u, x.x + 26 * an.u, x.y + 16 * an.u]);
}
function show(s) {
  if (!s) return overview();
  S.step = s; mark();
  const an = S.M.pages[s.p]; showPage(s.p); inset();
  let b;
  if (s.kind === 'seg') { const l = [s.seg, ...(s.more || [])].flatMap(i => segPoints(S.M, path().segs[i]).map(([x, y]) => [x, y, x, y])); b = uni(l); } else if (s.els || s.el != null) b = uni((s.els || [s.el]).map(i => S.M.els[i].box)); else b = [s.x, s.y, s.x, s.y];
  V.fit(grow(b, 7 * an.u), { max: 17 / an.u });
}

function bar() {
  const n = S.doc?.pages.length || 0, g = S.doc?.pages[S.page];
  const no = S.M ? sheetName(S.M, S.page) : '', b = $('ret'), z = S.ret; b.hidden = !z || z.p === S.page; if (z) b.replaceChildren('Về trang ' + (z.p + 1));
  if (S.draw?.open || S.draw && b.hidden) { b.hidden = false; b.replaceChildren(S.draw.open ? 'Về bản vẽ gốc' : `Về sơ đồ trích ${S.draw.name}`.trim()); }
  $('over').setAttribute('aria-label', S.draw?.open ? 'Sơ đồ trích. Chạm vào thiết bị để mở chỗ đó trên bản vẽ gốc.' : 'Bản vẽ. Kéo để di chuyển, chụm hoặc lăn chuột để phóng, chạm vào dây hoặc thiết bị để dò mạch.');
  $('pn').replaceChildren(n ? `Trang ${S.page + 1}/${n}` : '', no && no !== `tờ ${S.page + 1}` ? h('small', null, no) : ''); $('pn').title = g?.label || ''; $('pp').disabled = S.page <= 0 || !!S.draw?.open; $('px').disabled = S.page >= n - 1 || !!S.draw?.open; $('pager').hidden = n < 2 || !!S.draw?.open;
}

// ---------------------------------------------------------------- bảng kết quả

const nameEnd = (s, out) => (s.kind === 'el' ? [s.s || s.what, out ? s.pinOut : s.pinIn].filter(Boolean).join(':') : s.kind === 'jump' ? `trang ${(out ? s.from : s.p) + 1}` : s.kind === 'target' ? [s.s || s.what, s.pin].filter(Boolean).join(':') : s.kind === 'source' ? s.s || 'nguồn' : s.s || 'cực không ghi tên');
const segName = s => (s.wire ? 'Dây ' + s.wire : 'Dây không ghi số') + (s.manual ? ' (nối tay)' : '');

function rows(r) {
  const st = r.steps, last = st.length - 1;
  return st.map((s, i) => {
    const prev = st.slice(0, i).reverse().find(z => z.kind !== 'seg'), next = st.slice(i + 1).find(z => z.kind !== 'seg');
    let icon = '', main, sub = '', loc = '', also = null, cls = s.kind, dash = false;
    if (s.kind === 'source') { main = s.s || (s.src.kind === 'node' ? 'Chưa rõ tên nguồn' : 'Nguồn'); if (s.src.kind === 'ref') { const q = S.M.refs[s.src.ref]; main = 'Dây đến từ chỗ ghi ' + s.s; also = h('button', { type: 'button', cls: 'also', onclick: () => pick(refHit(q)) }, 'Xem chỗ chuyển trang này'); } sub = s.src.kind === 'ref' ? missText(S.M, S.M.refs[s.src.ref]) : s.src.kind === 'el' ? 'lấy điện từ ' + describe(S.M.els[s.src.el]) : 'nguồn, ' + polName(s.pol); loc = where(s); }
    else if (s.kind === 'seg') { icon = s.no; main = segName(s); sub = `từ ${prev ? nameEnd(prev, true) : ''} đến ${next ? nameEnd(next, false) : ''}`; }
    else if (s.kind === 'term') { main = s.s || 'Cực không ghi tên'; sub = 'cực đấu dây'; loc = where(s); }
    else if (s.kind === 'el') {
      const c = condition(s), e = S.M.els[s.el], d = driverOf(S.M, e); // cuộn kéo tiếp điểm này, để tra tiếp vì sao tiếp điểm chưa đóng
      main = [s.s || cap(s.what) + ' không ghi tên', pinText(s)].filter(Boolean).join('  ');
      sub = [s.s ? s.what : '', e.zone ? 'trong ' + e.zone : '', c?.state].filter(Boolean).join(', '); if (c?.need) sub = [sub, ', ', h('em', null, c.need)];
      if (s.guess) { cls += ' guess'; sub = 'bên trong thiết bị không vẽ mạch, phần này là phỏng đoán'; }
      loc = where(s); if (d) also = h('button', { type: 'button', cls: 'also', onclick: () => pick(hitOf(d.el)) }, d.far ? `Có cuộn ${d.el.tag} ở ${pg(d.el.p)}, chưa chắc cùng rơ le` : `Xem cuộn ${d.el.tag}, trang ${d.el.p + 1}`);
    } else if (s.kind === 'jump') {
      main = s.p === s.from ? 'Nối sang chỗ khác cùng trang' : 'Sang ' + pg(s.p); sub = [jumpText(s), doubt(s)].filter(Boolean).join(', '); loc = s.at ? 'ô ' + s.at : ''; if (!s.sure) cls += ' guess';
      if (!s.sure && s.p !== s.from) also = s.how === 'samelabel' || s.how === 'terminal' ? h('button', { type: 'button', cls: 'also', onclick: groupsDialog }, `Trang ${s.p + 1} là của tủ khác?`) : h('button', { type: 'button', cls: 'also', onclick: () => unlink(s.nb, s.na) }, 'Không đúng, bỏ chỗ nối này');
    }
    else { main = nameEnd(s); sub = s.what + ', vị trí cần xem'; loc = where(s); }
    const on = S.step === s;
    return h('li', { cls: cls + (on ? ' on' : ''), 'aria-current': on ? 'step' : null, 'data-i': i }, h('button', { type: 'button', onclick: () => { show(s); if (narrow.matches) openSheet(false); } }, h('i', { 'aria-hidden': 'true' }, icon), h('div', null, h('b', null, main), h('span', null, sub)), h('small', null, loc)), also);
  });
}
const hitOf = e => ({ kind: 'el', el: e.id, p: e.p, x: (e.box[0] + e.box[2]) / 2, y: (e.box[1] + e.box[3]) / 2, at: gridOf(S.M.pages[e.p].grid, (e.box[0] + e.box[2]) / 2, (e.box[1] + e.box[3]) / 2), label: e.full || e.tag || '', what: describe(e) });

/** Cảnh báo khi một dây trên đường mạch đang nối chung cả hai cực. */
function clash(r) {
  const nets = r && new Set(r.segs.flatMap(g => g.edges.map(e => S.M.nodes[S.M.edges[e.i].a].net))), c = S.M.conflicts.find(c => !r || nets.has(c.net)); if (!c) return null;
  return h('div', { cls: 'note warn' }, h('p', null, h('b', null, 'Có thể nối nhầm. '), `Mạch này đang nối chung ${c.a.s} (${where(at(c.a))}) với ${c.b.s} (${where(at(c.b))}). Mở "Xem các mạch đã nhận ra" để tìm chỗ chạm, rồi dùng "Cắt dây".`));
}
const at = o => ({ ...o, at: gridOf(S.M.pages[o.p].grid, o.x, o.y) });

/** Tên các phần tử làm cho nhánh này khác các nhánh còn lại. */
function branchHint(l, k) {
  const names = r => new Map(r.steps.filter(s => s.kind === 'el').map(s => [s.el + ':' + s.pinIn + s.pinOut, [S.M.els[s.el].zone, s.s || s.what].filter(Boolean).join(' ') + (s.pinIn && s.pinOut && /^\d/.test(s.pinIn) ? ` ${s.pinIn}-${s.pinOut}` : '')]));
  const all = l.map(names), own = [...all[k]].filter(([id]) => !all.every(m => m.has(id))).map(x => x[1]);
  return (own.length ? own : [...all[k].values()]).slice(0, 3).join(', ') || 'đi thẳng';
}

function chips(list, cur, same) {
  const isCur = o => o === cur || (cur && o.kind === cur.kind && o.el === cur.el && o.pin === cur.pin && o.p === cur.p && Math.abs(o.x - cur.x) < 1 && Math.abs(o.y - cur.y) < 1);
  // danh sách dài thì chỉ hiện vài mục đầu và mục đang chọn
  const LIM = 4, short = list.length > LIM + 1 && !S.all, i0 = list.findIndex(isCur), view = short ? list.filter((o, i) => i < LIM - (i0 >= LIM ? 1 : 0) || i === i0) : list;
  const text = o => (same ? [cap(o.what) + (o.pins?.length ? ' ' + o.pins.slice(0, 3).join('-') : ''), where(o)] : [o.label, `${o.what}, ${where(o)}`]);
  return h('div', { cls: 'chips' }, view.map(o => h('button', { type: 'button', 'aria-pressed': String(!!isCur(o)), onclick: () => pick(o, { fresh: true, keepHits: true }) }, text(o)[0], h('small', null, text(o)[1]))), short && h('button', { type: 'button', cls: 'moreb', onclick: () => { S.all = true; render(); } }, `Thêm ${list.length - view.length} vị trí`));
}

function render() {
  const B = $('body'), x = S.hit, r = path(), M = S.M; S.solo = false;
  if (S.nets || S.tool) D.leave();
  B.replaceChildren(); $('walk').hidden = !r && x?.kind !== 'ref'; $('walk').classList.toggle('one', !!S.draw?.open); $('panel').classList.toggle('solo', !r && !x && !S.miss); $('draw').hidden = !canDraw() || !!S.draw?.open || drawn();
  if (S.draw?.open) { $('walk').hidden = !narrow.matches; D.panel(B); D.line(); inset(); return; }
  if (S.nets || S.tool) { $('walk').hidden = true; put(B, h('div', { cls: 'goal' }, h('h2', null, 'Mạch đã nhận ra')), h('p', { cls: 'hint' }, 'Mỗi màu là một mạch nối liền. Hai dây chạm nhau mà khác màu, hoặc khác mạch mà cùng màu, là chỗ cần sửa.' + (S.doc.pages.length > 1 ? ' Khung tím là chữ chỉ sang trang khác đã nối được, khung vàng là chưa nối được.' : '')), h('div', { cls: 'acts' }, !S.tool && h('button', { type: 'button', cls: 'main', onclick: startTool }, 'Sửa nhận dạng'), h('button', { type: 'button', cls: 'plain', onclick: () => { S.nets = false; stopTool(); render(); V.changed(); } }, 'Quay lại')), editList()); inset(); return; }
  if (S.miss) { miss(B); inset(); return; }
  if (!x) {
    put(B, h('button', { type: 'button', cls: 'tip', onclick: () => openSheet(true) }, S.busy ? 'Đang nhận dạng bản vẽ' : 'Nhập vị trí ở ô phía trên, hoặc chạm thẳng vào dây' + (M?.refs.some(r => r.to) ? ', vào địa chỉ sang trang' : '') + ' trên bản vẽ.')); // điện thoại: bảng thu gọn chỉ còn dòng này để bản vẽ chiếm gần hết màn hình
    put(B, h('div', { cls: 'goal' }, h('h2', null, S.busy ? 'Đang nhận dạng bản vẽ' : 'Nhập vị trí cần xem')), h('p', { cls: 'hint' }, 'Gõ tên thiết bị, cực hàng kẹp hoặc số dây ở ô phía trên, hoặc chạm thẳng vào dây trên bản vẽ. Đường mạch từ nguồn đến đó sẽ sáng lên và được liệt kê từng đoạn.'));
    if (M && !S.busy) put(B, quick());
    const some = M && !S.busy ? starters() : []; if (some.length) put(B, h('div', { cls: 'sect' }, h('h3', null, 'Có trong bản vẽ này'), chips(some)));
    if (M && !S.busy && !(M.sources || []).length) put(B, h('div', { cls: 'note warn' }, h('p', null, 'Chưa nhận ra cực nguồn nào trên bản vẽ (ví dụ +110VDC, L+, +KM). Khi dò, ứng dụng sẽ hỏi đầu dây nào là nguồn.')));
    if (M && !S.busy && S.doc.pages.length > 1) put(B, h('div', { cls: 'note' + (M.refs.some(r => r.to) ? '' : ' warn') }, h('p', null, linkLine() + (M.refs.some(r => r.to) ? ' Chạm vào chữ chỉ trang ở đầu dây để tới đúng đầu dây bên kia. ' : ' '), h('button', { type: 'button', cls: 'link', onclick: openLinks }, 'Xem các chỗ chuyển trang'))));
    if (S.doc && !S.doc.sample && S.ans.length && !S.busy && !S.ans.some(a => a && a.elements.length > 1)) put(B, h('div', { cls: 'note warn', id: 'poor' }, h('p', null, 'Hầu như không nhận ra ký hiệu nào. Đây có thể không phải bản vẽ mạch, hoặc bản scan quá mờ. Hãy thử PDF xuất trực tiếp từ phần mềm CAD, file DXF, hoặc scan lại ở 300 dpi.')));
    if (B.querySelector('.note.warn')) B.querySelector('.tip').append(h('b', null, ' Có lưu ý, chạm để xem.'));
    inset(); return;
  }
  if (x.kind === 'links') { linkList(B); inset(); return; }
  // ---- vị trí ----
  put(B, h('div', { cls: 'goal' }, h('div', null, h('h2', null, x.label || cap(x.what)), h('p', null, [x.label ? x.what : '', x.p != null ? where(x) : ''].filter(Boolean).join(', '))), S.stack.length > 0 && h('button', { type: 'button', cls: 'plain', onclick: back }, 'Quay lại')));
  if (S.hits.length > 1) put(B, h('div', { cls: 'sect' }, h('h3', null, S.hits.asked ? `${S.hits.length} ${S.hits.asked === 'close' ? 'cuộn đóng' : 'cuộn cắt'}, chọn cuộn cần xem` : S.hits[0].exact ? `${S.hits.length} vị trí cùng tên` : 'Vị trí gần giống'), chips(S.hits, x, S.hits[0].exact)));
  if (canDraw()) put(B, h('button', { type: 'button', cls: 'main draw', onclick: drawn() ? D.resume : D.draw }, drawn() ? 'Về sơ đồ trích' : 'Vẽ sơ đồ trích', h('small', null, drawn() ? 'Quay lại tờ vừa vẽ' : 'Gom cả mạch về một tờ, từ nguồn đến ' + (x.label || 'vị trí này'))));
  if (x.kind === 'zone') { const list = M.els.filter(e => e.p === x.p && e.zone === x.label && (e.tag || e.full)).slice(0, 40).map(hitOf); put(B, h('div', { cls: 'sect' }, h('h3', null, 'Chọn phần tử bên trong để dò'), list.length ? chips(list) : h('p', { cls: 'hint' }, 'Khung này không có phần tử nào được nhận ra.'))); inset(); return; }
  if (x.kind === 'page') { inset(); return; }
  if (x.kind === 'ref') { refCard(B, x); mark(); inset(); return; }
  if (x.kind === 'text') { put(B, h('div', { cls: 'note' }, h('p', null, 'Chữ này không gắn với dây hay thiết bị nào. Hãy chạm vào dây hoặc ký hiệu cần xem trên bản vẽ.'))); inset(); return; }
  const R = S.res;
  // chân của thiết bị nhiều chân
  if (R.el && R.pins.length > 1 && R.pins.some(q => q.name)) { const seen = new Set(), ps = R.pins.filter(q => q.name && !seen.has(q.name) && seen.add(q.name)); if (ps.length > 1 && (ps.length > 2 || x.kind === 'pin')) put(B, h('div', { cls: 'sect' }, h('h3', null, 'Chân'), h('div', { cls: 'chips' }, ps.slice(0, 60).map(q => h('button', { type: 'button', 'aria-pressed': String((x.kind === 'pin' ? x.pin : R.feedPin.i) === q.i), onclick: () => pick({ ...hitOf(R.el), kind: 'pin', pin: q.i, x: M.nodes[q.n].x, y: M.nodes[q.n].y, label: `${R.el.full || R.el.tag || ''}:${q.name}`, what: `chân ${q.name}, ${describe(R.el)}` }, { fresh: true, keepHits: true }) }, q.name))))); }
  if (R.feed.length && R.back.length) put(B, h('div', { cls: 'sect two' }, h('button', { type: 'button', style: '--c:var(--feed)', 'aria-pressed': String(S.side === 'feed'), onclick: () => side('feed') }, 'Từ nguồn đến'), h('button', { type: 'button', style: '--c:var(--back)', 'aria-pressed': String(S.side === 'back'), onclick: () => side('back') }, isDc() ? 'Về cực âm' : 'Đường về')));
  if (!R.feed.length) put(B, noSource(R));
  if (S.side === 'feed' && R.feed.length > 1) put(B, h('div', { cls: 'sect' }, h('h3', null, `${R.feed.length} nhánh cấp song song`), h('div', { cls: 'chips' }, R.feed.map((f, i) => h('button', { type: 'button', 'aria-pressed': String(i === S.k), onclick: () => { S.k = i; render(); overview(); } }, `Nhánh ${i + 1}`, h('small', null, branchHint(R.feed, i)))))));
  if (R.side === 'return' && S.side === 'feed') put(B, h('div', { cls: 'note' }, h('p', null, 'Vị trí này nằm sau phụ tải, phía cực âm. Đường từ nguồn dương phải đi qua phụ tải.')));
  if (r) {
    const ps = r.steps.map(s => s.p).filter((p, i, a) => i === 0 || p !== a[i - 1]);
    if (ps.length > 1) put(B, h('div', { cls: 'sect' }, h('h3', null, 'Đi qua các trang'), h('div', { cls: 'chips' }, ps.map((p, i) => h('button', { type: 'button', onclick: () => { S.step = null; mark(); inset(); showPage(p); const b = boxOnPage(r, p); V.fit(b && grow(b, 5 * M.pages[p].u), { max: 30 / M.pages[p].u }); if (narrow.matches) openSheet(false); } }, cap(pg(p)))))));
    put(B, h('ol', { cls: 'run' + (S.side === 'back' ? ' back' : '') }, rows(r)));
    const bad = clash(r); if (bad) put(B, bad);
    if (r.inferred.length) put(B, h('div', { cls: 'note warn' }, h('p', null, `Có ${r.inferred.length} chỗ màu vàng là suy luận, bản vẽ không thể hiện rõ. Hãy kiểm tra lại các chỗ đó.`)));
    if (M.group[x.p] >= 0 && M.groups.length > 1 && !(byGroup() && !S.edits.groups)) put(B, h('div', { cls: 'note' }, h('p', null, `File này có ${M.groups.length} cụm trang dùng trùng số dây, mỗi cụm là một tủ hoặc ngăn lộ. Đường trên chỉ nối số dây trong cụm trang ${span(M.groups[M.group[x.p]])}. `, h('button', { type: 'button', cls: 'link', onclick: groupsDialog }, 'Xem hoặc đổi cụm trang'))));
    if (r.source.kind === 'ref') { const q = M.refs[r.source.ref]; put(B, h('div', { cls: 'note warn' }, h('p', null, `Chưa tới nguồn: dây đi tiếp theo chữ "${q.text}", ${missText(M, q)}. ${q.goal == null ? 'Mở thêm tờ đó (chọn nhiều file cùng lúc), hoặc sửa số tờ nếu ứng dụng đọc nhầm. ' : ''}`, h('button', { type: 'button', cls: 'link', onclick: () => pick(refHit(q)) }, 'Xử lý chỗ này')))); }
    put(B, h('div', { cls: 'acts' }, h('button', { type: 'button', cls: 'main', onclick: copySteps }, 'Sao chép các bước'), h('button', { type: 'button', cls: 'plain', onclick: () => image(false) }, 'Lưu ảnh'), canShare() && h('button', { type: 'button', cls: 'plain', onclick: () => image(true) }, 'Chia sẻ')));
  }
  put(B, h('div', { cls: 'note' }, h('p', null, 'Kết quả đọc từ nét vẽ, không phải hiện trạng đấu nối. Trước khi thao tác phải đối chiếu tại tủ và đo kiểm tra không còn điện.'), S.doc.sample && h('p', null, 'Đây là bản vẽ mẫu, số liệu tự đặt.'), !S.doc.sample && [...new Set((r?.steps || [x]).map(s => s.p))].some(p => S.rec?.ocr?.[p]) && h('p', null, 'Chữ ở trang này đọc từ ảnh nên có thể nhầm, ví dụ O với 0, 1 với 7. Cần so lại tên và số với bản gốc.')));
  mark(); inset();
}
/** Vị trí đang xem có mạch để vẽ thành sơ đồ trích hay không. */
const canDraw = () => !S.busy && !S.tool && !S.nets && ['el', 'pin', 'net'].includes(S.hit?.kind) && !!S.res && (S.res.feed.length > 0 || S.res.back.length > 0);
/** Sơ đồ trích đang giữ là của chính vị trí này. */
const drawn = () => { const a = S.draw?.from.hit, b = S.hit; return !!a && !!b && a.kind === b.kind && a.p === b.p && a.pin === b.pin && (a.kind === 'net' ? a.net === b.net : a.el === b.el); };
const isDc = () => { const p = S.res?.feed[0]?.source.pol || S.res?.back[0]?.source.pol; return p === '+' || p === '-'; };
const side = s => { S.side = s; render(); overview(); };
function back() { const o = S.stack.pop(); if (!o) return; Object.assign(S, { hits: o.hits, hit: o.hit, k: o.k, side: o.side, q: o.q, res: null, step: null, mark: null, miss: null }); retrace(); render(); overview(); }

function miss(B) {
  const role = askedRole(S.miss); if (role) return missRole(B, role); const near = similar(S.miss), a = addressOf(S.M, S.miss);
  put(B, h('div', { cls: 'goal' }, h('h2', null, `Không thấy "${S.miss}"`)), h('p', { cls: 'hint' }, a && !a.goals.length ? lack({ ...a, p: S.page }) : 'Kiểm tra lại cách ghi trên bản vẽ, hoặc chạm thẳng vào vị trí đó.'));
  if (near.length) put(B, h('div', { cls: 'sect' }, h('h3', null, 'Tên gần giống'), chips(near)));
}
/** Gõ "mạch cắt" mà bản vẽ không ghi cuộn nào là cuộn cắt: cho chọn trong các cuộn đang có. */
function missRole(B, role) {
  const seen = new Set(), l = S.M.els.filter(e => e.type === 'coil' && (e.full || e.tag) && !seen.has(e.full || e.tag) && seen.add(e.full || e.tag)).map(hitOf), s = role === 'close' ? 'đóng' : 'cắt';
  put(B, h('div', { cls: 'goal' }, h('h2', null, `Chưa rõ đâu là cuộn ${s}`)), h('p', { cls: 'hint' }, `Bản vẽ không ghi cuộn nào là cuộn ${s} theo cách ứng dụng nhận ra được (${role === 'close' ? 'YC, HC, CLOSING COIL, cuộn đóng' : 'YT, TC, TRIP COIL, cuộn cắt'}). Hãy gõ tên cuộn đó, hoặc chạm thẳng vào nó trên bản vẽ.`));
  if (l.length) put(B, h('div', { cls: 'sect' }, h('h3', null, 'Các cuộn dây có trên bản vẽ'), chips(l)));
}
function similar(q) {
  const k = key(q), D = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
  const seen = new Set();
  return S.M.index.filter(o => o.kind === 'el' || o.kind === 'net').map(o => ({ o, d: D(k, o.k) })).filter(z => z.d <= Math.max(1, Math.floor(k.length / 3))).sort((a, b) => a.d - b.d).map(z => z.o).filter(o => !seen.has(o.k) && seen.add(o.k)).slice(0, 8);
}
/** Mạch cắt, mạch đóng có trên bản vẽ: bấm một lần là ra sơ đồ trích. */
function quick() {
  const l = ['trip', 'close'].flatMap(r => coilsFor(S.M, r).slice(0, 4)).map(roleHit); if (!l.length) return null;
  return h('div', { cls: 'sect' }, h('h3', null, 'Vẽ sơ đồ trích'), h('div', { cls: 'chips' }, l.map(o => h('button', { type: 'button', onclick: () => { S.q = $('q').value = o.label; $('clear').hidden = !o.label; pick(o, { fresh: true }); D.draw(); } }, `${o.role === 'close' ? 'Mạch đóng' : 'Mạch cắt'} ${o.label}`.trim(), h('small', null, where(o))))));
}
/** Vài vị trí tiêu biểu để người dùng thử ngay: cuộn dây, đèn, cực đấu dây. */
function starters() {
  const out = [], seen = new Set();
  for (const e of [...S.M.els].sort((a, b) => (isLoad(b) ? 1 : 0) - (isLoad(a) ? 1 : 0))) { const l = e.full || e.tag; if (!l || seen.has(l) || !['coil', 'lamp', 'motor', 'terminal'].includes(e.type)) continue; seen.add(l); out.push(hitOf(e)); if (out.length >= 8) break; }
  return out;
}

/** [0,1,2,5] thành "1-3, 6" */
function span(l) { const o = []; for (const p of l) { const z = o[o.length - 1]; if (z && z[1] === p) z[1]++; else o.push([p + 1, p + 1]); } return o.map(([a, b]) => (a === b ? a : b === a + 1 ? `${a}, ${b}` : `${a}-${b}`)).join(', '); }
/** Đọc lại cách ghi ở trên: mỗi dòng một cụm. Trả về chuỗi là dòng ghi sai. */
function readGroups(s) {
  const out = [], used = new Set(), n = S.doc.pages.length;
  for (const line of s.split(/[\n;]+/)) {
    const l = []; if (!line.trim()) continue;
    for (const [, a, b] of line.replace(/[\u2013\u2014]/g, '-').replace(/\s*-\s*/g, '-').matchAll(/(\d+)(?:-(\d+))?/g)) for (let p = +a; p <= Math.min(n, +(b || a)); p++) if (p > 0 && !used.has(p - 1)) { used.add(p - 1); l.push(p - 1); }
    if (!l.length) return line.trim(); out.push(l.sort((a, b) => a - b));
  }
  return out;
}
/** Khai báo trang nào thuộc tủ nào, khi nhiều tủ dùng trùng số dây. */
async function groupsDialog() {
  const t = h('textarea', { id: 'gr', rows: '5', spellcheck: 'false', autocomplete: 'off' }); t.value = S.M.groups.map(span).join('\n');
  const v = await dialog('Cụm trang theo tủ', h('div', null, h('p', null, 'Nhiều tủ, nhiều ngăn lộ thường dùng trùng số dây. Mỗi dòng dưới đây ghi các trang của một tủ, ví dụ 1-3. Số dây giống nhau chỉ được nối trong cùng một dòng.'), h('label', null, `Trang của từng tủ, file có ${S.doc.pages.length} trang`, t), h('p', null, (byGroup() && !S.edits.groups ? `Đang chia theo nhóm ghi ở khung tên: ${[...new Set(S.M.X.place.filter(Boolean))].slice(0, 6).join(', ')}. ` : '') + 'Trang không ghi ở dòng nào là trang dùng chung cho mọi tủ. Để trống nếu cả file là một tủ.')), [['Hủy', null], ['Tự nhận ra', () => 'auto'], ['Áp dụng', () => ({ s: t.value })]]);
  if (!v) return;
  const g = v === 'auto' ? undefined : readGroups(v.s); if (typeof g === 'string') { toast(`Dòng "${g.slice(0, 30)}" chưa đúng. Ghi số trang, ví dụ 1-3 hoặc 1, 2, 5.`, 5000); return; }
  S.edits = { ...S.edits, groups: g }; applied(); overview(); toast(S.M.groups.length > 1 ? `Đã chia ${S.M.groups.length} cụm trang.` : 'Số dây trùng nhau được nối trong toàn bộ file.');
}

// ---------------------------------------------------------------- chuyển trang

const refHit = r => { const b = refBox(S.M, r); return { kind: 'ref', ref: r.id, p: r.p, x: r.x, y: r.y, tx: (b[0] + b[2]) / 2, ty: (b[1] + b[3]) / 2, at: r.grid, label: r.text, what: 'chỗ dây sang trang khác' }; };
const hotRefs = r => { const o = new Set(), add = i => { if (i !== undefined) o.add(i); }; for (const s of r.steps) if (s.kind === 'jump' && s.ref !== undefined) { add(s.ref); add(S.M.refs[s.ref].to?.ref); } if (r.source.kind === 'ref') add(r.source.ref); return o; };
/** Nhớ chỗ đang xem để nút "Về trang n" đưa về đúng chỗ đó. */
const leave = () => { S.ret = { p: S.page, t: { ...V.t } }; };

/** Một câu cho biết mạch giữa các trang đã nối được đến đâu. */
function linkLine() {
  const R = S.M.refs, ok = R.filter(r => r.to).length; if (R.length) return ok === R.length ? `Đã nối đủ ${ok} chỗ chuyển trang.` : `Đã nối ${ok} trên ${R.length} chỗ chuyển trang.`;
  return S.M.links.some(l => l.type !== 'manual' && S.M.nodes[l.a].p !== S.M.nodes[l.b].p) ? 'Không thấy chữ nào chỉ sang tờ khác, các trang đang được nối theo số dây và cực trùng nhau.' : 'Chưa thấy chữ nào chỉ sang tờ khác nên các trang chưa được nối với nhau.';
}

/** Báo đúng tờ nào đang thiếu và file đang có những tờ nào của nhóm đó. */
function lack(r) {
  const M = S.M, w = wanted(M, r), g = /=[^/]+/.exec(w)?.[0], has = g && sheetsOf(M, g);
  return `${cap(w)} không có trong file này. ` + (has ? `Nhóm ${g} đang có tờ ${has}. ` : g ? `File không có tờ nào của nhóm ${g}. ` : '') + 'Hãy mở thêm file có tờ đó, chọn nhiều file cùng lúc.';
}
/** Chạm vào chữ chỉ sang tờ khác. Nếu chữ nằm trên đường mạch đang xem thì đi tiếp theo đường đó. */
function follow(k) {
  if (k.mark) {
    const m = k.mark; if (!m.goals.length) { toast(lack({ ...m, p: S.page }), 7000); return; }
    const g = goalOf(S.M, m, S.page), u = S.M.pages[g.p]?.u || 5, o = S.M.colShift || 0; leave(); showPage(g.p); inset(); S.spot = g.box && { p: g.p, box: g.box }; V.fit(g.box && grow(g.box, (g.ref || g.text ? 12 : 3) * u));
    toast(`Đã mở ${pg(g.p)}${g.ref || g.text ? ', chỗ ghi ' + (g.text || g.ref.text) : g.box ? ', ô ' + (m.row || '') + (m.col == null ? '' : m.col + o) : ''}.`); return;
  }
  const r = k.ref, s = path()?.steps.find(s => s.kind === 'jump' && s.ref !== undefined && (s.ref === r.id || s.ref === r.to?.ref)); if (s && s.p !== s.from) return cross(s);
  leave(); pick({ ...refHit(r), far: !!r.to || r.goal != null }); if (narrow.matches) openSheet(false);
}
/** Sang phía bên kia của một bước chuyển trang trên đường mạch đang xem. */
function cross(s) {
  const to = S.page === s.p ? s.from : s.p, r = path(); leave(); S.step = s; mark(); inset(); showPage(to); const b = boxOnPage(r, to), n = S.M.nodes[to === s.p ? s.na : s.nb], u = S.M.pages[to].u; V.fit(grow(b || [n.x, n.y, n.x, n.y], 6 * u), { max: 30 / u });
}
/** Nhìn một trong hai đầu của chỗ chuyển trang. Chưa biết đầu kia thì mở trang và khoanh ô được chỉ tới. */
function viewRef(x) {
  const M = S.M, r = M.refs[x.ref], q = x.far ? r.to : r, p = q ? q.p : r.goal ?? r.p, an = M.pages[p]; showPage(p); if (!an) return V.fit(null);
  if (q) { const n = M.nodes[q.n], u = an.u; return V.fit([n.x - 26 * u, n.y - 15 * u, n.x + 26 * u, n.y + 15 * u]); }
  const z = zoneBox(an, r.row, r.col == null ? null : r.col + (M.colShift || 0)); S.spot = z && { p, box: z }; V.fit(z && grow(z, 3 * an.u));
}
function turnEnd(x, far) { x.far = far; render(); viewRef(x); }
/** Tóm tắt ở thanh dưới, để điện thoại không cần mở bảng vẫn qua lại được hai đầu dây. */
function markRef(x) {
  const r = S.M.refs[x.ref], q = x.far ? r.to : r, other = r.to || r.goal != null;
  $('now').replaceChildren(h('b', null, x.far && !q ? cap(pg(r.goal)) + ': chưa rõ đầu dây' : `${cap(pg(q.p))}${place(q.n).at ? ', ô ' + place(q.n).at : ''}`), h('span', null, x.far ? `${r.to ? 'nối tiếp' : 'được chỉ tới'} từ trang ${r.p + 1}, chỗ ghi ${r.text}` : r.to ? `chỗ ghi ${r.text}, sang trang ${r.to.p + 1}` : missText(S.M, r)));
  $('prev').disabled = !x.far; $('next').disabled = x.far || !other;
}

function refCard(B, x) {
  const M = S.M, r = M.refs[x.ref], q = r.to, back = q?.ref !== undefined ? M.refs[q.ref] : null, sib = M.refs.filter(z => z !== r && z.p === r.p && z.t[0] === r.t[0]);
  const end = (far, p, n, note) => h('button', { type: 'button', 'aria-pressed': String(!!x.far === far), onclick: () => { turnEnd(x, far); if (narrow.matches) openSheet(false); } }, h('i', { 'aria-hidden': 'true' }), h('b', null, cap(pg(p)) + (n !== undefined && place(n).at ? ', ô ' + place(n).at : '')), h('span', null, note));
  const says = q && (back ? 'ghi ' + back.text : r.by ? (r.why === 'terminal' ? 'cùng cực ' : 'cùng số dây ') + r.by : r.hand ? 'nối tay' : 'đầu dây ở ô được chỉ');
  put(B, h('div', { cls: 'sect ends' }, end(false, r.p, r.n, 'ghi ' + r.text), q ? end(true, q.p, q.n, says) : r.goal != null && end(true, r.goal, undefined, 'trang được chỉ tới, chưa rõ đầu dây nào')));
  if (sib.length) put(B, h('div', { cls: 'sect' }, h('h3', null, 'Chữ này còn chỉ tới'), h('div', { cls: 'chips' }, sib.map(z => h('button', { type: 'button', onclick: () => pick({ ...refHit(z), far: true }) }, cap(pg(z.to?.p ?? z.goal ?? 0)))))));
  const j = h('button', { type: 'button', cls: q ? 'plain' : 'main', onclick: () => joinFrom(r) }, 'Nối tay'), t = h('button', { type: 'button', cls: 'plain', onclick: () => askRef(r.p, r.t.find(i => /\d/.test(M.pages[r.p].texts[i].s)) ?? r.t[0]) }, 'Chỉ sang tờ khác'), go = h('button', { type: 'button', cls: q ? 'main' : 'plain', onclick: () => { const n = x.far && q ? q.n : r.n; pick(fill({ kind: 'net', net: M.nodes[n].net, n, ...place(n) })); if (narrow.matches) openSheet(false); } }, 'Dò mạch đến đây');
  if (!q) put(B, h('div', { cls: 'note warn' }, h('p', null, r.miss !== 'cut' && r.goal == null ? lack(r) + ' Nếu tờ đó đã có trong file thì ứng dụng đang đọc nhầm số tờ, hãy bấm "Số tờ của trang" để khai báo lại.' : cap(missText(M, r)) + '. ' + (r.miss === 'cut' ? 'Bấm "Nối tay" để nối sang đầu dây đúng.' : 'Bấm "Nối tay" rồi chạm vào đầu dây nối tiếp ở trang đó. Nếu trang được chỉ tới không đúng, sửa lại số tờ.'))));
  else if (!r.sure && !r.hand) put(B, h('div', { cls: 'note warn' }, h('p', null, h('b', null, 'Chưa chắc chắn. '), cap(doubt({ how: 'xref', why: r.why, sure: false })) + '.')));
  else put(B, h('p', { cls: 'hint' }, r.hand ? 'Chỗ này được nối bằng tay.' : back ? 'Hai tờ chỉ qua lại nhau, chỗ nối chắc chắn.' : `Tờ kia không ghi ngược lại, nối theo ${r.why === 'terminal' ? 'cực' : 'số dây'} ${r.by}.`));
  put(B, h('div', { cls: 'acts' }, q ? [go, h('button', { type: 'button', cls: 'plain', onclick: () => unlink(r.n, q.n) }, 'Nối sai, bỏ chỗ này')] : [r.goal != null || r.miss === 'cut' ? j : null, t, h('button', { type: 'button', cls: 'plain', onclick: sheetDialog }, 'Số tờ của trang'), go]));
}

/** Bỏ một chỗ nối giữa hai trang do ứng dụng tự nhận. Chỗ nối tay thì bỏ luôn lần nối đó. */
function unlink(a, b) {
  const A = place(a), Z = place(b), hand = S.edits.joins.find(j => j.p2 !== undefined && j.p2 !== j.p && [[A, Z], [Z, A]].some(([m, n]) => j.p === m.p && j.p2 === n.p && Math.hypot(j.x1 - m.x, j.y1 - m.y) < S.M.pages[m.p].u && Math.hypot(j.x2 - n.x, j.y2 - n.y) < S.M.pages[n.p].u));
  if (hand) { S.edits.joins = S.edits.joins.filter(j => j !== hand); applied(); } else edit('unlinks', { p: A.p, x: A.x, y: A.y, p2: Z.p, x2: Z.x, y2: Z.y });
  if (S.hit?.kind === 'ref') { S.hit.far = false; render(); overview(); } toast(hand ? 'Đã bỏ chỗ nối tay.' : 'Đã bỏ chỗ nối. Lấy lại bằng "Hoàn tác" trong mục Sửa nhận dạng.', 5000);
}
/** Nối tay từ một chỗ chuyển trang: mở sẵn trang được chỉ tới, người dùng chỉ còn chạm vào đầu dây nối tiếp. */
function joinFrom(r) {
  S.nets = false; setTool('join'); S.pick1 = { p: r.p, x: r.x, y: r.y, from: r.text }; render(); if (r.goal != null) viewRef({ ...refHit(r), far: true }); drawTools(); V.changed(); if (narrow.matches) openSheet(false);
}

function openLinks() { pick({ kind: 'links', p: S.page, label: 'Chỗ chuyển trang', what: '' }); openSheet(true); }
function linkList(B) {
  const M = S.M, R = M.refs, one = R.filter(r => r.to?.ref === undefined || r.id < r.to.ref), bad = one.filter(r => !r.to), soft = one.filter(r => r.to && !r.sure && !r.hand), good = one.filter(r => r.to && (r.sure || r.hand)), more = M.links.filter(l => l.type !== 'xref' && l.type !== 'manual' && M.nodes[l.a].p !== M.nodes[l.b].p).length;
  const item = r => h('button', { type: 'button', onclick: () => { S.ret = null; pick(refHit(r)); if (narrow.matches) openSheet(false); } }, r.text, h('small', null, r.to ? `${where({ p: r.p, at: r.grid })} sang ${where(place(r.to.n))}` : `${where({ p: r.p, at: r.grid })}, ${missText(M, r)}`));
  const sect = (title, l) => { if (!l.length) return null; const lim = S.all ? Infinity : 12; return h('div', { cls: 'sect' }, h('h3', null, `${title} (${l.length})`), h('div', { cls: 'chips' }, l.slice(0, lim).map(item), l.length > lim && h('button', { type: 'button', cls: 'moreb', onclick: () => { S.all = true; render(); } }, `Thêm ${l.length - lim} chỗ`))); };
  put(B, h('div', { cls: 'goal' }, h('h2', null, 'Chỗ chuyển trang'), h('button', { type: 'button', cls: 'plain', onclick: () => { if (S.stack.length) return back(); S.hit = null; render(); } }, 'Quay lại')), h('p', { cls: 'hint' }, linkLine() + (R.length ? ' Trên bản vẽ, chạm vào chữ có khung tím để sang đầu dây bên kia.' : '')),
    h('div', { cls: 'acts' }, h('button', { type: 'button', cls: R.some(r => r.to) ? 'plain' : 'main', onclick: () => { startTool('ref'); openSheet(false); } }, 'Chỉ thêm một chỗ'), h('button', { type: 'button', cls: 'plain', onclick: sheetDialog }, 'Số tờ của trang')),
    sect('Chưa nối được', bad), sect('Nối rồi nhưng cần kiểm tra', soft), sect('Đã nối', good),
    more > 0 && h('div', { cls: 'note' }, h('p', null, `Ngoài các chữ chỉ sang tờ khác, có ${more} chỗ được nối vì trùng số dây, trùng cực hoặc trùng tên. Khi dò, các chỗ này hiện màu vàng nếu cần kiểm tra. Nhiều tủ dùng trùng số dây thì khai báo ở "Cụm trang theo tủ".`)));
}

/** Đọc số tờ người dùng gõ: "25", "=E02/25" hoặc "E02/25". Trả về { page, loc } hoặc null. */
function typedSheet(v) { const t = v.trim(), z = pageLabel(t) || pageLabel('=' + t); return z || (/^\d{1,4}$/.test(t) && +t > 0 ? { page: +t, loc: '' } : null); }
const byGroup = () => !!S.M?.X.byGroup, WRONG = 'Ghi số tờ, ví dụ 5. Bản vẽ chia nhóm thì ghi cả nhóm, ví dụ =E02/25.';
/** Người dùng chỉ một chữ và cho biết nó trỏ tới tờ nào. Mọi chữ ghi cùng kiểu được hiểu theo. */
async function askRef(p, i) {
  const t = S.M.pages[p].texts[i], old = S.M.refs.find(r => r.p === p && r.t.includes(i)), o = old || t.opt?.[0], g = /=[^+&]+/.exec(o?.loc || '')?.[0], n = h('input', { type: 'text', id: 'rn', value: o?.page ? (g ? g + '/' : '') + o.page : (/\d+/.exec(t.s) || [''])[0].slice(0, 4), maxlength: '24', autocomplete: 'off', spellcheck: 'false' }), all = h('input', { type: 'checkbox', id: 'ra', checked: true });
  const v = dialog(`Chữ "${t.s}" chỉ sang tờ nào?`, h('div', null, h('label', null, byGroup() ? 'Tên tờ ghi ở khung tên, ví dụ =E02/25' : 'Số tờ ghi ở khung tên', n), h('label', { cls: 'check' }, all, 'Hiểu mọi chữ ghi cùng kiểu như vậy'), h('p', { cls: 'hint' }, sheetLine(p))), [['Hủy', null], ['Không chỉ sang tờ nào', () => 'no'], ['Lưu', () => ({ to: n.value, all: all.checked })]]); n.select();
  const a = await v; if (!a) return; const was = S.M.refs.filter(r => r.to).length, me = { p, x: t.cx, y: t.cy };
  if (a === 'no') { edit('refs', { not: t.s, ...me }); toast(`"${t.s}" không còn được coi là chữ chỉ sang tờ khác.`); return; }
  const to = typedSheet(a.to); if (!to) { toast(WRONG, 5000); return; }
  edit('refs', { s: t.s, to: to.page, ...(to.loc && { loc: to.loc }), ...me, ...(a.all && rule(t.s, to.page, to.loc)) });
  const R = S.M.refs, now = R.filter(r => r.to).length, r = R.find(r => r.p === p && r.t.includes(i));
  toast(!r ? 'Chữ này không nằm cạnh đầu dây nào. Dùng "Nối dây" để nối tay hai đầu.' : r.goal == null ? lack(r) : now > was ? `Đã nối thêm ${now - was} chỗ chuyển trang.` : r.to ? 'Đã nối.' : `Đã hiểu, nhưng ${missText(S.M, r)}. Dùng "Nối dây" để nối tay.`, 6000);
}
const rule = (s, to, loc) => { const z = learn(s, to, loc); return z ? { rx: z.rx, ...(z.rg && { rg: true }) } : {}; };
const HOW = { user: 'theo khai báo của bạn', title: 'đọc ở khung tên', names: 'suy ra từ các tên tín hiệu ghi trùng nhau ở hai tờ', file: 'đọc ở tên file', order: 'tính theo thứ tự trang vì không thấy số tờ ở khung tên' };
const sheetLine = p => (S.M.sheet[p] != null ? `Trang ${p + 1} của file đang được hiểu là tờ ${sheetName(S.M, p).replace('tờ ', '')}, ${HOW[S.M.X.how]}.` : `Chưa đọc được số tờ của trang ${p + 1}.`);
/** Khai báo trang đang xem là tờ số mấy, khi khung tên đọc nhầm hoặc file có thêm trang bìa. */
async function sheetDialog() {
  const p = S.page, M = S.M, n = S.doc.pages.length, G = q => (M.X.byGroup && M.X.place[q]) || '', name = (q, v) => (G(q) ? G(q) + '/' : '') + v;
  const i = h('input', { type: 'text', id: 'sh', value: M.sheet[p] == null ? '' : name(p, M.sheet[p]), maxlength: '24', autocomplete: 'off', spellcheck: 'false' }), all = h('input', { type: 'checkbox', id: 'sa', checked: true }), L = []; // các trang có số tờ nối tiếp được gộp thành một dòng
  M.sheet.forEach((v, q) => { const z = L[L.length - 1]; if (z && G(q) === G(z.a) && (v == null ? z.v == null : z.v != null && v === z.v + q - z.a)) z.b = q; else L.push({ a: q, b: q, v }); });
  const v = dialog(`Trang ${p + 1} là tờ số mấy?`, h('div', null, h('p', null, sheetLine(p)), h('label', null, 'Số tờ ghi ở khung tên', i), p < n - 1 && h('label', { cls: 'check' }, all, 'Các trang sau đánh số nối tiếp'), h('p', { cls: 'hint' }, 'Bản vẽ chia nhóm thì ghi cả nhóm, ví dụ =E02/25. Để trống nếu trang này không có số tờ, ví dụ trang bìa.'),
    h('h3', null, 'Đang hiểu cả file'), h('ul', null, L.slice(0, 8).map(z => h('li', null, (z.a === z.b ? `Trang ${z.a + 1}` : `Trang ${z.a + 1} đến ${z.b + 1}`) + (z.v == null ? ': không có số tờ' : `: tờ ${name(z.a, z.v)}${z.a === z.b ? '' : ` đến ${z.v + z.b - z.a}`}`))), L.length > 8 && h('li', null, `và ${L.length - 8} đoạn khác`))), [['Hủy', null], ...(S.edits.sheets ? [['Tự nhận ra', () => 'auto']] : []), ['Áp dụng', () => ({ s: i.value.trim(), all: all.checked })]]); i.select();
  const a = await v; if (!a) return; let N;
  if (a !== 'auto') {
    const z = a.s && typedSheet(a.s); if (a.s && !z) { toast(WRONG, 5000); return; }
    N = { ...S.edits.sheets }; if (!z) N[p] = null; else for (let q = p; q < (a.all ? n : p + 1) && G(q) === G(p); q++) N[q] = z.loc ? `${z.loc}/${z.page + q - p}` : z.page + q - p; // sang nhóm khác thì số tờ đánh lại từ đầu
  }
  S.edits = { ...S.edits, sheets: N }; applied(); toast(linkLine(), 5000);
}

function noSource(R) {
  const ends = (R.ends || []).slice(0, 12);
  return h('div', { cls: 'note warn' }, h('p', null, h('b', null, 'Chưa lần ra nguồn. '), ends.length ? 'Dây nối thẳng với vị trí này được tô vàng. Trong mạch có các đầu dây sau, chọn đầu dây là nguồn để dò tiếp.' : 'Dây nối thẳng với vị trí này (tô vàng) không tới cực nguồn nào. Có thể nét vẽ bị đứt, hãy xem lại bằng mục "Xem các mạch đã nhận ra".'),
    ends.length > 0 && h('div', { cls: 'chips', style: 'margin-top:10px' }, ends.map(o => h('button', { type: 'button', onclick: () => { S.mark = o; showPage(o.p); const u = S.M.pages[o.p].u; V.fit([o.x - 24 * u, o.y - 14 * u, o.x + 24 * u, o.y + 14 * u]); askSource(o.p, o.x, o.y, o.s); } }, o.s || 'Đầu dây hở', h('small', null, where(o))))));
}

/** Đánh dấu bước đang xem trong danh sách và ở thanh đi từng đoạn. */
function mark() {
  const r = path(), y = S.hit; $('walk').hidden = !r && y?.kind !== 'ref'; if (y?.kind === 'ref') return markRef(y); if (!r) return;
  const segs = r.steps.filter(s => s.kind === 'seg'), i = segs.indexOf(S.step);
  document.querySelectorAll('.run li').forEach(li => { const on = r.steps[+li.dataset.i] === S.step; li.classList.toggle('on', on); if (on) { li.setAttribute('aria-current', 'step'); li.scrollIntoView({ block: 'nearest' }); } else li.removeAttribute('aria-current'); });
  const n = $('now'), x = S.hit;
  if (S.step) { const s = S.step, li = document.querySelector('.run li.on'); n.replaceChildren(h('b', null, s.kind === 'seg' ? `Đoạn ${s.no}/${segs.length}: d${segName(s).slice(1)}` : li?.querySelector('b')?.textContent || ''), h('span', null, li?.querySelector('span')?.textContent || '')); }
  else n.replaceChildren(h('b', null, `${segs.length} đoạn đến ${x.label || x.what}`), h('span', null, narrow.matches ? 'Chạm để xem danh sách' : 'Bấm mũi tên để đi từng đoạn'));
  $('prev').disabled = !S.step; $('next').disabled = i === segs.length - 1 && S.step?.kind === 'seg';
}
function walk(d) {
  if (S.draw?.open) return;
  if (S.hit?.kind === 'ref') { const b = $(d > 0 ? 'next' : 'prev'); if (!b.disabled) turnEnd(S.hit, d > 0); return; }
  const r = path(); if (!r) return; const segs = r.steps.filter(s => s.kind === 'seg'); if (!segs.length) return;
  let i = segs.indexOf(S.step);
  if (i < 0 && S.step) { const at = r.steps.indexOf(S.step); i = d > 0 ? segs.findIndex(s => r.steps.indexOf(s) > at) - 1 : segs.filter(s => r.steps.indexOf(s) < at).length; }
  i += d; if (i < 0) return overview(); if (i < segs.length) show(segs[i]);
}
function openSheet(v) { $('panel').classList.toggle('open', v); $('grip').setAttribute('aria-expanded', String(v)); $('grip').setAttribute('aria-label', v ? 'Thu gọn danh sách' : 'Mở danh sách đoạn mạch'); inset(); }

// ---------------------------------------------------------------- gợi ý khi gõ

let sug = [], act = -1;
function suggest() {
  const q = $('q').value; $('clear').hidden = !q; act = -1;
  if (!q.trim() || !S.M) return hideSug();
  const f = fold(q).replace(/\s+/g, ' '), roles = ['trip', 'close'].filter(r => askedRole(q) === r || f.length > 2 && ['MACH ', 'CUON ', 'CUON DAY '].some(s => (s + (r === 'trip' ? 'CAT' : 'DONG')).startsWith(f))); // đang gõ dở "mạch cắt"
  sug = [...roles.flatMap(r => coilsFor(S.M, r).slice(0, 6)).map(roleHit), ...search(S.M, q, 40)].slice(0, 12);
  const L = $('sug'); L.replaceChildren(...(sug.length ? sug.map((o, i) => h('li', { role: 'option', id: 'sug' + i, 'aria-selected': 'false', onpointerdown: e => e.preventDefault(), onclick: () => choose(i) }, h('b', null, o.label || cap(o.what)), h('small', null, o.kind === 'page' ? '' : `tr. ${o.p + 1}${o.at ? ' ' + o.at : ''}`), h('span', null, o.role ? `${o.what}, ${o.role === 'close' ? 'mạch đóng' : 'mạch cắt'} máy cắt` : o.what))) : [h('li', { cls: 'none' }, S.busy ? 'Đang nhận dạng, chờ một chút' : 'Không có trên bản vẽ')]));
  L.hidden = false; $('q').setAttribute('aria-expanded', 'true');
}
function hideSug() { $('sug').hidden = true; $('q').setAttribute('aria-expanded', 'false'); $('q').removeAttribute('aria-activedescendant'); act = -1; }
function choose(i) { const o = sug[i]; if (!o) return; D.leave(); S.draw = null; if (o.role && !o.label) { $('q').blur(); return go(o.role === 'close' ? 'mạch đóng' : 'mạch cắt'); } S.q = $('q').value = o.label; hideSug(); $('q').blur(); $('clear').hidden = false; const same = search(S.M, o.label).filter(z => z.exact); S.hits = same.length > 1 ? same.slice(0, 40) : []; stopTool(); pick(o, { fresh: true }); openSheet(false); }
function move(d) { const n = sug.length; if ($('sug').hidden || !n) return suggest(); act = (act + d + n) % n; [...$('sug').children].forEach((e, i) => { e.classList.toggle('on', i === act); e.setAttribute('aria-selected', String(i === act)); if (i === act) e.scrollIntoView({ block: 'nearest' }); }); $('q').setAttribute('aria-activedescendant', 'sug' + act); }

// ---------------------------------------------------------------- sửa nhận dạng

const TOOLS = { join: ['Nối dây', 'Chạm vào hai điểm cần nối liền với nhau.'], cut: ['Cắt dây', 'Chạm vào chỗ dây bị nối nhầm để cắt rời.'], tag: ['Đặt tên', 'Chạm vào thiết bị hoặc cực để đặt lại tên.'], src: ['Đặt nguồn', 'Chạm vào dây hoặc cực là nguồn cấp hoặc cực về.'], ref: ['Chỉ sang trang', 'Chạm vào chữ chỉ sang tờ khác, ví dụ /5.3, SH.5, 5/C3.'] };
const countEdits = () => KINDS.reduce((s, k) => s + S.edits[k].length, 0);
const anyEdit = () => countEdits() > 0 || !!S.edits.groups || !!S.edits.turn || !!S.edits.sheets;
function startTool(t) { S.nets = false; setTool(TOOLS[t] ? t : 'join'); render(); }
function setTool(t) { S.tool = t; S.pick1 = null; $('stage').classList.add('edit'); drawTools(); V.changed(); }
function stopTool() { S.tool = null; S.pick1 = null; $('stage').classList.remove('edit'); $('tools').hidden = true; }
function drawTools() {
  const T = $('tools'); T.hidden = false;
  T.replaceChildren(h('p', null, S.pick1?.from ? `Chạm vào đầu dây nối tiếp của chỗ ghi "${S.pick1.from}" (có thể chuyển sang trang khác).` : S.pick1 ? 'Chạm tiếp điểm thứ hai (có thể chuyển sang trang khác).' : TOOLS[S.tool][1]), h('div', { cls: 'chips' }, Object.entries(TOOLS).filter(([k]) => k !== 'ref' || S.doc.pages.length > 1).map(([k, v]) => h('button', { type: 'button', 'aria-pressed': String(S.tool === k), onclick: () => setTool(k) }, v[0])), h('button', { type: 'button', disabled: !countEdits(), onclick: undo }, 'Hoàn tác'), h('button', { type: 'button', onclick: () => { stopTool(); render(); overview(); V.changed(); } }, 'Xong')));
}
function edit(kind, v) { S.edits[kind].push({ ...v, t: Date.now() }); applied(); }
function applied() { rebuild(); if (S.tool) drawTools(); render(); V.changed(); persist(); }
function undo() { let best = null; for (const k of KINDS) for (const v of S.edits[k]) if (!best || (v.t || 0) >= (best.v.t || 0)) best = { k, v }; if (!best) return; S.edits[best.k] = S.edits[best.k].filter(v => v !== best.v); applied(); toast('Đã bỏ chỉnh sửa gần nhất.'); }
function editList() {
  const L = [...S.edits.joins.map(v => ['joins', v, 'Nối dây', v.p]), ...S.edits.cuts.map(v => ['cuts', v, 'Cắt dây', v.p]), ...S.edits.tags.map(v => ['tags', v, `Đặt tên ${v.s}`, v.p]), ...S.edits.sources.map(v => ['sources', v, `Đặt nguồn ${v.s || polName(v.pol)}`, v.p]), ...latest(S.edits.refs).map(v => ['refs', v, v.not ? `"${v.not}" không chỉ sang tờ khác` : `"${v.s}" chỉ sang tờ ${v.loc ? v.loc + '/' : ''}${v.to}`, v.p]), ...S.edits.unlinks.map(v => ['unlinks', v, `Bỏ chỗ nối sang trang ${v.p2 + 1}`, v.p])];
  if (!L.length) return null;
  return h('div', { cls: 'sect' }, h('h3', null, `${L.length} chỗ đã sửa tay`), h('div', { cls: 'chips' }, L.map(([k, v, s, p]) => h('button', { type: 'button', onclick: async () => { showPage(p); const u = S.M.pages[p]?.u || 5, x = v.x ?? v.x1, y = v.y ?? v.y1; V.fit([x - 20 * u, y - 12 * u, x + 20 * u, y + 12 * u]); if (await dialog(s, h('p', null, `Trang ${p + 1}. Bỏ chỉnh sửa này?`), [['Giữ lại', null], ['Bỏ', true]])) { S.edits[k] = S.edits[k].filter(z => z !== v); applied(); } } }, s, h('small', null, `trang ${p + 1}`)))));
}

async function tap(x, y, at) {
  if (document.activeElement === $('q')) $('q').blur(); hideSug(); closeMenu(); if (S.draw?.open) return D.tap(x, y);
  const M = S.M; if (!M) return; const p = S.page, an = M.pages[p]; if (!an) return;
  const tol = Math.max(1.2, Math.min(4, 14 / (an.u * V.t.s)));
  if (!S.tool) {
    const b = at && S.pills.find(({ box }) => at.x > box[0] - 8 && at.x < box[2] + 8 && at.y > box[1] - 8 && at.y < box[3] + 8); if (b) return cross(b.s);
    const k = refAt(M, p, x, y, tol), z = k && k.d > 0.35 ? hitTest(M, p, x, y, tol) : null; // chữ chỉ sang trang nằm sát dây: ưu tiên cái gần chỗ chạm hơn
    if (k && (!z || k.d < (z.kind === 'net' ? Math.hypot(z.x - x, z.y - y) : distPointBox(x, y, M.els[z.el].box)) / an.u)) return follow(k);
  }
  if (!S.tool) { const z = hitTest(M, p, x, y, tol); if (!z) { toast('Chỗ này không có dây hay thiết bị nào.'); return; } S.q = ''; $('q').value = ''; $('clear').hidden = true; S.hits = []; const f = fill(z); if (f.label && f.kind === 'el') { S.q = $('q').value = f.label; $('clear').hidden = false; } pick(f); if (narrow.matches) openSheet(false); return; }
  if (S.tool === 'tag') {
    const z = hitTest(M, p, x, y, tol); if (!z || z.kind !== 'el') { toast('Chạm vào ký hiệu thiết bị hoặc cực đấu dây.'); return; }
    const e = M.els[z.el], i = h('input', { type: 'text', id: 'nm', value: e.full || e.tag || '', maxlength: '40', autocomplete: 'off' });
    const v = dialog('Đặt tên', h('label', null, `Tên của ${describe(e)} này`, i), [['Hủy', null], ['Lưu', () => i.value.trim()]]); i.select(); const s = await v;
    if (s) { const cx = (e.box[0] + e.box[2]) / 2, cy = (e.box[1] + e.box[3]) / 2; S.edits.tags = S.edits.tags.filter(t => !(t.p === p && Math.hypot(t.x - cx, t.y - cy) < an.u * 0.5)); edit('tags', { p, x: cx, y: cy, s }); }
    return;
  }
  if (S.tool === 'ref') { let i = -1, d = tol * an.u; an.texts.forEach((t, j) => { const q = distPointBox(x, y, t.box) + (/\d/.test(t.s) ? 0 : an.u); if (q < d) { d = q; i = j; } }); if (i < 0) toast('Chạm sát vào chữ chỉ sang tờ khác.'); else askRef(p, i); return; }
  const n = nearestNode(M, p, x, y, tol * 1.4);
  if (S.tool === 'join') {
    const q = n ? { p, x: n.x, y: n.y } : null; if (!q) { toast('Chạm sát vào đầu dây cần nối.'); return; }
    if (!S.pick1) { S.pick1 = q; drawTools(); V.changed(); return; }
    const a = S.pick1; S.pick1 = null; if (Math.hypot(a.x - q.x, a.y - q.y) < 0.3 * an.u && a.p === p) { drawTools(); V.changed(); return; }
    if (a.from) stopTool(); edit('joins', { p: a.p, x1: a.x, y1: a.y, p2: q.p, x2: q.x, y2: q.y }); toast('Đã nối hai điểm.'); if (a.from && S.hit?.kind === 'ref') { S.hit.far = true; render(); } return;
  }
  if (!n) { toast('Chạm sát vào dây.'); return; }
  if (S.tool === 'cut') { edit('cuts', { p, x: n.x, y: n.y }); toast('Đã cắt dây tại đây.'); } else askSource(p, n.x, n.y, '');
}

async function askSource(p, x, y, s) {
  const n = h('input', { type: 'text', id: 'sn', value: s || '', maxlength: '30', placeholder: 'Ví dụ +110VDC', autocomplete: 'off' });
  const o = h('select', { id: 'sp' }, [['+', 'Cực dương, nguồn cấp (+)'], ['-', 'Cực âm, đường về (-)'], ['L', 'Pha, nguồn xoay chiều (L)'], ['N', 'Trung tính (N)']].map(([v, t]) => h('option', { value: v }, t)));
  const v = await dialog('Đặt điểm này là nguồn', h('div', null, h('label', null, 'Loại', o), h('label', null, 'Tên, có thể để trống', n)), [['Hủy', null], ['Đặt nguồn', () => ({ pol: o.value, s: n.value.trim() })]]);
  if (v) edit('sources', { p, x, y, ...v }); S.mark = null; V.changed();
}

// ---------------------------------------------------------------- xuất kết quả

function stepText() {
  const R = S.res, r = path(); let s = toText(S.M, S.side === 'back' ? { feed: [], back: [r] } : R, S.side === 'back' ? 0 : S.k);
  if (S.side === 'back') s = s.replace(/^Mạch từ nguồn .*$/m, `Đường về từ ${S.hit.label || S.hit.what} đến ${r.source.s || 'cực âm'}`);
  return `${s}\nBản vẽ: ${S.doc.name}\nKết quả đọc từ bản vẽ, cần đối chiếu thực tế trước khi thao tác.`;
}
async function copySteps() { toast((await copyText(stepText())) ? 'Đã chép các bước, dán được vào Zalo.' : 'Trình duyệt không cho chép. Hãy dùng Lưu ảnh.'); }
const canShare = () => { try { return !window.claude?.use && !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }); } catch (e) { return false; } };

/** Ảnh gồm các trang có đường mạch đi qua, kèm tiêu đề. */
async function image(share) {
  const r = path(); if (!r) return;
  toast('Đang tạo ảnh', 20000); await document.fonts?.ready;
  const ps = [...new Set(r.steps.map(s => s.p))], W = ps.length > 4 ? 1500 : 2000, PAD = 28, HEAD = 128, font = getComputedStyle(document.body).fontFamily;
  const parts = ps.map(p => { const an = S.M.pages[p]; let b = grow(boxOnPage(r, p), 7 * an.u); const min = 70 * an.u; if (b[2] - b[0] < min) { const m = (min - b[2] + b[0]) / 2; b[0] -= m; b[2] += m; } b = [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(an.w, b[2]), Math.min(an.h, b[3])]; const s = Math.min((W - 2 * PAD) / (b[2] - b[0]), 34 / an.u); return { p, b, s, h: Math.ceil((b[3] - b[1]) * s) }; });
  const c = document.createElement('canvas'); c.width = W; c.height = Math.min(16000, HEAD + parts.reduce((s, q) => s + q.h + 62, 0) + 56); const g = c.getContext('2d', { alpha: false });
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height); g.fillStyle = INK.dark; g.font = `700 40px ${font}`; g.fillText(S.side === 'back' ? `Đường về từ ${S.hit.label || S.hit.what}` : `Từ ${r.source.s || 'nguồn'} đến ${S.hit.label || S.hit.what}`, PAD, 58, W - 2 * PAD);
  g.font = `400 24px ${font}`; g.fillStyle = '#54585f'; const d = new Date(); g.fillText(`${S.doc.name}. ${S.side === 'feed' && S.res.feed.length > 1 ? `Nhánh ${S.k + 1} trên ${S.res.feed.length}. ` : ''}Ngày ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`, PAD, 98, W - 2 * PAD);
  let y = HEAD;
  for (const q of parts) {
    const t = document.createElement('canvas'), an = S.M.pages[q.p]; t.width = Math.ceil((q.b[2] - q.b[0]) * q.s); t.height = q.h; const z = t.getContext('2d', { alpha: false }); z.fillStyle = '#fff'; z.fillRect(0, 0, t.width, t.height);
    const T = { s: q.s, x: -q.b[0] * q.s, y: -q.b[1] * q.s }; await S.doc.pages[q.p].paint(z, T, new AbortController().signal);
    const o = document.createElement('canvas'); o.width = t.width; o.height = t.height; paintTrace(o.getContext('2d'), T, q.p, { M: S.M, main: S.side === 'feed' ? r : null, back: S.side === 'back' ? r : null, others: S.side === 'feed' ? S.res.feed.filter((_, i) => i !== S.k) : [], font, veil: 0.5 });
    g.fillStyle = INK.dark; g.font = `600 26px ${font}`; g.fillText(`Trang ${q.p + 1}`, PAD, y + 32); g.drawImage(t, PAD, y + 46); g.drawImage(o, PAD, y + 46); g.strokeStyle = '#d8dade'; g.lineWidth = 2; g.strokeRect(PAD, y + 46, t.width, t.height); y += q.h + 62;
  }
  g.fillStyle = '#54585f'; g.font = `400 22px ${font}`; g.fillText('Kết quả đọc từ bản vẽ, cần đối chiếu thực tế trước khi thao tác.', PAD, y + 34);
  const blob = await new Promise(k => c.toBlob(k, 'image/png')); if (!blob) { toast('Không tạo được ảnh, đường mạch quá dài.'); return; }
  const name = `mach-${key(S.hit.label || 'vi-tri').replace(/[^A-Z0-9]+/gi, '-').toLowerCase()}.png`;
  if (share) { try { $('toast').hidden = true; await navigator.share({ files: [new File([blob], name, { type: 'image/png' })], text: stepText() }); } catch (e) { if (e.name !== 'AbortError') toast('Không chia sẻ được. Hãy dùng Lưu ảnh.'); } return; }
  toast(await saveFile(name, blob, 'Đã lưu ảnh ' + name));
}

// ---------------------------------------------------------------- trình đơn

async function menu() {
  const m = $('menu'); if (!m.hidden) return closeMenu();
  const docs = await listDocs(), B = (s, f, dis) => h('button', { type: 'button', disabled: dis, onclick: () => { closeMenu(); f(); } }, s), ready = S.M && !S.busy;
  m.replaceChildren(); put(m, B('Xem các mạch đã nhận ra', () => { S.nets = true; stopTool(); render(); openSheet(false); V.fit(null); V.changed(); }, !ready), B('Sửa nhận dạng', () => { startTool(); openSheet(false); }, !ready), S.doc.pages.length > 1 && B('Chỗ chuyển trang', openLinks, !ready), S.doc.pages.length > 1 && B('Cụm trang theo tủ', groupsDialog, !ready), B('Xoay trang này', turnDialog, !ready || S.draw?.open),
    B('Xuất phần sửa tay', async () => { toast(await saveFile('sua-' + S.doc.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\d]+/gu, '-').slice(0, 60) + '.json', new Blob([JSON.stringify({ loai: 'nhi-thu-sua', id: S.doc.id, ten: S.doc.name, edits: S.edits }, null, 1)], { type: 'application/json' }), 'Đã lưu phần sửa tay.')); }, !anyEdit()), B('Nhập phần sửa tay', () => $('fixfile').click(), !ready),
    h('hr'), B('Hướng dẫn', help), B('Bản vẽ mẫu', () => showSample('YT1')),
    docs.length > 0 && h('h2', null, 'Đã mở trên máy này'), docs.slice(0, 12).map(d => h('div', { cls: 'rec' }, h('button', { type: 'button', title: d.name, onclick: async () => { closeMenu(); const f = await getFiles(d.id); if (f) openList(f, d, d.q); else { toast('Máy này không còn giữ file, hãy mở lại.'); $('file').click(); } } }, d.name), h('button', { type: 'button', 'aria-label': 'Xóa ' + d.name + ' khỏi máy này', onclick: async e => { await dropDoc(d.id); if (S.rec?.id === d.id) S.rec = { ...S.rec, id: 'x' }; e.target.closest('.rec').remove(); } }, 'Xóa'))),
    docs.length > 0 && B('Xóa mọi bản vẽ đã lưu', async () => { if (await dialog('Xóa dữ liệu trên máy này?', h('p', null, `Xóa ${docs.length} bản vẽ và các chỉnh sửa tay đang lưu trong trình duyệt này. File gốc của bạn không bị ảnh hưởng.`), [['Hủy', null], ['Xóa', true]])) { await dropAll(); remember('last', null); if (!S.doc.sample) S.rec = null; toast('Đã xóa.'); } }));
  m.hidden = false; $('more').setAttribute('aria-expanded', 'true');
}
function closeMenu() { $('menu').hidden = true; $('more').setAttribute('aria-expanded', 'false'); }

const help = () => dialog('Cách dùng', h('div', null,
  h('ol', null, h('li', null, 'Mở bản vẽ PDF, DXF hoặc ảnh. Mỗi tờ một file thì chọn tất cả các file một lúc để mạch được nối qua các tờ.'), h('li', null, 'Nhập vị trí: tên thiết bị (YT1), chân (K1:A1), cực (X1:7 hoặc X1 7), số dây (133), tên tín hiệu (Q1.K50_2) hoặc cả địa chỉ ghi trên bản vẽ (=E02/25.6). Thêm "trang 2" để chỉ tìm trong trang đó. Gõ "mạch cắt" hoặc "mạch đóng" để tìm cuộn cắt, cuộn đóng. Hoặc chạm vào dây trên bản vẽ.'), h('li', null, 'Bấm mũi tên để đi từng đoạn từ nguồn. Màu đỏ là đường cấp, màu xanh là đường về, màu vàng là chỗ suy luận.')),
  h('h3', null, 'Sơ đồ trích'), h('p', null, 'Bấm "Vẽ sơ đồ trích" để gom mạch đang xem vào một tờ mới: từ nguồn, qua áp tô mát (CB), hàng kẹp, rơ le, tiếp điểm phụ, công tắc hành trình, đến cuộn dây rồi về cực âm. Tờ mới có kèm bảng thiết bị với cột để đánh dấu khi đối chiếu tại tủ. Tải về được dạng PDF, DXF hoặc ảnh.'),
  h('p', null, 'Chạm vào một thiết bị trên sơ đồ để mở đúng chỗ đó trên bản vẽ gốc, bấm "Về sơ đồ trích" để quay lại. Sơ đồ chỉ vẽ mạch đang xem: dây nào còn đấu tới chỗ khác thì ghi ở phần ghi chú của tờ đó. Không dùng sơ đồ trích thay cho bản vẽ hoàn công.'),
  h('h3', null, 'Loại file nên dùng'), h('p', null, 'Tốt nhất là PDF xuất trực tiếp từ phần mềm CAD hoặc DXF. Bản scan đọc kém chính xác hơn, cần kiểm tra lại. File DWG phải lưu sang DXF hoặc in ra PDF trước.'),
  h('h3', null, 'Khi dò chưa đúng'), h('p', null, 'Mở "Xem các mạch đã nhận ra" để thấy chỗ đứt hoặc nối nhầm, rồi dùng "Sửa nhận dạng" để nối, cắt, đặt tên hoặc chỉ định nguồn. Phần sửa được nhớ theo từng bản vẽ.'),
  h('h3', null, 'Mạch sang trang khác'), h('p', null, 'Chữ chỉ sang tờ khác có khung tím trên bản vẽ. Chạm vào để mở đúng đầu dây ở tờ kia, bấm "Về trang" để quay lại. Khung vàng là chỗ chưa nối được hoặc cần kiểm tra. Tờ được chỉ tới không có trong file thì ứng dụng báo rõ tờ nào.'),
  h('p', null, 'Cách đọc địa chỉ có chia nhóm, ví dụ Q1.K50_2=E02/25.6: Q1.K50_2 là tên tín hiệu, =E02 là nhóm bản vẽ (tủ hoặc ngăn lộ), 25 là số tờ trong nhóm đó, 6 là cột trên tờ. Đầu dây bên kia ghi cùng tên tín hiệu và chỉ ngược về tờ này.'),
  h('p', null, 'Ứng dụng nối theo thứ tự: hai tờ chỉ qua lại nhau (/5.3, 5/C3, SH.5), cùng một chữ trong khung mũi tên hoặc vòng tròn (A với A), cùng cực (X1:7), cùng số dây, cùng tên ở hai đầu dây hở. Bản vẽ có kiểu ghi riêng thì mở "Chỗ chuyển trang", bấm "Chỉ thêm một chỗ" rồi chạm vào một chữ, các chữ cùng kiểu được hiểu theo.'),
  h('p', null, 'File có nhiều tủ dùng trùng số dây: mở "Cụm trang theo tủ" để khai báo trang nào thuộc tủ nào, tránh nối nhầm sang tủ khác.'),
  h('h3', null, 'Ảnh chụp bằng điện thoại'), h('p', null, 'Chụp thẳng góc, lấy đủ khung bản vẽ, đủ sáng, không bóng tay. Ứng dụng tự nắn ảnh méo và tự xoay theo chiều chữ. Nếu xoay chưa đúng, dùng "Xoay trang này" trong trình đơn. Bản vẽ A3 cần ảnh rộng từ 3000 điểm ảnh, gửi qua Zalo thì gửi dạng file để ảnh không bị nén.'),
  h('h3', null, 'Bảo mật'), h('p', null, 'Bản vẽ được đọc và lưu ngay trong trình duyệt của máy này, không gửi đi đâu. Dùng máy chung thì xóa bản vẽ trong trình đơn khi xong việc.'),
  h('p', null, h('button', { type: 'button', cls: 'link', onclick: () => dialog('Giấy phép thư viện đi kèm', h('pre', { cls: 'lic', tabindex: '0' }, $('lic').content.textContent)) }, 'Giấy phép thư viện đi kèm'))));

function pagesDialog() {
  const r = path(), has = new Set(r ? r.steps.map(s => s.p) : []);
  dialog('Chọn trang', h('div', null, has.size > 0 && h('p', { cls: 'hint' }, 'Trang gạch đỏ là trang có đường mạch đi qua.'), h('div', { cls: 'pages' + (byGroup() ? ' wide' : '') }, S.doc.pages.map((g, i) => h('button', { type: 'button', cls: has.has(i) ? 'has' : null, title: g.label, 'aria-current': i === S.page ? 'true' : null, onclick: () => { $('dlg').close(); showPage(i); inset(); V.fit(null, { ms: 0 }); } }, i + 1, (z => z && z !== `tờ ${i + 1}` && h('small', null, z))(S.M && sheetName(S.M, i)))))), []);
}

// ---------------------------------------------------------------- sự kiện

$('open').onclick = () => $('file').click();
$('file').onchange = e => { takeFiles(e.target.files); e.target.value = ''; };
$('more').onclick = e => { e.stopPropagation(); menu(); };
$('fixfile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const o = JSON.parse(await f.text()), num = v => Number.isFinite(v), E = o.edits; if (o.loai !== 'nhi-thu-sua') throw 0;
    if (o.id !== S.doc.id && !(await dialog('File sửa của bản vẽ khác', h('p', null, `Phần sửa này lập cho "${String(o.ten).slice(0, 80)}", không phải bản vẽ đang mở. Vẫn áp dụng?`), [['Hủy', null], ['Áp dụng', true]]))) return;
    const page = v => Number.isInteger(v.p) && v.p >= 0 && v.p < S.doc.pages.length, txt = s => String(s ?? '').slice(0, 40), group = s => (typeof s === 'string' && pageLabel(s + '/1')?.loc === s ? s : '');
    S.edits = { joins: (E.joins || []).filter(v => page(v) && [v.x1, v.y1, v.x2, v.y2].every(num)), cuts: (E.cuts || []).filter(v => page(v) && num(v.x) && num(v.y)), tags: (E.tags || []).filter(v => page(v) && num(v.x) && num(v.y)).map(v => ({ ...v, s: txt(v.s) })), sources: (E.sources || []).filter(v => page(v) && num(v.x) && num(v.y) && ['+', '-', 'L', 'N'].includes(v.pol)).map(v => ({ ...v, s: txt(v.s) })),
      refs: (E.refs || []).filter(v => page(v) && num(v.x) && num(v.y) && (v.not || v.to > 0 && v.to < 1e4)).map(v => ({ p: v.p, x: v.x, y: v.y, t: +v.t || 0, ...(v.not ? { not: txt(v.not) } : { s: txt(v.s), to: Math.round(v.to), ...(group(v.loc) && { loc: v.loc }), ...(v.rx && rule(txt(v.s), Math.round(v.to), group(v.loc))) }) })), // khuôn chữ được lập lại, không lấy từ file
      unlinks: (E.unlinks || []).filter(v => page(v) && page({ p: v.p2 }) && [v.x, v.y, v.x2, v.y2].every(num)) };
    { const N = {}; for (const [p, v] of Object.entries(E.sheets || {})) if (page({ p: +p }) && (v === null || Number.isInteger(v) && v > 0 && v < 1e4 || typeof v === 'string' && v.length < 25 && pageLabel(v))) N[p] = v; if (Object.keys(N).length) S.edits.sheets = N; }
    if (Array.isArray(E.groups)) S.edits.groups = E.groups.filter(Array.isArray).map(l => l.filter(p => page({ p }))).filter(l => l.length);
    const T = {}; for (const [p, k] of Object.entries(E.turn || {})) if (page({ p: +p }) && [0, 1, 2, 3].includes(k)) T[p] = k; if (Object.keys(T).length) S.edits.turn = T;
    const again = Object.keys(T).map(Number).filter(p => S.doc.pages[p].turn !== T[p]); if (again.length) await reread(again); else applied();
    toast(countEdits() ? `Đã áp dụng ${countEdits()} chỗ sửa.` : 'Đã áp dụng phần sửa.');
  } catch (_) { toast('File này không phải phần sửa tay của ứng dụng.'); }
};
$('find').onsubmit = e => { e.preventDefault(); if (act >= 0) return choose(act); $('q').blur(); go($('q').value); if (S.hit && narrow.matches) openSheet(false); };
$('q').oninput = suggest; $('q').onfocus = () => { $('q').select(); if ($('q').value !== S.q) suggest(); }; $('q').onblur = () => setTimeout(hideSug, 120);
$('q').onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } else if (e.key === 'Escape') { hideSug(); $('q').blur(); } };
$('clear').onclick = () => { $('q').value = ''; $('clear').hidden = true; hideSug(); $('q').focus(); };
$('pp').onclick = () => { showPage(S.page - 1); inset(); V.fit(null, { ms: 0 }); }; $('px').onclick = () => { showPage(S.page + 1); inset(); V.fit(null, { ms: 0 }); }; $('pn').onclick = pagesDialog;
$('draw').onclick = () => D.draw();
$('ret').onclick = () => { const z = S.ret; if (S.draw?.open) return D.close(); if (S.draw && (!z || z.p === S.page)) return D.resume(); if (!z) return; S.ret = null; if (S.hit?.kind === 'ref' && S.hit.far && S.hit.p === z.p) { S.hit.far = false; render(); } showPage(z.p); V.t = { ...z.t }; V.fitted = false; V.anim = null; V.changed(); };
$('over').addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons || !S.M) return; const b = $('over').getBoundingClientRect(), X = e.clientX - b.left, Y = e.clientY - b.top, [x, y] = V.toPage(X, Y); if (S.draw?.open) { $('over').classList.toggle('hot', !!D.hitAt(x, y)); return; } $('over').classList.toggle('hot', !S.tool && (S.pills.some(({ box: q }) => X > q[0] && X < q[2] && Y > q[1] && Y < q[3]) || !!refAt(S.M, S.page, x, y, 0.35))); });
$('zi').onclick = () => V.zoom(1.5); $('zo').onclick = () => V.zoom(1 / 1.5); $('zf').onclick = () => { inset(); V.fit(null); };
$('prev').onclick = () => walk(-1); $('next').onclick = () => walk(1); $('now').onclick = () => (narrow.matches ? openSheet(!$('panel').classList.contains('open')) : overview());
{ const g = $('grip'); let y0 = null; g.onpointerdown = e => { y0 = e.clientY; g.setPointerCapture(e.pointerId); }; g.onpointerup = e => { const d = e.clientY - y0; openSheet(Math.abs(d) > 18 ? d < 0 : !$('panel').classList.contains('open')); }; g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSheet(!$('panel').classList.contains('open')); } }; g.style.touchAction = 'none'; }
document.addEventListener('click', e => { if (!$('menu').hidden && !$('menu').contains(e.target)) closeMenu(); });
document.addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || $('dlg').open || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (k === '/') { e.preventDefault(); $('q').focus(); } else if (k === 'ArrowRight') walk(1); else if (k === 'ArrowLeft') walk(-1); else if (k === '+' || k === '=') V.zoom(1.4); else if (k === '-') V.zoom(1 / 1.4); else if (k === '0') { inset(); V.fit(null); } else if (k === 'PageDown') $('px').click(); else if (k === 'PageUp') $('pp').click(); else if (k === 'Escape') { closeMenu(); if (S.draw?.open) D.close(); else if (S.tool) { stopTool(); render(); V.changed(); } else openSheet(false); } else return;
});
addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); $('drop').hidden = false; } });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
addEventListener('drop', e => { e.preventDefault(); $('drop').hidden = true; takeFiles(e.dataTransfer?.files); });
addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); takeFiles(f); } });
narrow.onchange = () => { openSheet(false); render(); };
new ResizeObserver(() => { const b = V.inset.b; inset(); if (V.inset.b !== b && V.fitted && !S.busy) V.fit(V.lastBox, { ...V.lastOpt, ms: 0 }); }).observe($('panel'));

// Mở lại đúng chỗ đang xem. Khi trang được xuất bản bản mới, claude.ai nạp lại trang và trả về trạng thái đã ghi ở snapshot.
const hot = window.claude?.hot;
hot?.snapshot(() => ({ id: S.doc?.id, q: S.q, typed: $('q').value, page: S.page, edits: S.edits }));
async function start(was) {
  openSheet(false);
  const last = was?.id ? was : recall('last'), rec = last?.id && last.id !== 'mau' ? await getDoc(last.id) : null, f = rec && await getFiles(last.id);
  if (f) { if (was?.edits) rec.edits = was.edits; await openList(f, rec, last.q); } else showSample(last?.id === 'mau' && last.q ? last.q : 'YT1', last?.id === 'mau' && was?.edits);
  if (was?.typed && was.typed !== was.q) { $('q').value = was.typed; $('clear').hidden = false; }
}
if (hot?.ready) hot.ready(start); else start(hot?.data);
globalThis.nhiThu = { S, V, go, openList };
