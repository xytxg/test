import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createShow } from '../src/show.js';

function projector(count) {
  const scene = {
    dataset: {}, mode: 'tree', index: null,
    noelScene(mode) { this.mode = mode; this.index = null; },
    noelFocus(i) { this.index = i; this.dataset.focus = i === 1 ? 'video' : 'photo'; },
    noelRelease() { this.index = null; },
    noelFlash() {},
  };
  const steps = [];
  const show = createShow(count, scene, s => steps.push(s));
  return { scene, show, steps };
}
test('native card sequence, including a longer video hold and a return to the tree', () => {
  const { show, scene, steps } = projector(2);
  for (const ms of [2450,2000,4200,840,7500,840,3050]) show.advance(ms);
  assert.deepEqual(steps.map(s => s.phase), ['tree','sky','print','gap','print','gap','return','tree']);
  assert.deepEqual(steps.filter(s => s.phase === 'print').map(s => s.index), [0,1]);
  assert.equal(scene.mode, 'tree');
});
test('pause, seek and close do not leave an active clock', () => {
  const { show, scene } = projector(3);
  show.step(-1);
  assert.equal(scene.index, 2);
  show.pause();
  show.advance(120000);
  assert.equal(scene.index, 2);
  show.step(1);
  assert.equal(scene.index, 0);
  show.pause();
  show.advance(4200);
  assert.equal(scene.index, null);
  show.close('galaxy');
  show.advance(60000);
  show.step(1);
  assert.equal(scene.mode, 'galaxy');
  assert.equal(scene.index, null);
});
test('pure tree mode never asks the renderer for a card', () => {
  const { show, steps } = projector(0);
  for (let i = 0; i < 12; i++) show.advance(5000);
  assert.ok(steps.some(s => s.phase === 'return'));
  assert.ok(!steps.some(s => s.phase === 'print'));
});
