// Hiểu chữ ghi ở chỗ dây đi sang tờ khác: "/5.3", "5/C3", "SH.05-B3", "Đến tờ 5", "2.1/101", "=D01+R01/5.3", "K1.TRIP=D01/5.3", "NT-05/A1"...
// Mỗi chữ có thể có vài cách hiểu. Cách nào đúng với bản vẽ đang mở thì sheets.js quyết định, dựa trên việc hai tờ có chỉ qua lại nhau không.
import { fold } from './viet.js';
import { sourceOf } from './labels.js';

/** Chuỗi chuẩn để phân tích: bỏ dấu, viết hoa, thống nhất gạch nối và khoảng trắng. Dấu xuống dòng giữa hai dòng chữ là "|". */
export const clean = s => fold(s.normalize('NFC').replace(/(?<![\p{L}\d])t[\u1edd\u1edc](?!\p{L})/giu, 'trang')).replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\uFF08/g, '(').replace(/\uFF09/g, ')').replace(/\uFF1A/g, ':').replace(/\s*\|\s*/g, '|').replace(/\s+/g, ' ').trim();

// mũi tên, lời chỉ đường: đến, từ, sang, xem...
const ARROW = '[-=]{0,3}[>\\u2192\\u21D2\\u25B6\\u25B7\\u25BA\\u279C\\u27A1\\u00BB]{1,3}|[<\\u2190\\u21D0\\u25C0\\u25C1\\u25C4\\u2B05\\u00AB]{1,3}[-=]{0,3}';
const GO = '(?:TO|FROM|GOES TO|COMES FROM|DEN|TU|DI(?: DEN)?|VE|SANG|TIEP(?: THEO| TUC)?|NOI(?: TIEP| SANG| DEN)?|THEO|XEM(?: TIEP)?|SEE|REF|CONT(?:INUED|INUES|D)?(?: ON| FROM| TO)?|VON|NACH|VERS|DE)(?![A-Z])\\.?';
const HAN = '(?:\\u6765\\u81EA|\\u63A5\\u81F3|\\u8F6C\\u81F3|[\\u81F3\\u53BB\\u5230\\u81EA\\u63A5\\u89C1\\u8F6C])';
export const LEAD = new RegExp(`^(?:(?:${ARROW}|${GO}|${HAN})[ .:|]*)+`);
// chữ chỉ tờ, trang, bản vẽ
const WORD = new RegExp('^(?:SHEETS?|SHTS?|SH|PAGES?|PG|TRANG|TO|BLATT|SEITE|FOLIOS?|FOL|FEUILLE|BAN VE|BANVE|BV|DWG|DRG|DRAWING)(?![A-Z])\\.?(?: ?(?:NO|SO|NUMBER|NR|N)(?![A-Z])\\.?)?[ .:#\\u00B0|]*');
const HANPAGE = /^\u7B2C ?(\d{1,3}) ?[\u9875\u5F20\u9801\u5F35]/;

const SEP = '( ?[/.:,_|-] ?| ?\\( ?| )', ZW = '(?:(?:O|COT|HANG|COL|COLUMN|ROW|ZONE|LINE|POS)\\.? ?)?';
const FORMS = [
  ['ro', new RegExp(`^(\\d{1,4})${SEP}${ZW}([A-Z])[-.]?(\\d{1,2})\\)?$`), m => [m[1], m[3], m[4], m[2]]],        // 5/C3
  ['or', new RegExp(`^(\\d{1,4})${SEP}${ZW}(\\d{1,2})[-.:/]?([A-Z])\\)?$`), m => [m[1], m[4], m[3], m[2]]],       // 5/3C, 5.3.C
  ['c', new RegExp(`^(\\d{1,4})${SEP}${ZW}(\\d{1,2})\\)?$`), m => [m[1], null, m[3], m[2]]],                      // 5.3
  ['r', new RegExp(`^(\\d{1,4})${SEP}${ZW}([A-Z])\\)?$`), m => [m[1], m[3], null, m[2]]],                         // 5/C
  ['ro0', /^(\d{1,3})([A-Z])-?(\d{1,2})$/, m => [m[1], m[2], m[3], '']],                                          // 5C3
  ['p', /^(\d{1,4})$/, m => [m[1], null, null, '']],                                                              // 5
];

/** Phần lõi: số tờ kèm tọa độ ô. sure: 2 gần như chắc chắn, 1 có thể, 0 chỉ tin khi cả bản vẽ xác nhận. */
function core(s, word, slash) {
  for (const [form, rx, f] of FORMS) {
    const m = rx.exec(s); if (!m) continue;
    const [page, row, col, sep] = f(m), zero = /^0/.test(page), k = sep.trim() || (sep ? ' ' : '');
    if (page.length > 3 && !word && !zero || !+page) return null;
    let sure = word || slash && form !== 'p' && form !== 'ro0' ? 2 : form === 'ro' ? 2 : form === 'or' ? (zero && page.length > 2 ? 2 : 1) : 0;
    if (form === 'ro0' && word) sure = 2; if (form === 'p' && slash) sure = 1;
    if (form === 'c' && !word && !slash && (k === '.' || zero)) sure = 0.5;
    if (k === ' ' && !word && !slash) sure = Math.min(sure, 1);
    return { page: +page, row, col: col === null ? null : +col, sure, tpl: (slash ? '/' : '') + 'P' + k + { ro: 'RC', or: 'CR', c: 'C', r: 'R', ro0: 'RC', p: '' }[form] };
  }
  return null;
}

const NAME = /^[A-Z0-9+\-~][A-Z0-9+\-.:_() ]{0,23}$/, TERM = /^-?[A-Z][A-Z0-9]{0,4}[A-Z0-9.]*:\d{1,3}[A-Z]?$/;
const hint = s => s.replace(/^(?:[:. ]|-(?=[ A-Z]))+|(?:[:. ]| -)+$/g, '').trim();
// Địa chỉ ghi đủ nhóm bản vẽ theo IEC 81346: [tên tín hiệu] =nhóm[+vị trí]/tờ[.cột] [tên tín hiệu]. Dấu = mở đầu tên nhóm, không thuộc tên tín hiệu
const REST = '[A-Z0-9_-]*(?:\\.[A-Z0-9_-]+)*', PLACE = `=(?:[A-Z]|\\d{1,3}[A-Z]{1,4}(?=\\d))${REST}(?:\\+[A-Z0-9]${REST})?(?:&[A-Z0-9]+)?`; // =200/5 là tỷ số biến dòng, không phải nhóm 200
const FULL = new RegExp(`^(.*?)(${PLACE}) ?[/|] ?(\\d.*)$`), DOTTED = /^(.*?)(=[A-Z]{1,5}\d{0,3}[A-Z]?)[-.: ](\d{1,4}[.:/]\d{1,2})$/; // DOTTED: =E02.25.6, =E02-25.6
const SIGNAL = /^[A-Z0-9+\-~*#][A-Z0-9+\-._:/()*# ]{0,31}$/, TAILGO = new RegExp(`(?:^| )(?:${GO})$`), TAILSEP = new RegExp(`(?:${ARROW}|[ /|(:,])+$`);

/** Tên trang ghi đủ ở khung tên: "=E02/25", "=E02+R01/25". Trả về { loc, page } hoặc null. */
export function pageLabel(text) { const m = FULL.exec(clean(text)); return m && !m[1] && /^\d{1,4}$/.test(m[3]) && +m[3] ? { loc: m[2], page: +m[3] } : null; }
/** Các phần của tên nhóm: "=E02+R01" gồm =E02 và +R01. */
export const places = loc => loc.match(/[=+&][^=+&]+/g) || [];

/** Các cách hiểu một chữ. Mỗi cách: { page, row, col, name, loc, doc, term, sure, tpl }. tpl là khuôn chữ, để so các chỗ ghi cùng một kiểu. */
export function readRef(text) {
  let s = clean(text).replace(/(?<=[A-Z0-9])\(/g, ' ('); const out = [];
  if (!s || s.length > 56 || !/\d/.test(s)) return out;
  const put = (o, extra) => { if (o && !out.some(z => z.tpl === (extra?.tpl ?? o.tpl) && z.page === o.page)) out.push({ row: null, col: null, name: '', loc: '', doc: '', term: '', ...o, ...extra }); };
  // bỏ ngoặc bao ngoài
  let ring = ''; for (let m; (m = /^[(\[{<]([^()\[\]{}<>]*)[)\]}>]$/.exec(s));) { s = m[1].trim(); ring = '('; }
  // =E01/26. hay =E01/26.□ là địa chỉ có số cột không đọc được, vẫn biết tờ nào. Tên tín hiệu có ký tự không đọc được thì bỏ tên, dùng nhóm, tờ và cột
  const sure = s.includes('□') ? s.replace(/^[^=]*□[^=]*(?==[A-Z])/, '').replace(/(?<=\d[.:])□$/, '') : s;
  { const o = full(sure) || full(sure, DOTTED) || /\d[.:]$/.test(sure) && full(sure.slice(0, -1)); if (o) { put(o); return out; } }
  if (s.length > 40) return out;
  // tên tủ, ngăn lộ theo IEC đứng trước: +R01/5.3. Bản scan hay mất dấu = hoặc đọc thành dấu -: D01+R01/5.3
  let loc = ''; { const m = /^((?:[=+&][A-Z0-9][A-Z0-9._-]*)+|-?[A-Z][A-Z0-9._-]*(?:[+&][A-Z][A-Z0-9._-]*)+)[/: ](?=.*\d)/.exec(s); if (m && !sourceOf(m[1])) { loc = m[1]; s = s.slice(m[1].length).replace(/^ /, ''); } }
  { const o = one(s, false); if (o) { put(o); if (loc) out[0].loc = loc; } }
  const sureWhole = out[0]?.word; // "Đến tờ 5" chỉ có một cách hiểu
  // tên dây đứng trước: 101/5.3, 101 (5.3), 101 SH.5, L1/ X1:1 /5.3
  for (const m of s.matchAll(/ ?\/ ?| *\| *| +(?=\()| +/g)) {
    if (!m.index || sureWhole) continue;
    const a = hint(s.slice(0, m.index)), sep = m[0].trim(), b = s.slice(m.index + m[0].length), o = one(b, sep === '/'); if (!o || !a || new RegExp(`^(?:${GO}|O|COT|HANG|ZONE)$`).test(a)) continue;
    const parts = a.split(/ ?\/ ?/).map(hint), term = parts.find(p => TERM.test(p)) || '', name = parts.find(p => p && p !== term) || '';
    if ((name && !NAME.test(name)) || parts.length > 3 || /^\d+$/.test(name) && +name < 10 && !o.word) continue;
    const br = /^\(/.test(b), sure = o.word ? 2 : sep === '/' ? (o.tpl === '/P.C' || /R/.test(o.tpl) ? 2 : /C/.test(o.tpl) ? 1 : 0) : sep === '|' ? Math.min(1, o.sure) : br || o.go ? Math.max(1, Math.min(2, o.sure)) : o.sure >= 2 ? 1 : 0;
    put(o, { name, term, sure, tpl: 'N' + (sep || ' ') + o.tpl.replace(/^\//, ''), loc });
  }
  // tên dây đứng sau: 5.3/101, 5/L-, SH.5 101
  for (const m of s.matchAll(/ ?\/ ?| *\| *|: ?| +/g)) {
    if (!m.index || sureWhole || /(?:^|[ ,(])(?:O|COT|HANG|ZONE|COL)$/.test(s.slice(0, m.index))) continue;
    const a = s.slice(0, m.index), sep = m[0].trim(), b = hint(s.slice(m.index + m[0].length).replace(/^\((.*)\)$/, '$1')), o = one(a, false); if (!o || !b || !NAME.test(b) || /^(?:O|COT|HANG|ZONE)\b/.test(b)) continue;
    if (/^[A-Z]?\d{0,2}[A-Z]?$/.test(b) && !(/C|R/.test(o.tpl))) { if (!/^\d{3,}$|^[LN][123+-]?$/.test(b) && o.word) continue; } // sau số tờ mà chỉ là A1, 3 thì là tọa độ ô, đã xét ở trên
    const sure = o.word ? 2 : sep === '/' ? (/RC|CR/.test(o.tpl) ? 2 : /C/.test(o.tpl) ? 1 : 0) : /RC|CR/.test(o.tpl) ? 1 : 0;
    put(o, { name: b, sure, tpl: o.tpl + (sep || ' ') + 'N', loc });
  }
  // chữ cái hoặc mã bản vẽ đứng trước: S02-A1, T2/A1, NT-05, NT-05/A1
  if (!out.some(o => o.sure >= 2)) {
    const t = s.replace(LEAD, '').replace(WORD, ''), m = /^([A-Z][A-Z0-9.\-]*?[-. ]?)(\d{1,4}(?:[^A-Z0-9].*|[A-Z]\d{1,2})?)$/.exec(t);
    if (m && !/^[A-Z]$/.test(t) && !/^\d+ ?:/.test(m[2])) { const o = core(m[2], false, false), led = LEAD.test(s) || WORD.test(s); if (o) put(o, { doc: hint(m[1] + /^\d+/.exec(m[2])[0]), sure: led && /\d{2}/.test(m[2]) ? 1.5 : /R/.test(o.tpl) && /C/.test(o.tpl) ? 1 : 0, tpl: '"' + m[1].replace(/\d+/g, '9') + '"' + o.tpl }); }
  }
  // tọa độ ô đứng trước số tờ: C3/5. Dạng C3:5, C3-5 là tên cực đấu dây nên không xét
  { const m = /^([A-Z])(\d{1,2}) ?\/ ?(\d{1,3})$/.exec(s); if (m && +m[3]) put({ page: +m[3], row: m[1], col: +m[2], sure: 0, tpl: 'RC/P' }); }
  if (!out.some(o => o.sure >= 1)) odd(s, put);
  return out.sort((a, b) => b.sure - a.sure);

  /** Địa chỉ có tên nhóm. Tên tín hiệu đứng trước, đứng sau, hoặc không có. */
  function full(z, rx = FULL) {
    const m = rx.exec(z); if (!m || sourceOf(m[2])) return null;
    let a = m[1].replace(TAILSEP, '').replace(TAILGO, ''), b = m[3], o = one(b, true); a = hint(new RegExp(`^(?:${GO})$`).test(a) ? '' : a);
    if (!o) for (const q of b.matchAll(/ ?[/|] ?|: ?| +/g)) { const x = one(b.slice(0, q.index), true), y = hint(b.slice(q.index + q[0].length)); if (x && !a && SIGNAL.test(y)) { o = x; a = y; } }
    if (!o || a && !SIGNAL.test(a)) return null;
    return { page: o.page, row: o.row, col: o.col, name: a, loc: m[2], sure: rx === FULL ? 2 : 1, tpl: (a ? 'N' : '') + 'L' + o.tpl };
  }
  /** Lời chỉ đường (nếu có) + chữ chỉ tờ (nếu có) + phần lõi. */
  function one(z, slash) {
    let g = LEAD.exec(z), r = z, go = false, word = false;
    if (g && g[0].length < z.length) { go = true; r = z.slice(g[0].length); }
    r = r.replace(/^\((.*)\)$/, '$1'); let m = HANPAGE.exec(r); if (m) return { page: +m[1], sure: 2, tpl: 'W', word: true };
    if ((m = WORD.exec(r) || go && /^(?:SO|NO)\.? ?(?=\d)/.exec(r)) && m[0].length < r.length) { word = true; r = r.slice(m[0].length); }
    if (/^\//.test(r)) { slash = true; r = r.slice(1).trim(); }
    const o = core(r, word, slash); if (!o) return null;
    if (go && !word) o.sure = Math.max(o.sure, /R/.test(o.tpl) ? 2 : 1);
    if (ring && o.sure === 0.5) o.sure = 1;
    return { ...o, go, word, tpl: ring + (word ? 'W' : go ? '>' : '') + o.tpl };
  }
}

/** Kiểu ghi lạ (S2, #2, 101_2, A1-2): chỉ ghi lại con số nằm ở đâu trong chữ. sheets.js chỉ tin khi các tờ chỉ qua lại nhau. */
function odd(s, put) {
  if (s.length > 14 || sourceOf(s)) return;
  const N = [...s.matchAll(/\d+/g)]; if (N.length > 4) return;
  N.forEach((m, k) => {
    if (m[0].length > 3 || !+m[0]) return;
    const a = s.slice(0, m.index), b = s.slice(m.index + m[0].length), shape = z => z.replace(/(?<![A-Z])[A-H](?=\d)/g, 'Z').replace(/\d+/g, '#'), z = /(?<![A-Z0-9])([A-H])(\d{1,2})(?![A-Z0-9])/.exec(k ? a : b);
    const name = z ? '' : hint((/^([A-Z0-9]*\d[A-Z0-9]*)[^A-Z0-9]+$/.exec(a) || /^[^A-Z0-9]+([A-Z0-9]*\d[A-Z0-9]*)$/.exec(b) || ['', ''])[1]);
    put({ page: +m[0], row: z ? z[1] : null, col: z ? +z[2] : null, sure: 0, tpl: '~' + shape(a) + '@' + shape(b) }, { name });
  });
}

/** Một chữ ghi nhiều tờ: "SH.5, 6, 7", "/5.3, /6.2". Trả về danh sách các chữ đơn, hoặc null. */
export function splitRefs(text) {
  const parts = clean(text).split(/ ?[,;&] ?| (?=\/\d)/); if (parts.length < 2 || parts.length > 8) return null;
  const f = FULL.exec(parts[0]), head = f ? parts[0].slice(0, -f[3].length) : /^(.*?)\d/.exec(parts[0])?.[1] ?? '', l = parts.map((p, i) => (i && /^\d/.test(p) ? head + p : p));
  const r = l.map(readRef); if (!r.every(z => z.length && z[0].sure >= 1)) return null;
  // "2, ô A1" là một tham chiếu duy nhất
  if (parts.length === 2 && /^(?:O|COT|HANG|ZONE|COL)?\.? ?(?:[A-Z]\d{0,2}|\d{1,2}[A-Z])$/.test(parts[1])) return null;
  return l;
}

/**
 * Người dùng chỉ ra chữ này trỏ tới tờ số page (của nhóm loc, ví dụ =E02): rút ra khuôn chữ để áp dụng cho mọi chữ cùng kiểu trong bản vẽ.
 * Trả về { rx, page, rg } với rx bắt lấy số tờ (rg: bắt lấy tên tín hiệu, nhóm, rồi số tờ), hoặc null khi chữ không chứa số đó.
 */
export function learn(text, page, loc = '') {
  const s = clean(text), at = [...s.matchAll(/\d+/g)].filter(m => +m[0] === page); if (!at.length) return null;
  const m = at.find(z => z.index === 0 || !/[A-Z0-9]/.test(s[z.index - 1])) || at[0], esc = z => z.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  // chữ cái đơn và số khác được thay đổi tự do, chữ dài (SHT, NT) phải giữ nguyên
  const loose = (z, tail) => z.split(/(\d+|[A-Z]+)/).map(w => (/^\d/.test(w) ? '\\d{1,4}' : /^[A-Z]$/.test(w) && tail ? '[A-Z]' : esc(w))).join('').replace(/ /g, ' ?');
  const g = loc.replace(/^=/, ''), i = g ? s.lastIndexOf(g, m.index - 1) : -1;
  if (i >= 0 && i + g.length <= m.index) return { rx: `^(.*?)[ =]*([A-Z]{1,4}\\d{0,3}[A-Z]?)${loose(s.slice(i + g.length, m.index), false)}(\\d{1,4})${loose(s.slice(m.index + m[0].length), true)}$`, page, rg: true };
  return { rx: `^${loose(s.slice(0, m.index), false)}(\\d{1,4})${loose(s.slice(m.index + m[0].length), true)}$`, page };
}
/** Đọc một chữ theo khuôn đã học. Tọa độ ô sau số tờ (nếu có) được hiểu như thường. */
export function byRule(text, rule) {
  const s = clean(text), m = new RegExp(rule.rx, 'd').exec(s), i = rule.rg ? 3 : 1; if (!m || !+m[i]) return null;
  const tail = s.slice(m.indices[i][1]), z = /^[^A-Z0-9]*(?:([A-Z])-?(\d{1,2})|(\d{1,2})-?([A-Z])?)\)?$/.exec(tail);
  return { page: +m[i], row: z ? z[1] || z[4] || null : null, col: z && (z[2] || z[3]) ? +(z[2] || z[3]) : null, name: rule.rg ? hint(m[1]) : '', loc: rule.rg ? '=' + m[2] : '', doc: '', term: '', sure: 3, tpl: '=' + rule.rx };
}
