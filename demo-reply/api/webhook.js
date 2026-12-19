// Vercel function: https://<project>.vercel.app/api/webhook
// GET  = Meta's subscription check (hub.challenge).
// POST = comment events from Instagram and the Facebook Page.

import { answerComment, configFromEnv, extractComments, verifySignature } from '../lib/core.js';

export async function GET(request) {
  const cfg = configFromEnv();
  const params = new URL(request.url).searchParams;
  if (
    params.get('hub.mode') === 'subscribe' &&
    cfg.verifyToken &&
    params.get('hub.verify_token') === cfg.verifyToken
  ) {
    return new Response(params.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response('forbidden', { status: 403 });
}

export async function POST(request) {
  const cfg = configFromEnv();
  const raw = await request.text();

  if (!verifySignature(raw, request.headers.get('x-hub-signature-256'), cfg.appSecret)) {
    console.warn(JSON.stringify({ event: 'bad_signature' }));
    return new Response('bad signature', { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response('bad json', { status: 400 });
  }

  const comments = extractComments(payload, cfg);
  const results = [];
  for (const c of comments) {
    try {
      results.push(await answerComment(c, cfg));
    } catch (err) {
      results.push({ commentId: c.commentId, platform: c.platform, action: 'failed', error: String(err?.message ?? err) });
    }
  }
  for (const r of results) {
    if (r.action !== 'ignored') console.log(JSON.stringify({ event: 'demo_comment', ...r }));
  }

  // Always 200 once the signature is valid, so Meta does not keep retrying
  // events we have already handled or chose to ignore.
  return new Response('ok', { status: 200 });
}
