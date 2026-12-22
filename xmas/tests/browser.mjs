// Executed with the runner's Chrome, no camera or network services required.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = resolve('public');
const server = createServer(async (req, res) => {
  const path = resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
  if (!path.startsWith(root + sep)) return res.writeHead(404).end();
  try {
    const data = await readFile(path);
    const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.woff2': 'font/woff2' };
    res.writeHead(200, { 'Content-Type': type[extname(path)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end(); }
});
await mkdir('test-output', { recursive: true });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port + '/';
const errors = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
});
const shot = (p, name) => p.screenshot({ path: 'test-output/' + name + '.png', scale: 'css', timeout: 30000 });
async function visit(p, url) {
  p.on('pageerror', e => { console.error(e); errors.push(e.message); });
  p.on('console', m => { if (m.type() === 'error') console.error(m.text().slice(0, 600)); });
  p.on('request', r => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) errors.push('Unexpected request to ' + r.url().slice(0,120));
  });
  await p.goto(url);
  await p.waitForSelector('xmas-tree[data-ready],xmas-tree[data-fallback]');
  assert.ok(await p.locator('[data-ready]').count(), 'WebGL renderer did not initialise');
  await p.waitForSelector('xmas-tree:not([data-opening]) .dock');
  await p.evaluate(() => document.querySelector('xmas-tree').noelCount());
  await p.waitForTimeout(1600);
}
async function checkDock(p) {
  const boxes = await p.locator('.toolbar > button').evaluateAll(elements => elements.map(e => {
    const { x,y,right,bottom,width,height } = e.getBoundingClientRect();
    return { x,y,right,bottom,width,height };
  }));
  const { width, height } = p.viewportSize();
  assert.equal(boxes.length, 6);
  for (const b of boxes) assert.ok(b.x >= 0 && b.right <= width+1 && b.y >= 0 && b.bottom <= height+1 &&
      b.width >= 43 && b.height >= 43, JSON.stringify(b));
}
async function addPrint(p, text) {
  const png = await p.evaluate(text => {
    const c = document.createElement('canvas');
    c.width = 640; c.height = 480;
    const ctx = c.getContext('2d'), color = ctx.createLinearGradient(0,0,640,480);
    color.addColorStop(0,'#254b64'); color.addColorStop(1,'#b27876');
    ctx.fillStyle = color; ctx.fillRect(0,0,640,480);
    ctx.fillStyle = 'white'; ctx.font = 'italic 100px serif'; ctx.fillText(text, 96, 270);
    return c.toDataURL().split(',')[1];
  }, text);
  await p.locator('[data-upload-input]').setInputFiles({ name:'winter.png', mimeType:'image/png', buffer:Buffer.from(png, 'base64') });
  await p.evaluate(() => document.querySelector('xmas-tree').noelCount());
}
const page = (width, height, mobile, reduced = true) => browser.newPage({
  viewport: { width, height }, locale: 'zh-CN', isMobile:mobile, hasTouch:mobile,
  reducedMotion: reduced ? 'reduce' : 'no-preference', acceptDownloads:true,
});
try {
  const p = await page(390,844,true);
  await visit(p,base + 'index.html');
  await shot(p,'portrait');
  await checkDock(p);
  assert.equal(await p.locator('[data-action=share]').count(),0);
  const more = () => p.click('[data-more]');
  await more();
  await shot(p,'settings');
  await p.click('[data-switch=eco]');
  await p.click('[data-switch=veil]');
  await p.click('[data-bare]');
  assert.ok(await p.evaluate(() => document.querySelector('xmas-tree').noelBare));
  await addPrint(p,'Noël');
  await addPrint(p,'Snow');
  assert.equal(await p.evaluate(() => document.querySelector('xmas-tree').noelCount()), 2);
  await p.click('[data-project]');
  await p.click('[data-project-pause]');
  await p.click('[data-next]');
  await p.waitForSelector('[data-focus=photo]');
  await p.waitForTimeout(2450);
  await shot(p,'projection');
  assert.equal(await p.textContent('[data-project-counter]'), '01 / 02');
  await p.click('[data-prev]');
  assert.equal(await p.textContent('[data-project-counter]'), '02 / 02');
  await p.click('[data-stop]');
  await p.waitForSelector('[data-projecting]',{state:'detached'});
  await more();
  const [img] = await Promise.all([p.waitForEvent('download'),p.click('[data-save]')]);
  assert.match(img.suggestedFilename(), /\.png$/);
  assert.ok((await readFile(await img.path())).length>2000);
  await more();
  await p.click('[data-action=greeting]');
  await p.fill('[data-greeting-input]', '为你点亮一棵树');
  await p.click('[data-action=greeting-done]');
  await more();
  const [file] = await Promise.all([p.waitForEvent('download'),p.click('[data-action=export]')]);
  await file.saveAs('test-output/present-test.html');
  await p.close();
  console.log('Portrait, PNG, navigation and export OK');
  const f = await page(375,812,true);
  await visit(f, pathToFileURL(resolve('test-output/present-test.html')).href);
  assert.equal(await f.textContent('[data-greeting]'), '为你点亮一棵树');
  assert.equal(await f.evaluate(() => document.querySelector('xmas-tree').noelCount()), 2);
  await f.click('[data-project]');
  await f.waitForSelector('[data-projecting]');
  await f.keyboard.press('Escape');
  await f.waitForSelector('[data-projecting]',{state:'detached'});
  await f.setViewportSize({ width: 844, height: 390 });
  await checkDock(f);
  await shot(f, 'landscape');
  await f.close();
  console.log('Reopened gift and landscape OK');
  const desktop = await page(1200,750,false,false);
  await visit(desktop, base + 'index.html');
  await checkDock(desktop);
  await desktop.waitForTimeout(3200);
  await shot(desktop,'desktop');
  await desktop.click('[data-action=mode]');
  await desktop.waitForSelector('[data-mode=galaxy]');
  await desktop.click('[data-more]');
  await desktop.click('[data-theme-open]');
  await desktop.click('[data-theme-pick=frost]');
  await desktop.click('[data-theme-done]');
  await desktop.waitForSelector('xmas-tree[data-theme=frost]');
  await desktop.click('[data-action=gesture]');
  await desktop.waitForSelector('xmas-tree[data-hand=on]',{ timeout: 45000 });
  await desktop.click('[data-action=gesture]');
  await desktop.waitForSelector('xmas-tree[data-hand]',{ state:'detached' });
  console.log('Camera and hand model started and stopped with a synthetic video stream');
  await desktop.close();
  assert.deepEqual(errors, []);
  console.log('Desktop, transitions and theme OK');
} catch (error) {
  for (const c of browser.contexts()) for (const p of c.pages()) {
    await shot(p,'failure').catch(() => {});
    console.log(await p.evaluate(() => ({ stage: { ...document.querySelector('xmas-tree')?.dataset }, text:document.body.innerText.slice(0,400) })).catch(() => null));
  }
  throw error;
} finally {
  await browser.close();
  server.close();
}
