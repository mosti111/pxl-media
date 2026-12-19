import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { answerComment, extractComments, verifySignature, wantsDemo, DEFAULTS } from '../lib/core.js';

test('matches the keyword in its common spellings', () => {
  for (const t of ['ديمو', 'دمو', 'Demo', 'DEMO please', 'عايز ديمو 🙏', 'دِيمُو', 'ديــمو', 'ديموووو', 'الديمو', 'والديمو', 'ممكن الدمو؟', 'demooo']) {
    assert.equal(wantsDemo(t), true, t);
  }
});

test('does not match look-alike words', () => {
  for (const t of ['دموع', 'دموعي نزلت', 'demonstrate', 'democracy', 'تحفة', '', null, 'انت عم حسن ولا كمال؟']) {
    assert.equal(wantsDemo(t), false, String(t));
  }
});

test('verifies the Meta signature against the raw body', () => {
  const body = '{"object":"instagram"}';
  const sig = 'sha256=' + createHmac('sha256', 's3cret').update(body).digest('hex');
  assert.equal(verifySignature(body, sig, 's3cret'), true);
  assert.equal(verifySignature(body + ' ', sig, 's3cret'), false);
  assert.equal(verifySignature(body, sig, 'other'), false);
  assert.equal(verifySignature(body, undefined, 's3cret'), false);
  assert.equal(verifySignature(body, 'sha256=abc', 's3cret'), false);
  assert.equal(verifySignature(body, sig, undefined), false);
});

const igPayload = {
  object: 'instagram',
  entry: [
    {
      id: '17841436275940609',
      time: 1,
      changes: [
        { field: 'comments', value: { id: 'c1', text: 'ديمو', from: { id: 'u1', username: 'cafe_x' }, media: { id: 'm1' } } },
        { field: 'comments', value: { id: 'c2', text: 'بعتلك في الخاص 👀', from: { id: '17841436275940609', username: 'pxls.stu' } } },
      ],
    },
  ],
};

const fbPayload = {
  object: 'page',
  entry: [
    {
      id: 'p1',
      time: 1,
      changes: [
        { field: 'feed', value: { item: 'comment', verb: 'add', comment_id: 'fc1', message: 'demo', from: { id: 'u2', name: 'Sara' }, post_id: 'p1_9' } },
        { field: 'feed', value: { item: 'comment', verb: 'edited', comment_id: 'fc2', message: 'demo', from: { id: 'u2' } } },
        { field: 'feed', value: { item: 'reaction', verb: 'add', from: { id: 'u3' } } },
        { field: 'feed', value: { item: 'comment', verb: 'add', comment_id: 'fc3', message: 'ديمو', from: { id: 'p1' } } },
      ],
    },
  ],
};

test('extracts Instagram comments and skips our own', () => {
  const out = extractComments(igPayload, { igUserId: '17841436275940609' });
  assert.deepEqual(out.map((c) => c.commentId), ['c1']);
  assert.equal(out[0].platform, 'instagram');
});

test('extracts new Facebook Page comments only, skipping edits, reactions and the page itself', () => {
  const out = extractComments(fbPayload, { pageId: 'p1' });
  assert.deepEqual(out.map((c) => c.commentId), ['fc1']);
  assert.equal(out[0].platform, 'facebook');
});

test('ignores junk payloads', () => {
  assert.deepEqual(extractComments(null), []);
  assert.deepEqual(extractComments({ object: 'instagram' }), []);
  assert.deepEqual(extractComments({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: {} }] }] }), []);
});

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
    const r = responses.shift() ?? { ok: true, status: 200, data: { id: 'x' } };
    return { ok: r.ok, status: r.status, json: async () => r.data };
  };
  fn.calls = calls;
  return fn;
}

const cfg = { igToken: 'IGT', igUserId: 'IG1', pageToken: 'PGT', pageId: 'PG1', graphVersion: 'v23.0', publicReply: DEFAULTS.publicReply, privateReply: DEFAULTS.privateReply };

test('Instagram: sends one private reply then the public reply', async () => {
  const f = fakeFetch([]);
  const r = await answerComment({ platform: 'instagram', commentId: 'c1', text: 'ديمو' }, cfg, f);
  assert.equal(r.action, 'sent');
  assert.equal(r.publicReply, true);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].url, 'https://graph.instagram.com/v23.0/IG1/messages');
  assert.deepEqual(f.calls[0].body.recipient, { comment_id: 'c1' });
  assert.match(f.calls[0].body.message.text, /اسم المطعم/);
  assert.equal(f.calls[0].auth, 'Bearer IGT');
  assert.equal(f.calls[1].url, 'https://graph.instagram.com/v23.0/c1/replies');
  assert.equal(f.calls[1].body.message, 'بعتلك في الخاص 👀');
});

test('Facebook: uses the page endpoints and token', async () => {
  const f = fakeFetch([]);
  const r = await answerComment({ platform: 'facebook', commentId: 'fc1', text: 'demo' }, cfg, f);
  assert.equal(r.action, 'sent');
  assert.equal(f.calls[0].url, 'https://graph.facebook.com/v23.0/PG1/messages');
  assert.equal(f.calls[0].auth, 'Bearer PGT');
  assert.equal(f.calls[1].url, 'https://graph.facebook.com/v23.0/fc1/comments');
});

test('a failed private reply (e.g. a Meta retry of the same comment) posts no public reply', async () => {
  const f = fakeFetch([{ ok: false, status: 400, data: { error: { message: 'already replied' } } }]);
  const r = await answerComment({ platform: 'instagram', commentId: 'c1', text: 'ديمو' }, cfg, f);
  assert.equal(r.action, 'failed');
  assert.equal(r.error, 'already replied');
  assert.equal(f.calls.length, 1);
});

test('comments without the keyword send nothing', async () => {
  const f = fakeFetch([]);
  const r = await answerComment({ platform: 'instagram', commentId: 'c9', text: 'حلو اوي' }, cfg, f);
  assert.equal(r.action, 'ignored');
  assert.equal(f.calls.length, 0);
});

test('an empty PUBLIC_REPLY_TEXT turns the public reply off', async () => {
  const f = fakeFetch([]);
  const r = await answerComment({ platform: 'instagram', commentId: 'c1', text: 'ديمو' }, { ...cfg, publicReply: '' }, f);
  assert.equal(r.action, 'sent');
  assert.equal(r.publicReply, false);
  assert.equal(f.calls.length, 1);
});

test('a platform with no token is skipped, not crashed', async () => {
  const f = fakeFetch([]);
  const r = await answerComment({ platform: 'facebook', commentId: 'fc1', text: 'demo' }, { ...cfg, pageToken: undefined }, f);
  assert.equal(r.action, 'skipped');
  assert.equal(f.calls.length, 0);
});
