// SVGs share a 24-unit grid with the existing controls.
const paths = {
  play: '<path fill="currentColor" stroke="none" d="M7 5.5c0-1.2 1.2-1.8 2.2-1.2l10 6.5a1.4 1.4 0 0 1 0 2.4l-10 6.5A1.45 1.45 0 0 1 7 18.5z"/>',
  pause: '<path stroke-width="3.8" d="M8 5.5v13M16 5.5v13"/>',
  next: '<path d="m8 5 7 7-7 7"/>',
  prev: '<path d="m16 5-7 7 7 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  gift: '<path d="M4 10v11h16V10M2.5 7.5h19V11h-19zM12 7.5V21M12 7.5c-1.8-7.9-9.4-6.1-6.8-2 1 1.6 3.6 2 6.8 2Zm0 0c1.8-7.9 9.4-6.1 6.8-2-1 1.6-3.6 2-6.8 2Z"/>',
  aurora: '<path d="M2.5 16c7.2 0 4.2-9.5 11.2-9.5C18 6.5 17 10 21.5 10M2.5 19.5c8.9 0 6-9 11.3-9 3 0 2.4 3.5 7.7 3.5M5 5v5m-2.5-2.5h5"/>',
  leaf: '<path d="M20 3C14 7 4 3 4 13a7 7 0 0 0 7 7c9 0 10-9 9-17ZM3 21l11-11"/>',
  tree: '<path d="m12 2-6 8h3l-5 7h16l-5-7h3ZM12 17v5"/>',
  save: '<path d="M3 16v2.5A2.5 2.5 0 0 0 5.5 21h13a2.5 2.5 0 0 0 2.5-2.5V16m-9-1V3m-5 7 5 5 5-5"/>',
  theme: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor"/>',
  write: '<path d="M14 6.5 17.5 10M4 20l4.5-1L21 6.5 17.5 3 5 15.5Z"/>',
  link: '<path d="m10 14 4-4m-3-3 2-2a4.3 4.3 0 1 1 6 6l-2 2M7 11l-2 2a4.3 4.3 0 1 0 6 6l2-2"/>',
  full: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  clean: '<path d="M9.5 5.4C16 4 21 9.3 22 12a11 11 0 0 1-2.8 3.7M6 6.5A15 15 0 0 0 2 12c2 4 8.3 9.3 15 5M3 3l18 18M10 10a3 3 0 0 0 4 4"/>',
  star: '<path d="M12 2v20M3.34 7l17.32 10m0-10L3.34 17M9 4l3 3 3-3M9 20l3-3 3 3M3.6 10.8l4-1.2L6.4 5.5m11.2 13  -1.2-4.1 4-1.2M3.6 13.2l4 1.2-1.2 4.1M17.6 5.5l-1.2 4.1 4 1.2"/>',
};
const icon = key => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths[key]}</svg>`;
const button = (attr, key, label) => `<button type="button" class="pill" ${attr}>${icon(key)}${label}</button>`;
const hud = `<div class="noel-hud" role="group" aria-label="放映控制" hidden>
  <span data-project-counter></span>
  ${button('data-prev aria-label="上一张"', 'prev', '')}
  ${button('data-project-pause aria-label="暂停放映"', 'pause', icon('play'))}
  ${button('data-next aria-label="下一张"', 'next', '')}
  ${button('data-stop aria-label="结束放映"', 'close', '')}
</div>`;

export function layout(html, css) {
  const settings = [
    button('data-action="export"', 'gift', '分享文件'),
    button('data-action="share"', 'link', '分享链接'),
    button('data-save', 'save', '保存图片'),
    button('data-theme-open', 'theme', '主题'),
    button('data-action="greeting"', 'write', '祝福语'),
    button('data-switch="veil"', 'aurora', '极光'),
    button('data-bare aria-pressed="false"', 'tree', '只看树'),
    button('data-switch="eco"', 'leaf', '节能'),
    button('data-action="fullscreen" aria-pressed="false"', 'full', '全屏'),
    button('data-action="clean" aria-pressed="false"', 'clean', '隐藏界面'),
  ].join('');
  const result = html
    .replace('initial-scale=1"', 'initial-scale=1, viewport-fit=cover"')
    .replace('<title>Merry Christmas</title>', '<title>Noël · 星夜圣诞树</title>')
    .replace('</head>', () => `<style id="noel-style">${css}</style></head>`)
    .replace(/(<p class="badge"[^>]*>).*?<\/p>/, (_, open) => open + icon('star') + '<strong>NOËL</strong><time>2026</time></p>')
    .replace(/<button type="button" class="pill" popovertarget="xmas-sound"/,
      m => button('data-project', 'play', '放映') + m)
    .replace(/(<div class="menu" id="xmas-settings"[^>]*>).*?<\/div>/,
      (_, open) => open + settings + '</div>')
    .replace('</xmas-tree>', () => hud + '</xmas-tree>');
  for (const attr of ['data-project>', 'data-save>', 'noel-style', 'noel-hud', '<time>2026'])
    if (!result.includes(attr)) throw Error('Missing UI element: ' + attr);
  return result;
}
