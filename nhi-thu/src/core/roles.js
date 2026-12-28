// Vai trò của thiết bị trong mạch đóng cắt: cuộn cắt, cuộn đóng, tiếp điểm phụ, công tắc hành trình...
// Dùng để đặt tên trên sơ đồ trích và để ô tìm hiểu được "mạch cắt", "mạch đóng".
import { key, kindByTag } from './labels.js';
import { fold } from './viet.js';
import { distPointBox } from './geom.js';

/** Tên cuộn bỏ phần đứng trước dấu gạch: Q0-YT1 thành YT1, 52/TC thành TC. */
const base = tag => { const l = key(tag || '').split(':').filter(Boolean); while (l.length > 1 && /^\d+[A-Z]?$/.test(l[l.length - 1])) l.push(l.splice(-2).join('')); return l.pop() || ''; };
const NAME = {
  trip: /^(?:\d{0,2}(?:TC|TQ|YT|YAT|STC|SHT|MBO|YO|MX|TRIP)|52T)\d{0,2}[A-Z]?$/, // trip coil, opening release, shunt trip
  close: /^(?:\d{0,2}(?:YC|HQ|HC|YAC|SCC|MBC|YF|XF|CLOSE)|52CC?)\d{0,2}[A-Z]?$/,
};
// chữ ghi cạnh cuộn, đã bỏ dấu và viết hoa. "MÁY CẮT" là tên thiết bị, không phải lệnh cắt
const SAYS = {
  trip: /(?:TRIP(?:PING)?|OPEN(?:ING)?) ?(?:COIL|SOLENOID|RELEASE|MAGNET)|SHUNT TRIP|(?:CUON|NAM CHAM) (?:DAY )?CAT\b|\u8df3\u95f8|\u5206\u95f8/,
  close: /CLOS(?:E|ING) ?(?:COIL|SOLENOID|RELEASE|MAGNET)|(?:CUON|NAM CHAM) (?:DAY )?DONG\b|\u5408\u95f8/,
};
const HINT = {
  trip: /^(?:(?:MACH|LENH) )?(?:CAT|TRIP(?:PING)?|OPEN(?:ING)?)\d?\b(?! LO| MACH)/,
  close: /^(?:(?:MACH|LENH) )?(?:DONG|CLOS(?:E|ING))\d?\b(?! HO| CAT| DIEN)/,
};
/** Tên của rơ le trung gian (K1, KA2, ZJ...), không phải cuộn cắt, cuộn đóng. */
export const isRelay = tag => kindByTag(tag) === 'relay' && !NAME.trip.test(base(tag)) && !NAME.close.test(base(tag));

/** Cuộn này là cuộn cắt ('trip'), cuộn đóng ('close') hay không rõ (''). Trả về { role, score }. */
export function coilRole(M, e) {
  const an = M.pages[e.p], b = base(e.tag), S = { trip: 0, close: 0 };
  for (const r in NAME) if (NAME[r].test(b)) S[r] += 5;
  if (/^Y[12]$/.test(b)) S.trip += 1.5; else if (/^Y[39]$/.test(b)) S.close += 1.5;
  // CC: tiếng Anh là cuộn đóng (closing coil), tiếng Việt là cuộn cắt khi bản vẽ có thêm CĐ
  if (/^\d?CC\d?$/.test(b)) S[M.els.some(x => /^\d?CD\d?$/.test(base(x.tag)) && x.type === 'coil') ? 'trip' : 'close'] += 2;
  if (/^\d?CD\d?$/.test(b) && M.els.some(x => /^\d?CC\d?$/.test(base(x.tag)) && x.type === 'coil')) S.close += 2;
  if (an) {
    const u = an.u, x = (e.box[0] + e.box[2]) / 2, y = (e.box[1] + e.box[3]) / 2;
    for (const t of an.texts) {
      const dx = Math.abs(t.cx - x) / u, dy = (t.cy - y) / u; if (dx > 14 || dy > 45 || dy < -45) continue;
      const f = fold(t.s).replace(/\s+/g, ' ').trim(), near = distPointBox(t.cx, t.cy, e.box) < 9 * u;
      for (const r in SAYS) if (near && SAYS[r].test(f)) S[r] += 4; else if (!isRelay(e.tag) && dx < 5 && HINT[r].test(f)) S[r] += near ? 2 : 1; // dòng chức năng ghi ở chân hoặc đầu cột
    }
  }
  const role = S.trip > S.close ? 'trip' : S.close > S.trip ? 'close' : '', score = Math.max(S.trip, S.close);
  return score >= (isRelay(e.tag) ? 4 : 1) && role ? { role, score } : { role: '', score: 0 };
}

/** Các loại phần tử có thể là cuộn cắt, cuộn đóng. */
export const COILS = new Set(['coil', 'load', 'symbol', 'resistor', 'motor']);
/** Các cuộn cắt hoặc cuộn đóng trên bản vẽ, chắc nhất đứng trước. */
export function coilsFor(M, role) {
  const l = [];
  for (const e of M.els) { if (!COILS.has(e.type) || e.part) continue; const r = coilRole(M, e); if (r.role === role && (e.type === 'coil' || r.score >= 4)) l.push({ e, score: r.score }); }
  const top = Math.max(0, ...l.map(z => z.score));
  return l.filter(z => z.score >= Math.min(4, top)).sort((a, b) => (b.score >= 4 ? 1 : 0) - (a.score >= 4 ? 1 : 0) || a.e.p - b.e.p || a.e.box[0] - b.e.box[0]).map(z => z.e);
}
const ASK = { trip: '(?:CAT|TRIP(?:PING)?|OPEN(?:ING)?)', close: '(?:DONG|CLOS(?:E|ING))' };
/** Người dùng gõ chức năng thay vì tên: "mạch cắt", "cuộn cắt máy cắt", "mạch đóng", "trip coil". Trả về 'trip', 'close' hoặc null. */
export function askedRole(text) {
  const f = fold(text).replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  for (const r in ASK) if (new RegExp(`^(?:(?:SO DO|BAN VE|TRICH|MACH|CUON|DAY|DIEU KHIEN|LENH) )*${ASK[r]}(?: (?:COIL|CIRCUIT|SOLENOID))?(?: (?:CUA )?(?:MAY CAT|MC|CB|BREAKER))?$`).test(f) && !/^(?:DONG|OPEN|CLOSE)$/.test(f)) return r;
  return null;
}

/** Cuộn dây hoặc động cơ kéo tiếp điểm này: cùng tên, ưu tiên cùng trang rồi cùng nhóm bản vẽ. far: chỉ có ở nhóm khác nên chưa chắc cùng một thiết bị. */
export function driverOf(M, e) {
  if (e.type !== 'contact' || !e.tag || e.release) return null;
  const k = key(e.tag), G = p => (M.X?.byGroup && M.X.place[p]) || '', H = p => M.group?.[p] ?? -1;
  const l = M.els.filter(x => x !== e && (x.type === 'coil' || x.type === 'motor') && x.tag && !x.release && key(x.tag) === k); if (!l.length) return null;
  const d = l.find(x => x.p === e.p) || l.find(x => G(x.p) === G(e.p) && H(x.p) === H(e.p)) || l.find(x => (!G(x.p) || !G(e.p)) && (H(x.p) < 0 || H(e.p) < 0));
  return d ? { el: d, far: false } : { el: l[0], far: true };
}

const LIMIT = /^\d{0,2}(?:LSW?|SQ|CTHT|HT|WK|CK|ZS|BT|BGT|BGS)\d*[A-Z]?\d*$/;
const AUX = [[/^52:?(?:A|B|AA|BB)(?::?\d+)?$|^\d{0,2}DL\d*(?::\d+)*$|^52(?::\d+)*$/, 'tiếp điểm phụ máy cắt'], [/^89[A-Z]?:?[AB]?(?::?\d+)?$/, 'tiếp điểm phụ dao cách ly'], [/^57:?[AB]?(?::?\d+)?$/, 'tiếp điểm phụ dao tiếp địa']];
/** Kiểu ký hiệu và tên gọi của một thiết bị trên sơ đồ trích. what: tên gọi chung do describe() cho. */
export function roleOf(M, e, what) {
  const k = key(e.tag || '');
  if (e.type === 'terminal' || e.type === 'pinbox' || what === 'cực đấu dây') return { style: 'term', name: e.type === 'pinbox' ? 'chân thiết bị' : 'cực đấu dây' };
  if (e.type === 'contact') {
    if (what === 'áp tô mát') return { style: 'mcb', name: 'áp tô mát (CB)' };
    if (what === 'cầu chì') return { style: 'fuse', name: 'cầu chì' };
    if (what === 'con nối') return { style: 'link', name: 'con nối' };
    for (const [r, name] of AUX) if (r.test(k)) return { style: 'contact', name };
    if (what === 'tiếp điểm phụ' || e.zone && kindByTag(e.zone) === 'mcb') return { style: 'contact', name: 'tiếp điểm phụ' };
    if (LIMIT.test(k)) return { style: 'limit', name: 'công tắc hành trình' };
    if (what === 'nút ấn') return { style: 'button', name: what };
    if (/khóa/.test(what)) return { style: 'switch', name: what };
    return { style: 'contact', name: e.zone || kindByTag(e.tag) === 'relay' || driverOf(M, e) ? 'tiếp điểm rơ le' : 'tiếp điểm' };
  }
  if (e.type === 'fuse') return { style: 'fuse', name: 'cầu chì' };
  if (e.type === 'resistor') return { style: 'fuse', name: what, plain: true };
  if (e.type === 'link') return { style: 'link', name: 'cầu nối' };
  if (e.type === 'lamp') return { style: 'lamp', name: 'đèn' };
  if (e.type === 'motor') return { style: 'motor', name: 'động cơ' };
  if (e.type === 'transformer') return { style: 'trafo', name: what };
  if (e.type === 'device') return { style: 'device', name: what };
  if (e.type === 'coil' || e.type === 'load' || e.type === 'winding') { const r = coilRole(M, e).role; return { style: 'coil', name: r === 'trip' ? 'cuộn cắt' : r === 'close' ? 'cuộn đóng' : isRelay(e.tag) ? 'cuộn rơ le' : what }; }
  return { style: 'symbol', name: what };
}
