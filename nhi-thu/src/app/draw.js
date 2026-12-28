// Sơ đồ trích trong khung nhìn: một tờ mới chỉ vẽ mạch đang xem, chạm vào thiết bị để mở đúng chỗ trên bản vẽ gốc, tải về PDF, DXF, ảnh.
import { extract } from '../core/extract.js';
import { sketch, headOf, placeName, nameOf, fromScan, SCANNED } from '../core/sketch.js';
import { key } from '../core/labels.js';
import { sheetPage, pdfOf, pngOf, dxfOf } from './export.js';
import { paintZone } from './paint.js';
import { $, h, put, toast, saveFile } from './dom.js';

const WHY = {
  'khong-co-day': 'Vị trí này không nối với dây nào nên chưa có mạch để vẽ.',
  'khong-thay-nguon': 'Chưa lần ra nguồn và đường về của vị trí này nên chưa vẽ được. Hãy đặt nguồn bằng "Sửa nhận dạng" rồi vẽ lại.',
  'tai-nguon': 'Vị trí này nằm ngay tại nguồn. Hãy chọn thiết bị ở cuối mạch, ví dụ cuộn cắt, rồi vẽ.',
};
const today = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()}`; };
const within = (b, x, y) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));

/**
 * app: các hàm của màn hình chính { S, V, narrow, pg, path, hitOf, show, showPage, render, bar, inset, retrace, openSheet, canShare }.
 * S.draw: tờ đang có { G, R, page, head, name, drives, open, t, on, from }, open là đang hiện trên khung nhìn, from là chỗ đang xem trước khi vẽ.
 */
export function drawing(app) {
  const { S, V, narrow } = app;

  /** Dựng tờ mới từ vị trí đang xem. Trả về null và báo lý do khi không vẽ được. */
  function make(hit, { drives = true, head } = {}) {
    const G = extract(S.M, hit, { drives }); if (G.reason) { toast(WHY[G.reason] || WHY['khong-co-day'], 6000); return null; }
    const H = headOf(S.M, G), D = { M: S.M, hit, G, drives, name: G.circuits[0].R.el ? G.circuits[0].name : hit.label || '', head: { ...H, title: head || H.title, file: S.doc.sample ? 'Bản vẽ mẫu, số liệu tự đặt' : S.doc.name, date: today() }, plain: H.title };
    return paper(D);
  }
  function paper(D) { D.R = sketch(D.M, D.G, D.head); if (D.page) V.low.delete(D.page); D.page = sheetPage(D.R); return D; }

  function draw() {
    if (S.busy) { toast('Chờ nhận dạng xong các trang còn lại rồi vẽ, để sơ đồ không bị thiếu.', 5000); return; }
    const D = make(S.hit); if (!D) return;
    D.from = { hit: S.hit, hits: S.hits, k: S.k, side: S.side, stack: [...S.stack], page: S.page, t: { ...V.t } }; S.draw = D; unfold(null);
  }
  /** Hiện tờ mới. t: khung nhìn lần trước, null là nhìn cả tờ. */
  function unfold(t) {
    const D = S.draw; D.open = true; S.ret = S.step = null; V.setPage(D.page); app.render(); if (narrow.matches) app.openSheet(false); app.bar(); app.inset();
    if (t) { V.t = { ...t }; V.fitted = false; V.anim = null; V.changed(); } else V.fit(null, { ms: 0 });
  }
  /** Đưa vị trí đang xem về như trước khi vẽ. */
  function restore() { const { hit, hits, k, side, stack } = S.draw.from; Object.assign(S, { hit, hits, k, side, stack: [...stack], step: null, mark: null, miss: null }); app.retrace(); }
  /** Từ bản vẽ gốc về lại tờ mới. Nhận dạng vừa được sửa tay thì vẽ lại theo mạch đã sửa. */
  function resume() {
    let D = S.draw; restore();
    if (D.M !== S.M) { const N = make(D.from.hit, { drives: D.drives, head: D.head.title === D.plain ? null : D.head.title }); if (!N) { S.draw = null; app.render(); app.bar(); return; } S.draw = { ...N, from: D.from }; unfold(null); toast('Đã vẽ lại theo phần vừa sửa.'); return; }
    unfold(D.t);
  }
  function close() { const D = S.draw; if (!D) return; restore(); S.draw = null; app.render(); app.showPage(D.from.page); app.inset(); V.t = { ...D.from.t }; V.fitted = false; V.anim = null; V.changed(); }

  /** Tạm rời tờ mới vì người dùng mở một mục khác của bản vẽ gốc. */
  function leave() { const D = S.draw; if (!D?.open) return; D.t = { ...V.t }; D.open = false; app.showPage(S.page); if (S.page === D.from.page) { V.t = { ...D.from.t }; V.fitted = false; V.anim = null; } else V.fit(null, { ms: 0 }); }

  /** Mở chỗ của thiết bị trên bản vẽ gốc, giữ lại tờ mới để quay về. */
  function jump(z, i = 0) {
    const D = S.draw, q = z.q, at = q ? q.places[i] : z.at; if (!at) return; const M = S.M, u = M.pages[at.p]?.u || 5;
    D.t = { ...V.t }; D.on = z; D.open = false; restore();
    if (q?.c > 0) { S.stack.push({ hit: S.hit, hits: S.hits, k: S.k, side: S.side, q: S.q }); const c = D.G.circuits[q.c].hit, e = M.els[c.el]; Object.assign(S, { hit: app.hitOf(e), hits: [], k: 0, side: 'feed' }); app.retrace(); } // thiết bị thuộc mạch cuộn của một rơ le
    const has = s => s.p === at.p && ['el', 'term', 'target'].includes(s.kind) && (s.els || [s.el]).some(n => q.els.includes(n)); let step = null;
    if (q?.els.length && S.res) { // chọn đúng nhánh có thiết bị này
      const k = q.side === 'back' ? -1 : S.res.feed.findIndex(r => r.steps.some(has)); if (k >= 0) { S.side = 'feed'; S.k = k; } else if (S.res.back[0]?.steps.some(has)) S.side = 'back'; else if (S.res.feed.length) S.side = 'feed';
      step = app.path()?.steps.find(has);
    }
    app.render(); const els = q ? q.els.filter(n => M.els[n].p === at.p) : [], b = els.length ? els.map(n => M.els[n].box).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) : [at.x, at.y, at.x, at.y];
    if (step) app.show(step); else { app.showPage(at.p); app.inset(); V.fit([b[0] - 14 * u, b[1] - 9 * u, b[2] + 14 * u, b[3] + 9 * u], { max: 17 / u }); toast(`${label(z)}, ${where(at)}`); }
    S.spot = { p: at.p, box: [b[0] - 1.2 * u, b[1] - 1.2 * u, b[2] + 1.2 * u, b[3] + 1.2 * u] }; app.bar(); V.changed(); if (narrow.matches) app.openSheet(false);
  }
  const label = z => (z.q ? nameOf(z.q) || z.q.name : z.s || 'Nguồn'), where = at => app.pg(at.p) + (at.at ? ', ô ' + at.at : '');

  /** Thiết bị ở điểm chạm: ưu tiên vùng nhỏ nhất chứa điểm đó. */
  function hitAt(x, y, tol = 0) {
    let best = null, bd = Infinity; for (const z of S.draw.R.hot) { const d = within(z.box, x, y), v = d > 0 ? 1e4 + d : (z.box[2] - z.box[0]) * (z.box[3] - z.box[1]) / 1e3; if (d <= tol && v < bd) { bd = v; best = z; } }
    return best;
  }
  function tap(x, y) { const z = hitAt(x, y, Math.min(6, 12 / V.t.s)); if (z) jump(z); else toast('Chạm vào ký hiệu hoặc dòng trong bảng để mở chỗ đó trên bản vẽ gốc.'); }
  function overlay(c, t) { const z = S.draw.on; if (z) { const m = 1.2; paintZone(c, t, [z.box[0] - m, z.box[1] - m, z.box[2] + m, z.box[3] + m]); } }

  // ---- lưu file ----
  const file = () => 'so-do-trich-' + (key(S.draw.name || 'mach').replace(/[^A-Z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'mach');
  const busy = f => async e => { const b = e.currentTarget; b.disabled = true; try { await f(); } catch (e) { console.error(e); toast('Không tạo được file. Hãy thử lại, hoặc dùng định dạng khác.', 5000); } b.disabled = false; };
  const pdf = async () => { const n = file() + '.pdf'; toast(await saveFile(n, await pdfOf(S.draw.R, S.draw.head.title), 'Đã lưu ' + n)); };
  const dxf = async () => { const boxed = !!window.claude?.use, [n, b] = dxfOf(S.draw.R, file(), boxed); toast(await saveFile(n, b, boxed ? `Đã lưu ${n}, giải nén để lấy file DXF.` : 'Đã lưu ' + n), 5000); };
  const png = async () => { toast('Đang tạo ảnh', 20000); const b = await pngOf(S.draw.R), n = file() + '.png'; toast(b ? await saveFile(n, b, 'Đã lưu ảnh ' + n) : 'Máy không tạo được ảnh lớn như vậy. Hãy tải PDF.'); };
  const share = async () => { const f = new File([await pdfOf(S.draw.R, S.draw.head.title)], file() + '.pdf', { type: 'application/pdf' }); try { await navigator.share({ files: [f], text: S.draw.head.title }); } catch (e) { if (e.name !== 'AbortError') toast('Không chia sẻ được. Hãy dùng Tải PDF.'); } };

  // ---- bảng bên cạnh ----
  function rename(v) { const D = S.draw, s = v.trim() || D.plain; if (s === D.head.title) return; const t = { ...V.t }; D.head.title = s; paper(D); V.setPage(D.page); V.t = t; V.changed(); }
  function toggle(on) { const D = S.draw, N = make(D.from.hit, { drives: on, head: D.head.title }); if (!N) return; S.draw = { ...N, from: D.from, plain: D.plain }; unfold(null); }

  function panel(B) {
    const D = S.draw, { G, R } = D, rows = R.hot.filter(z => z.q && !z.mid), relays = [...new Set(G.drives.map(e => e.tag).filter(Boolean))], soft = [...G.parts, ...G.marks].some(q => q.soft || q.guess), lost = G.points.filter(p => p.lost); let i = 0;
    put(B, h('div', { cls: 'goal' }, h('div', null, h('h2', null, 'Sơ đồ trích'), h('p', null, D.head.sub)), h('button', { type: 'button', cls: 'plain', onclick: close }, 'Đóng')));
    put(B, h('div', { cls: 'acts' }, h('button', { type: 'button', cls: 'main', onclick: busy(pdf) }, 'Tải PDF'), h('button', { type: 'button', cls: 'plain', onclick: busy(dxf) }, 'Tải DXF'), h('button', { type: 'button', cls: 'plain', onclick: busy(png) }, 'Lưu ảnh'), app.canShare() && h('button', { type: 'button', cls: 'plain', onclick: busy(share) }, 'Chia sẻ')));
    if (lost.length) put(B, h('div', { cls: 'note warn' }, h('p', null, h('b', null, lost.some(p => p.lost === 'feed') ? 'Chưa lần ra nguồn ở một chỗ. ' : 'Chưa lần ra đường về ở một chỗ. '), 'Chỗ đó được ghi rõ trên sơ đồ. Mở bản vẽ gốc, đặt nguồn hoặc nối dây bằng "Sửa nhận dạng", rồi bấm "Về sơ đồ trích" để vẽ lại.')));
    if (fromScan(D.M, G)) put(B, h('div', { cls: 'note warn' }, h('p', null, SCANNED)));
    if (soft) put(B, h('div', { cls: 'note warn' }, h('p', null, 'Chỗ màu vàng là suy luận, bản vẽ gốc không thể hiện rõ. Hãy kiểm tra các chỗ đó trước.')));
    put(B, h('label', { cls: 'field' }, 'Tiêu đề bản vẽ', h('input', { type: 'text', id: 'dt', value: D.head.title, maxlength: '90', autocomplete: 'off', onchange: e => { rename(e.target.value); e.target.value = S.draw.head.title; }, onkeydown: e => { if (e.key === 'Enter') e.target.blur(); } })));
    if (relays.length) put(B, h('label', { cls: 'field check' }, h('input', { type: 'checkbox', id: 'dr', checked: D.drives, onchange: e => toggle(e.target.checked) }), `Vẽ kèm mạch cuộn của ${relays.slice(0, 4).join(', ')}${relays.length > 4 ? ` và ${relays.length - 4} rơ le khác` : ''}`));
    put(B, h('p', { cls: 'hint' }, 'Chạm vào thiết bị trên sơ đồ hoặc trong danh sách để mở đúng chỗ đó trên bản vẽ gốc.'));
    R.cols.forEach((n, c) => {
      const l = rows.slice(i, i += n); if (!l.length) return;
      put(B, h('div', { cls: 'sect' }, h('h3', null, R.cols.length > 1 ? `Cột ${c + 1}` : 'Mạch đi qua'), h('ol', { cls: 'run plainrun' }, l.map(z => {
        const q = z.q, why = q.style === 'jump' || q.guess || q.soft ? ['cần kiểm tra'] : [q.need?.state, q.need?.need], pins = q.pins.filter(p => p && !q.tag.endsWith(':' + p)); // tên cực đã kèm số chân thì không nhắc lại
        return h('li', { cls: (q.goal === 'main' ? 'target' : q.style === 'term' ? 'term' : q.style === 'jump' ? 'jump guess' : 'el') + (q.guess || q.soft ? ' guess' : '') + (D.on?.q === q ? ' on' : ''), style: `--c:var(--${q.side === 'back' ? 'back' : 'feed'})` },
          h('button', { type: 'button', onclick: () => jump(z) }, h('i', { 'aria-hidden': 'true' }), h('div', null, h('b', null, [nameOf(q) || q.name, [...new Set(pins)].join('-')].filter(Boolean).join('  ')), h('span', null, [nameOf(q) ? q.name : '', ...why].filter(Boolean).join(', '))), h('small', null, q.places[0] ? placeName(S.M, q.places[0]) : '')),
          q.places.slice(1, 4).map((p, j) => h('button', { type: 'button', cls: 'also', onclick: () => jump(z, j + 1) }, 'Còn vẽ ở ' + placeName(S.M, p))));
      }))));
    });
    put(B, h('div', { cls: 'note' }, h('p', null, 'Sơ đồ này trích từ bản vẽ, chưa đối chiếu thực tế. Trước khi thao tác phải đối chiếu tại tủ và đo kiểm tra không còn điện.'), S.doc.sample && h('p', null, 'Đây là bản vẽ mẫu, số liệu tự đặt.'), !S.doc.sample && [...G.parts, ...G.marks].some(q => q.places.some(z => S.rec?.ocr?.[z.p])) && h('p', null, 'Có chữ đọc từ ảnh nên có thể nhầm, ví dụ O với 0, 1 với 7. Cần so lại tên và số với bản gốc.')));
  }
  /** Dòng ở thanh dưới của điện thoại, khi bảng đang thu gọn. */
  function line() { $('now').replaceChildren(h('b', null, S.draw.head.title), h('span', null, 'Chạm để tải file và xem danh sách')); }

  return { draw, resume, close, leave, tap, hitAt, overlay, panel, line };
}
