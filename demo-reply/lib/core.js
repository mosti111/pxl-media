// Core logic for the «ديمو» auto-reply. No dependencies, no I/O except the
// injected `fetch`, so every piece can be tested without the network.

import { createHmac, timingSafeEqual } from 'node:crypto';

export const DEFAULTS = {
  graphVersion: 'v23.0',
  publicReply: 'بعتلك في الخاص 👀',
  privateReply:
    'أهلاً! 👋 اسم المطعم أو الكافيه إيه، وفي أنهي مدينة؟\nهنعملّك ديمو باسم مطعمك.',
};

// ---------- keyword matching ----------

const KEYWORDS = new Set(['ديمو', 'دمو', 'demo']);
const PREFIXES = ['وال', 'بال', 'فال', 'ال', 'و', 'ب', 'ف'];

/** Lowercase, drop Arabic diacritics and tatweel, unify alef/ya/ta marbuta forms, collapse repeated letters. */
export function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '') // tashkeel and Quranic marks
    .replace(/\u0640/g, '') // tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/(.)\1+/gu, '$1'); // "ديموووو" -> "ديمو", "demooo" -> "demo"
}

function tokenMatches(token) {
  if (KEYWORDS.has(token)) return true;
  for (const p of PREFIXES) {
    if (token.length > p.length && token.startsWith(p) && KEYWORDS.has(token.slice(p.length))) return true;
  }
  return false;
}

/** True when the comment asks for a demo: a whole word, so «دموع» (tears) or "demonstrate" never match. */
export function wantsDemo(text) {
  const tokens = normalize(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return tokens.some(tokenMatches);
}

// ---------- webhook signature ----------

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function verifySignature(rawBody, header, appSecret) {
  if (!appSecret || !header || !header.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  const given = header.slice('sha256='.length);
  if (given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(expected, 'hex'));
}

// ---------- payload parsing ----------

/**
 * Turns a webhook payload into a list of comments to answer.
 * Instagram (object "instagram", field "comments") and Facebook Page
 * (object "page", field "feed", item "comment", verb "add") are supported.
 * Own comments are skipped, so our own public reply never triggers itself.
 */
export function extractComments(payload, { igUserId, pageId } = {}) {
  const out = [];
  if (!payload || !Array.isArray(payload.entry)) return out;

  for (const entry of payload.entry) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};

      if (payload.object === 'instagram' && change.field === 'comments') {
        const fromId = v.from?.id;
        if (!v.id || fromId === igUserId || fromId === entry.id) continue;
        out.push({ platform: 'instagram', commentId: v.id, text: v.text ?? '', fromId, username: v.from?.username });
      }

      if (payload.object === 'page' && change.field === 'feed' && v.item === 'comment' && v.verb === 'add') {
        const fromId = v.from?.id;
        if (!v.comment_id || fromId === pageId || fromId === entry.id) continue;
        out.push({ platform: 'facebook', commentId: v.comment_id, text: v.message ?? '', fromId, username: v.from?.name });
      }
    }
  }
  return out;
}

// ---------- sending ----------

function endpoints(platform, cfg) {
  const v = cfg.graphVersion || DEFAULTS.graphVersion;
  if (platform === 'instagram') {
    return {
      base: `https://graph.instagram.com/${v}`,
      token: cfg.igToken,
      senderId: cfg.igUserId || 'me',
      replyPath: (id) => `${id}/replies`,
    };
  }
  return {
    base: `https://graph.facebook.com/${v}`,
    token: cfg.pageToken,
    senderId: cfg.pageId || 'me',
    replyPath: (id) => `${id}/comments`,
  };
}

async function postJson(fetchFn, url, token, body) {
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

/**
 * Answers one comment: the private message first, then the public reply.
 * Meta allows one private reply per comment, so when Meta retries a webhook
 * the second private reply fails and the public reply is skipped too:
 * nobody gets the same public comment twice.
 */
export async function answerComment(comment, cfg, fetchFn = fetch) {
  if (!wantsDemo(comment.text)) return { commentId: comment.commentId, platform: comment.platform, action: 'ignored' };

  const ep = endpoints(comment.platform, cfg);
  if (!ep.token) return { commentId: comment.commentId, platform: comment.platform, action: 'skipped', reason: 'no token configured' };

  const dm = await postJson(fetchFn, `${ep.base}/${ep.senderId}/messages`, ep.token, {
    recipient: { comment_id: comment.commentId },
    message: { text: cfg.privateReply || DEFAULTS.privateReply },
  });
  if (!dm.ok) {
    return {
      commentId: comment.commentId,
      platform: comment.platform,
      action: 'failed',
      step: 'private_reply',
      status: dm.status,
      error: dm.data?.error?.message,
    };
  }

  const publicText = cfg.publicReply ?? DEFAULTS.publicReply;
  if (!publicText) return { commentId: comment.commentId, platform: comment.platform, action: 'sent', publicReply: false };

  const pub = await postJson(fetchFn, `${ep.base}/${ep.replyPath(comment.commentId)}`, ep.token, { message: publicText });
  return {
    commentId: comment.commentId,
    platform: comment.platform,
    action: 'sent',
    publicReply: pub.ok,
    ...(pub.ok ? {} : { publicError: pub.data?.error?.message, publicStatus: pub.status }),
  };
}

/** Reads the configuration from environment variables. */
export function configFromEnv(env = process.env) {
  return {
    verifyToken: env.META_VERIFY_TOKEN,
    appSecret: env.META_APP_SECRET,
    igToken: env.IG_ACCESS_TOKEN,
    igUserId: env.IG_USER_ID,
    pageToken: env.FB_PAGE_TOKEN,
    pageId: env.FB_PAGE_ID,
    graphVersion: env.GRAPH_API_VERSION || DEFAULTS.graphVersion,
    privateReply: env.PRIVATE_REPLY_TEXT || DEFAULTS.privateReply,
    publicReply: env.PUBLIC_REPLY_TEXT ?? DEFAULTS.publicReply,
  };
}
