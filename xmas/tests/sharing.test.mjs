import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/share.js';
import { onRequestGet } from '../functions/api/share/[id].js';
import { LIMIT, ID, clean } from '../lib/gift.js';

const request = value => new Request('https://example.test/api/share', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value),
});
test('gift links expire even before storage cleanup runs', async () => {
  let object;
  const env = { GIFTS: {
    async put(name, body) { object = { name, body, uploaded: new Date() }; },
    async get(name) { return name === object.name ? object : undefined; },
  } };
  const created = await onRequestPost({env, request: request({ items: [], greeting: '冬日来信', theme: 'pine' })});
  assert.equal(created.status, 201);
  const params = await created.json();
  assert.match(params.id, ID);
  const gift = await onRequestGet({env, params});
  assert.match(gift.headers.get('cache-control'), /no-store/);
  assert.equal((await gift.json()).greeting, '冬日来信');
  object.uploaded = new Date(Date.now() - 30 * 86400000);
  assert.equal((await onRequestGet({env,params})).status,404);
});
test('invalid, unconfigured or oversized gifts are rejected', async () => {
  const env = { GIFTS: {} };
  assert.equal((await onRequestPost({env: {},request:request({})})).status,503);
  assert.equal((await onRequestPost({env,request:request({ items: [] })})).status,400);
  const huge = request({});
  huge.headers.set('content-length', String(LIMIT + 1));
  assert.equal((await onRequestPost({env,request:huge})).status,413);
  assert.equal(clean({items:[{blob:{type:'image/svg+xml',data:'dGVz'}}]}, 'x'), null);
  assert.equal(clean({items:Array(25).fill({})},'x'),null);
  const gift = clean({items:[], greeting:'  冬\n日  ',theme:'custom',palette:'no',settings:{music:true, camera:true}}, 'id');
  assert.equal(gift.greeting,'冬日');
  assert.equal(gift.theme,null);
  assert.deepEqual(gift.settings,{music:true});
});
