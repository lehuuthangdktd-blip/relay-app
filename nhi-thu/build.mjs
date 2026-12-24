// Đóng gói ứng dụng thành một file HTML duy nhất, mở được bằng cách bấm đúp hoặc đưa lên máy chủ tĩnh.
//   node build.mjs                  -> index.html
//   node build.mjs --khung <file>   -> bản để nhúng trong trang khác (không kèm CSP riêng)
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const here = import.meta.dirname, need = createRequire(import.meta.url);
const pdf = dirname(need.resolve('pdfjs-dist/package.json')), font = dirname(need.resolve('@fontsource/be-vietnam-pro/package.json'));
const b64 = f => readFileSync(f).toString('base64');

// Bảng mã chữ Hán giản thể (bản vẽ của nhà cung cấp Trung Quốc) và bộ giải nén ảnh scan JBIG2, JPEG2000
const CMAPS = ['Adobe-GB1-UCS2', 'GB-EUC-H', 'GB-EUC-V', 'GBK-EUC-H', 'GBK-EUC-V', 'GBKp-EUC-H', 'GBKp-EUC-V', 'GBK2K-H', 'GBK2K-V', 'GBpc-EUC-H', 'UniGB-UCS2-H', 'UniGB-UCS2-V', 'UniGB-UTF16-H', 'UniGB-UTF16-V'];
const embed = {
  'pdf-worker': () => readFileSync(join(pdf, 'legacy/build/pdf.worker.min.mjs'), 'utf8').replace(/\n?\/\/# sourceMappingURL=.*$/m, ''),
  'pdf-data': () => Object.fromEntries([...CMAPS.map(n => [n + '.bcmap', b64(join(pdf, 'cmaps', n + '.bcmap'))]), ...['jbig2.wasm', 'openjpeg.wasm'].map(n => [n, b64(join(pdf, 'wasm', n))])]),
};
const plugin = { name: 'embed', setup(b) { b.onResolve({ filter: /^embed:/ }, a => ({ path: a.path.slice(6), namespace: 'embed' })); b.onLoad({ filter: /.*/, namespace: 'embed' }, async a => ({ contents: JSON.stringify(await embed[a.path]()), loader: 'json' })); } };
const pack = async file => (await build({ entryPoints: [join(here, file)], bundle: true, write: false, format: 'iife', target: ['chrome109', 'safari16', 'firefox115'], charset: 'utf8', legalComments: 'none', plugins: [plugin], define: { 'process.env.NODE_ENV': '"production"' }, logOverride: { 'empty-import-meta': 'silent' }, logLevel: 'warning' })).outputFiles[0].text;
embed['scan-worker'] = () => pack('src/app/scan-worker.js'); // luồng nhận dạng ảnh scan, nhúng dạng chữ như bộ đọc PDF

const js = (await pack('src/app/main.js')).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

const RANGE = { latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', vietnamese: 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB' };
const faces = [400, 600, 700].flatMap(w => ['latin', 'vietnamese'].map(s => `@font-face{font-family:"Be Vietnam Pro";font-weight:${w === 400 ? '400 500' : w};font-display:swap;src:url(data:font/woff2;base64,${b64(join(font, `files/be-vietnam-pro-${s}-${w}-normal.woff2`))}) format("woff2");unicode-range:${RANGE[s]}}`)).join('\n');
const css = faces + '\n' + readFileSync(join(here, 'src/app/style.css'), 'utf8');

const page = csp => {
  let t = readFileSync(join(here, 'src/app/page.html'), 'utf8');
  t = t.replace('/*CSS*/', () => css).replace('<!--JS-->', () => `<script>${js}</script>`);
  const sha = createHash('sha256').update(js).digest('base64');
  // Chỉ chạy đúng đoạn mã đã đóng gói; không cho trang gửi dữ liệu tới bất kỳ máy chủ nào khác.
  const rule = `default-src 'none'; script-src 'sha256-${sha}' 'self' blob: 'wasm-unsafe-eval'; worker-src blob:; style-src 'unsafe-inline'; img-src blob: data:; font-src data:; connect-src 'self' blob: data:; form-action 'none'; base-uri 'none'`;
  return t.replace('<!--CSP-->', () => (csp ? `<meta http-equiv="Content-Security-Policy" content="${rule}">` : ''));
};
const i = process.argv.indexOf('--khung');
const file = i > 0 ? process.argv[i + 1] : join(here, 'index.html'), html = page(i < 0);
writeFileSync(file, html);
console.log(file, (html.length / 1e6).toFixed(2), 'MB');
