import { clean, json, key, LIMIT, newId } from '../../lib/gift.js';

/** 收下一棵树的照片、视频和音乐，存成一份礼物，返回它的编号 */
export async function onRequestPost({ request, env }) {
  const declared = Number(request.headers.get('content-length'));
  if (declared > LIMIT) return json({ error: 'too-large' }, 413);
  if (!env.GIFTS) return json({ error: 'sharing-disabled' }, 503);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    return json({ error: 'invalid-type' }, 415);
  if (!request.body) return json({ error: 'bad-request' }, 400);
  // Count bytes before decoding, including when Content-Length is absent.
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  const chunks = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > LIMIT) {
      await reader.cancel();
      return json({ error: 'too-large' }, 413);
    }
    chunks.push(decoder.decode(value, { stream: true }));
  }
  chunks.push(decoder.decode());

  let input;
  try {
    input = JSON.parse(chunks.join(''));
  } catch {
    return json({ error: 'bad-request' }, 400);
  }
  const id = newId();
  const gift = clean(input, id);
  if (!gift) return json({ error: 'bad-request' }, 400);

  await env.GIFTS.put(key(id), JSON.stringify(gift), {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
  });
  return json({ id }, 201);
}
