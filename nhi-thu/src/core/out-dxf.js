// Ghi sơ đồ trích ra DXF bản R12: AutoCAD và các phần mềm CAD khác đều mở được, mỗi loại nét một lớp để dễ sửa. Đơn vị mm.
const LAYERS = { KY_HIEU: 7, DAY_CAP: 1, DAY_VE: 5, SUY_LUAN: 30, CHU: 7, KHUNG_BANG: 8 };
const layerOf = p => (p.c === 'feed' ? 'DAY_CAP' : p.c === 'back' ? 'DAY_VE' : p.c === 'warn' || p.c === 'warnt' ? 'SUY_LUAN' : p.frame ? 'KHUNG_BANG' : 'KY_HIEU');
const say = s => { let r = ''; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); r += c > 126 || c < 32 ? '\\U+' + c.toString(16).toUpperCase().padStart(4, '0') : s[i] === '%' && s[i + 1] === '%' ? '%\\U+0025' : s[i]; } return r; };

export function toDxf(sheet) {
  const L = [], put = (...a) => { for (let i = 0; i < a.length; i += 2) L.push(String(a[i]).padStart(3), String(a[i + 1])); }, R = v => { const s = (Math.round(v * 1e4) / 1e4).toString(); return /[.e]/.test(s) ? s : s + '.0'; };
  const X = R, Y = y => R(sheet.h - y);
  put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$DWGCODEPAGE', 3, 'ANSI_1258', 9, '$INSBASE', 10, '0.0', 20, '0.0', 30, '0.0', 9, '$EXTMIN', 10, '0.0', 20, '0.0', 30, '0.0', 9, '$EXTMAX', 10, R(sheet.w), 20, R(sheet.h), 30, '0.0', 9, '$LIMMIN', 10, '0.0', 20, '0.0', 9, '$LIMMAX', 10, R(sheet.w), 20, R(sheet.h), 9, '$LTSCALE', 40, '1.0', 9, '$TEXTSTYLE', 7, 'NHI_THU', 0, 'ENDSEC');
  put(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'VPORT', 70, 1, 0, 'VPORT', 2, '*ACTIVE', 70, 0, 10, '0.0', 20, '0.0', 11, '1.0', 21, '1.0', 12, R(sheet.w / 2), 22, R(sheet.h / 2), 13, '0.0', 23, '0.0', 14, '10.0', 24, '10.0', 15, '10.0', 25, '10.0', 16, '0.0', 26, '0.0', 36, '1.0', 17, '0.0', 27, '0.0', 37, '0.0', 40, R(sheet.h * 1.05), 41, '1.8', 42, '50.0', 43, '0.0', 44, '0.0', 50, '0.0', 51, '0.0', 71, 0, 72, 100, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0, 0, 'ENDTAB');
  put(0, 'TABLE', 2, 'LTYPE', 70, 2, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, '0.0', 0, 'LTYPE', 2, 'DASHED', 70, 0, 3, 'Dashed', 72, 65, 73, 2, 40, '2.7', 49, '1.6', 49, '-1.1', 0, 'ENDTAB');
  put(0, 'TABLE', 2, 'LAYER', 70, Object.keys(LAYERS).length + 1, 0, 'LAYER', 2, '0', 70, 0, 62, 7, 6, 'CONTINUOUS'); for (const k in LAYERS) put(0, 'LAYER', 2, k, 70, 0, 62, LAYERS[k], 6, 'CONTINUOUS'); put(0, 'ENDTAB');
  put(0, 'TABLE', 2, 'STYLE', 70, 2); for (const [k, f] of [['NHI_THU', 'arial.ttf'], ['NHI_THU_DAM', 'arialbd.ttf']]) put(0, 'STYLE', 2, k, 70, 0, 40, '0.0', 41, '1.0', 50, '0.0', 71, 0, 42, '2.5', 3, f, 4, ''); put(0, 'ENDTAB', 0, 'ENDSEC');
  put(0, 'SECTION', 2, 'BLOCKS', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  for (const p of sheet.paths) {
    const l = [8, layerOf(p), ...(p.dash ? [6, 'DASHED'] : [])];
    if (p.circle && !p.fill) { put(0, 'CIRCLE', ...l, 10, X(p.circle[0]), 20, Y(p.circle[1]), 30, '0.0', 40, R(p.circle[2])); continue; }
    if (p.circle) { const [x, y, r] = p.circle; put(0, 'POLYLINE', ...l, 66, 1, 10, '0.0', 20, '0.0', 30, '0.0', 70, 1, 40, R(r), 41, R(r)); for (const d of [-1, 1]) put(0, 'VERTEX', 8, layerOf(p), 10, X(x + d * r / 2), 20, Y(y), 30, '0.0', 40, R(r), 41, R(r), 42, '1.0'); put(0, 'SEQEND', 8, layerOf(p)); continue; } // chấm đặc: vòng nét dày
    if (p.pts.length === 2) { const [a, b] = p.pts; put(0, 'LINE', ...l, 10, X(a[0]), 20, Y(a[1]), 30, '0.0', 11, X(b[0]), 21, Y(b[1]), 31, '0.0'); continue; }
    put(0, 'POLYLINE', ...l, 66, 1, 10, '0.0', 20, '0.0', 30, '0.0', 70, p.closed ? 1 : 0); for (const [x, y] of p.pts) put(0, 'VERTEX', 8, layerOf(p), 10, X(x), 20, Y(y), 30, '0.0'); put(0, 'SEQEND', 8, layerOf(p));
  }
  for (const t of sheet.texts) {
    const c = t.c === 'feed' ? 'DAY_CAP' : t.c === 'back' ? 'DAY_VE' : t.c === 'warnt' ? 'SUY_LUAN' : 'CHU', j = t.a === 'r' ? 2 : t.a === 'm' ? 1 : 0;
    put(0, 'TEXT', 8, c, 10, X(t.x), 20, Y(t.y), 30, '0.0', 40, R(t.h), 1, say(t.s), 7, t.b ? 'NHI_THU_DAM' : 'NHI_THU'); if (j) put(72, j, 11, X(t.ax), 21, Y(t.y), 31, '0.0'); // canh giữa, canh phải theo điểm neo nên đổi phông vẫn đúng chỗ
  }
  put(0, 'ENDSEC', 0, 'EOF'); return L.join('\r\n') + '\r\n';
}
