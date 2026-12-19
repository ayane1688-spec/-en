#!/usr/bin/env python3
"""NIJISANJI EN全チャンネルの配信情報をAPIキーなしで取得し data.json を生成する。
方式: YouTube Web版の非公式API (Innertube) + RSS。2026-12-19に実測検証済み。
失敗したチャンネルは前回 data.json のデータを残す。
"""
import concurrent.futures
import gzip
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
CLIENT_VERSION = "2.20251219.01.00"
CONTEXT = {"client": {"clientName": "WEB", "clientVersion": CLIENT_VERSION,
                      "hl": "en", "gl": "JP",
                      "timeZone": "Asia/Tokyo", "utcOffsetMinutes": 540}}
TAB_PARAMS = {
    "videos": "EgZ2aWRlb3PyBgQKAjoA",
    "shorts": "EgZzaG9ydHPyBgUKA5oBAA%3D%3D",
    "live": "EgdzdHJlYW1z8gYECgJ6AA%3D%3D",
}
COVER_RE = re.compile(
    r"(cover|歌ってみた|original song|オリジナル曲|music video|official mv|"
    r"【mv】|\bmv\b|new song|debut song|3d concert|live concert)", re.I)
UPCOMING_MAX_DAYS = 14
PER_CHANNEL_KEEP = 24


def innertube(path, body):
    req = urllib.request.Request(
        f"https://www.youtube.com/youtubei/v1/{path}?prettyPrint=false",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "User-Agent": UA,
                 "Accept-Language": "en-US,en;q=0.9",
                 "Accept-Encoding": "gzip",
                 "Origin": "https://www.youtube.com",
                 "Referer": "https://www.youtube.com/",
                 "X-YouTube-Client-Name": "1",
                 "X-YouTube-Client-Version": CLIENT_VERSION},
        method="POST")
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
        if r.headers.get("Content-Encoding") == "gzip":
            raw = gzip.decompress(raw)
        return json.loads(raw)


def walk(o, key, out):
    if isinstance(o, dict):
        if key in o:
            out.append(o[key])
        for v in o.values():
            walk(v, key, out)
    elif isinstance(o, list):
        for v in o:
            walk(v, key, out)


def parse_count(text):
    if not text:
        return None
    m = re.match(r"([\d.,]+)([KMB]?)", text)
    if not m:
        return None
    n = float(m.group(1).replace(",", ""))
    mult = {"": 1, "K": 1000, "M": 1000000, "B": 1000000000}[m.group(2)]
    return int(n * mult)


def approx_published(flat):
    now = datetime.now(timezone.utc)
    for t in flat:
        m = re.search(r"(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago", t or "")
        if m:
            n, unit = int(m.group(1)), m.group(2)
            delta = {"second": timedelta(seconds=n), "minute": timedelta(minutes=n),
                     "hour": timedelta(hours=n), "day": timedelta(days=n),
                     "week": timedelta(weeks=n), "month": timedelta(days=30 * n),
                     "year": timedelta(days=365 * n)}[unit]
            return (now - delta).isoformat()
    return None


def parse_lockup(item):
    lm = item.get("metadata", {}).get("lockupMetadataViewModel", {})
    flat = []
    for row in (lm.get("metadata", {}).get("contentMetadataViewModel", {})
                  .get("metadataRows", [])):
        flat += [p.get("text", {}).get("content") for p in row.get("metadataParts", [])]
    tv = item.get("contentImage", {}).get("thumbnailViewModel", {})
    srcs = tv.get("image", {}).get("sources", [])
    badges = []
    for ov in tv.get("overlays", []):
        for b in ov.get("thumbnailBottomOverlayViewModel", {}).get("badges", []):
            bv = b.get("thumbnailBadgeViewModel", {})
            badges.append({"text": bv.get("text"), "style": bv.get("badgeStyle")})
    duration = next((b["text"] for b in badges
                     if b.get("text") and re.fullmatch(r"\d+:\d{2}(:\d{2})?", b["text"])), None)
    return {"videoId": item.get("contentId"),
            "title": lm.get("title", {}).get("content") or "",
            "flat": [t for t in flat if t],
            "thumbnail": srcs[-1]["url"] if srcs else None,
            "badges": badges, "isShort": False, "duration": duration}


def header_avatar(d):
    """チャンネルヘッダーのアイコンURL（最大サイズ）を返す。無ければNone。"""
    hdr = (d.get("header", {}).get("pageHeaderRenderer", {})
             .get("content", {}).get("pageHeaderViewModel", {}))
    srcs = (hdr.get("image", {}).get("decoratedAvatarViewModel", {})
              .get("avatar", {}).get("avatarViewModel", {})
              .get("image", {}).get("sources", []))
    urls = [s["url"] for s in srcs if s.get("url")]
    if not urls:
        return None
    # 表示用に少し大きめへ（googleusercontentのサイズ指定を差し替え）
    return re.sub(r"=s\d+-", "=s176-", urls[-1])


def browse_tab(channel_id, tab):
    d = innertube("browse", {"context": CONTEXT, "browseId": channel_id,
                             "params": TAB_PARAMS[tab]})
    avatar = header_avatar(d)
    if tab == "shorts":
        out = []
        walk(d, "shortsLockupViewModel", out)
        items = []
        for item in out:
            vid = (item.get("entityId") or "").replace("shorts-shelf-item-", "")
            om = item.get("overlayMetadata", {})
            srcs = (item.get("thumbnailViewModel", {}).get("thumbnailViewModel", {})
                      .get("image", {}).get("sources", []))
            parts = om.get("secondRow", {}).get("metadataParts", [])
            views = parts[0].get("text", {}).get("content") if parts else None
            items.append({"videoId": vid,
                          "title": om.get("primaryText", {}).get("content") or "",
                          "flat": [views] if views else [],
                          "thumbnail": srcs[0]["url"] if srcs else None,
                          "badges": [], "isShort": True, "status": "video",
                          "viewers": parse_count(views)})
        return items, avatar
    out = []
    walk(d, "lockupViewModel", out)
    items = [parse_lockup(i) for i in out if i.get("contentId")]
    for v in items:
        badge = v["badges"][0] if v["badges"] else {}
        if tab == "live" and badge.get("style") == "THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE":
            v["status"] = "live"
            m = re.match(r"([\d.,]+[KMB]?)\s+watching", v["flat"][0]) if v["flat"] else None
            v["viewers"] = parse_count(m.group(1)) if m else None
        elif tab == "live" and badge.get("text") == "Upcoming":
            v["status"] = "upcoming"
            v["viewers"] = None
        elif tab == "live":
            v["status"] = "ended"
            v["viewers"] = parse_count(v["flat"][0]) if v["flat"] else None
            v["publishedAt"] = approx_published(v["flat"])
        else:
            v["status"] = "video"
            v["viewers"] = parse_count(v["flat"][0]) if v["flat"] else None
            v["publishedAt"] = approx_published(v["flat"])
    return items, avatar


def player_details(video_id):
    d = innertube("player", {"context": CONTEXT, "videoId": video_id})
    mf = d.get("microformat", {}).get("playerMicroformatRenderer", {})
    lbd = mf.get("liveBroadcastDetails") or {}
    return {"startTimestamp": lbd.get("startTimestamp"),
            "publishDate": mf.get("publishDate")}


def rss(channel_id):
    ns = {"a": "http://www.w3.org/2005/Atom",
          "yt": "http://www.youtube.com/xml/schemas/2015",
          "media": "http://search.yahoo.com/mrss/"}
    req = urllib.request.Request(
        f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}",
        headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
        if r.headers.get("Content-Encoding") == "gzip":
            raw = gzip.decompress(raw)
    root = ET.fromstring(raw)
    out = {}
    for e in root.findall("a:entry", ns):
        vid = e.findtext("yt:videoId", namespaces=ns)
        stats = e.find("media:group/media:community/media:statistics", ns)
        out[vid] = {"published": e.findtext("a:published", namespaces=ns),
                    "viewCount": int(stats.get("views")) if stats is not None else None}
    return out


def fetch_channel(ch, all_names):
    cid = ch["channelId"]
    live_tab, avatar = browse_tab(cid, "live")
    videos_tab, avatar2 = browse_tab(cid, "videos")
    shorts_tab, avatar3 = browse_tab(cid, "shorts")
    avatar = avatar or avatar2 or avatar3
    try:
        rss_map = rss(cid)
    except Exception:
        rss_map = {}
    merged = {}
    for v in live_tab + videos_tab + shorts_tab:
        if not v["videoId"]:
            continue
        prev = merged.get(v["videoId"])
        if prev is None or (prev["status"] == "video" and v["status"] != "video"):
            keep_short = bool(prev and prev.get("isShort")) or v.get("isShort")
            merged[v["videoId"]] = v
            v["isShort"] = keep_short
        elif v.get("isShort"):
            prev["isShort"] = True
    now = datetime.now(timezone.utc)
    out = []
    for v in merged.values():
        if v["status"] in ("live", "upcoming"):
            try:
                p = player_details(v["videoId"])
                if v["status"] == "live":
                    v["actualStart"] = p["startTimestamp"]
                else:
                    v["scheduledStart"] = p["startTimestamp"]
                if p.get("publishDate"):
                    v["publishedAt"] = p["publishDate"]
            except Exception:
                pass
        if v["status"] == "upcoming" and v.get("scheduledStart"):
            try:
                sched = datetime.fromisoformat(v["scheduledStart"].replace("Z", "+00:00"))
                if sched > now + timedelta(days=UPCOMING_MAX_DAYS):
                    continue
            except ValueError:
                pass
        r = rss_map.get(v["videoId"])
        if r:
            if r["published"] and v["status"] not in ("live", "upcoming"):
                v["publishedAt"] = r["published"]
            if v.get("viewers") is None and r["viewCount"] is not None and v["status"] not in ("live", "upcoming"):
                v["viewers"] = r["viewCount"]
        title = v["title"]
        v["isCover"] = bool(COVER_RE.search(title))
        others = [n for n in all_names if n != ch["name"] and n.lower() in title.lower()]
        v["collabWith"] = others
        v["isCollab"] = bool(others) or bool(re.search(r"\bcollab\b|コラボ", title, re.I))
        v["channelId"] = cid
        v["channelName"] = ch["name"]
        v.pop("flat", None)
        v.pop("badges", None)
        out.append(v)
    def sort_key(v):
        rank = {"live": 0, "upcoming": 1, "ended": 2, "video": 2}[v["status"]]
        if v["status"] in ("live", "upcoming"):
            return (rank, 0)
        ts = v.get("publishedAt") or v.get("actualStart") or "1970-01-01T00:00:00+00:00"
        try:
            return (rank, -datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp())
        except ValueError:
            return (rank, 0)
    out.sort(key=sort_key)
    keep = [v for v in out if v["status"] in ("live", "upcoming")]
    rest = [v for v in out if v["status"] not in ("live", "upcoming")][:PER_CHANNEL_KEEP]
    return keep + rest, avatar


def main():
    channels = json.load(open(os.path.join(ROOT, "channels.json"), encoding="utf-8"))
    if isinstance(channels, dict):
        channels = channels.get("channels", [])
    prev_path = os.path.join(ROOT, "data.json")
    prev_by_channel = {}
    prev_avatars = {}
    if os.path.exists(prev_path):
        try:
            prev = json.load(open(prev_path, encoding="utf-8"))
            for v in prev.get("videos", []):
                prev_by_channel.setdefault(v.get("channelId"), []).append(v)
            for c in prev.get("channels", []):
                if c.get("avatar"):
                    prev_avatars[c.get("channelId")] = c["avatar"]
        except Exception:
            pass
    all_names = [c["name"] for c in channels]
    videos, failed = [], []
    avatars = dict(prev_avatars)
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(fetch_channel, ch, all_names): ch for ch in channels}
        for fut in concurrent.futures.as_completed(futs):
            ch = futs[fut]
            try:
                ch_videos, avatar = fut.result()
                videos += ch_videos
                if avatar:
                    avatars[ch["channelId"]] = avatar
                print(f"OK {ch['name']}", file=sys.stderr)
            except Exception as e:
                failed.append(ch["name"])
                videos += prev_by_channel.get(ch["channelId"], [])
                print(f"FAIL {ch['name']}: {e}", file=sys.stderr)
    channels = [{**c, **({"avatar": avatars[c["channelId"]]}
                          if avatars.get(c["channelId"]) else {})}
                for c in channels]
    data = {"updatedAt": datetime.now(timezone.utc).isoformat(),
            "channels": channels, "videos": videos, "failedChannels": failed}
    with open(prev_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    live = sum(1 for v in videos if v["status"] == "live")
    upcoming = sum(1 for v in videos if v["status"] == "upcoming")
    print(f"videos={len(videos)} live={live} upcoming={upcoming} failed={failed}")


if __name__ == "__main__":
    main()
