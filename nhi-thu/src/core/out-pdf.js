// Ghi sơ đồ trích ra PDF dạng nét vẽ: phóng to không vỡ, chữ tìm và chép được, phông tiếng Việt nhúng sẵn.
import { FONT, CAP } from './font-data.js';
import { glyphs, INKS } from './ink.js';

const K = 72 / 25.4, n = v => String(Math.round(v * 1000) / 1000), bin = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
const hex4 = v => v.toString(16).toUpperCase().padStart(4, '0');
const u16 = s => { let r = ''; for (let i = 0; i < s.length; i++) r += hex4(s.charCodeAt(i)); return r; };
const rgb = c => [1, 3, 5].map(i => n(parseInt((INKS[c] || INKS.line).slice(i, i + 2), 16) / 255)).join(' ');
async function deflate(u8) { // trình duyệt cũ không có bộ nén thì ghi nguyên, file vẫn đọc được
  if (typeof CompressionStream === 'undefined') return null;
  try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); } catch { return null; }
}

/**
 * sheet: { w, h, paths, texts } đơn vị mm. meta: { title }.
 * bitmap(s, bold): trả về { w, h, bits, up, wide } cho chữ không có trong phông nhúng (chữ Hán); không có thì thay bằng dấu hỏi.
 * Trả về Uint8Array nội dung file PDF.
 */
export async function toPdf(sheet, { title = '', bitmap } = {}) {
  const { w, h } = sheet, C = ['q', `${n(K)} 0 0 ${n(-K)} 0 ${n(h * K)} cm`, '1 J 1 j'], pics = new Map(), used = { thuong: new Set(), dam: new Set() };
  let st = '', fl = '', lw = '', ds = '';
  const set = (p) => { const c = rgb(p.c); if (p.fill && c !== fl) C.push((fl = c) + ' rg'); if (p.stroke) { if (c !== st) C.push((st = c) + ' RG'); if (n(p.lw) !== lw) C.push((lw = n(p.lw)) + ' w'); const d = p.dash ? '[1.6 1.1] 0 d' : '[] 0 d'; if (d !== ds) C.push((ds = d)); } };
  for (const p of sheet.paths) {
    set(p);
    if (p.circle) { const [x, y, r] = p.circle, k = r * 0.5522848; C.push(`${n(x + r)} ${n(y)} m`); for (const [a, b, c, d, e, f] of [[r, k, k, r, 0, r], [-k, r, -r, k, -r, 0], [-r, -k, -k, -r, 0, -r], [k, -r, r, -k, r, 0]]) C.push([x + a, y + b, x + c, y + d, x + e, y + f].map(n).join(' ') + ' c'); }
    else p.pts.forEach(([x, y], i) => C.push(`${n(x)} ${n(y)} ${i ? 'l' : 'm'}`));
    C.push(p.closed ? (p.fill ? 'h f' : 's') : 'S');
  }
  for (const t of sheet.texts) {
    const g = glyphs(t.b), f = t.b ? 'dam' : 'thuong', size = t.h * 1000 / CAP, c = rgb(t.c); if (c !== fl) C.push((fl = c) + ' rg');
    let x = t.x, run = '', from = x; const flush = () => { if (run) C.push(`BT /${f === 'dam' ? 'F2' : 'F1'} ${n(size)} Tf 1 0 0 -1 ${n(from)} ${n(t.y)} Tm <${run}> Tj ET`); run = ''; };
    for (const ch of t.s) {
      let z = g.get(ch); const pic = !z && bitmap ? bitmap(ch, t.b) : null;
      if (pic) { flush(); const k = ch + f; if (!pics.has(k)) pics.set(k, { name: 'I' + pics.size, ...pic }); C.push(`q ${n(size * pic.wide)} 0 0 ${n(-size)} ${n(x)} ${n(t.y + size * (1 - pic.up))} cm /${pics.get(k).name} Do Q`); x += size * pic.wide; from = x; continue; }
      if (!z) z = g.get('?'); if (!run) from = x; run += hex4(z[0]); used[f].add(ch); x += z[1] * size / 1000;
    }
    flush();
  }
  C.push('Q');

  const out = [], at = []; let len = 0; const put = u => { const b = typeof u === 'string' ? bin(u) : u; out.push(b); len += b.length; };
  const obj = (i, body) => { at[i] = len; put(`${i} 0 obj\n`); put(body); put('\nendobj\n'); };
  const stream = (i, dict, u8, done) => { at[i] = len; put(`${i} 0 obj\n<<${dict}${done ? '/Filter/FlateDecode' : ''}/Length ${u8.length}>>\nstream\n`); put(u8); put('\nendstream\nendobj\n'); };
  const pack = async (i, dict, u8) => { const z = await deflate(u8); stream(i, dict, z || u8, !!z); };
  put('%PDF-1.5\n%\u00e2\u00e3\u00cf\u00d3\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R/Lang(vi)/ViewerPreferences<</DisplayDocTitle true>>>>');
  obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>');
  const P = [...pics.values()], IM = 16;
  obj(3, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${n(w * K)} ${n(h * K)}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R/F2 10 0 R>>${P.length ? `/XObject<<${P.map((p, i) => `/${p.name} ${IM + i} 0 R`).join('')}>>` : ''}>>>>`);
  await pack(4, '', bin(C.join('\n')));
  let i = 5;
  for (const f of ['thuong', 'dam']) {
    const F = FONT[f], name = 'NTTRIC+BeVietnamPro-' + (f === 'dam' ? 'SemiBold' : 'Regular'), map = [...glyphs(f === 'dam')].filter(([c]) => used[f].has(c));
    obj(i, `<</Type/Font/Subtype/Type0/BaseFont/${name}/Encoding/Identity-H/DescendantFonts[${i + 1} 0 R]/ToUnicode ${i + 4} 0 R>>`);
    obj(i + 1, `<</Type/Font/Subtype/CIDFontType2/BaseFont/${name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${i + 2} 0 R/DW 600/W[0[${F.widths.join(' ')}]]/CIDToGIDMap/Identity>>`);
    obj(i + 2, `<</Type/FontDescriptor/FontName/${name}/Flags 4/FontBBox[${F.box.join(' ')}]/ItalicAngle 0/Ascent ${F.asc}/Descent ${F.desc}/CapHeight ${CAP}/StemV ${f === 'dam' ? 120 : 80}/FontFile2 ${i + 3} 0 R>>`);
    stream(i + 3, `/Length1 ${F.size}`, bin(atob(F.zip)), true);
    const T = map.map(([c, [g]]) => `<${hex4(g)}> <${u16(c)}>`), rows = []; for (let k = 0; k < T.length; k += 100) rows.push(`${Math.min(100, T.length - k)} beginbfchar\n${T.slice(k, k + 100).join('\n')}\nendbfchar`);
    await pack(i + 4, '', bin(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo <</Registry (Adobe) /Ordering (UCS) /Supplement 0>> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${rows.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`));
    i += 5;
  }
  obj(15, `<</Title<FEFF${u16(title)}>/Creator<FEFF${u16('Dò mạch nhị thứ')}>>>`);
  for (let k = 0; k < P.length; k++) await pack(IM + k, `/Type/XObject/Subtype/Image/ImageMask true/Decode[1 0]/BitsPerComponent 1/Width ${P[k].w}/Height ${P[k].h}`, P[k].bits);
  const size = IM + P.length, x0 = len;
  put(`xref\n0 ${size}\n0000000000 65535 f \n`); for (let k = 1; k < size; k++) put(String(at[k]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<</Size ${size}/Root 1 0 R/Info 15 0 R>>\nstartxref\n${x0}\n%%EOF\n`);
  const all = new Uint8Array(len); let o = 0; for (const b of out) { all.set(b, o); o += b.length; } return all;
}
