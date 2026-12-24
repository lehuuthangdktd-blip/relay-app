// Lưu bản vẽ và chỉnh sửa tay ngay trong trình duyệt (IndexedDB). Không có thì ứng dụng vẫn chạy, chỉ không nhớ được.
const DB = 'do-mach-nhi-thu';
let open = null;
const db = () => (open ||= new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('data', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
}));
const run = async (stores, mode, fn) => {
  const d = await db();
  return new Promise((ok, no) => { const t = d.transaction(stores, mode); let r; t.oncomplete = () => ok(r && 'result' in r ? r.result : r); t.onerror = t.onabort = () => no(t.error); r = fn(t); });
};
const safe = (f, z) => async (...a) => { try { return await f(...a); } catch (e) { return z; } };

/** docs: thông tin nhẹ (tên, ngày mở, chỉnh sửa, kết quả OCR). data: nội dung file gốc. */
export const listDocs = safe(async () => (await run('docs', 'readonly', t => t.objectStore('docs').getAll())).sort((a, b) => b.at - a.at), []);
export const getDoc = safe(id => run('docs', 'readonly', t => t.objectStore('docs').get(id)), null);
export const getFiles = safe(async id => (await run('data', 'readonly', t => t.objectStore('data').get(id)))?.files || null, null);
export const putDoc = safe(rec => run('docs', 'readwrite', t => t.objectStore('docs').put(rec)), null);
export const putFiles = safe(async (id, files) => { await run('data', 'readwrite', t => t.objectStore('data').put({ id, files })); return true; }, false);
export const dropDoc = safe(id => run(['docs', 'data'], 'readwrite', t => { t.objectStore('docs').delete(id); t.objectStore('data').delete(id); }), null);
export const dropAll = safe(() => run(['docs', 'data'], 'readwrite', t => { t.objectStore('docs').clear(); t.objectStore('data').clear(); }), null);

export const remember = (k, v) => { try { localStorage.setItem('nhiThu.' + k, JSON.stringify(v)); } catch (e) { /* trình duyệt chặn lưu */ } };
export const recall = k => { try { return JSON.parse(localStorage.getItem('nhiThu.' + k)); } catch (e) { return null; } };
