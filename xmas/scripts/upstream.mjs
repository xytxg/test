// Keep the original renderer + fonts + hand model together, pinned to the MIT release.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const revision = '88eda728a331e36deafcd5948e81aeb0ee06e4bd';
const blob = '8721bd59b1df00d0460e100e2d0bbba99c6ff8a4';
const url = `https://raw.githubusercontent.com/Octy-10/xmas/${revision}/src/page.html`;
const cache = join(import.meta.dirname, '..', '.cache');
const file = join(cache, `${revision}.html`);

export async function original() {
  const fromDisk = existsSync(file);
  let bytes;
  if (fromDisk) bytes = readFileSync(file);
  else {
    const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
    if (!response.ok) throw Error(`Cannot download renderer (HTTP ${response.status})`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  // Verify the exact Git object, including all three compressed MediaPipe assets.
  const id = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  if (id !== blob) throw Error(`Renderer differs from ${revision}. Remove ${file} and retry.`);
  if (!fromDisk) {
    mkdirSync(cache, { recursive: true });
    writeFileSync(file, bytes);
  }
  return bytes.toString('utf8');
}
