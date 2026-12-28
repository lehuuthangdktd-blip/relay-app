// Thử ứng dụng đã dựng (index.html) trên Chromium thật: máy tính và điện thoại.
// Chạy: node test/trinh-duyet.mjs [tên bài thử, ví dụ 'sơ đồ trích|điện thoại']   (cần Playwright)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { warp } from '../src/core/flat.js';
import { dxfOf } from './chung.mjs';
import { sheetsOf } from './kieu-trang.mjs';
import { baysOf, asStrokes, strokePdf } from './nhom-trang.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = join(import.meta.dirname, '..'), MAU = join(ROOT, 'mau'), html = readFileSync(join(ROOT, 'index.html'));
const srv = createServer((q, r) => { if (q.url === '/') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); } else { r.writeHead(404); r.end(); } });
await new Promise(k => srv.listen(0, '127.0.0.1', k));
const URL0 = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), only = process.argv[2];
let ok = 0; const bad = [];

async function open(opt = {}, url = URL0) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, ...opt }), p = await c.newPage(), errs = [], net = [];
  p.setDefaultTimeout(8000);
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 300)); }); p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  p.on('request', r => { if (!/^(?:blob|data|file):/.test(r.url()) && r.url() !== url && !r.url().endsWith('/favicon.ico')) net.push(r.url()); });
  await p.goto(url); await p.waitForFunction(() => globalThis.nhiThu?.S.res && !nhiThu.S.busy);
  return Object.assign(p, { errs, net, ctx: c });
}
const load = async (p, ...files) => { await p.evaluate(() => { nhiThu.S.doc.cu = true; }); await p.setInputFiles('#file', files.map(f => (f.startsWith('/') ? f : join(MAU, f)))); const n = files[0].split('/').pop().replace(/\.\w+$/, ''); await p.waitForFunction(s => nhiThu.S.doc?.name.includes(s) && !nhiThu.S.doc.cu && !nhiThu.S.busy, n, { timeout: 60000 }); };
const find = async (p, q) => { await p.fill('#q', q); await p.keyboard.press('Enter'); await p.waitForTimeout(150); };
const feeds = p => p.evaluate(() => (nhiThu.S.res?.feed || []).map(f => f.steps.filter(s => s.kind !== 'seg').map(s => (s.kind === 'jump' ? 'tr' + (s.p + 1) : s.s || s.what)).join(' > ')));
/** Tọa độ màn hình của một điểm trên bản vẽ. */
const at = async (p, x, y) => { const b = await p.locator('#over').boundingBox(), t = await p.evaluate(() => ({ ...nhiThu.V.t })); return [b.x + x * t.s + t.x, b.y + y * t.s + t.y]; };
const still = p => p.waitForTimeout(450);
/** Màu của lớp đánh dấu tại một điểm trên bản vẽ. */
const ink = (p, x, y) => p.evaluate(([x, y]) => { const o = document.getElementById('over'), t = nhiThu.V.t, k = o.width / o.clientWidth, c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.drawImage(o, -Math.round((x * t.s + t.x) * k), -Math.round((y * t.s + t.y) * k)); return [...c.getImageData(0, 0, 1, 1).data]; }, [x, y]);

/** Mở bộ 3 tờ vẽ theo một kiểu ghi chuyển trang; one: mỗi tờ một file. */
async function openStyle(p, style, { one, name = 'kieu.dxf' } = {}) {
  const l = sheetsOf(style), files = one ? l.map((r, i) => [one(i), dxfOf([r])]) : [[name, dxfOf(l)]];
  await p.evaluate(f => { nhiThu.S.doc.cu = true; nhiThu.openList(f.map(([name, s]) => ({ name, bytes: Uint8Array.from(s, c => c.charCodeAt(0)) }))); }, files);
  await p.waitForFunction(() => nhiThu.S.doc && !nhiThu.S.doc.cu && !nhiThu.S.busy, null, { timeout: 30000 }); await p.waitForTimeout(150);
}
/** Chạm vào chữ s trên trang p (tính từ 0), k là chữ thứ mấy tính từ trên xuống. */
async function tapText(p, page, s, k = 0) {
  const q = await p.evaluate(([page, s, k]) => { const S = nhiThu.S, t = S.M.pages[page].texts.filter(t => t.s === s).sort((a, b) => a.cy - b.cy)[k]; return S.page === page && t ? [t.cx, t.cy] : null; }, [page, s, k]); assert.ok(q, `không thấy chữ ${s} ở trang ${page + 1}`);
  await p.click('#zf'); await still(p); const [x, y] = await at(p, ...q); if (p.phone) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); await still(p);
}
const goPage = async (p, i) => { while ((await p.evaluate(() => nhiThu.S.page)) < i) await p.click('#px'); while ((await p.evaluate(() => nhiThu.S.page)) > i) await p.click('#pp'); };
const linked = p => p.evaluate(() => [nhiThu.S.M.refs.filter(r => r.to).length, nhiThu.S.M.refs.length]), page = p => p.evaluate(() => nhiThu.S.page), says = (p, id) => p.locator(id).innerText();

const T = {
  async 'chuyển trang: chạm chữ để sang đầu dây bên kia, đi theo đường mạch, quay lại đúng chỗ'() {
    const p = await open(); assert.deepEqual(await linked(p), [10, 10]);
    // đang xem đường mạch: chạm chữ trên đường thì đi tiếp theo đường đó
    await p.getByRole('button', { name: /^Nhánh 3/ }).click(); await still(p); await tapText(p, 0, '101/2.1'); assert.equal(await page(p), 1); assert.equal(await p.locator('.run li.on b').innerText(), 'Sang trang 2'); assert.equal((await feeds(p)).length, 3);
    const back = p.getByRole('button', { name: 'Về trang 1' }); await back.click(); await still(p); assert.equal(await page(p), 0); assert.equal(await p.locator('#ret').isVisible(), false);
    // nhãn "Sang trang 2" vẽ cạnh đầu dây cũng bấm được
    const z = await p.evaluate(() => nhiThu.S.pills.map(z => z.box)[0]), o = await p.locator('#over').boundingBox(); await p.mouse.click(o.x + (z[0] + z[2]) / 2, o.y + (z[1] + z[3]) / 2); await still(p); assert.equal(await page(p), 1);
    // không ở trên đường mạch: mở bảng hai đầu dây
    await goPage(p, 0); await tapText(p, 0, '102/2.1'); assert.equal(await page(p), 1); assert.match(await says(p, '#body'), /Trang 1, ô F8\s+ghi 102\/2\.1\s+Trang 2, ô F1\s+ghi 102\/1\.8\s+Hai tờ chỉ qua lại nhau/);
    const v = await p.evaluate(() => { const r = nhiThu.S.M.refs.find(r => r.text === '102/1.8'), t = nhiThu.V.t; return [r.x * t.s + t.x, r.y * t.s + t.y, nhiThu.V.W, nhiThu.V.H]; }); assert.ok(v[0] > 0 && v[0] < v[2] && v[1] > 0 && v[1] < v[3], 'đầu dây bên kia phải nằm trong khung nhìn');
    await p.click('#prev'); await still(p); assert.equal(await page(p), 0); await p.click('#next'); await still(p); assert.equal(await page(p), 1);
    await p.getByRole('button', { name: 'Dò mạch đến đây' }).click(); await still(p); assert.match((await feeds(p)).join() + (await p.evaluate(() => nhiThu.S.res.back.map(b => b.source.s).join())), /-110VDC/); await p.getByRole('button', { name: 'Quay lại' }).click(); assert.equal(await p.locator('#body h2').innerText(), '102/2.1');
    return p;
  },
  async 'chuyển trang: danh sách, tờ thiếu, bỏ chỗ nối sai, nối tay, hoàn tác'() {
    // tờ 2 không ghi ngược lại cho dây 133, dây 101 của tờ 2 chỉ sang tờ 7 không có trong file
    const p = await open(); await openStyle(p, { ref: r => (r.name === '133' && r.page === 1 ? '' : r.name === '101' && r.page === 3 ? 'SH.7' : `SH.${r.page}`) }); assert.deepEqual(await linked(p), [6, 9]);
    assert.match(await says(p, '#toast'), /Đã nối 6 trên 9 chỗ chuyển trang/); await find(p, 'H1'); await p.click('#more'); await p.getByRole('button', { name: 'Chỗ chuyển trang', exact: true }).click(); await still(p);
    assert.match(await says(p, '#body'), /Chưa nối được \(3\)[\s\S]*SH\.2\ntrang 1, ô C7, chưa tìm được đầu dây nối tiếp ở trang 2[\s\S]*SH\.7\ntrang 2, ô A8, tờ 7 không có trong file này/);
    await p.locator('#body').getByRole('button', { name: /^SH\.2\s*trang 1, ô C7/ }).click(); await still(p); assert.equal(await page(p), 0); assert.match(await says(p, '.note.warn'), /Nối tay/);
    // nối tay: mở sẵn trang 2, chạm vào đầu dây có mũi tên đi về
    await p.getByRole('button', { name: 'Nối tay' }).click(); await still(p); assert.equal(await page(p), 1); assert.match(await says(p, '#tools'), /đầu dây nối tiếp của chỗ ghi "SH\.2"/);
    const q = await p.evaluate(() => { const an = nhiThu.S.M.pages[1], l = an.loose.find(l => l.x / an.w > 0.1 && l.y / an.h > 0.4 && l.y / an.h < 0.7); return [l.x, l.y]; }); await p.click('#zf'); await still(p); await p.mouse.click(...(await at(p, ...q))); await still(p);
    assert.deepEqual(await linked(p), [7, 9]); assert.equal(await p.locator('#tools').isVisible(), false); assert.match(await says(p, '#body'), /nối bằng tay/); await find(p, 'YT1'); assert.equal((await feeds(p)).length, 3);
    // chỗ nối tự nhận bị sai: bỏ, rồi lấy lại
    await goPage(p, 0); await tapText(p, 0, 'SH.2', 2); await p.getByRole('button', { name: /^Nối sai/ }).click(); await still(p); assert.deepEqual(await linked(p), [5, 9]); assert.match(await says(p, '#body'), /bỏ bằng tay/i); assert.equal(await p.evaluate(() => nhiThu.S.edits.unlinks.length), 1);
    await p.click('#more'); await p.getByRole('button', { name: 'Sửa nhận dạng' }).click(); await p.locator('#tools').getByRole('button', { name: 'Hoàn tác' }).click(); assert.deepEqual(await linked(p), [7, 9]);
    return p;
  },
  async 'chuyển trang: kiểu ghi riêng chỉ cần chỉ một chữ; khai báo số tờ; xuất, nhập'() {
    // trích 3 tờ 11, 12, 13 của một tập lớn, khung tên không ghi số tờ, cả bộ chỉ có một cặp chữ chỉ qua lại nên không đủ dữ kiện để tự hiểu
    const p = await open(), style = { ref: r => (r.name === '101' && (r.page === 2 && r.col === 1 || r.page === 1) ? 'W' + (r.page + 10) : ''), title: () => {} }, press = async s => { await p.getByRole('button', { name: s, exact: true }).click(); await p.waitForTimeout(150); };
    await openStyle(p, style); assert.deepEqual(await linked(p), [0, 0]);
    await p.click('#more'); await press('Chỗ chuyển trang'); assert.match(await says(p, '#body'), /Chưa thấy chữ nào chỉ sang tờ khác/); await press('Số tờ của trang'); await p.fill('#sh', '11'); await press('Áp dụng'); assert.deepEqual(await p.evaluate(() => nhiThu.S.M.sheet), [11, 12, 13]);
    assert.match(await says(p, '#pn'), /Trang 1\/3\s*tờ 11/);
    await press('Chỉ thêm một chỗ'); await tapText(p, 0, 'W12'); assert.equal(await p.inputValue('#rn'), '12'); await press('Lưu'); assert.deepEqual(await linked(p), [2, 2]); assert.match(await says(p, '#toast'), /Đã nối thêm 2 chỗ/);
    await p.locator('#tools').getByRole('button', { name: 'Xong' }).click(); await find(p, 'X2:1'); assert.match((await feeds(p))[0], /^\+110VDC > X1:1 > 1QF > tr2 > X2:1$/);
    // xuất, xóa bản vẽ đã lưu, mở lại từ đầu rồi nhập
    await p.click('#more'); const [d] = await Promise.all([p.waitForEvent('download'), press('Xuất phần sửa tay')]), f = join(mkdtempSync(join(tmpdir(), 'nt-')), 'sua.json'); await d.saveAs(f);
    await p.click('#more'); await press('Xóa mọi bản vẽ đã lưu'); await p.locator('dialog').getByRole('button', { name: 'Xóa', exact: true }).click(); await p.waitForTimeout(200); await openStyle(p, style, { name: 'khac.dxf' }); assert.deepEqual(await linked(p), [0, 0]); await p.setInputFiles('#fixfile', f); await p.waitForTimeout(300); if (await p.locator('dialog[open]').count()) await press('Áp dụng'); assert.deepEqual(await linked(p), [2, 2]);
    assert.deepEqual(await p.evaluate(() => nhiThu.S.M.sheet), [11, 12, 13]); // chữ bị hiểu nhầm: báo không phải chỗ chuyển trang
    await p.click('#more'); await press('Chỗ chuyển trang'); await press('Chỉ thêm một chỗ'); await tapText(p, 0, 'W12'); await press('Không chỉ sang tờ nào'); assert.equal((await linked(p))[0], 0); await p.locator('#tools').getByRole('button', { name: 'Hoàn tác' }).click(); assert.deepEqual(await linked(p), [2, 2]);
    return p;
  },
  async 'chuyển trang: mỗi tờ một file, tên file là mã bản vẽ; điện thoại'() {
    const p = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); p.phone = true;
    await openStyle(p, { ref: r => `XEM NT-0${r.page}`, title: () => {} }, { one: i => `NT-0${i + 1}.dxf` }); assert.deepEqual(await linked(p), [10, 10]); await find(p, 'YT1'); assert.equal((await feeds(p)).length, 3);
    await goPage(p, 0); await tapText(p, 0, 'XEM NT-02', 2); assert.equal(await page(p), 1); assert.match(await says(p, '#now'), /^Trang 2, ô F1/); assert.equal(await p.locator('#panel').evaluate(e => e.classList.contains('open')), false);
    await p.tap('#prev'); await still(p); assert.equal(await page(p), 0); await p.tap('#next'); await still(p); assert.equal(await page(p), 1); await p.tap('#now'); assert.match(await says(p, '#body'), /Chưa chắc chắn[\s\S]*thứ tự/); await p.tap('#now');
    const b = await p.locator('#ret').boundingBox(); assert.ok(b && b.height >= 44 && b.x + b.width < 360); await p.tap('#ret'); await still(p); assert.equal(await page(p), 0); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
    return p;
  },
  async 'bấm địa chỉ TÊN=NHÓM/TỜ.CỘT trên PDF chữ vẽ bằng nét: tới đúng đầu dây, quay lại được, thiếu tờ thì báo'() {
    const { sheets, ends } = baysOf(), pdf = strokePdf(sheets.map(asStrokes)); let first;
    for (const phone of [false, true]) {
      const p = await open(phone ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}); p.phone = phone; first ||= p;
      await p.evaluate(s => { nhiThu.S.doc.cu = true; nhiThu.openList([{ name: 'nhieu-ngan.pdf', bytes: Uint8Array.from(s, c => c.charCodeAt(0)) }]); }, pdf); await p.waitForFunction(() => nhiThu.S.doc && !nhiThu.S.doc.cu && !nhiThu.S.busy, null, { timeout: 30000 }); await still(p);
      assert.deepEqual(await linked(p), [12, 13]); assert.match(await says(p, '#pn'), /Trang 1\/5\s*=E01\/25/);
      /** Đầu dây e có nằm trong khung nhìn của trang đang mở không. */
      const seen = async e => { const v = await p.evaluate(([x, y, w]) => { const g = nhiThu.S.doc.pages[nhiThu.S.page], k = g.w / w, t = nhiThu.V.t; return [nhiThu.S.page, x * k * t.s + t.x, y * k * t.s + t.y, nhiThu.V.W, nhiThu.V.H]; }, [e.x, e.y, 420]); return v[0] === e.p && v[1] > 0 && v[1] < v[3] && v[2] > 0 && v[2] < v[4]; };
      for (const i of [4, 6, 8]) { // sang ngăn khác có tờ cùng số 25, và sang tờ của nhóm thứ ba
        const e = ends[i], t = ends[e.to]; await goPage(p, e.p); await tapText(p, e.p, e.text); assert.ok(await seen(t), `${e.text}: phải thấy đầu dây ở trang ${t.p + 1}`);
        const back = p.locator('#ret'); assert.match(await back.innerText(), new RegExp(`Về trang ${e.p + 1}`)); if (phone) await back.tap(); else await back.click(); await still(p); assert.equal(await page(p), e.p);
      }
      await goPage(p, 4); await tapText(p, 4, 'Q1.TRIP_8=E02/25.6'); assert.ok(await seen(ends[5]), 'địa chỉ trong bảng tra cũng phải dẫn tới đầu dây');
      await goPage(p, 4); await tapText(p, 4, 'Q3.KT6_A1=E02/31.4'); assert.equal(await page(p), 4); assert.match((await says(p, '#toast')) + (await says(p, phone ? '#now' : '#body')), /=E02\/31[^\n]* không có trong file này/);
      await find(p, '=E01/25.6'); await still(p); assert.ok(await seen(ends[7]));
      if (phone) assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390); else { await p.waitForTimeout(400); await p.reload(); await p.waitForFunction(() => globalThis.nhiThu?.S.doc?.name.includes('nhieu-ngan') && !nhiThu.S.busy); assert.deepEqual(await linked(p), [12, 13]); }
      if (phone) { assert.deepEqual(p.errs, []); assert.deepEqual(p.net, []); await p.ctx.close(); }
    }
    return first;
  },
  async 'bản vẽ mẫu mở sẵn, đi từng đoạn và sang trang'() {
    const p = await open(); assert.equal((await feeds(p)).length, 3); assert.equal(await p.locator('.run li').count(), 17);
    await p.getByRole('button', { name: /^Nhánh 3/ }).click(); const n = await p.evaluate(() => nhiThu.S.res.feed[2].steps.filter(s => s.kind === 'seg').length), pages = new Set();
    for (let i = 0; i < n; i++) { await p.click('#next'); pages.add(await p.evaluate(() => nhiThu.S.page)); assert.match(await p.locator('#now').innerText(), new RegExp(`Đoạn ${i + 1}/${n}`)); }
    assert.deepEqual([...pages].sort(), [0, 1]); assert.equal(await p.locator('#next').isDisabled(), true);
    await p.getByRole('button', { name: 'Về cực âm' }).click(); assert.match(await p.locator('.run').innerText(), /-110VDC/);
    return p;
  },
  async 'mở PDF, DXF và nhiều file một lúc'() {
    const p = await open();
    for (const f of ['ban-ve-mau.pdf', 'ban-ve-mau.dxf']) { await load(p, f); await find(p, 'YT1'); assert.equal((await feeds(p)).length, 3, f); await find(p, 'YC'); assert.equal((await feeds(p)).length, 2, f); }
    await load(p, 'ban-ve-mau.pdf', 'ban-ve-mau.dxf'); assert.equal(await p.evaluate(() => nhiThu.S.doc.pages.length), 6);
    return p;
  },
  async 'nhiều tủ dùng trùng số dây: chia cụm trang, khai báo lại, tự nhận ra'() {
    const p = await open(); await load(p, 'ban-ve-mau.pdf', 'ban-ve-mau.dxf'); await find(p, 'YT1');
    const pages = () => p.evaluate(() => [...new Set(nhiThu.S.res.feed.flatMap(f => f.steps.map(s => s.p)))].sort()), n = async () => (await feeds(p)).length, press = async s => { await p.getByRole('button', { name: s }).click(); await p.waitForTimeout(120); };
    assert.equal(await n(), 3); assert.deepEqual(await pages(), [0, 1]); assert.match(await p.locator('#body').innerText(), /2 cụm trang.*cụm trang 1-3/s);
    await p.getByRole('button', { name: /trang 4/ }).first().click(); assert.equal(await n(), 3); assert.deepEqual(await pages(), [3, 4]);
    await press('Xem hoặc đổi cụm trang'); assert.equal(await p.locator('#gr').inputValue(), '1-3\n4-6');
    await p.fill('#gr', 'abc'); await press('Áp dụng'); assert.match(await p.locator('#toast').innerText(), /chưa đúng/); assert.equal(await p.evaluate(() => nhiThu.S.M.groups.length), 2);
    await press('Xem hoặc đổi cụm trang'); await p.fill('#gr', ''); await press('Áp dụng'); assert.equal(await p.evaluate(() => nhiThu.S.M.groups.length), 0); assert.ok((await pages()).length > 2);
    await p.click('#more'); await press('Cụm trang theo tủ'); await p.fill('#gr', '1 - 3\n4, 5, 6'); await press('Áp dụng'); assert.deepEqual(await p.evaluate(() => nhiThu.S.edits.groups), [[0, 1, 2], [3, 4, 5]]); assert.equal(await n(), 3);
    await press('Xem hoặc đổi cụm trang'); await press('Tự nhận ra'); assert.equal(await p.evaluate(() => nhiThu.S.edits.groups), undefined); assert.equal(await p.evaluate(() => nhiThu.S.M.groups.length), 2);
    return p;
  },
  async 'ảnh scan nghiêng và nhiễu'() {
    const p = await open(); await load(p, 'ban-ve-mau-scan-to-1.jpg');
    await find(p, 'YT1'); assert.equal((await feeds(p)).length, 2); await find(p, 'YC'); assert.deepEqual((await feeds(p)).map(s => s.split(' > ').length), [11, 11]);
    assert.match(await p.locator('#body').innerText(), /đọc từ ảnh/);
    return p;
  },
  async 'cả bộ 3 tờ dạng ảnh: đủ nhánh, kể cả nhánh đi qua tờ khác'() {
    const p = await open(); await p.evaluate(async () => {
      const D = nhiThu.S.doc, out = [];
      for (const [i, g] of D.pages.entries()) { const an = nhiThu.S.M.pages[i], s = 3300 / an.w, c = document.createElement('canvas'); c.width = Math.round(an.w * s); c.height = Math.round(an.h * s); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await g.paint(x, { s, x: 0, y: 0 }, new AbortController().signal); out.push({ name: `anh-${i + 1}.png`, bytes: new Uint8Array(await (await new Promise(k => c.toBlob(k))).arrayBuffer()) }); }
      nhiThu.S.doc.cu = true; nhiThu.openList(out);
    });
    await p.waitForFunction(() => nhiThu.S.doc && !nhiThu.S.doc.cu && !nhiThu.S.busy, null, { timeout: 60000 });
    await find(p, 'YT1'); const f = await feeds(p); assert.equal(f.length, 3); assert.ok(f.some(s => /tr2 > X2:1 > B[O0]1 > X2:2 > tr1/.test(s)), f.join('\n')); await find(p, 'YC'); assert.equal((await feeds(p)).length, 2);
    return p;
  },
  async 'ảnh chụp điện thoại: méo và nằm ngang hông, tự nắn, tự xoay, mở lại vẫn nhớ'() {
    const p = await open(); await p.evaluate(`globalThis.warpT = ${warp}`);
    await p.evaluate(async () => {
      const g = nhiThu.S.doc.pages[0], w = 3300, h = Math.round(w * g.h / g.w), new2d = (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { alpha: false, willReadFrequently: true }); };
      const a = new2d(w, h); a.fillStyle = '#fff'; a.fillRect(0, 0, w, h); await g.paint(a, { s: w / g.w, x: 0, y: 0 }, new AbortController().signal); a.setTransform(1, 0, 0, 1, 0, 0);
      const x = w / 2, y = h / 2, P = 3e-5, Q = -2e-5, c = 1.13, s = 0.03, k = 1 - P * x - Q * y, d = warpT(a.getImageData(0, 0, w, h).data, w, h, [x * P + c, x * Q - s, x * k - c * x + s * y, y * P + s, y * Q + c, y * k - s * x - c * y, P, Q, k], 4);
      a.putImageData(new ImageData(d, w, h), 0, 0); const f = a.createLinearGradient(0, 0, w, h); f.addColorStop(0, '#fff'); f.addColorStop(1, '#b9b4aa'); a.globalCompositeOperation = 'multiply'; a.fillStyle = f; a.fillRect(0, 0, w, h);
      const b = new2d(h, w); b.translate(h, 0); b.rotate(Math.PI / 2); b.drawImage(a.canvas, 0, 0); // chụp dọc máy, bản vẽ nằm ngang hông
      const bytes = new Uint8Array(await (await new Promise(r => b.canvas.toBlob(r, 'image/jpeg', 0.85))).arrayBuffer()); nhiThu.S.doc.cu = true; nhiThu.openList([{ name: 'anh-chup.jpg', bytes }]);
    });
    const state = () => p.evaluate(() => { const g = nhiThu.S.doc.pages[0]; return [g.turn, !!g.flat, g.w > g.h, g.w0 > g.h0]; }), check = async () => { await find(p, 'YT1'); assert.equal((await feeds(p)).length, 2); await find(p, 'YC'); assert.deepEqual((await feeds(p)).map(s => s.split(' > ').length), [11, 11]); };
    await p.waitForFunction(() => nhiThu.S.doc && !nhiThu.S.doc.cu && !nhiThu.S.busy, null, { timeout: 60000 }); assert.deepEqual(await state(), [3, true, true, false]); await check();
    await p.waitForTimeout(400); await p.reload(); await p.waitForFunction(() => globalThis.nhiThu?.S.doc?.name === 'anh-chup.jpg' && !nhiThu.S.busy, null, { timeout: 60000 }); assert.deepEqual(await state(), [3, true, true, false]); await check();
    return p;
  },
  async 'ảnh tờ hàng kẹp nhãn viết dọc: đúng chiều thì giữ nguyên, lộn ngược thì xoay lại'() {
    const p = await open(); for (const flip of [0, 1]) {
      await p.evaluate(async flip => {
        const c = document.createElement('canvas'); c.width = 3300; c.height = 2334; const x = c.getContext('2d', { alpha: false }); x.fillStyle = '#fff'; x.fillRect(0, 0, 3300, 2334); if (flip) { x.translate(3300, 2334); x.rotate(Math.PI); } x.fillStyle = x.strokeStyle = '#111'; x.lineWidth = 4;
        const T = (s, X, Y, up, h = 34) => { x.save(); x.translate(X, Y); if (up) x.rotate(-Math.PI / 2); x.font = h + 'px sans-serif'; x.fillText(s, 0, 0); x.restore(); }, box = (a, b, w, h) => x.strokeRect(a, b, w, h);
        box(60, 60, 3180, 2214); box(60, 2100, 3180, 174); T('SƠ ĐỒ ĐẤU NỐI HÀNG KẸP X1', 160, 2200, 0, 44); T('Tờ 3 trên 3', 2800, 2200, 0, 44);
        for (let i = 1; i <= 21; i++) { const X = 260 + i * 120; box(X, 800, 120, 420); T('X1:' + i, X + 74, 1180, 1); T('K' + i + ':14', X + 74, 960, 1); T(String(100 + i), X + 74, 740, 1); T('Cáp W' + (20 + i), X + 74, 1640, 1); x.beginPath(); x.moveTo(X + 90, 1220); x.lineTo(X + 90, 1800); x.stroke(); }
        const bytes = new Uint8Array(await (await new Promise(r => c.toBlob(r))).arrayBuffer()); nhiThu.S.doc.cu = true; nhiThu.openList([{ name: `hang-kep-${flip}.png`, bytes }]);
      }, flip);
      await p.waitForFunction(() => nhiThu.S.doc && !nhiThu.S.doc.cu && !nhiThu.S.busy, null, { timeout: 60000 }); assert.equal(await p.evaluate(() => nhiThu.S.doc.pages[0].turn), flip * 2);
    }
    // chưa lần ra nguồn vẫn phải khoanh đúng ô X1:7, tô đúng dây của nó và không kéo theo dây của cực khác
    for (const [q, title, what] of [['X1:7', 'X1:7', /^cực đấu dây, trang 1/], ['K7:14', 'K7:14', /^chữ cạnh cực đấu dây X1:7/]]) {
      await find(p, q); await still(p); assert.equal(await p.locator('#body h2').first().innerText(), title); assert.match(await p.locator('#body .goal p').innerText(), what); assert.equal(await p.locator('.run').count(), 0); assert.doesNotMatch(await p.locator('#body').innerText(), /W2[1-689]/);
      const m = await p.evaluate(() => { const M = nhiThu.S.M, e = M.els[nhiThu.S.hit.el], n = M.nodes[e.pins[0].n]; return { box: e.box, n: [n.x, n.y], k: M.pages[0].w / 3300 }; }), [r, g, b, a] = await ink(p, m.n[0], m.n[1] + 100 * m.k);
      assert.ok(a > 100 && r > 200 && g > 120 && b < 80, `dây của X1:7 phải được tô vàng: ${[r, g, b, a]}`); assert.equal((await ink(p, m.n[0] + 120 * m.k, m.n[1] + 100 * m.k))[3], 0);
    }
    await find(p, '107'); await still(p); const c = await p.evaluate(() => nhiThu.S.hit.mark); assert.ok(c && (await Promise.all([0, 1, 2, 3, 4, 5, 6].map(i => ink(p, (c[0] + c[2]) / 2, c[1] - i / 2)))).some(v => v[3] > 200), 'chữ 107 phải được khoanh'); return p;
  },
  async 'xoay trang bằng tay, chỗ đã sửa tay được giữ, xuất và nhập kèm chiều xoay'() {
    const p = await open(); await load(p, 'ban-ve-mau.pdf'); const e = await p.evaluate(() => { const e = nhiThu.S.M.els.find(e => e.tag === 'YC'); nhiThu.S.edits.tags.push({ p: e.p, x: (e.box[0] + e.box[2]) / 2, y: (e.box[1] + e.box[3]) / 2, s: 'YC9' }); return nhiThu.S.doc.pages.map(g => [g.w, g.h]); });
    const press = async s => { await p.getByRole('button', { name: s, exact: true }).click(); }, turn = async (s, w) => { await p.click('#more'); await press('Xoay trang này'); await press(s); await p.waitForFunction(w => !nhiThu.S.busy && nhiThu.S.doc.pages[0].turn === w, w); };
    for (const [s, w] of [['Xoay phải 90 độ', 1], ['Xoay 180 độ', 3]]) {
      await turn(s, w); assert.deepEqual(await p.evaluate(() => [nhiThu.S.doc.pages[0].w, nhiThu.S.doc.pages[0].h]), [e[0][1], e[0][0]]);
      await find(p, 'YC9'); assert.equal((await feeds(p)).length, 2, s); await find(p, 'YT1'); assert.equal((await feeds(p)).length, 3, s);
    }
    await p.click('#more'); const [d] = await Promise.all([p.waitForEvent('download'), press('Xuất phần sửa tay')]), f = join(mkdtempSync(join(tmpdir(), 'nt-')), 'sua.json'); await d.saveAs(f);
    await turn('Xoay phải 90 độ', 0); await find(p, 'YC9'); assert.equal((await feeds(p)).length, 2);
    await p.setInputFiles('#fixfile', f); await p.waitForFunction(() => !nhiThu.S.busy && nhiThu.S.doc.pages[0].turn === 3); await find(p, 'YC9'); assert.equal((await feeds(p)).length, 2);
    return p;
  },
  async 'sửa tay: cắt, nối, đặt tên, đặt nguồn, hoàn tác, xuất và nhập'() {
    const p = await open(); await load(p, 'ban-ve-mau.pdf');
    const tool = s => p.locator('#tools').getByRole('button', { name: s, exact: true }).click(), n = () => p.evaluate(() => { const e = nhiThu.S.edits; return [e.joins.length, e.cuts.length, e.tags.length, e.sources.length]; });
    const tapEl = async (tag, dy = 0) => { const q = await p.evaluate(([tag, dy]) => { const e = nhiThu.S.M.els.find(e => e.tag === tag || e.full === tag), n = e.pins.map(q => nhiThu.S.M.nodes[q.n]).sort((a, b) => b.y - a.y)[0]; return dy ? [n.x, n.y + dy] : [(e.box[0] + e.box[2]) / 2, (e.box[1] + e.box[3]) / 2]; }, [tag, dy]); await p.mouse.click(...(await at(p, ...q))); await p.waitForTimeout(120); };
    await p.click('#more'); await p.getByRole('button', { name: 'Sửa nhận dạng' }).click(); await p.click('#zf'); await still(p);
    await tool('Cắt dây'); await tapEl('SB2', 9); assert.deepEqual(await n(), [0, 1, 0, 0]);
    await tool('Xong'); await find(p, 'YT1'); assert.equal((await feeds(p)).length, 2);
    await p.click('#more'); await p.getByRole('button', { name: 'Sửa nhận dạng' }).click(); await p.click('#zf'); await still(p);
    await tool('Nối dây'); await tapEl('SB2', 3); await tapEl('SB2', 16); assert.deepEqual(await n(), [1, 1, 0, 0]);
    await tool('Đặt tên'); await tapEl('YC'); await p.fill('#nm', 'YC9'); await p.keyboard.press('Enter'); await p.waitForTimeout(150); assert.deepEqual(await n(), [1, 1, 1, 0]);
    await tool('Đặt nguồn'); await tapEl('86', 6); await p.fill('#sn', 'THU'); await p.getByRole('button', { name: 'Đặt nguồn' }).last().click(); await p.waitForTimeout(150); assert.deepEqual(await n(), [1, 1, 1, 1]);
    await tool('Hoàn tác'); assert.deepEqual(await n(), [1, 1, 1, 0]); await tool('Xong');
    await find(p, 'YT1'); assert.equal((await feeds(p)).length, 3); await find(p, 'YC9'); assert.equal((await feeds(p)).length, 2);
    await p.click('#more'); const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Xuất phần sửa tay' }).click()]), f = join(mkdtempSync(join(tmpdir(), 'nt-')), 'sua.json'); await d.saveAs(f);
    // tải lại trang: bản vẽ và phần sửa phải còn nguyên
    await p.waitForTimeout(400); await p.reload(); await p.waitForFunction(() => globalThis.nhiThu?.S.doc?.name.includes('ban-ve-mau') && !nhiThu.S.busy); assert.deepEqual(await n(), [1, 1, 1, 0]); assert.equal(await p.inputValue('#q'), 'YC9');
    await p.click('#more'); await p.getByRole('button', { name: 'Xóa mọi bản vẽ đã lưu' }).click(); await p.getByRole('button', { name: 'Xóa', exact: true }).last().click(); await p.waitForTimeout(200);
    await load(p, 'ban-ve-mau.pdf'); assert.deepEqual(await n(), [0, 0, 0, 0]);
    await p.setInputFiles('#fixfile', f); await p.waitForTimeout(250); assert.deepEqual(await n(), [1, 1, 1, 0]);
    writeFileSync(f, '{"a":1}'); await p.setInputFiles('#fixfile', f); await p.waitForTimeout(200); assert.match(await p.locator('#toast').innerText(), /không phải phần sửa tay/); assert.deepEqual(await n(), [1, 1, 1, 0]);
    return p;
  },
  async 'chép các bước và lưu ảnh'() {
    const p = await open({ permissions: ['clipboard-read', 'clipboard-write'] });
    await p.getByRole('button', { name: 'Sao chép các bước' }).click(); const t = await p.evaluate(() => navigator.clipboard.readText()); assert.match(t, /X1:7/); assert.match(t, /đối chiếu/); assert.doesNotMatch(t, /[*_#`\u2014]/);
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Lưu ảnh' }).click()]); assert.equal(d.suggestedFilename(), 'mach-yt1.png'); assert.ok(readFileSync(await d.path()).length > 40000);
    return p;
  },
  async 'sơ đồ trích: gõ "mạch cắt", vẽ tờ mới, chạm thiết bị để về bản vẽ gốc rồi quay lại'() {
    let first;
    for (const phone of [false, true]) {
      const p = await open(phone ? { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}); p.phone = phone; first ||= p; await load(p, 'ban-ve-mau.pdf');
      const press = l => (phone ? l.tap() : l.click()), drawn = () => p.evaluate(() => { const D = nhiThu.S.draw; return D ? [D.open, D.name, D.R.size, D.G.parts.length, nhiThu.V.page === D.page] : null; });
      await p.fill('#q', 'mạch c'); assert.match(await p.locator('#sug li').first().innerText(), /^YT1\s+tr\. 1 E5\s+cuộn cắt/); await find(p, 'mạch cắt'); assert.equal((await feeds(p)).length, 3); assert.equal(await p.evaluate(() => nhiThu.S.hit.label), 'YT1');
      await press(phone ? p.locator('#draw') : p.locator('.main.draw')); await still(p); assert.deepEqual(await drawn(), [true, 'YT1', 'A3', 21, true]); assert.equal(await p.locator('#pager').isVisible(), false); assert.equal(await p.locator('#draw').isVisible(), false);
      if (phone) { await p.tap('#now'); await still(p); } const b = await says(p, '#body'); for (const r of [/Từ \+110VDC đến cuộn cắt YT1, về -110VDC/, /1QF +1-2\s+áp tô mát \(CB\), phải đang đóng\s+tờ 1, ô A1/, /F21 BO1 +21-22\s+tiếp điểm rơ le/, /52a +13-14\s+tiếp điểm phụ máy cắt/, /Vẽ kèm mạch cuộn của K2/, /đo kiểm tra không còn điện/]) assert.match(b, r); if (phone) { await p.tap('#now'); await still(p); }
      /** Chạm thiết bị trên tờ mới: phải mở đúng trang có nó, thiết bị nằm trong khung nhìn. */
      const visit = async (tag, pin, page0) => {
        const z = await p.evaluate(([tag, pin]) => { const b = nhiThu.S.draw.R.hot.find(z => z.mid && z.q.tag === tag && (!pin || z.q.pins.includes(pin))).mid, t = nhiThu.V.t; return [b[0] * t.s + t.x, b[1] * t.s + t.y]; }, [tag, pin]), o = await p.locator('#over').boundingBox();
        if (phone) await p.touchscreen.tap(o.x + z[0], o.y + z[1]); else await p.mouse.click(o.x + z[0], o.y + z[1]); await still(p); assert.equal(await page(p), page0, tag);
        const v = await p.evaluate(tag => { const S = nhiThu.S, b = S.spot.box, t = nhiThu.V.t, e = S.M.els.find(e => e.tag === tag && e.p === S.page && e.box[0] >= b[0] && e.box[2] <= b[2] && e.box[1] >= b[1] && e.box[3] <= b[3]); return [!!e, (b[0] + b[2]) / 2 * t.s + t.x, (b[1] + b[3]) / 2 * t.s + t.y, nhiThu.V.W, nhiThu.V.H]; }, tag); assert.ok(v[0] && v[1] > 0 && v[1] < v[3] && v[2] > 0 && v[2] < v[4], `${tag}: phải thấy trên bản vẽ gốc`);
        assert.equal((await says(p, '#ret')).trim(), 'Về sơ đồ trích YT1'); await press(p.locator('#ret')); await still(p); assert.equal((await drawn())[0], true); assert.equal(await p.evaluate(() => nhiThu.S.draw.on.q.tag), tag); assert.equal(await p.evaluate(() => nhiThu.S.hit.label), 'YT1');
      };
      await visit('1QF', '1', 0); await visit('BO1', '21', 1); await visit('1QF', '4', 0); await visit('K2', 'A1', 1); await visit('YT1', '', 0);
      // chạm đúng một dòng trong bảng cũng tới thiết bị; chạm chỗ trống thì nhắc cách dùng
      const row = await p.evaluate(() => { const b = nhiThu.S.draw.R.hot.find(z => !z.mid && z.q?.tag === 'DO2').box, t = nhiThu.V.t; return [(b[0] + b[2]) / 2 * t.s + t.x, (b[1] + b[3]) / 2 * t.s + t.y]; }), o = await p.locator('#over').boundingBox(); if (phone) await p.touchscreen.tap(o.x + row[0], o.y + row[1]); else await p.mouse.click(o.x + row[0], o.y + row[1]); await still(p); assert.equal(await page(p), 1); await press(p.locator('#ret')); await still(p);
      await press(p.locator('#ret')); await still(p); assert.equal(await drawn(), null); assert.equal(await page(p), 0); assert.equal(await p.locator('#ret').isVisible(), false); assert.equal((await feeds(p)).length, 3); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), phone ? 360 : 1280);
      if (phone) { assert.deepEqual(p.errs, []); assert.deepEqual(p.net, []); await p.ctx.close(); }
    }
    return first;
  },
  async 'sơ đồ trích: tải PDF, DXF, ảnh; mở lại hai file đó vẫn dò ra đúng mạch'() {
    const p = await open(), dir = mkdtempSync(join(tmpdir(), 'nt-')), save = async s => { const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#body').getByRole('button', { name: s, exact: true }).click()]), f = join(dir, d.suggestedFilename()); await d.saveAs(f); return [d.suggestedFilename(), f]; };
    const names = l => l.map(s => s.split(' > ').filter(x => !/^tr\d/.test(x)).join(' > ')).sort(); await find(p, 'YT1'); const want = names(await feeds(p)); await p.locator('.main.draw').click(); await still(p);
    const pdf = await save('Tải PDF'), dxf = await save('Tải DXF'), png = await save('Lưu ảnh'); assert.deepEqual([pdf[0], dxf[0], png[0]], ['so-do-trich-yt1.pdf', 'so-do-trich-yt1.dxf', 'so-do-trich-yt1.png']);
    const u8 = readFileSync(png[1]); assert.ok(u8.readUInt32BE(16) > 3000 && u8.readUInt32BE(20) > 2000, 'ảnh phải đủ nét để in'); assert.match(readFileSync(pdf[1], 'latin1').slice(0, 8), /^%PDF-1\./);
    for (const [n, f] of [pdf, dxf]) { await load(p, f); await find(p, 'YT1'); const got = names(await feeds(p)); assert.equal(got.length, 3, n); assert.deepEqual(got.map(s => s.replace(/F21 (?=BO1)/, '')), want.map(s => s.replace(/F21 (?=BO1)/, '')), n); await find(p, 'mạch cắt'); assert.equal(await p.evaluate(() => nhiThu.S.hit.label), 'YT1', n); }
    // trong khung của claude.ai không lưu được đuôi .dxf nên phải bọc trong ZIP
    await p.addInitScript(() => { const saved = []; window.__saved = saved; window.claude = { use: async n => (n === 'downloads' ? { save: async r => { saved.push([r.filename, [...new Uint8Array(await r.data.arrayBuffer())]]); return { status: 'saved' }; } } : null) }; }); await p.reload(); await p.waitForFunction(() => globalThis.nhiThu?.S.doc && !nhiThu.S.busy); await find(p, 'YT1'); await p.locator('.main.draw').click(); await still(p);
    await p.getByRole('button', { name: 'Tải DXF' }).click(); await p.waitForFunction(() => window.__saved.length); assert.match(await says(p, '#toast'), /giải nén/); const [[zn, zb]] = await p.evaluate(() => window.__saved); assert.equal(zn, 'so-do-trich-yt1.zip'); const Z = Buffer.from(zb), nl = Z.readUInt16LE(26), size = Z.readUInt32LE(22); assert.equal(Z.toString('latin1', 0, 2), 'PK'); assert.equal(Z.toString('utf8', 30, 30 + nl), 'so-do-trich-yt1.dxf'); assert.equal(crc32(Z.subarray(30 + nl, 30 + nl + size)), Z.readUInt32LE(14)); assert.match(Z.toString('latin1', 30 + nl + size - 6, 30 + nl + size), /EOF/);
    return p;
  },
  async 'sơ đồ trích: tiêu đề, mạch cuộn rơ le, sửa nhận dạng thì vẽ lại, chỗ không vẽ được thì báo rõ'() {
    const p = await open(); await load(p, 'ban-ve-mau.pdf'); const tags = () => p.evaluate(() => nhiThu.S.draw.G.parts.map(q => q.tag)), title = () => p.evaluate(() => nhiThu.S.draw.R.texts.filter(t => t.h === 4 && t.b).map(t => t.s)[0]);
    // mở file là có sẵn nút mạch cắt, mạch đóng
    await p.locator('#body').getByRole('button', { name: /^Mạch đóng YC/ }).click(); await still(p); assert.equal(await title(), 'SƠ ĐỒ TRÍCH MẠCH ĐÓNG YC'); assert.ok((await tags()).includes('LS1')); assert.match(await says(p, '#body'), /LS1 +13-14\s+công tắc hành trình/);
    await p.fill('#dt', 'Mạch đóng máy cắt 471'); await p.keyboard.press('Enter'); await p.waitForTimeout(150); assert.equal(await title(), 'Mạch đóng máy cắt 471'); const full = (await tags()).length; await p.click('#dr'); await still(p); assert.ok((await tags()).length < full); assert.equal((await tags()).includes('DO1'), false); assert.equal(await title(), 'Mạch đóng máy cắt 471'); await p.click('#dr'); await still(p); assert.equal((await tags()).length, full);
    await p.fill('#dt', ''); await p.keyboard.press('Enter'); await p.waitForTimeout(150); assert.equal(await title(), 'SƠ ĐỒ TRÍCH MẠCH ĐÓNG YC'); await p.fill('#dt', 'Tủ 471'); await p.keyboard.press('Enter');
    // từ tờ mới sang bản vẽ gốc, cắt dây sai rồi quay lại: tờ mới được vẽ lại, giữ tiêu đề
    await p.locator('.run li button').filter({ hasText: 'SB1' }).click(); await still(p); await p.click('#more'); await p.getByRole('button', { name: 'Sửa nhận dạng' }).click(); await p.locator('#tools').getByRole('button', { name: 'Cắt dây', exact: true }).click();
    const q = await p.evaluate(() => { const M = nhiThu.S.M, e = M.els.find(e => e.tag === 'SB1'), n = e.pins.map(q => M.nodes[q.n]).sort((a, b) => b.y - a.y)[0]; return [n.x, n.y + 3]; }); await p.mouse.click(...(await at(p, ...q))); await p.waitForTimeout(150); assert.equal(await p.evaluate(() => nhiThu.S.edits.cuts.length), 1); await p.locator('#tools').getByRole('button', { name: 'Xong' }).click(); await p.locator('#ret').click(); await still(p);
    assert.match(await says(p, '#toast'), /vẽ lại theo phần vừa sửa/); assert.equal((await tags()).includes('SB1'), false); assert.equal(await title(), 'Tủ 471'); await p.keyboard.press('Escape'); await still(p); assert.equal(await p.evaluate(() => nhiThu.S.draw), null);
    // vị trí nằm ngay tại nguồn; mở tờ mới rồi gõ vị trí khác; bản vẽ không ghi cuộn nào là cuộn cắt
    await find(p, '+110VDC'); await p.locator('.main.draw').click(); assert.match(await says(p, '#toast'), /nằm ngay tại nguồn/); assert.equal(await p.evaluate(() => nhiThu.S.draw), null);
    await find(p, 'H1'); await p.locator('.main.draw').click(); await still(p); assert.equal(await title(), 'SƠ ĐỒ TRÍCH MẠCH H1'); await find(p, 'YT1'); await still(p); assert.equal(await p.evaluate(() => nhiThu.S.draw), null); assert.equal(await p.evaluate(() => nhiThu.V.page === nhiThu.S.doc.pages[nhiThu.S.page]), true); assert.equal((await feeds(p)).length, 3);
    await p.evaluate(() => { const S = nhiThu.S, e = S.M.els.find(e => e.tag === 'YT1'); for (const t of S.M.pages[e.p].texts) t.s = t.s.replace(/[A-Za-zÀ-ỹĐđ]{2,}/g, 'x'); for (const e of S.M.els) if (/^Y/.test(e.tag || '')) e.tag = e.full = 'M' + e.id; }); await find(p, 'mạch cắt'); assert.match(await says(p, '#body'), /Chưa rõ đâu là cuộn cắt[\s\S]*Các cuộn dây có trên bản vẽ[\s\S]*K1/);
    return p;
  },
  async 'chạm vào dây trên bản vẽ, gõ sai tên, file hỏng'() {
    const p = await open(), q = await p.evaluate(() => { const e = nhiThu.S.M.els.find(e => e.tag === 'YC'); return [(e.box[0] + e.box[2]) / 2, (e.box[1] + e.box[3]) / 2]; });
    await p.click('#zf'); await still(p); await p.mouse.click(...(await at(p, ...q))); await p.waitForTimeout(200); assert.equal(await p.inputValue('#q'), 'YC'); assert.equal((await feeds(p)).length, 2);
    await find(p, 'YT9'); assert.match(await p.locator('#body').innerText(), /Không thấy "YT9"/); await p.locator('#body').getByRole('button', { name: /^YT1/ }).click(); assert.equal((await feeds(p)).length, 3);
    const d = mkdtempSync(join(tmpdir(), 'nt-')); for (const [n, b] of [['hong.pdf', '%PDF-1.4 hong'], ['a.dwg', 'AC1032\0\0'], ['rong.dxf', '0\nEOF\n'], ['la.txt', 'abc']]) { writeFileSync(join(d, n), b); await p.setInputFiles('#file', join(d, n)); await p.waitForSelector('dialog[open]'); const s = await p.locator('dialog').innerText(); assert.ok(s.length > 30, n); if (n === 'a.dwg') assert.match(s, /DXF/); await p.keyboard.press('Escape'); }
    p.errs.length = 0; return p;
  },
  async 'điện thoại 360 px'() {
    const p = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await load(p, 'ban-ve-mau.pdf');
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth); assert.equal(await wide(), 360);
    await p.tap('#q'); await p.keyboard.type('x1'); await p.locator('#sug li').nth(6).tap(); assert.equal(await p.inputValue('#q'), 'X1:7'); await p.waitForTimeout(200);
    await p.tap('#now'); assert.equal(await p.locator('#panel').evaluate(e => e.classList.contains('open')), true); assert.equal(await wide(), 360);
    await p.locator('.run li button').nth(3).tap(); await p.waitForTimeout(200); assert.equal(await p.locator('#panel').evaluate(e => e.classList.contains('open')), false);
    for (const s of ['#next', '#more', '#open', '#q', '#px']) { const b = await p.locator(s).boundingBox(); assert.ok(Math.min(b.width, b.height) >= 40, `${s} quá nhỏ: ${Math.round(b.width)}x${Math.round(b.height)}`); }
    return p;
  },
  async 'bản nhúng trong claude.ai: lưu file, nạp lại trang giữ nguyên chỗ đang xem'() {
    const p = await open(), frame = data => { const saved = []; window.__saved = saved; window.claude = { use: async n => (n === 'downloads' ? { save: async r => { if (window.__no) throw { code: 'declined' }; saved.push([r.filename, r.data.size]); return { status: 'saved' }; } } : null), hot: { data, snapshot: f => { window.__snap = f; }, ready: f => { f(data); } } }; };
    await p.addInitScript(frame, {}); await p.reload(); await p.waitForFunction(() => globalThis.nhiThu?.S.res && !nhiThu.S.busy);
    await p.getByRole('button', { name: 'Lưu ảnh' }).click(); await p.waitForFunction(() => window.__saved.length); const [[name, size]] = await p.evaluate(() => window.__saved); assert.equal(name, 'mach-yt1.png'); assert.ok(size > 40000);
    await p.evaluate(() => { window.__no = true; }); await p.getByRole('button', { name: 'Lưu ảnh' }).click(); await p.waitForFunction(() => /Đã hủy/.test(document.getElementById('toast').textContent));
    await find(p, 'X2:4'); await p.fill('#q', 'K1 tr'); const snap = JSON.parse(JSON.stringify(await p.evaluate(() => window.__snap()))); assert.equal(snap.q, 'X2:4');
    await p.addInitScript(frame, { ...snap, edits: { ...snap.edits, tags: [{ p: 0, x: 1, y: 1, s: 'THU' }] } }); await p.reload(); await p.waitForFunction(() => globalThis.nhiThu?.S.res && !nhiThu.S.busy);
    assert.equal(await p.evaluate(() => nhiThu.S.q), 'X2:4'); assert.equal(await p.inputValue('#q'), 'K1 tr'); assert.equal(await p.evaluate(() => nhiThu.S.edits.tags.length), 1); return p;
  },
  async 'mở thẳng file index.html, không cần máy chủ'() {
    const p = await open({}, 'file://' + join(ROOT, 'index.html')); await load(p, 'ban-ve-mau.pdf'); await find(p, 'YT1'); assert.equal((await feeds(p)).length, 3);
    await load(p, 'ban-ve-mau-scan-to-1.jpg'); await find(p, 'YT1'); assert.equal((await feeds(p)).length, 2); return p;
  },
};

const jobs = Object.entries(T).filter(([n]) => !only || new RegExp(only).test(n)), run = async () => { for (let j; (j = jobs.shift());) { const t = Date.now(); try { const p = await j[1](); assert.deepEqual(p.errs, [], 'lỗi trong trang'); assert.deepEqual(p.net, [], 'có gọi mạng'); await p.ctx.close(); ok++; console.log(`đạt    ${j[0]} (${Date.now() - t} ms)`); } catch (e) { bad.push(j[0]); console.log(`HỎNG   ${j[0]}\n       ${String(e.stack || e).split('\n').slice(0, 9).join('\n       ')}`); } } };
await Promise.all([run(), run()]);
await browser.close(); srv.close(); console.log(`${ok} đạt, ${bad.length} hỏng`); process.exit(bad.length ? 1 : 0);
