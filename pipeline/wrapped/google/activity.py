"""Shared parser for Google Takeout "My Activity" / YouTube history (HTML and JSON, EN & TR)."""

import re
from datetime import datetime, timedelta, timezone
from html import unescape
from pathlib import Path
from zoneinfo import ZoneInfo

from selectolax.lexbor import LexborHTMLParser

from wrapped.instagram.html import MONTHS

# e.g. "4 Ara 2026 13:04:28 GMT+03:00", "4 Dec 2026, 13:04:28 GMT+03:00", "4 Dec 2026, 13:04:28 UTC"
_DMY_TS_RE = re.compile(
    r"^(\d{1,2}) (\w{3}) (\d{4}),? (\d{1,2}):(\d{2}):(\d{2})(?:\s*([AP]M))?\s+(?:GMT([+-])(\d{2}):(\d{2})|UTC)$",
    re.I,
)
# e.g. "Dec 4, 2026, 1:04:28 PM GMT+03:00" or "Dec 4, 2026, 1:04:28 PM UTC"
_MDY_TS_RE = re.compile(
    r"^(\w{3}) (\d{1,2}), (\d{4}),? (\d{1,2}):(\d{2}):(\d{2})(?:\s*([AP]M))?\s+(?:GMT([+-])(\d{2}):(\d{2})|UTC)$",
    re.I,
)
_TAG = re.compile(r"<[^>]+>")


def _to_hour(hour: int, ampm: str | None) -> int:
    if not ampm:
        return hour
    return hour % 12 + (12 if ampm.lower() == "pm" else 0)


def _tz_of(sign: str | None, oh: str | None, om: str | None) -> timezone:
    if not sign:
        return timezone.utc
    offset = timedelta(hours=int(oh), minutes=int(om)) * (1 if sign == "+" else -1)
    return timezone(offset)


def parse_ts(text: str, tz: ZoneInfo) -> datetime | None:
    """Parse Google Takeout HTML or ISO 8601 timestamp into naive local time in `tz`."""
    cleaned = text.replace("\u202f", " ").replace("\xa0", " ").strip()
    if not cleaned:
        return None

    m = _DMY_TS_RE.match(cleaned)
    if m and m.group(2) in MONTHS:
        d, mon, y, hh, mm, ss, ampm, sign, oh, om = m.groups()
        src = datetime(int(y), MONTHS[mon], int(d), _to_hour(int(hh), ampm), int(mm), int(ss), tzinfo=_tz_of(sign, oh, om))
        return src.astimezone(tz).replace(tzinfo=None)

    m = _MDY_TS_RE.match(cleaned)
    if m and m.group(1) in MONTHS:
        mon, d, y, hh, mm, ss, ampm, sign, oh, om = m.groups()
        src = datetime(int(y), MONTHS[mon], int(d), _to_hour(int(hh), ampm), int(mm), int(ss), tzinfo=_tz_of(sign, oh, om))
        return src.astimezone(tz).replace(tzinfo=None)

    # ISO 8601 (Google Takeout JSON exports)
    if "T" in cleaned:
        try:
            iso = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
            if iso.tzinfo is None:
                iso = iso.replace(tzinfo=timezone.utc)
            return iso.astimezone(tz).replace(tzinfo=None)
        except ValueError:
            return None
    return None


def read_activity(path: Path, tz: ZoneInfo) -> list[dict]:
    """Read HTML or JSON Takeout activity into normalized records: {product, ts, action, links: [(href, text)]}."""
    if path.suffix.lower() == ".json":
        from wrapped.google.json_export import read_activity_json
        return read_activity_json(path, tz)

    tree = LexborHTMLParser(path.read_text(encoding="utf-8"))
    out = []
    for cell in tree.css("div.outer-cell"):
        head = cell.css_first("p.mdl-typography--title")
        body = cell.css_first("div.content-cell.mdl-typography--body-1")
        if body is None:
            continue
        lines = [unescape(_TAG.sub("", p)).replace("\xa0", " ").replace("\u202f", " ").strip() for p in body.inner_html.split("<br>")]
        lines = [line for line in lines if line]
        out.append({
            "product": head.text(strip=True) if head else "",
            "ts": parse_ts(lines[-1], tz) if lines else None,
            "action": lines[0] if len(lines) > 1 else "",
            "links": [(a.attributes.get("href") or "", a.text(strip=True)) for a in body.css("a")],
        })
    return out


def in_year(records: list[dict], year: int) -> list[dict]:
    return [r for r in records if r["ts"] and r["ts"].year == year]


def hours_of(records: list[dict]) -> list[int]:
    out = [0] * 24
    for r in records:
        out[r["ts"].hour] += 1
    return out
