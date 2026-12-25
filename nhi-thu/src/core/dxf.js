// Đọc bản vẽ DXF (dạng chữ ASCII) thành các nét vẽ thô, cùng cấu trúc với pdf.js: { w, h, paths, texts }.
// Một file DXF có thể chứa nhiều tờ vẽ cạnh nhau trong model space: tự tách theo khung bản vẽ.
import { fromTcvn3, fromVni } from './viet.js';

const DASH = /DASH|HIDDEN|DOT|CENTER|PHANTOM|DIVIDE|BORDER|ACAD_ISO(?:0[2-9]|1\d)/i;
const CODEPAGE = { ANSI_1258: 'windows-1258', ANSI_1252: 'windows-1252', ANSI_1250: 'windows-1250', ANSI_1251: 'windows-1251', ANSI_936: 'gbk', ANSI_950: 'big5', ANSI_932: 'shift_jis', ANSI_949: 'euc-kr' };

/** Giải mã nội dung file theo phiên bản: từ AutoCAD 2007 dùng UTF-8, trước đó dùng bảng mã ghi trong phần đầu. */
export function decodeDxf(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 20000));
  if (head.startsWith('AutoCAD Binary DXF')) throw new Error('dxf-binary');
  const ver = /\$ACADVER\s+1\s+(AC\d+)/.exec(head), cp = /\$DWGCODEPAGE\s+3\s+(\S+)/.exec(head);
  if ((ver && ver[1] >= 'AC1021') || (bytes[0] === 0xef && bytes[1] === 0xbb)) return new TextDecoder('utf-8').decode(bytes);
  try { return new TextDecoder(CODEPAGE[(cp ? cp[1] : '').toUpperCase()] || 'windows-1252').decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export function parseDxf(text) {
  const L = text.split(/\r\n|\n|\r/), n = L.length;
  let i = 0;
  const layers = new Map(), blocks = new Map(), styles = new Map(), records = new Map(), layouts = [], model = [], paper = [];
  const num = s => parseFloat(s) || 0;
  // đọc một thực thể: từ mã 0 đến mã 0 kế tiếp
  const readEnt = () => {
    const e = { type: L[i + 1].trim(), c: [], v: [] };
    i += 2;
    while (i < n - 1) { const c = parseInt(L[i], 10); if (c === 0) break; e.c.push(c); e.v.push(L[i + 1]); i += 2; }
    return e;
  };
  const get = (e, code, d) => { const k = e.c.indexOf(code); return k < 0 ? d : e.v[k]; };
  const skipTo = () => { while (i < n - 1 && parseInt(L[i], 10) !== 0) i += 2; };

  const group = list => { // gom VERTEX vào POLYLINE, ATTRIB vào INSERT
    const out = []; let cur = null;
    for (const e of list) {
      if (e.type === 'SEQEND') { cur = null; continue; }
      if ((e.type === 'VERTEX' && cur && cur.type === 'POLYLINE') || (e.type === 'ATTRIB' && cur && cur.type === 'INSERT')) { (cur.sub ||= []).push(e); continue; }
      cur = e.type === 'POLYLINE' || e.type === 'INSERT' ? e : null;
      out.push(e);
    }
    return out;
  };

  skipTo();
  while (i < n - 1) {
    const t = (L[i + 1] || '').trim();
    if (t === 'EOF') break;
    if (t !== 'SECTION') { i += 2; skipTo(); continue; }
    i += 2; const name = (L[i + 1] || '').trim(); i += 2; skipTo();
    if (name === 'TABLES') {
      while (i < n - 1 && L[i + 1].trim() !== 'ENDSEC') {
        const e = readEnt();
        if (e.type === 'LAYER') { const fl = parseInt(get(e, 70, '0'), 10), col = parseInt(get(e, 62, '7'), 10); layers.set(get(e, 2, '').toUpperCase(), { off: (fl & 1) === 1 || col < 0, dash: DASH.test(get(e, 6, '')) }); }
        else if (e.type === 'BLOCK_RECORD') records.set(get(e, 5, '').trim(), get(e, 2, '').toUpperCase());
        else if (e.type === 'STYLE') styles.set(get(e, 2, '').toUpperCase(), { font: (get(e, 3, '') + ' ' + get(e, 1000, '')).toLowerCase(), wf: num(get(e, 41, '1')) || 1 });
      }
    } else if (name === 'BLOCKS') {
      let blk = null, list = [];
      while (i < n - 1 && L[i + 1].trim() !== 'ENDSEC') {
        const e = readEnt();
        if (e.type === 'BLOCK') { blk = { name: get(e, 2, '').toUpperCase(), x: num(get(e, 10, '0')), y: num(get(e, 20, '0')) }; list = []; }
        else if (e.type === 'ENDBLK') { if (blk) { blk.ents = group(list); blocks.set(blk.name, blk); } blk = null; }
        else if (blk) list.push(e);
      }
    } else if (name === 'ENTITIES') {
      const list = [];
      while (i < n - 1 && L[i + 1].trim() !== 'ENDSEC') list.push(readEnt());
      for (const e of group(list)) (get(e, 67, '0').trim() === '1' ? paper : model).push(e);
    } else if (name === 'OBJECTS') {
      while (i < n - 1 && L[i + 1].trim() !== 'ENDSEC') {
        const e = readEnt(); if (e.type !== 'LAYOUT') continue;
        const k = e.v.findIndex((v, j) => e.c[j] === 100 && v.trim() === 'AcDbLayout'), at = c => { const j = e.c.indexOf(c, k + 1); return j < 0 ? '' : e.v[j].trim(); };
        layouts.push({ name: at(1), order: num(at(71)), rec: at(330) });
      }
    } else while (i < n - 1 && L[i + 1].trim() !== 'ENDSEC') { i += 2; skipTo(); }
    i += 2; skipTo();
  }
  // mỗi layout là một tờ riêng; layout đang mở nằm trong mục ENTITIES, các layout khác nằm trong khối *PAPER_SPACE0, 1...
  const papers = [...blocks].filter(([k]) => /^\*PAPER_SPACE\d*$/.test(k)).map(([k, b]) => { const y = layouts.find(z => records.get(z.rec) === k); return { ents: b.ents, name: y?.name || '', order: y?.order ?? 99 }; });
  if (paper.length) { const y = layouts.find(z => records.get(z.rec) === '*PAPER_SPACE'), own = papers.find(z => z.ents.length === 0 && (!y || z.name === y.name)); if (own) own.ents = paper; else papers.push({ ents: paper, name: y?.name || '', order: y?.order ?? 0 }); }
  papers.sort((a, b) => a.order - b.order);

  const D = { layers, blocks, styles, get, num };
  const sheets = [];
  for (const { ents, name } of [{ ents: model, name: '' }, ...papers]) {
    const out = { paths: [], texts: [] }, isPaper = ents !== model;
    for (const e of ents) emit(D, e, [1, 0, 0, 1, 0, 0], out, { layer: '0', dash: false }, 0);
    if (!out.paths.length && !out.texts.length) continue;
    // layout chỉ có khung tên và cửa sổ nhìn vào model: mạch đã nằm ở các tờ của model
    if (isPaper && sheets.length && (out.paths.length + out.texts.length < 30 || (ents.some(e => e.type === 'VIEWPORT' && num(get(e, 69, '0')) !== 1) && out.texts.length < 60))) continue;
    for (const r of splitSheets(out)) sheets.push(isPaper && name ? { ...r, label: name } : r);
  }
  return sheets;
}

const mul = (m, a) => [m[0] * a[0] + m[2] * a[1], m[1] * a[0] + m[3] * a[1], m[0] * a[2] + m[2] * a[3], m[1] * a[2] + m[3] * a[3], m[0] * a[4] + m[2] * a[5] + m[4], m[1] * a[4] + m[3] * a[5] + m[5]];
const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const RAD = Math.PI / 180;

function arcPts(cx, cy, r, a0, a1, step = Math.PI / 18) { const k = Math.max(4, Math.ceil(Math.abs(a1 - a0) / step)), p = []; for (let i = 0; i <= k; i++) { const a = a0 + (a1 - a0) * i / k; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return p; }
function bulgePts(p, q, b) { // cung nối hai đỉnh polyline
  const th = 4 * Math.atan(b), dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy);
  if (!d) return [q];
  const r = d / 2 / Math.sin(th / 2), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, h = r * Math.cos(th / 2);
  const cx = mx - dy / d * h, cy = my + dx / d * h, a0 = Math.atan2(p[1] - cy, p[0] - cx);
  return arcPts(cx, cy, Math.abs(r), a0, a0 + th).slice(1);
}

/** Chuyển một thực thể thành nét vẽ, m là phép biến đổi của khối chứa nó. */
function emit(D, e, m, out, ctx, depth) {
  const { get, num } = D;
  const g = (c, d = 0) => { const v = get(e, c); return v === undefined ? d : num(v); };
  if (get(e, 60, '0').trim() === '1') return;
  let ln = get(e, 8, '0').trim().toUpperCase(); if (ln === '0' && depth) ln = ctx.layer;
  const lay = D.layers.get(ln);
  if (lay && lay.off) return;
  const lt = get(e, 6, 'BYLAYER').trim().toUpperCase();
  const dash = lt === 'BYLAYER' ? !!(lay && lay.dash) : lt === 'BYBLOCK' ? ctx.dash : DASH.test(lt);
  if (g(230, 1) < -0.9) m = mul(m, [-1, 0, 0, 1, 0, 0]); // hệ tọa độ đối tượng bị lật
  const sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
  const push = (pts, o = {}) => { if (pts.length) out.paths.push({ pts: pts.map(p => ap(m, p[0], p[1])), closed: !!o.closed, curve: !!o.curve, mixed: !!o.mixed, stroke: !o.fill, fill: !!o.fill, lw: (o.w || 0) * sc, dash }); };
  const all = c => { const r = []; for (let k = 0; k < e.c.length; k++) if (e.c[k] === c) r.push(num(e.v[k])); return r; };

  switch (e.type) {
    case 'LINE': push([[g(10), g(20)], [g(11), g(21)]]); break;
    case 'CIRCLE': push(arcPts(g(10), g(20), g(40), 0, 2 * Math.PI), { closed: true, curve: true }); break;
    case 'ARC': { let a = g(50) * RAD, b = g(51) * RAD; if (b <= a) b += 2 * Math.PI; push(arcPts(g(10), g(20), g(40), a, b), { curve: true }); break; }
    case 'ELLIPSE': {
      const cx = g(10), cy = g(20), ax = g(11), ay = g(21), k = g(40, 1); let a = g(41, 0), b = g(42, 2 * Math.PI); if (b <= a) b += 2 * Math.PI;
      const N = Math.max(8, Math.ceil((b - a) / (Math.PI / 18))), p = []; for (let i = 0; i <= N; i++) { const t = a + (b - a) * i / N; p.push([cx + ax * Math.cos(t) - ay * k * Math.sin(t), cy + ay * Math.cos(t) + ax * k * Math.sin(t)]); }
      push(p, { curve: true, closed: b - a > 6.2 }); break;
    }
    case 'LWPOLYLINE': {
      const V = []; let cur = null;
      for (let k = 0; k < e.c.length; k++) { const c = e.c[k], v = num(e.v[k]); if (c === 10) { cur = { x: v, y: 0, b: 0, w: 0 }; V.push(cur); } else if (cur && c === 20) cur.y = v; else if (cur && c === 42) cur.b = v; else if (cur && c === 40) cur.w = v; }
      poly(V, (parseInt(get(e, 70, '0'), 10) & 1) === 1, g(43, 0) || (V[0] ? V[0].w : 0), push); break;
    }
    case 'POLYLINE': {
      const fl = parseInt(get(e, 70, '0'), 10); if (fl & (16 | 64)) break;
      const V = (e.sub || []).filter(v => !(parseInt(get(v, 70, '0'), 10) & 16)).map(v => ({ x: num(get(v, 10, '0')), y: num(get(v, 20, '0')), b: num(get(v, 42, '0')), w: num(get(v, 40, '0')) }));
      poly(V, (fl & 1) === 1, g(40, 0) || (V[0] ? V[0].w : 0), push); break;
    }
    case 'SPLINE': { const fx = all(11), fy = all(21), x = fx.length > 2 ? fx : all(10), y = fx.length > 2 ? fy : all(20); push(x.map((v, k) => [v, y[k] || 0]), { curve: true, mixed: true, closed: (parseInt(get(e, 70, '0'), 10) & 1) === 1 }); break; }
    case 'SOLID': case 'TRACE': { const p = [[g(10), g(20)], [g(11), g(21)], [g(13, g(12)), g(23, g(22))], [g(12), g(22)]]; if (p[2][0] === p[3][0] && p[2][1] === p[3][1]) p.pop(); push(p, { closed: true, fill: true }); break; }
    case 'HATCH': hatch(e, D, push); break;
    case 'TEXT': case 'ATTRIB': {
      if (e.type === 'ATTRIB' && parseInt(get(e, 70, '0'), 10) & 1) break;
      const st = D.styles.get(get(e, 7, 'STANDARD').trim().toUpperCase()) || {}, h = g(40, 1), rot = g(50) * RAD, wf = g(41, 0) || st.wf || 1;
      const ha = g(72), va = e.type === 'ATTRIB' ? g(74) : g(73);
      const s = plain(get(e, 1, ''), st); if (!s) break;
      let w = textWidth(s, h) * wf, x = g(10), y = g(20);
      if ((ha || va) && get(e, 11) !== undefined) {
        if (ha === 3 || ha === 5) w = Math.hypot(g(11) - x, g(21) - y) || w; // canh vừa khít hai điểm
        else { const ax = ha === 1 || ha === 4 ? w / 2 : ha === 2 ? w : 0, ay = ha === 4 || va === 2 ? h / 2 : va === 3 ? h : 0; x = g(11) - ax * Math.cos(rot) + ay * Math.sin(rot); y = g(21) - ax * Math.sin(rot) - ay * Math.cos(rot); }
      }
      putText(out, m, s, x, y, w, h, rot); break;
    }
    case 'MTEXT': {
      const st = D.styles.get(get(e, 7, 'STANDARD').trim().toUpperCase()) || {}, h = g(40, 1);
      let raw = ''; for (let k = 0; k < e.c.length; k++) if (e.c[k] === 3) raw += e.v[k]; raw += get(e, 1, '');
      const rot = get(e, 11) !== undefined ? Math.atan2(g(21), g(11)) : g(50) * RAD, at = g(71, 1), step = 1.66 * h * (g(44, 1) || 1);
      const f = /\\[fF]([^|;]+)/.exec(raw), st2 = f ? { ...st, font: (st.font || '') + ' ' + f[1].toLowerCase() } : st;
      const lines = mtext(raw).map(s => plain(s, st2)), H = (lines.length - 1) * step + h, hf = (at - 1) % 3, vf = Math.floor((at - 1) / 3);
      lines.forEach((s, k) => {
        if (!s) return;
        const w = textWidth(s, h) * (st.wf || 1), dx = -hf * w / 2, dy = -(vf === 0 ? h : vf === 1 ? h - H / 2 : h - H) - k * step;
        putText(out, m, s, g(10) + dx * Math.cos(rot) - dy * Math.sin(rot), g(20) + dx * Math.sin(rot) + dy * Math.cos(rot), w, h, rot);
      });
      break;
    }
    case 'INSERT': {
      const b = D.blocks.get(get(e, 2, '').trim().toUpperCase());
      const sx = g(41, 1) || 1, sy = g(42, 1) || 1, r = g(50) * RAD, nc = Math.min(200, g(70, 1) || 1), nr = Math.min(200, g(71, 1) || 1);
      if (b && depth < 12 && b.ents.length) for (let ci = 0; ci < nc; ci++) for (let ri = 0; ri < nr; ri++) {
        const ox = ci * g(44), oy = ri * g(45), c = Math.cos(r), s = Math.sin(r);
        const T = [c * sx, s * sx, -s * sy, c * sy, g(10) + c * ox - s * oy, g(20) + s * ox + c * oy];
        const M = mul(m, mul(T, [1, 0, 0, 1, -b.x, -b.y]));
        for (const q of b.ents) if (q.type !== 'ATTDEF') emit(D, q, M, out, { layer: ln, dash }, depth + 1);
      }
      for (const a of e.sub || []) emit(D, a, depth ? m : [1, 0, 0, 1, 0, 0], out, { layer: ln, dash }, depth);
      break;
    }
    case 'DIMENSION': { const b = D.blocks.get(get(e, 2, '').trim().toUpperCase()); if (b && depth < 12) for (const q of b.ents) emit(D, q, m, out, { layer: ln, dash: true }, depth + 1); break; }
    default:
  }
}

function poly(V, closed, w, push) {
  if (!V.length) return;
  let pts = [[V[0].x, V[0].y]], bulge = false, straight = false;
  const seg = (a, b) => { if (Math.abs(a.b) > 1e-6) { bulge = true; pts.push(...bulgePts([a.x, a.y], [b.x, b.y], a.b)); } else { straight = true; pts.push([b.x, b.y]); } };
  for (let k = 1; k < V.length; k++) seg(V[k - 1], V[k]);
  if (closed && V.length > 1) seg(V[V.length - 1], V[0]);
  push(pts, { closed, curve: bulge, mixed: bulge && straight, w });
}

/** Mặt tô đặc: chỉ lấy đường bao, dùng để nhận ra chấm nối và mũi tên. */
function hatch(e, D, push) {
  if (parseInt(D.get(e, 70, '0'), 10) !== 1) return; // chỉ quan tâm kiểu SOLID
  let k = e.c.indexOf(91); if (k < 0) return;
  const nv = () => D.num(e.v[k++]);
  const seek = c => { while (k < e.c.length && e.c[k] !== c) k++; return k < e.c.length; };
  const loops = nv();
  for (let q = 0; q < loops && q < 50; q++) {
    if (!seek(92)) return;
    const fl = nv(), pts = [];
    if (fl & 2) { // đường bao dạng polyline
      const hasB = seek(72) ? nv() : 0; k++; if (!seek(93)) return; const cnt = nv(), V = [];
      for (let z = 0; z < cnt; z++) { if (!seek(10)) return; const x = nv(), y = nv(); const b = hasB && e.c[k] === 42 ? nv() : 0; V.push({ x, y, b }); }
      poly(V, true, 0, (p, o) => push(p, { ...o, fill: true }));
    } else {
      if (!seek(93)) return; const cnt = nv();
      for (let z = 0; z < cnt; z++) {
        if (!seek(72)) return; const t = nv();
        if (t === 1) { const x1 = nv(), y1 = nv(), x2 = nv(), y2 = nv(); pts.push([x1, y1], [x2, y2]); }
        else if (t === 2) { const cx = nv(), cy = nv(), r = nv(), a = nv(), b = nv(), ccw = nv(); const s = ccw ? 1 : -1; pts.push(...arcPts(cx, cy, r, s * a * RAD, s * (b <= a ? b + 360 : b) * RAD)); }
        else return;
      }
      if (pts.length > 2) push(pts, { closed: true, fill: true, curve: pts.length > 8 });
    }
  }
}

function putText(out, m, s, x, y, w, h, rot) {
  const [px, py] = ap(m, x, y), ux = m[0] * Math.cos(rot) + m[2] * Math.sin(rot), uy = m[1] * Math.cos(rot) + m[3] * Math.sin(rot);
  const vx = -m[0] * Math.sin(rot) + m[2] * Math.cos(rot), vy = -m[1] * Math.sin(rot) + m[3] * Math.cos(rot);
  let ang = Math.atan2(uy, ux), X = px, Y = py; const W = w * Math.hypot(ux, uy), Hh = h * Math.hypot(vx, vy);
  if (ux * vy - uy * vx < 0) { X += vx * h; Y += vy * h; if (Math.cos(ang) < -0.01) { X += ux * w; Y += uy * w; ang += Math.PI; } } // khối bị lật gương: chữ vẫn đọc xuôi
  out.texts.push({ s, x: X, y: Y, w: W, h: Hh, ang });
}

const WIDE = /[MWmw@%]/, THIN = /[ilIjt1.,:;'|!()\[\]]/;
function textWidth(s, h) { let w = 0; for (const c of s) w += WIDE.test(c) ? 1.1 : THIN.test(c) ? 0.5 : /[A-ZÀ-Ỹ]/.test(c) ? 0.92 : c === ' ' ? 0.45 : 0.78; return w * h; }

function plain(s, st = {}) {
  let r = s.replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[cC]/g, 'Ø').replace(/%%[uUoOkK]/g, '').replace(/%%(\d{3})/g, (_, d) => String.fromCharCode(+d)).replace(/%%%/g, '%')
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const f = st.font || '';
  if (/\.vn/.test(f)) r = fromTcvn3(r); else if (/vni/.test(f)) r = fromVni(r);
  return r.normalize('NFC').trim();
}

/** Bỏ mã định dạng của MTEXT, trả về từng dòng. */
function mtext(s) {
  return s.replace(/\\\\/g, '\u0001').replace(/\\P/g, '\n').replace(/\\~/g, ' ').replace(/\\[Ss]([^;]*?)[#^/]([^;]*);/g, '$1/$2').replace(/\\(?:[fFHWQTCcApt])[^;\\{}]*;/g, '').replace(/\\[LlOoKk]/g, '')
    .replace(/(?<!\\)[{}]/g, '').replace(/\\([{}])/g, '$1').replace(/\u0001/g, '\\').split('\n').map(z => z.trim());
}

/** Tách nhiều tờ vẽ trong cùng một không gian theo khung ngoài, lật trục y và đưa về khổ giấy chuẩn. */
function splitSheets(out) {
  const B = [Infinity, Infinity, -Infinity, -Infinity], add = (x, y) => { if (isFinite(x) && isFinite(y)) { if (x < B[0]) B[0] = x; if (y < B[1]) B[1] = y; if (x > B[2]) B[2] = x; if (y > B[3]) B[3] = y; } };
  out.paths.forEach(p => p.pts.forEach(q => add(q[0], q[1]))); out.texts.forEach(t => { add(t.x, t.y); add(t.x + t.w * Math.cos(t.ang), t.y + t.w * Math.sin(t.ang)); });
  if (!(B[2] > B[0]) || !(B[3] > B[1])) return [];
  const rects = frames(out, B);
  const mid = p => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of p.pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } return [(x0 + x1) / 2, (y0 + y1) / 2]; };
  let boxes = rects;
  if (rects.length) {
    const inside = out.texts.filter(t => rects.some(r => t.x >= r[0] && t.x <= r[2] && t.y >= r[1] && t.y <= r[3])).length;
    if (inside < 0.6 * out.texts.length) boxes = [];
  }
  if (!boxes.length) boxes = [B];
  // sắp theo hàng từ trên xuống, trong hàng từ trái sang phải
  const Hm = Math.min(...boxes.map(b => b[3] - b[1]));
  boxes.sort((a, b) => (Math.abs(a[3] - b[3]) > 0.5 * Hm ? b[3] - a[3] : a[0] - b[0]));
  return boxes.map(b => {
    const pad = 0.01 * (b[2] - b[0]), x0 = b[0] - pad, y1 = b[3] + pad, W = b[2] - b[0] + 2 * pad, H = b[3] - b[1] + 2 * pad, k = 1190 / Math.max(W, H);
    const inb = (x, y) => x >= x0 && x <= x0 + W && y >= y1 - H && y <= y1;
    const f = ([x, y]) => [(x - x0) * k, (y1 - y) * k];
    return {
      w: W * k, h: H * k, dxf: true,
      paths: out.paths.filter(p => inb(...mid(p))).map(p => ({ ...p, pts: p.pts.map(f), lw: Math.max(0.5, p.lw * k) })),
      texts: out.texts.filter(t => inb(t.x, t.y)).map(t => { const [x, y] = f([t.x, t.y]); return { ...t, x, y, w: t.w * k, h: t.h * k, ang: -t.ang }; }),
    };
  });
}

function frames(out, B) {
  const W = B[2] - B[0], H = B[3] - B[1], c = [];
  const cand = (x0, y0, x1, y1) => { const w = x1 - x0, h = y1 - y0; if (w > 0 && h > 0 && w * h > 0.004 * W * H && w / h > 0.6 && w / h < 3 && w * h < 0.995 * W * H * 1.01) c.push([x0, y0, x1, y1]); };
  const hs = [], vs = [];
  for (const p of out.paths) {
    if (p.curve || p.fill) continue;
    const q = p.pts, e = 1e-3 * Math.max(W, H);
    if (q.length >= 4 && q.length <= 6 && (p.closed || Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) < e)) {
      const xs = q.map(z => z[0]), ys = q.map(z => z[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (q.every(z => Math.min(Math.abs(z[0] - x0), Math.abs(z[0] - x1)) < e && Math.min(Math.abs(z[1] - y0), Math.abs(z[1] - y1)) < e)) { cand(x0, y0, x1, y1); continue; }
    }
    for (let i = 1; i < q.length; i++) { const [a, b] = [q[i - 1], q[i]], dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); if (dy < 1e-6 * W + 1e-9 && dx > 0.05 * W) hs.push([Math.min(a[0], b[0]), Math.max(a[0], b[0]), a[1]]); else if (dx < 1e-6 * W + 1e-9 && dy > 0.05 * H) vs.push([Math.min(a[1], b[1]), Math.max(a[1], b[1]), a[0]]); }
  }
  if (hs.length < 3000) for (const t of hs) for (const b of hs) { // khung vẽ bằng 4 đoạn rời
    const e = 0.004 * (t[1] - t[0]); if (b[2] >= t[2] - e || Math.abs(b[0] - t[0]) > e || Math.abs(b[1] - t[1]) > e) continue;
    if (vs.some(v => Math.abs(v[2] - t[0]) < e && Math.abs(v[0] - b[2]) < e && Math.abs(v[1] - t[2]) < e) && vs.some(v => Math.abs(v[2] - t[1]) < e && Math.abs(v[0] - b[2]) < e && Math.abs(v[1] - t[2]) < e)) cand(t[0], b[2], t[1], t[2]);
  }
  if (!c.length) return [];
  // giữ khung ngoài cùng, loại khung nằm trong khung khác và các hộp quá nhỏ so với khung điển hình
  const area = r => (r[2] - r[0]) * (r[3] - r[1]);
  c.sort((a, b) => area(b) - area(a));
  const top = [];
  for (const r of c) if (!top.some(t => r[0] >= t[0] - 1e-6 && r[2] <= t[2] + 1e-6 && r[1] >= t[1] - 1e-6 && r[3] <= t[3] + 1e-6)) top.push(r);
  const n = r => out.texts.filter(t => t.x >= r[0] && t.x <= r[2] && t.y >= r[1] && t.y <= r[3]).length;
  const bare = out.texts.length < 5, m = r => out.paths.filter(p => p.pts[0][0] >= r[0] && p.pts[0][0] <= r[2] && p.pts[0][1] >= r[1] && p.pts[0][1] <= r[3]).length; // chữ đã bị phá thành nét thì đếm nét
  const good = top.filter(r => area(r) >= 0.12 * area(top[0]) && (bare ? m(r) >= 40 : n(r) >= 5));
  return good.length ? good : [];
}
