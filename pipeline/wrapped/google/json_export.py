"""Google Takeout JSON activity parser (YouTube history & My Activity)."""

import json
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.google.activity import parse_ts

_WATCH_PREFIXES = ("Watched ",)
_WATCH_SUFFIXES = (" adlı videoyu izlediniz",)


def _clean_watch_title(title: str) -> str:
    t = title.strip()
    for p in _WATCH_PREFIXES:
        if t.startswith(p):
            return t[len(p):].strip()
    for s in _WATCH_SUFFIXES:
        if t.endswith(s):
            return t[: -len(s)].strip()
    return t


def read_activity_json(path: Path, tz: ZoneInfo) -> list[dict]:
    """Parse a Google Takeout JSON array into normalized {product, ts, action, links} records."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        return []
    out = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        links: list[tuple[str, str]] = []
        title_url = item.get("titleUrl")
        subs = item.get("subtitles") or []
        if title_url or subs:
            links.append((str(title_url or ""), _clean_watch_title(title)))
        if subs and isinstance(subs[0], dict):
            links.append((str(subs[0].get("url") or ""), str(subs[0].get("name") or "")))
        out.append({
            "product": str(item.get("header") or "").strip(),
            "ts": parse_ts(str(item.get("time") or ""), tz),
            "action": title,
            "links": links,
        })
    return out
