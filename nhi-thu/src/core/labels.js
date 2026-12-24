// Hiểu ý nghĩa của chữ trên bản vẽ: tên thiết bị, số chân, số dây, cực nguồn, tham chiếu sang trang khác.
import { fold } from './viet.js';

/** Chuẩn hóa để so khớp: bỏ dấu, viết hoa, bỏ khoảng trắng, thống nhất các loại gạch nối. */
export const norm = s => fold(s).replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, '');

/** Khóa tìm kiếm: bỏ tiền tố = + - của IEC 81346 và coi : . / - như nhau (giữ dấu - ở cuối vì là cực âm). */
export const key = s => norm(s).replace(/(?<=[A-Z)])-\)?$/, '\u2212').replace(/^[=+\-]+(?=[A-Z0-9])/, '').replace(/[:./\\_\-|]+/g, ':').replace(/^:|:$/g, '');

const V = '(?:12|24|30|48|60|100|110|115|120|125|127|220|230|240|250|380|400|415|440)';
const BUS = '(?:KM|HM|KC|KT|WC|WO|WS|WF|BM|SM|XM|YM|CM|DM|EM|GM|TM|LM|KI|KV|DC|EC|OC|EL|SL|AL|C|L|V|P|B|S|BUS|CTRL|CT|DK|BV|TH|TC|CC|ĐK)';
const RX = {
  plus: [
    /^\(?\+\)?$/, /^\d{0,2}[A-Z]{0,3}\d?\(?\+\)?$/, new RegExp(`^\\+${BUS}\\d{0,2}[A-Z]?$`),
    new RegExp(`^\\(?\\+\\)?(?:DC)?${V}V?(?:DC)?$`), new RegExp(`^(?:DC)?${V}V?(?:DC)?\\(?\\+\\)?$`), /^L\+\/?[A-Z0-9.]*$/,
  ],
  minus: [
    /^\(?-\)?$/, /^\d{0,2}(?:L|DC|C|P|V|N|M|B|BAT|VDC|WC|KM)\d?\(?-\)?$/, new RegExp(`^-(?:KM|HM|KC|WC|WO|WS|BM|SM|XM|DC|EC|BUS|VDC)$`),
    new RegExp(`^\\(?-\\)?(?:DC)?${V}V(?:DC)?$`), new RegExp(`^(?:DC)?${V}V(?:DC)?\\(?-\\)?$`), /^0V(?:DC)?\d?$/, /^\dV0V$/, /^GND\d?$/, /^DCCOM$/, /^L-\/?[A-Z0-9.]*$/,
  ],
  phase: [
    /^L[123]?$/, /^\dL[123]$/, /^[RST]$/, new RegExp(`^${V}VAC\\(?L?\\)?$`), new RegExp(`^AC${V}V$`), new RegExp(`^${V}V?L\\d?$`), /^~$/, /^L-?AC$/, /^AC-?L$/, /^UA?C?\(L\)$/,
  ],
  neutral: [/^N\d?$/, new RegExp(`^${V}V?N\\d?$`), /^0VAC$/, /^PEN$/, /^N-?AC$/, /^AC-?N$/],
  earth: [/^PE\d{0,2}$/, /^E$/, /^EARTH$/, /^GR(?:OU)?ND$/, /^TIEPDIA$/, /^NOIDAT$/],
};

/**
 * Nhận biết nhãn cực nguồn. Trả về { pol: '+', '-', 'L', 'N', 'E', strong } hoặc null.
 * strong: nhãn ghi rõ điện áp hoặc chữ nguồn, đáng tin hơn nhãn thanh cái chung như L+.
 */
export function sourceOf(s) {
  const n = norm(s);
  if (!n || n.length > 22 || METRE.test(s)) return null; // 7m là chiều dài cáp, không phải cực M
  const strong = new RegExp(`${V}V`).test(n) || /NGUON|SUPPLY|SOURCE|MAINS|BATT|ACQUY/.test(n);
  if (RX.minus.some(r => r.test(n)) && !/^\d+-$/.test(n)) return { pol: '-', strong: strong || n === '-' ? strong : false };
  if (RX.plus.some(r => r.test(n))) {
    if (/^\d+$/.test(n)) return null; // số trần như 24, 110 là số dây hoặc số chân
    if (/^V?(?:\d+)$/.test(n)) return null;
    if (/^\d+V$/.test(n) && !/^(24|48|110|125|220)V$/.test(n)) return null;
    // chỉ ghi điện áp, không ghi dấu: có thể là thông số thiết bị, chỉ tin khi nằm ở đầu dây
    return { pol: '+', strong, vague: !n.includes('+') };
  }
  if (new RegExp(`^${V}V(?:DC)?\\d$`).test(n)) return { pol: '+', strong: false }; // 24V1, 24V2: nhánh nguồn đã phân phối
  if (RX.neutral.some(r => r.test(n))) return { pol: 'N', strong };
  if (new RegExp(`^(?:DC)?${V}V(?:DC)?$`).test(n)) return { pol: '+', strong, vague: true };
  if (RX.phase.some(r => r.test(n))) return { pol: 'L', strong, vague: /^\d+VAC$|^AC\d+V$/.test(n) };
  if (/^\d{0,2}M$/.test(n)) return { pol: '-', strong: false, vague: true }; // kiểu Siemens: L+ và M
  if (RX.earth.some(r => r.test(n))) return { pol: 'E', strong };
  const m = /(?:NGUON|SUPPLY)[A-Z]*?(?:DC)?.*?([+-])\)?$/.exec(n);
  if (m) return { pol: m[1], strong: true };
  return null;
}

/** Khóa so số dây, tên điện thế giữa các chỗ. Giữ dấu + và - của nguồn: +110VDC và -110VDC là hai cực khác nhau. */
export const poleOf = s => { const r = sourceOf(s); return r && !r.vague && (r.pol === '+' || r.pol === '-') ? r.pol : ''; };
export const wireKey = s => { const p = poleOf(s); return key(s) + (p ? '|' + p : ''); };
export const isReturn = p => p === '-' || p === 'N';
export const isFeed = p => p === '+' || p === 'L';
/** Cực đối của một cực nguồn. */
export const opposite = p => ({ '+': '-', '-': '+', L: 'N', N: 'L' }[p] || null);

const POL_NAME = { '+': 'cực dương (+)', '-': 'cực âm (-)', L: 'pha (L)', N: 'trung tính (N)', E: 'tiếp địa' };
export const polName = p => POL_NAME[p] || '';

/**
 * Tham chiếu sang trang khác: "10-A0", "5/C3", "/5.3", "=A1+S1/12.4", "SH.5", "Trang 5", "Tờ 5".
 * Trả về { page, grid } hoặc null. Dạng dễ nhầm (weak) chỉ dùng khi đứng ở đầu dây hở.
 */
export function refOf(s) {
  const n = norm(s).replace(/^[(\[<]+|[)\]>]+$/g, '');
  let m;
  if ((m = /^(\d{1,3})[-/.]([A-Z])-?(\d{1,2})$/.exec(n))) return { page: +m[1], row: m[2], col: +m[3] };
  if ((m = /^[/](\d{1,3})\.(\d{1,2})(?::?([A-Z]))?$/.exec(n))) return { page: +m[1], row: m[3] || null, col: +m[2] };
  if ((m = /^(?:.*[A-Z0-9+\-])?[/](\d{1,3})\.(\d{1,2})(?::?([A-Z]))?$/.exec(n)) && n.length <= 24) return { page: +m[1], row: m[3] || null, col: +m[2], name: n.slice(0, n.lastIndexOf('/')) };
  if ((m = /^(?:TO|FROM|DEN|TU|SEE|XEM|->|<-|>|<)?(?:SHEETNO|SHEET|SHT|SH|PAGE|PG|TRANG|TO|BVSO|BV)[.:]?(\d{1,3})(?:[-/.]?([A-Z])?-?(\d{1,2})?)?$/.exec(n))) return { page: +m[1], row: m[2] || null, col: m[3] ? +m[3] : null };
  if ((m = /^(\d{1,3})[/.](\d{1,2})$/.exec(n))) return { page: +m[1], row: null, col: +m[2], weak: true };
  return null;
}

export const looksPin = s => /^(?:[A-Z]{0,2}\d{1,3}[A-Z]?|\d{1,2}[A-Z]{1,2}\d?|[A-Z]{1,3}|[+\-~])$/i.test(s) && s.length <= 5;
/** Thông số kỹ thuật (điện áp, dòng, tiết diện...) không phải tên thiết bị. */
export const isRating = s => !/^\s*(?:\d{2}[ab]|(?:52|86|89)[AB])\s*$/.test(s) && (/^\s*\d+(?:[.,]\d+)?\s?kA\s*$/.test(s) || /^(?:[\d.,/xX*+-]+\s?(?:V|KV|A|W|KW|MW|MWP|KWP|MM2|MM²|HZ|VA|KVA|MVA|M|MA|OHM|Ω|MCB|P|S|MS)(?:AC|DC)?|\d+[.,]?\d*A?[-/]\d+[.,]?\d*A|[BCD](?:6|10|13|16|20|25|32|40|50|63)A?|IN=.*|\d+X\d+.*)$/i.test(s.replace(/\s/g, '')));
export const looksTag = s => {
  if (!/[A-Z]/i.test(s) || /[<>]/.test(s) || s.length > 18 || isRating(s)) return false;
  const words = s.trim().split(/\s+/);
  if (words.length > 2) return false;
  // chữ thường dài, không có số: là mô tả, không phải tên thiết bị
  return /\d/.test(s) || s.replace(/[^A-Za-z]/g, '').length <= 5;
};
/** Tên thiết bị ghi bằng mã số chức năng ANSI (86, 52, 94, 50/51...). Dễ nhầm với số chân nên chỉ dùng khi không còn tên nào khác. */
export const looksAnsi = s => /^(?:2[0-9]|3[0237]|4[036789]|5[0-279]|6[0234578]|7[146-9]|8[0-9]|9[0-9])(?:[-/]?[A-Z0-9]{1,3})?(?:\/\d{2}[A-Z]?)?$/i.test(s.trim());
/** Số dây hoặc tên điện thế. Có khoảng trắng thì chỉ nhận dạng hai phần, một phần là số: "N 101", "101 A"; còn lại là lời ghi chú. */
export const looksWire = s => /^[A-Z0-9+\-~][A-Z0-9+\-.:/()]{0,11}$/i.test(s.replace(/\s/g, '')) && (!/\S\s+\S/.test(s) || /^(?:[\d+-]+\s+\S+|\S+\s+[\d+-]+)$/.test(s.trim()));
const AMP = /^(?:[1-468]|1[0356]|2[05]|32|40|50|63|80|100|125|160|200|250|400|630)A$/, PIN = /^(?:[UVWABX][12]|T[1-6]|(?:BO|BI|DI|DO|AI|AO|RO|COM|IN|OUT|[IQ])\d{1,2}[+-]?)$/;
const METRE = /^\s*\d+(?:[.,]\d+)?\s?m\s*$/, SECTION = /^(?:0[.,](?:5|75)|1[.,][05]|2[.,]5|4[.,]0)$/;
/** Dòng định mức, chiều dài, tiết diện: không bao giờ là số dây. 133A là số dây, còn 125A là dòng định mức. */
export const isMeasure = s => { const n = norm(s); return METRE.test(s) || SECTION.test(n) || isRating(s) && !(/^\d{3}[A-Z]$/.test(n) && !AMP.test(n)); };
/** Chữ được dùng làm tên gọi của một dây: không phải số đo, không phải lời ghi chữ thường như Cáp, Cable. */
export const wireName = s => !!sourceOf(s) || !isMeasure(s) && !/\p{Ll}{2}/u.test(s) && /[\p{L}\d]/u.test(s);
/**
 * Nhãn đủ tin để coi dây ở hai chỗ cách nhau là một: tên cực nguồn hoặc số dây có chữ số. Không tính những chữ hay lặp lại trên
 * nhiều dây khác nhau: SUPPLY, COM, mã màu GNYE, tên chân BO1, COM2, I0. Thà không nối để người xem tự nối, còn hơn nối nhầm hai mạch.
 */
export const sameWire = s => !!sourceOf(s) || wireName(s) && /\d/.test(s) && !PIN.test(norm(s));
/** Gộp các chữ có hình gần giống nhau (O với 0, I với 1...) để vẫn tìm ra khi gõ hoặc đọc nhầm. */
export const twin = k => k.replace(/[OQ]/g, '0').replace(/[IL]/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/G/g, '6').replace(/B/g, '8');

/** Khóa chuyển mạch hay nút ấn, theo tiền tố tên thường dùng. */
export const switchName = tag => { const k = key(tag || ''), t = k.replace(/^\d{0,2}(?=[A-Z])/, ''); return /^43/.test(k) || /^(?:SA|CS|KK|QK|TW|HS)/.test(t) ? 'khóa chuyển mạch' : /^(?:SB|PB|AN|BA|BS)/.test(t) ? 'nút ấn' : 'khóa, nút ấn'; };
/** Con nối (liên kết) trong mạch bảo vệ: LP1, 1KLP2, 1CLP1, XB3, QP1, CN2. */
export const isLinkPlate = tag => /^\d{0,2}(?:[KCGZF]?LP|XB|QP|LK|CN|LINK)\d*[A-Z]?$/.test(key(tag || '').replace(/^\d{1,2}-/, ''));
export const isResistor = tag => /^\d{0,2}R[FSHX]?\d*$/.test(key(tag || ''));
/** Tên thường đặt cho cuộn đóng, cuộn cắt, rơ le: dùng khi hình vẽ là ô chữ nhật nằm dọc theo dây. */
export const isCoilName = tag => { const t = key(tag || ''); return kindByTag(t) === 'relay' || /^\d{0,2}(?:HC|HQ|TQ|TC|CC|YC|YT|Y|SQ|LQ|[A-Z]{1,3}J)\d*[A-Z]?$/.test(t); };
/** Loại thiết bị suy theo tiền tố tên, chỉ để gọi tên cho dễ hiểu. */
export function kindByTag(tag) {
  const t = key(tag || '');
  if (/^(?:\d{0,2}(?:QF|MCB|MCCB|ACB|CB|AT|ATM|ZKK|KK|QM|Q)\d*[A-Z]?(?::.*)?)$/.test(t)) return 'mcb';
  if (/^(?:\d{0,2}(?:FU|CC|RD|F)\d+[A-Z]{0,3}(?::.*)?)$/.test(t) && !/^F(?:2[1-7]|3\d|4\d|5\d|6\d|7\d|8\d|9\d)/.test(t)) return 'fuse';
  if (/^(?:\d{0,2}(?:SA|SB|SS|PB|HS|QK|KK|S|AN|BA|BS|TW|CS)\d+[A-Z]?(?::.*)?|43.*)$/.test(t)) return 'switch';
  if (/^(?:\d{0,2}(?:KM|KA|KT|KC|KF|K|RL|R|RT|ZJ|SJ|TJ|HJ|CJ)\d*[A-Z]?\d*(?::.*)?|F\d{2}.*|(?:8[1-7]|94|74|27|59|50|51|67|21|25|79|30)[A-Z0-9:]*)$/.test(t)) return 'relay';
  return null;
}
