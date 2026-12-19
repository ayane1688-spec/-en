#!/usr/bin/env python3
"""グッズの簡易最新化。

goods-meta.json の最終更新から約20時間以上経っていたら、公式グッズの
日本版商品ページを確認して画像URLを更新し、締切（deadline）を過ぎた
期間限定品を除外する。新商品の追加や価格・在庫の完全な追随はできないため、
新着グッズの追加は goods.json を手動編集すること（README参照）。
"""
import concurrent.futures
import json
import os
import re
import sys
import urllib.request
from datetime import date, datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GOODS = os.path.join(ROOT, "goods.json")
META = os.path.join(ROOT, "goods-meta.json")
MIN_INTERVAL_HOURS = 20


def main():
    force = "--force" in sys.argv
    meta = {}
    if os.path.exists(META):
        try:
            meta = json.load(open(META, encoding="utf-8"))
        except Exception:
            meta = {}
    last = meta.get("updatedAt")
    if last and not force:
        age_h = (datetime.now(timezone.utc) -
                 datetime.fromisoformat(last.replace("Z", "+00:00"))).total_seconds() / 3600
        if age_h < MIN_INTERVAL_HOURS:
            print(f"goods: last update {age_h:.1f}h ago (<{MIN_INTERVAL_HOURS}h), skip")
            return
    raw = json.load(open(GOODS, encoding="utf-8"))
    goods = raw.get("goods", []) if isinstance(raw, dict) else raw
    today = date.today().isoformat()
    before = len(goods)
    goods = [g for g in goods if not (g.get("deadline") and g["deadline"] < today)]

    def refresh_image(g):
        url = g.get("urlJP")
        if not url or g.get("isCollab"):
            return g
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", "ignore")
            m = (re.search(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)"', html)
                 or re.search(r'<meta[^>]+content="([^"]+)"[^>]+property="og:image"', html))
            if m:
                g["image"] = m.group(1).replace("&amp;", "&")
        except Exception as e:
            print(f"goods image fail {url}: {e}", file=sys.stderr)
        return g

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        goods = list(ex.map(refresh_image, goods))
    updated_at = datetime.now(timezone.utc).isoformat()
    json.dump({"updatedAt": updated_at, "goods": goods},
              open(GOODS, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    json.dump({"updatedAt": updated_at},
              open(META, "w", encoding="utf-8"), indent=2)
    print(f"goods: {before} -> {len(goods)} items, refreshed")


if __name__ == "__main__":
    main()
