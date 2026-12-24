// Tạo phần tử giao diện. Chữ lấy từ bản vẽ luôn đi qua text node nên không thể chèn mã vào trang.
export const $ = id => document.getElementById(id);
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) { const v = props[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k === 'value') e.value = v; else e.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v); }
  return put(e, ...kids);
}
/** Thêm phần tử con, bỏ qua giá trị rỗng và mảng lồng nhau. */
export function put(e, ...kids) { e.append(...kids.flat(3).filter(x => x != null && x !== false).map(x => (x instanceof Node ? x : String(x)))); return e; }

let tt = 0;
export function toast(s, ms = 3200) { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), ms); }

/** Hộp thoại trong trang. Trả về Promise với giá trị do nút bấm chọn, null nếu đóng. */
export function dialog(title, body, buttons = [['Đóng', null]]) {
  const d = $('dlg');
  if (d.open) d.close();
  return new Promise(ok => {
    let val = null;
    const done = v => { val = typeof v === 'function' ? v() : v; d.close(); };
    d.replaceChildren(h('form', { method: 'dialog', onsubmit: e => { e.preventDefault(); const b = buttons[buttons.length - 1]; done(b[1]); } },
      h('h2', { id: 'dlgt', tabindex: '-1' }, title), body, buttons.length > 0 && h('div', { cls: 'acts' }, buttons.map(([s, v], i) => h('button', { type: i === buttons.length - 1 ? 'submit' : 'button', cls: i === buttons.length - 1 ? 'main' : 'plain', onclick: i === buttons.length - 1 ? null : () => done(v) }, s)))));
    d.onclose = () => ok(val);
    d.onclick = e => { if (e.target === d) d.close(); };
    d._done = done;
    d.showModal(); if (!d.querySelector('input,select')) { d.querySelector('h2').focus({ preventScroll: true }); d.scrollTop = 0; }
  });
}

export async function copyText(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch (e) { /* thử cách cũ */ }
  const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = s; document.body.append(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } t.remove(); return ok;
}

/** Lưu file xuống máy, trả về câu báo cho người dùng. Trong khung của claude.ai phải đi qua khả năng "downloads" của trang. */
export async function saveFile(name, blob, done) {
  if (window.claude?.use) {
    try { const d = await window.claude.use('downloads'); if (d) { await d.save({ filename: name, data: blob }); return done; } } catch (e) {
      if (e?.code === 'declined') return 'Đã hủy lưu file.';
      if (e?.code === 'rate_limited') return 'Đang có một yêu cầu lưu file khác. Chờ một chút rồi thử lại.';
    }
    return 'Trang này không được phép lưu file. Hãy chụp màn hình, hoặc dùng "Sao chép các bước".';
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return done;
}
