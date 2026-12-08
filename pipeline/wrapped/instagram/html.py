"""Instagram HTML export helpers: selectors, English/Turkish labels, and timestamp parsing.

Class names are Meta's generated export classes; if Meta changes them, update only this file.
"""

import re
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from selectolax.lexbor import LexborHTMLParser, LexborNode

RECORD = "div._a6-g"
RECORD_CLASS = "_a6-g"
CONTENT_CLASS = "_a6-p"
TIME_CLASS = "_a6-o"
HEADER_CLASS = "_a6-h"

OWNER_LABELS = {"Owner", "Sahibi"}
USERNAME_LABELS = {"Username", "Kullanıcı adı"}
GROUP_HEADERS = ("Participants", "Katılımcılar")

# Events inside DMs that should not be counted as messages
DM_EVENTS = [re.compile(p) for p in (
    r" joined the group\.$", r" left the group\.$",
    r"^Reacted .+ to your message$", r" reacted .+ to a message$",
    r"^Liked a message$",
)]
# Lines counted as messages whose placeholder text should not enter word frequency
DM_PLACEHOLDERS = [re.compile(p) for p in (
    r"sent an attachment\.$", r"^You sent an attachment\.$",
    r"sent a sticker\.$", r"^You sent a sticker\.$",
    r"bir dosya eki gönderdi\.$", r"^Bir dosya eki gönderdin\.$",
    r"bir çıkartma gönderdi\.$", r"^Bir çıkartma gönderdin\.$",
    r" sent a doodle\.",
)]
SHARE_RE = re.compile(r"^https?://(?:www\.)?instagram\.com/(reel|p)/")

# HTML export timestamps are rendered in US Pacific time even when labeled UTC
SOURCE_TZ = ZoneInfo("America/Los_Angeles")
MONTHS = {
    # English
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
    "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
    # Turkish
    "Oca": 1, "Şub": 2, "Nis": 4, "Haz": 6, "Tem": 7, "Ağu": 8, "Eyl": 9, "Eki": 10, "Kas": 11, "Ara": 12,
}
TS_RE = re.compile(r"^(\w{3}) (\d{1,2}), (\d{4}) (\d{1,2}):(\d{2}) (am|pm)$", re.I)
_MOJIBAKE = re.compile(r"[\xc2-\xdf][\x80-\xbf]|[\xe0-\xef][\x80-\xbf]{2}|[\xf0-\xf4][\x80-\xbf]{3}")


def parse_ts(text: str, tz: ZoneInfo) -> datetime | None:
    """'Dec 04, 2026 7:16 am' or 'Ara 04, 2026 7:16 am' (Pacific time) -> naive local time in `tz`."""
    m = TS_RE.match(text.strip())
    if not m or m.group(1) not in MONTHS:
        return None
    mon, day, year, hour, minute, ampm = m.groups()
    h = int(hour) % 12 + (12 if ampm.lower() == "pm" else 0)
    src = datetime(int(year), MONTHS[mon], int(day), h, int(minute), tzinfo=SOURCE_TZ)
    return src.astimezone(tz).replace(tzinfo=None)


def fix_text(s: str) -> str:
    """Repair UTF-8 text decoded as Latin-1 (common in Meta exports); leave clean strings untouched."""
    if not _MOJIBAKE.search(s):
        return s
    try:
        return s.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return s


def load(path: Path, warnings: list[str]) -> LexborHTMLParser | None:
    if not path.exists():
        warnings.append(f"Instagram: {path.name} not found")
        return None
    return LexborHTMLParser(path.read_bytes())


def _classes(node: LexborNode) -> list[str]:
    return (node.attributes.get("class") or "").split()


def records(tree: LexborHTMLParser | None, name: str, warnings: list[str]) -> list[LexborNode]:
    """Return outermost record blocks (excluding nested records)."""
    if tree is None:
        return []
    out = []
    for node in tree.css(RECORD):
        p = node.parent
        while p is not None and RECORD_CLASS not in _classes(p):
            p = p.parent
        if p is None:
            out.append(node)
    if not out:
        warnings.append(f"Instagram: no records found in {name}")
    return out


def child_divs(node: LexborNode) -> list[LexborNode]:
    return [c for c in node.iter() if c.tag == "div"]


def record_time(rec: LexborNode, tz: ZoneInfo) -> datetime | None:
    """Read timestamp from the time class first, falling back to the first date-like cell."""
    for node in rec.css(f"div.{TIME_CLASS}"):
        ts = parse_ts(node.text(strip=True), tz)
        if ts:
            return ts
    for node in rec.css("div, td"):
        if len(node.text(strip=True)) <= 25:
            ts = parse_ts(node.text(strip=True), tz)
            if ts:
                return ts
    return None


def owner(rec: LexborNode) -> str | None:
    """Extract account username from an 'Owner' / 'Sahibi' section."""
    for h2 in rec.css("h2"):
        if h2.text(strip=True) not in OWNER_LABELS:
            continue
        for tr in h2.parent.css("tr"):
            tds = [c for c in tr.iter() if c.tag == "td"]
            if len(tds) == 2 and tds[0].text(strip=True) in USERNAME_LABELS:
                return fix_text(tds[1].text(strip=True))
    return None
