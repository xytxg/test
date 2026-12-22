import test from 'node:test';
import assert from 'node:assert/strict';
import { scope } from '../scripts/isolation.mjs';

test('draft, different gifts, and malformed files never share an album', () => {
  const a = { textContent: '{"id":"2026-demo"}' };
  const b = { textContent: '{"id":"second"}' };
  const list = [scope(null), scope(a), scope(b), scope(null, '2026-demo'),
    scope({ textContent: '{' }), scope(null, '/oops')];
  assert.equal(new Set(list).size, list.length);
  assert.equal(scope(a), scope(a, 'tracking'));
  assert.equal(scope(null), scope(null, ''));
});
