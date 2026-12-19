# PXL «ديمو» auto-reply

A free, open replacement for ManyChat's one feature we need: when someone comments **«ديمو»** (or «دمو», "demo", «الديمو», with any diacritics or stretched letters) on PXL's Instagram or Facebook Page, it

1. sends **one private message** to the commenter through Meta's official [Private Replies](https://developers.facebook.com/docs/instagram-platform/private-replies/) API:
   «أهلاً! 👋 اسم المطعم أو الكافيه إيه، وفي أنهي مدينة؟ هنعملّك ديمو باسم مطعمك.»
2. then posts a short public reply under the comment: «بعتلك في الخاص 👀».

No database, no worker, no dependencies. One Vercel function (`api/webhook.js`), logic in `lib/core.js`, tests in `test/` (`npm test`).

## How it behaves

- Whole-word match only: «دموع» or "demonstrate" never trigger it.
- Our own comments (including our public reply) are skipped.
- Meta allows one private reply per comment. If Meta retries a webhook, the second private reply fails and the public reply is skipped too, so nobody gets a duplicate.
- Every request is checked against Meta's `X-Hub-Signature-256` with the app secret.
- TikTok has no comment-to-DM API; TikTok comments are answered by hand.

## Environment variables (set in Vercel, never in git)

| Name | What |
| --- | --- |
| `META_VERIFY_TOKEN` | Any random string; the same value goes in the Meta webhook settings. |
| `META_APP_SECRET` | Meta app → App settings → Basic → App secret. |
| `IG_ACCESS_TOKEN` | Instagram user access token for pxls.stu (Instagram API with Instagram Login), with `instagram_business_basic`, `instagram_business_manage_comments`, `instagram_business_manage_messages`. |
| `IG_USER_ID` | The Instagram professional account ID (pxls.stu: `17841436275940609`). |
| `FB_PAGE_TOKEN` | Page access token with `pages_manage_engagement`, `pages_messaging`, `pages_read_engagement` (optional: leave empty to answer Instagram only). |
| `FB_PAGE_ID` | The Facebook Page ID (optional, with the token). |
| `GRAPH_API_VERSION` | Optional, default `v23.0`. |
| `PRIVATE_REPLY_TEXT` / `PUBLIC_REPLY_TEXT` | Optional overrides. An empty `PUBLIC_REPLY_TEXT` turns the public reply off. |

## Setup

1. **Vercel:** new project from this repo, Root Directory `demo-reply`, Framework "Other". Set the variables above. The webhook URL is `https://<project>.vercel.app/api/webhook`; the privacy page is `https://<project>.vercel.app/privacy.html`.
2. **Meta app** (developers.facebook.com, by the account owner): create a Business app, add the Instagram product (Instagram API with Instagram Login), add `pxls.stu` as an Instagram tester and accept the invite in Instagram (Edit profile → Apps and websites → Tester invites). Generate the access token.
3. **Webhook:** callback URL above, verify token = `META_VERIFY_TOKEN`, subscribe to the `comments` field for Instagram (and `feed` for the Page if used).
4. **Go Live:** set the privacy policy and data deletion URL to the privacy page, then publish the app. Standard access is enough because the only account is our own, which has a role on the app; no App Review needed. Meta only delivers real comment events to a Live app.
5. **Test:** comment «ديمو» from another account on any PXL post; the DM and the public reply should arrive within seconds. Results show in Vercel logs as `demo_comment` lines.

## Tokens

Instagram user tokens last 60 days. Refresh before they expire (`GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=...`) and update `IG_ACCESS_TOKEN` in Vercel.
