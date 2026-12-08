# Publish queue

One JSON file per post, named `<YYYY-MM-DD>-<slot HHMM>-<short-name>.json`.
The "PXL daily post" run writes these; GitHub Actions publishes them at their
slot (Istanbul time) and writes the results back into the same file.

```json
{
  "id": "2026-12-09-hassan-reel",
  "date": "2026-12-09",
  "slot": "17:00",
  "type": "reel",                 // reel | image | carousel | story | document (LinkedIn PDF)
  "platforms": ["instagram", "linkedin"],
  "media": ["2026-12-09/hassan-vo.mp4"],      // paths in this repo (or full URLs); carousel = several
  "cover": "2026-12-09/hassan-cover.jpg",     // reels only, optional
  "linkedin_media": "2026-12-09/hassan-vo.mp4", // optional; a .pdf for carousels
  "li_title": "عم حسن",                         // video/document title on LinkedIn
  "caption_ig": "...",
  "caption_li": "...",
  "scores": {"overall": 9, "hook": 8, "retention": 8},
  "approved_exempt": false,       // true only for finished videos he approved
  "status": "queued"
}
```

Status values written back: `published`, `partial` (one platform failed, retried
next run, max 3 tries), `partial-final`, `failed`, `blocked` (banned word, low
score or a paused series). `results` holds ids and links per platform.
The LinkedIn company page is posted to automatically once `LI_ORG_ACCESS_TOKEN`
exists; set `"page_too": false` on an item to skip the page.
