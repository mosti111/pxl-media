import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { GET, POST } from '../api/webhook.js';

process.env.META_VERIFY_TOKEN = 'vt';
process.env.META_APP_SECRET = 'sec';
process.env.IG_ACCESS_TOKEN = 'IGT';
process.env.IG_USER_ID = 'IG1';

test('GET answers the subscription check only with the right token', async () => {
  const ok = await GET(new Request('https://x/api/webhook?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=123'));
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), '123');
  const bad = await GET(new Request('https://x/api/webhook?hub.mode=subscribe&hub.verify_token=no&hub.challenge=123'));
  assert.equal(bad.status, 403);
});

test('POST rejects a bad signature and handles a signed event', async () => {
  const body = JSON.stringify({
    object: 'instagram',
    entry: [{ id: 'IG1', changes: [{ field: 'comments', value: { id: 'c1', text: 'ديمو', from: { id: 'u1' } } }] }],
  });
  const bad = await POST(new Request('https://x/api/webhook', { method: 'POST', body, headers: { 'x-hub-signature-256': 'sha256=00' } }));
  assert.equal(bad.status, 401);

  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(url);
    return { ok: true, status: 200, json: async () => ({ id: 'x' }) };
  };
  try {
    const sig = 'sha256=' + createHmac('sha256', 'sec').update(body).digest('hex');
    const res = await POST(new Request('https://x/api/webhook', { method: 'POST', body, headers: { 'x-hub-signature-256': sig } }));
    assert.equal(res.status, 200);
    assert.deepEqual(calls, ['https://graph.instagram.com/v23.0/IG1/messages', 'https://graph.instagram.com/v23.0/c1/replies']);
  } finally {
    globalThis.fetch = realFetch;
  }
});
