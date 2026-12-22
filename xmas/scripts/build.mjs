// 读取固定版本的渲染器，生成 public/ 下的三个入口
// - offline.html：完整单文件，本地双击与「分享文件」都用它
// - index.html：网页版，字体、手势资源与按需脚本拆进 assets/，文件名带内容哈希，长期缓存
// - diagnose.html：网页版加诊断面板，用来排查内置浏览器的兼容问题
import { integrate } from './renderer.mjs';
import { layout } from './interface.mjs';
import { createShow } from '../src/show.js';
import { original } from './upstream.mjs';
import { scope } from './isolation.mjs';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const src = (name) => join(root, 'src', name);
const OUT = join(root, 'public');
const ASSETS = join(OUT, 'assets');

const read = (path) => readFileSync(path, 'utf8');
const mb = (text) => `${(Buffer.byteLength(text) / 1024 / 1024).toFixed(2)} MB`;
const inlineSafe = (code, name) => {
  if (/<\/script|<!--/i.test(code)) throw new Error(`${name} 里不能出现 </script 或 <!--`);
  return code;
};

function replaceOnce(html, pattern, replace, label) {
  let hits = 0;
  const out = html.replace(pattern, (...args) => (hits++, typeof replace === 'function' ? replace(...args) : replace));
  if (hits !== 1) throw new Error(`${label} 应该匹配一次，实际 ${hits} 次`);
  return out;
}

/** 写进 assets/，返回站内地址。同样的内容得到同样的文件名 */
function emit(name, extension, bytes) {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
  const file = `${name}.${hash}${extension}`;
  writeFileSync(join(ASSETS, file), bytes);
  return `./assets/${file}`;
}

/** 单文件拆成网页版：页面只留结构、样式与入口脚本，大件按需从 assets/ 取 */
function split(html) {
  // 手势的 wasm、加载器与模型：原来藏在页尾，改成开启手势时再下载，交给 Worker 解压
  const lazy = {};
  html = html.replace(/<script type="text\/plain" id="(xmas-asset-\d+)">([^<]*)<\/script>/g, (_, id, data) => {
    lazy[id] = emit(id, '.lzma', Buffer.from(data, 'base64'));
    return '';
  });
  if (Object.keys(lazy).length !== 3) throw new Error('手势资源应该有 3 份');
  html = replaceOnce(
    html,
    /globalThis\.__xmasRaw=[^<]*?(?=<\/script>)/,
    () =>
      `const __xmasLazy=${JSON.stringify(lazy)};globalThis.__xmasRaw=ids=>Promise.all(ids.map(async id=>{const r=await fetch(__xmasLazy[id]);if(!r.ok)throw new Error("手势资源加载失败 "+r.status);return r.arrayBuffer()}));`,
    '手势解压入口',
  );

  // 字体：Long Cang 按字分片，拆开后只下载用到的分片
  html = html.replace(/url\(data:font\/(woff2|woff);base64,([A-Za-z0-9+/=]+)\)/g, (_, format, data) => `url(${emit('font', `.${format}`, Buffer.from(data, 'base64'))})`);

  // 脚本分块：import map 从 data URL 改指向文件，手势分块只在开启手势时下载
  html = replaceOnce(
    html,
    /<script type="importmap">([^<]*)<\/script>/,
    (_, json) => {
      const map = JSON.parse(json);
      for (const [name, url] of Object.entries(map.imports)) {
        const code = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
        map.imports[name] = emit(name.replace('@xmas/', '').split('.')[0], '.js', code);
      }
      return `<script type="importmap">${JSON.stringify(map)}</script>`;
    },
    'import map',
  );

  if (/data:font\/|id="xmas-asset-\d+">|data:text\/javascript/.test(html)) throw new Error('网页版里还有没拆出去的大件');
  return html;
}

const raw = await original();
const hasLinks = process.argv.includes('--links');
const scoped = integrate(raw, read(src('aurora.glsl')));
const hook = '<script id="xmas-gift-runtime">';
const start = scoped.indexOf(hook);
const end = scoped.indexOf('</script>', start);
if (start < 0 || end < 0) throw Error('Missing gift runtime');
const init = `globalThis.__noelLinks=${hasLinks};
globalThis.__noelScope=(${scope})(document.getElementById("xmas-gift"),globalThis.__noelLinks&&new URLSearchParams(location.search).get("g"));`;
const controls = inlineSafe(read(src('controls.js')), 'controls.js');
const runtime = inlineSafe(read(src('runtime.js')), 'runtime.js');
const addon = `
;(() => {
${createShow}
${controls}
})();
`;
const source = scoped.slice(0, start) + hook + init + '\n' + runtime + addon + scoped.slice(end);
const license = read(join(root, 'LICENSE')).replaceAll('--', '—');
const page = layout(source, read(src('noel.css')))
  .replace('<head>', () => '<head><!--\n' + license + '\nAdapted from Octy-10/xmas. See xytxg/test/xmas for source.\n-->');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(ASSETS, { recursive: true });

// Also works from a static directory such as /xmas/ without a domain of its own.
const site = split(page);
const diagnose = replaceOnce(site, '<meta charset="utf-8">', () => `<meta charset="utf-8"><script>${inlineSafe(read(src('diagnose.js')), 'diagnose.js')}</script>`, '诊断脚本插入点');

writeFileSync(join(OUT, 'offline.html'), page);
writeFileSync(join(OUT, 'index.html'), site);
writeFileSync(join(OUT, 'diagnose.html'), diagnose);
copyFileSync(src('_headers'), join(OUT, '_headers'));

console.log(`offline.html ${mb(page)}，index.html ${mb(site)}，diagnose.html ${mb(diagnose)}`);
