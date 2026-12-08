#!/usr/bin/env python3
"""PXL unattended publisher.

Runs in GitHub Actions (see .github/workflows/publish.yml). Reads queue/*.json,
publishes due items to Instagram (Instagram API with Instagram Login) and
LinkedIn (Posts API: member profile, and the company page when a page token is
set), then writes the results back into the same JSON file.

Standard library only. Never prints a token.

Usage:
  python publisher/publish.py run      # publish everything that is due
  python publisher/publish.py check    # verify tokens and accounts, publish nothing
  python publisher/publish.py refresh-ig  # print a refreshed Instagram token to stdout (masked in logs)
"""
import datetime as dt
import glob
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUEUE_DIR = os.path.join(ROOT, "queue")
CONFIG = os.path.join(ROOT, "publisher", "config.json")
STATUS_FILE = os.path.join(ROOT, "status", "last-run.json")

IG_API = "https://graph.instagram.com/v23.0"
LI_API = "https://api.linkedin.com"
MAX_ATTEMPTS = 3

ENV = os.environ


def cfg():
    with open(CONFIG, encoding="utf-8") as f:
        return json.load(f)


def now_local(c):
    tz = dt.timezone(dt.timedelta(hours=c.get("utc_offset_hours", 3)))
    return dt.datetime.now(tz)


def log(*a):
    print(*a, flush=True)


# ---------------------------------------------------------------- HTTP

class ApiError(Exception):
    pass


def http(method, url, *, headers=None, data=None, json_body=None, raw=False, timeout=120):
    headers = dict(headers or {})
    body = None
    if json_body is not None:
        body = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"
    elif isinstance(data, dict):
        body = urllib.parse.urlencode(data).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif data is not None:
        body = data
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            payload = r.read()
            if raw:
                return r.status, dict(r.headers), payload
            return json.loads(payload) if payload.strip() else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:600]
        # never echo the URL: Instagram tokens travel in the query string
        raise ApiError(f"{method} {url.split('?')[0]} -> {e.code}: {detail}")


# ---------------------------------------------------------------- checks

def text_problems(item, c):
    probs = []
    texts = " ".join(str(item.get(k, "")) for k in ("caption_ig", "caption_li", "id"))
    texts += " " + " ".join(item.get("media", [])) + " " + str(item.get("linkedin_media", ""))
    low = texts.lower()
    for w in c["banned_words"]:
        if w.lower() in low:
            probs.append(f"banned word in text: {w}")
    for w in c.get("hold_terms", []):
        if w.lower() in low:
            probs.append(f"on hold (series paused): {w}")
    if not item.get("approved_exempt"):
        s = item.get("scores", {})
        for k in ("overall", "hook", "retention"):
            if (s.get(k) or 0) < 8:
                probs.append(f"score {k} below 8")
    return probs


def is_due(item, c, now):
    if item.get("status") not in ("queued", "partial"):
        return False
    try:
        d = dt.date.fromisoformat(item["date"])
        hh, mm = (int(x) for x in item.get("slot", "17:00").split(":"))
    except Exception:
        return False
    slot = dt.datetime(d.year, d.month, d.day, hh, mm, tzinfo=now.tzinfo)
    # due from 45 min before its slot (Actions cron can run early/late), and not
    # older than the stale limit (a missed day should not flood the feed later)
    return slot - dt.timedelta(minutes=45) <= now <= slot + dt.timedelta(hours=c.get("stale_hours", 20))


def public_url(c, path):
    if path.startswith("http"):
        return path
    return c["public_base"].rstrip("/") + "/" + urllib.parse.quote(path)


def local_path(path):
    if path.startswith("http"):
        base = cfg()["public_base"].rstrip("/") + "/"
        path = urllib.parse.unquote(path[len(base):]) if path.startswith(base) else None
        if path is None:
            return None
    p = os.path.join(ROOT, path)
    return p if os.path.isfile(p) else None


def read_media_bytes(path):
    lp = local_path(path)
    if lp:
        with open(lp, "rb") as f:
            return f.read()
    url = path if path.startswith("http") else public_url(cfg(), path)
    _, _, b = http("GET", url, raw=True, timeout=300)
    return b


# ---------------------------------------------------------------- Instagram

def ig_token():
    t = ENV.get("IG_ACCESS_TOKEN")
    if not t:
        raise ApiError("IG_ACCESS_TOKEN secret is not set")
    return t


def ig_user_id():
    return ENV.get("IG_USER_ID") or http("GET", f"{IG_API}/me?fields=user_id,username&access_token={ig_token()}")["user_id"]


def ig_wait(container_id):
    for _ in range(60):  # up to ~10 minutes for video processing
        r = http("GET", f"{IG_API}/{container_id}?fields=status_code,status&access_token={ig_token()}")
        code = r.get("status_code")
        if code == "FINISHED":
            return
        if code in ("ERROR", "EXPIRED"):
            raise ApiError(f"Instagram media processing {code}: {r.get('status')}")
        time.sleep(10)
    raise ApiError("Instagram media processing timed out")


def ig_container(uid, params):
    params = dict(params, access_token=ig_token())
    return http("POST", f"{IG_API}/{uid}/media", data=params)["id"]


def ig_publish(item, c):
    uid = ig_user_id()
    t = item["type"]
    media = [public_url(c, m) for m in item["media"]]
    cap = item.get("caption_ig", "")
    if t == "reel":
        p = {"media_type": "REELS", "video_url": media[0], "caption": cap, "share_to_feed": "true"}
        if item.get("cover"):
            p["cover_url"] = public_url(c, item["cover"])
        elif item.get("thumb_offset_ms") is not None:
            p["thumb_offset"] = str(item["thumb_offset_ms"])
        cid = ig_container(uid, p)
    elif t == "image":
        cid = ig_container(uid, {"image_url": media[0], "caption": cap})
    elif t == "carousel":
        kids = []
        for m in media:
            if m.lower().endswith(".mp4"):
                k = ig_container(uid, {"media_type": "VIDEO", "video_url": m, "is_carousel_item": "true"})
            else:
                k = ig_container(uid, {"image_url": m, "is_carousel_item": "true"})
            ig_wait(k)
            kids.append(k)
        cid = ig_container(uid, {"media_type": "CAROUSEL", "children": ",".join(kids), "caption": cap})
    elif t in ("story", "story_image", "story_video"):
        if media[0].lower().endswith(".mp4"):
            cid = ig_container(uid, {"media_type": "STORIES", "video_url": media[0]})
        else:
            cid = ig_container(uid, {"media_type": "STORIES", "image_url": media[0]})
    else:
        raise ApiError(f"type {t} not supported on Instagram")
    ig_wait(cid)
    mid = http("POST", f"{IG_API}/{uid}/media_publish", data={"creation_id": cid, "access_token": ig_token()})["id"]
    link = ""
    try:
        link = http("GET", f"{IG_API}/{mid}?fields=permalink&access_token={ig_token()}").get("permalink", "")
    except ApiError:
        pass
    return {"id": mid, "permalink": link}


# ---------------------------------------------------------------- LinkedIn

def li_headers(token, c):
    return {
        "Authorization": f"Bearer {token}",
        "LinkedIn-Version": ENV.get("LI_VERSION") or c.get("linkedin_version", "202610"),
        "X-Restli-Protocol-Version": "2.0.0",
    }


def li_member_urn(token):
    if ENV.get("LI_PERSON_URN"):
        return ENV["LI_PERSON_URN"]
    sub = http("GET", f"{LI_API}/v2/userinfo", headers={"Authorization": f"Bearer {token}"})["sub"]
    return f"urn:li:person:{sub}"


LITTLE_RESERVED = set("\\|{}@[]()<>#*_~")


def li_commentary(text):
    """Escape LinkedIn 'little text' and keep #hashtags as real hashtags."""
    out, i = [], 0
    while i < len(text):
        ch = text[i]
        if ch == "#":
            j = i + 1
            while j < len(text) and (text[j].isalnum() or text[j] == "_"):
                j += 1
            tag = text[i + 1:j]
            if tag:
                tag_esc = "".join("\\" + x if x in LITTLE_RESERVED else x for x in tag)
                out.append("{hashtag|\\#|" + tag_esc + "}")
                i = j
                continue
        out.append("\\" + ch if ch in LITTLE_RESERVED else ch)
        i += 1
    return "".join(out)


def li_upload_image(token, owner, data, c):
    h = li_headers(token, c)
    r = http("POST", f"{LI_API}/rest/images?action=initializeUpload", headers=h,
             json_body={"initializeUploadRequest": {"owner": owner}})["value"]
    http("PUT", r["uploadUrl"], headers={"Authorization": f"Bearer {token}"}, data=data, raw=True, timeout=300)
    return r["image"]


def li_upload_document(token, owner, data, c):
    h = li_headers(token, c)
    r = http("POST", f"{LI_API}/rest/documents?action=initializeUpload", headers=h,
             json_body={"initializeUploadRequest": {"owner": owner}})["value"]
    http("PUT", r["uploadUrl"], headers={"Authorization": f"Bearer {token}"}, data=data, raw=True, timeout=300)
    return r["document"]


def li_upload_video(token, owner, data, c):
    h = li_headers(token, c)
    init = http("POST", f"{LI_API}/rest/videos?action=initializeUpload", headers=h, json_body={
        "initializeUploadRequest": {"owner": owner, "fileSizeBytes": len(data),
                                    "uploadCaptions": False, "uploadThumbnail": False}})["value"]
    etags = []
    for ins in init["uploadInstructions"]:
        part = data[ins["firstByte"]:ins["lastByte"] + 1]
        _, hdrs, _ = http("PUT", ins["uploadUrl"], headers={"Content-Type": "application/octet-stream"},
                          data=part, raw=True, timeout=600)
        etags.append({k.lower(): v for k, v in hdrs.items()}.get("etag"))
    http("POST", f"{LI_API}/rest/videos?action=finalizeUpload", headers=h, json_body={
        "finalizeUploadRequest": {"video": init["video"], "uploadToken": init.get("uploadToken", ""),
                                  "uploadedPartIds": etags}})
    urn = init["video"]
    enc = urllib.parse.quote(urn, safe="")
    for _ in range(60):
        st = http("GET", f"{LI_API}/rest/videos/{enc}", headers=h).get("status")
        if st == "AVAILABLE":
            return urn
        if st == "PROCESSING_FAILED":
            raise ApiError("LinkedIn video processing failed")
        time.sleep(10)
    raise ApiError("LinkedIn video processing timed out")


def li_post(token, author, item, c):
    t = item["type"]
    if t.startswith("story"):
        raise ApiError("stories are Instagram only")
    src = item.get("linkedin_media") or item["media"][0]
    data = read_media_bytes(src)
    low = src.lower()
    title = item.get("li_title") or item.get("id", "PXL")
    if low.endswith(".mp4"):
        content = {"media": {"id": li_upload_video(token, author, data, c), "title": title}}
    elif low.endswith(".pdf"):
        content = {"media": {"id": li_upload_document(token, author, data, c), "title": title}}
    else:
        content = {"media": {"id": li_upload_image(token, author, data, c), "altText": item.get("alt_text", "")[:4000]}}
    body = {
        "author": author,
        "commentary": li_commentary(item.get("caption_li") or item.get("caption_ig", "")),
        "visibility": "PUBLIC",
        "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []},
        "content": content,
        "lifecycleState": "PUBLISHED",
        "isReshareDisabledByAuthor": False,
    }
    _, hdrs, _ = http("POST", f"{LI_API}/rest/posts", headers=li_headers(token, c), json_body=body, raw=True, timeout=120)
    urn = {k.lower(): v for k, v in hdrs.items()}.get("x-restli-id", "")
    return {"id": urn, "permalink": f"https://www.linkedin.com/feed/update/{urn}/" if urn else ""}


def li_member_publish(item, c):
    tok = ENV.get("LI_ACCESS_TOKEN")
    if not tok:
        raise ApiError("LI_ACCESS_TOKEN secret is not set")
    return li_post(tok, li_member_urn(tok), item, c)


def li_page_publish(item, c):
    tok = ENV.get("LI_ORG_ACCESS_TOKEN")
    org = ENV.get("LI_ORG_ID") or c.get("linkedin_org_id")
    if not tok or not org:
        raise ApiError("page token not set (needs LinkedIn Community Management API)")
    return li_post(tok, f"urn:li:organization:{org}", item, c)


PLATFORMS = {
    "instagram": ig_publish,
    "linkedin": li_member_publish,
    "linkedin_page": li_page_publish,
}


# ---------------------------------------------------------------- run

def run():
    c = cfg()
    now = now_local(c)
    summary = {"ran_at": now.isoformat(timespec="minutes"), "items": []}
    for path in sorted(glob.glob(os.path.join(QUEUE_DIR, "*.json"))):
        with open(path, encoding="utf-8") as f:
            item = json.load(f)
        if not is_due(item, c, now):
            continue
        name = os.path.basename(path)
        probs = text_problems(item, c)
        res = item.setdefault("results", {})
        if probs:
            item["status"] = "blocked"
            item["blocked_reason"] = "; ".join(probs)
            log(f"{name}: blocked: {item['blocked_reason']}")
        else:
            platforms = list(item.get("platforms", ["instagram", "linkedin"]))
            if "linkedin" in platforms and ENV.get("LI_ORG_ACCESS_TOKEN") and "linkedin_page" not in platforms \
                    and not item["type"].startswith("story") and item.get("page_too", True):
                platforms.append("linkedin_page")
            for p in platforms:
                r = res.get(p, {})
                if r.get("status") == "published" or r.get("attempts", 0) >= MAX_ATTEMPTS:
                    continue
                if p == "linkedin" and item["type"].startswith("story"):
                    continue
                try:
                    out = PLATFORMS[p](item, c)
                    res[p] = {"status": "published", "at": now_local(c).isoformat(timespec="minutes"), **out,
                              "attempts": r.get("attempts", 0) + 1}
                    log(f"{name}: {p} published {out.get('permalink', '')}")
                except Exception as e:  # keep going with the other platforms
                    res[p] = {"status": "failed", "error": str(e)[:500], "attempts": r.get("attempts", 0) + 1,
                              "at": now_local(c).isoformat(timespec="minutes")}
                    log(f"{name}: {p} FAILED: {str(e)[:300]}")
            states = [res.get(p, {}).get("status") for p in platforms
                      if not (p == "linkedin" and item["type"].startswith("story"))]
            if all(s == "published" for s in states):
                item["status"] = "published"
            elif all(res.get(p, {}).get("attempts", 0) >= MAX_ATTEMPTS or res.get(p, {}).get("status") == "published"
                     for p in platforms):
                item["status"] = "failed" if not any(s == "published" for s in states) else "partial-final"
            else:
                item["status"] = "partial"
        with open(path, "w", encoding="utf-8") as f:
            json.dump(item, f, ensure_ascii=False, indent=2)
            f.write("\n")
        summary["items"].append({"file": name, "status": item["status"], "results": res,
                                 "blocked_reason": item.get("blocked_reason")})
    os.makedirs(os.path.dirname(STATUS_FILE), exist_ok=True)
    with open(STATUS_FILE, "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
        f.write("\n")
    log(json.dumps(summary, ensure_ascii=False)[:3000])
    bad = [i for i in summary["items"] if i["status"] in ("failed", "blocked", "partial", "partial-final")]
    return 1 if bad else 0


def check():
    c = cfg()
    ok = True
    try:
        me = http("GET", f"{IG_API}/me?fields=user_id,username,account_type&access_token={ig_token()}")
        log(f"Instagram OK: @{me.get('username')} ({me.get('account_type')}), user_id {me.get('user_id')}")
    except Exception as e:
        ok = False
        log(f"Instagram NOT ready: {e}")
    try:
        tok = ENV.get("LI_ACCESS_TOKEN") or ""
        if not tok:
            raise ApiError("LI_ACCESS_TOKEN secret is not set")
        u = http("GET", f"{LI_API}/v2/userinfo", headers={"Authorization": f"Bearer {tok}"})
        log(f"LinkedIn profile OK: {u.get('name')} -> urn:li:person:{u.get('sub')}")
    except Exception as e:
        ok = False
        log(f"LinkedIn profile NOT ready: {e}")
    if ENV.get("LI_ORG_ACCESS_TOKEN"):
        try:
            org = ENV.get("LI_ORG_ID") or c.get("linkedin_org_id")
            http("GET", f"{LI_API}/rest/organizations/{org}", headers=li_headers(ENV["LI_ORG_ACCESS_TOKEN"], c))
            log(f"LinkedIn page OK: organization {org}")
        except Exception as e:
            ok = False
            log(f"LinkedIn page NOT ready: {e}")
    else:
        log("LinkedIn page: no page token yet (page gets a repost from the profile instead)")
    return 0 if ok else 1


def refresh_ig():
    r = http("GET", f"{IG_API.rsplit('/', 1)[0]}/refresh_access_token?grant_type=ig_refresh_token&access_token={ig_token()}")
    tok = r["access_token"]
    print(f"::add-mask::{tok}")
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f:
        f.write(f"token={tok}\n")
    log(f"Instagram token refreshed, valid for {int(r.get('expires_in', 0)) // 86400} days")
    return 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "run"
    sys.exit({"run": run, "check": check, "refresh-ig": refresh_ig}[cmd]())
