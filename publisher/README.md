# PXL publisher (no browser, no PC)

GitHub Actions publishes the posts in `queue/` at their slot through the official
APIs: Instagram (Instagram API with Instagram Login) and LinkedIn (Posts,
Images, Videos and Documents APIs). Nothing runs on his PC and nothing logs in
through a browser.

| Secret / variable | What | Lifetime |
|---|---|---|
| `IG_ACCESS_TOKEN` (secret) | Instagram long-lived token for @pxls.stu | 60 days, renewed weekly by `refresh-instagram-token.yml` |
| `GH_SECRETS_PAT` (secret) | fine-grained GitHub token, this repo only, "Secrets: read and write" | up to 1 year |
| `LI_ACCESS_TOKEN` (secret) | LinkedIn member token, scopes `openid profile w_member_social` | 60 days: regenerate in LinkedIn's token generator |
| `LI_ORG_ACCESS_TOKEN` (secret, later) | page token with `w_organization_social` (Community Management API, needs LinkedIn's approval) | 60 days + refresh |
| `LI_ORG_ID` (variable, later) | PXL Software page id | |
| `PUBLISHER_ENABLED` (variable) | `true` turns on the scheduled runs | |

Test: Actions → "Publish queued posts" → Run workflow → mode `check`.
