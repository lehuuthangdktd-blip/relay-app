// Sửa lỗi hay gặp khi đọc chữ từ ảnh scan, ảnh chụp: TO đọc thành T0, dấu / đọc thành 1, = đọc thành -...
// respell sửa ngay các chữ chỉ có một cách hiểu. variants đưa ra các cách đọc gần giống, sheets.js chỉ nhận khi
// cách đọc đó đúng kiểu ghi chung của bộ bản vẽ và tờ kia còn một chỗ chỉ ngược lại chưa có cặp.

const NEXT = '(?:SH|SHT|SHTS|SHEET|SHEETS|PAGE|PG|DWG|BV|NO|S[O05])(?![A-Z])|\\d|\\(|[A-Z]{1,3}[-.]?\\d';
const RULES = [
  [/\bFR[0Q]M\b/g, 'FROM'], [/\bF[0O]LI[0O]\b/g, 'FOLIO'],
  [new RegExp(`(\\d)T[0Q](?= ?(?:SH|SHT|SHEET)(?![A-Z]))`, 'g'), '$1 TO'],
  [new RegExp(`(?<![A-Z0-9])T[0Q](?=(?:[ .]{1,2}|: )(?:${NEXT}))`, 'g'), 'TO'],
  [/(?<![A-Z0-9])TO S[05](?=[ .:]{1,2}\d)/g, 'TO SO'],
  [/^([A-Z]|\d{1,4}[A-Z]?)(?=(?:SH|SHT)\.? ?\d|SHEET ?\d)/, '$1 '], // ASH.2: chữ A sát chữ SH
];
/** Sửa các từ chỉ đường bị lẫn chữ số. Không đụng tới tên thiết bị, số dây. */
export function respell(s) { for (const [rx, to] of RULES) s = s.replace(rx, to); return s; }

const LIKE = ['0OQDo', '1Il|/', '5S', '8B', '2Z', '6G', '-=', '.,', ')]1', '([1'];
const same = new Map(); for (const g of LIKE) for (const a of g) same.set(a, [...new Set([...(same.get(a) || []), ...[...g].filter(b => b !== a)])]);
same.get('.').push('/'); same.get('/').push('.');

/** Hai chữ có thể là một, chỉ lệch nhau đúng một ký tự do đọc nhầm (133 và 139 cũng tính, vì nét bị đứt hoặc dính). */
export const nearly = (a, b) => a !== b && a.length === b.length && a.length > 1 && [...a].filter((c, i) => c !== b[i]).length === 1;

/** Như trên, thêm trường hợp một ký tự bị mất hoặc thừa ra: hai chữ dính nhau hay bị đọc thành một (TRIP_8 thành TRP_8). */
export const akin = (a, b) => { if (nearly(a, b)) return true; const [s, l] = a.length < b.length ? [a, b] : [b, a]; if (l.length - s.length !== 1 || s.length < 4) return false; let i = 0; while (i < s.length && s[i] === l[i]) i++; return s.slice(i) === l.slice(i + 1); };

/** Các cách đọc khác của một chữ: thay một ký tự dễ nhầm, hoặc thêm một dấu bị mất. */
export function variants(s) {
  const out = new Set(); if (s.length > 40) return [];
  for (let i = 0; i < s.length; i++) for (const c of same.get(s[i]) || []) out.add(s.slice(0, i) + c + s.slice(i + 1));
  for (let i = 1; i < s.length; i++) if (/[A-Z0-9]/i.test(s[i - 1]) && /[A-Z0-9]/i.test(s[i])) for (const c of '/.-( ') out.add(s.slice(0, i) + c + s.slice(i));
  for (const c of '=/(') out.add(c + s); out.add(s + ')'); out.delete(s);
  return [...out];
}
