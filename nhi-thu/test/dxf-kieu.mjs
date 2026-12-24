// Dựng DXF theo các cách ghi khác nhau hay gặp để kiểm tra bộ đọc: R12 dùng POLYLINE, nhiều layout, khối chèn có tỷ lệ.
const R = v => Math.round(v * 1e4) / 1e4;

/** Các thực thể của một tờ. kind 'r12': POLYLINE/VERTEX và chấm nối bị tách thành nhiều tam giác SOLID; 'line': từng đoạn LINE rời. */
function entities(r, kind, extra = []) {
  const o = [], put = (...a) => o.push(...a.map(String)), Y = y => R(r.h - y), ent = (t, ...a) => put(0, t, 8, 0, ...extra, ...a);
  for (const p of r.paths) {
    const q = p.pts, loop = p.closed ? [...q, q[0]] : q;
    if (p.fill) { const n = q.length, cx = q.reduce((s, z) => s + z[0], 0) / n, cy = q.reduce((s, z) => s + z[1], 0) / n; for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; ent('SOLID', 10, R(cx), 20, Y(cy), 11, R(a[0]), 21, Y(a[1]), 12, R(b[0]), 22, Y(b[1]), 13, R(b[0]), 23, Y(b[1])); } continue; }
    const lt = p.dash ? [6, 'DASHED'] : [];
    if (kind === 'r12') { ent('POLYLINE', ...lt, 66, 1, 70, p.closed ? 1 : 0); for (const [x, y] of q) ent('VERTEX', 10, R(x), 20, Y(y)); ent('SEQEND'); } else for (let i = 1; i < loop.length; i++) ent('LINE', ...lt, 10, R(loop[i - 1][0]), 20, Y(loop[i - 1][1]), 11, R(loop[i][0]), 21, Y(loop[i][1]));
  }
  for (const t of r.texts) ent('TEXT', 10, R(t.x), 20, Y(t.y), 40, R(t.h), 50, R(-t.ang * 180 / Math.PI), 1, [...t.s].map(c => (c.charCodeAt(0) > 126 ? '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') : c)).join(''));
  return o;
}
const file = (ver, ...S) => ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', ver, '0', 'ENDSEC', ...S.flatMap(([n, l]) => ['0', 'SECTION', '2', n, ...l, '0', 'ENDSEC']), '0', 'EOF'].join('\r\n');

/** R12, các tờ nằm trong khối và chèn cạnh nhau với tỷ lệ 2. */
export const dxfR12 = sheets => file('AC1009', ['BLOCKS', sheets.flatMap((r, i) => ['0', 'BLOCK', '8', '0', '2', 'TO' + i, '70', '0', '10', '5', '20', '5', ...entities(r, 'r12'), '0', 'ENDBLK'])], ['ENTITIES', sheets.flatMap((r, i) => ['0', 'INSERT', '8', '0', '2', 'TO' + i, '10', String(1000 + i * 1000), '20', '300', '41', '2', '42', '2'])]);

/** Mỗi tờ một layout; layout đầu đang mở nên nằm trong ENTITIES, thứ tự khối cố ý đảo ngược thứ tự thẻ. */
export const dxfLayouts = sheets => file('AC1027',
  ['TABLES', ['0', 'TABLE', '2', 'BLOCK_RECORD', ...sheets.flatMap((_, i) => ['0', 'BLOCK_RECORD', '5', 'A' + i, '2', i ? '*Paper_Space' + (i - 1) : '*Paper_Space']), '0', 'ENDTAB']],
  ['BLOCKS', sheets.map((r, i) => ['0', 'BLOCK', '8', '0', '2', i ? '*Paper_Space' + (i - 1) : '*Paper_Space', '10', '0', '20', '0', ...(i ? entities(r, 'line') : []), '0', 'ENDBLK']).reverse().flat()],
  ['ENTITIES', entities(sheets[0], 'line', [67, 1])],
  ['OBJECTS', sheets.flatMap((_, i) => ['0', 'LAYOUT', '100', 'AcDbPlotSettings', '1', 'A3', '100', 'AcDbLayout', '1', 'Tờ ' + (i + 1), '71', String(i + 1), '330', 'A' + i])]);
