// Xử lý chữ Việt: bỏ dấu để tìm kiếm và chuyển font cũ TCVN3 (ABC, .VnArial...) sang Unicode.

const TCVN3 = {
  'µ': 'à', '¸': 'á', '¶': 'ả', '·': 'ã', '¹': 'ạ',
  '¨': 'ă', '»': 'ằ', '¾': 'ắ', '¼': 'ẳ', '½': 'ẵ', 'Æ': 'ặ',
  '©': 'â', 'Ç': 'ầ', 'Ê': 'ấ', 'È': 'ẩ', 'É': 'ẫ', 'Ë': 'ậ',
  '®': 'đ', 'Ì': 'è', 'Ð': 'é', 'Î': 'ẻ', 'Ï': 'ẽ', 'Ñ': 'ẹ',
  'ª': 'ê', 'Ò': 'ề', 'Õ': 'ế', 'Ó': 'ể', 'Ô': 'ễ', 'Ö': 'ệ',
  '×': 'ì', 'Ý': 'í', 'Ø': 'ỉ', 'Ü': 'ĩ', 'Þ': 'ị',
  'ß': 'ò', 'ã': 'ó', 'á': 'ỏ', 'â': 'õ', 'ä': 'ọ',
  '«': 'ô', 'å': 'ồ', 'è': 'ố', 'æ': 'ổ', 'ç': 'ỗ', 'é': 'ộ',
  '¬': 'ơ', 'ê': 'ờ', 'í': 'ớ', 'ë': 'ở', 'ì': 'ỡ', 'î': 'ợ',
  'ï': 'ù', 'ó': 'ú', 'ñ': 'ủ', 'ò': 'ũ', 'ô': 'ụ',
  '\u00ad': 'ư', 'õ': 'ừ', 'ø': 'ứ', 'ö': 'ử', '÷': 'ữ', 'ù': 'ự',
  'ú': 'ỳ', 'ý': 'ý', 'û': 'ỷ', 'ü': 'ỹ', 'þ': 'ỵ',
  '¡': 'Ă', '¢': 'Â', '§': 'Đ', '£': 'Ê', '¤': 'Ô', '¥': 'Ơ', '¦': 'Ư',
};
// Các ký tự gần như không bao giờ xuất hiện giữa từ trong văn bản Unicode đúng.
const TELL = /[a-zA-Z][µ¸¶·¹¨»¾¼½©®ª«¬£¤¥¦§\u00ad]|[µ¸¶·¹»¾¼½®ª«¬][a-z]/;

export const fromTcvn3 = s => s.replace(/[\u00a1-\u00ff]/g, c => TCVN3[c] || c);

// Bảng mã VNI Windows (VNI-Times, VNI-Helve...): chữ gốc đứng trước, dấu là ký tự đứng sau.
const VNI = new Map();
for (const [base, plain, marks, out] of [
  ['a', 'a', 'ùøûõï', 'áàảãạ'], ['a', 'a', 'êéèúüë', 'ăắằẳẵặ'], ['a', 'a', 'âáàåãä', 'âấầẩẫậ'],
  ['e', 'e', 'ùøûõï', 'éèẻẽẹ'], ['e', 'e', 'âáàåãä', 'êếềểễệ'],
  ['o', 'o', 'ùøûõï', 'óòỏõọ'], ['o', 'o', 'âáàåãä', 'ôốồổỗộ'], ['ô', 'ơ', 'ùøûõï', 'ớờởỡợ'],
  ['u', 'u', 'ùøûõï', 'úùủũụ'], ['ö', 'ư', 'ùøûõï', 'ứừửữự'], ['y', 'y', 'ùøûõ', 'ýỳỷỹ'],
]) [...marks].forEach((m, i) => { const o = [...out][i]; VNI.set(base + m, o); VNI.set(base.toUpperCase() + m.toUpperCase(), o.toUpperCase()); VNI.set(base.toUpperCase() + m, o.toUpperCase()); });
const VNI1 = { 'ñ': 'đ', 'Ñ': 'Đ', 'ô': 'ơ', 'Ô': 'Ơ', 'ö': 'ư', 'Ö': 'Ư', 'æ': 'ỉ', 'Æ': 'Ỉ', 'ó': 'ĩ', 'Ó': 'Ĩ', 'ò': 'ị', 'Ò': 'Ị', 'î': 'ỵ', 'Î': 'Ỵ' };
const VNI_TELL = /[aeouôö][øåäï]/i;
export function fromVni(s) {
  let r = '';
  for (let i = 0; i < s.length; i++) { const p = VNI.get(s.slice(i, i + 2)); if (p) { r += p; i++; } else r += VNI1[s[i]] || s[i]; }
  return r;
}

/** Chuyển cả tập chữ nếu bản vẽ dùng font TCVN3 hoặc VNI. Nhận biết theo tên font hoặc theo dấu hiệu ký tự. */
export function fixLegacyVietnamese(texts) {
  const vni = texts.filter(t => VNI_TELL.test(t.s)).length;
  if (vni >= 3 && !texts.some(t => /[\u1ea0-\u1ef9]/.test(t.s))) { for (const t of texts) t.s = fromVni(t.s); return; }
  let tell = 0, uni = 0;
  for (const t of texts) { if (TELL.test(t.s)) tell++; if (/[\u1ea0-\u1ef9ơưđ]/i.test(t.s) && !/[µ¸¶·¹]/.test(t.s)) uni++; }
  const all = tell >= 3 && tell > uni;
  for (const t of texts) if (/[\u00a1-\u00ff]/.test(t.s) && (all || t.vn3)) t.s = fromTcvn3(t.s);
}

/** Bỏ dấu tiếng Việt, đưa về chữ hoa để so khớp. */
export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase();
