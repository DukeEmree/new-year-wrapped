"""DEV STUB for pipeline/wrapped/web.py (lane A owns the real module).

Packaged as wrapped/web.py only while the real module is absent from the
worktree (see web/scripts/wrapped-py.mjs). Implements the shared contract
(scan / candidates / build, JSON string in/out) with stdlib-only logic so
the Pyodide worker can be exercised end to end: scan counts files,
candidates uses deliberately tiny parsers, and build returns a small
schema-shaped stats object plus one fake sticker written under out_dir.
Replace wholesale when lane A merges.
"""

import csv
import io
import json
import re
import zipfile
from collections import Counter
from pathlib import Path

_PLATFORMS = ("whatsapp", "instagram", "reddit", "google", "steam")
_WA_LINE_RE = re.compile(
    r"^(?:\[)?(\d{1,2})([./])(\d{1,2})\2(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AaPp][Mm]))?(?:\]|\s+-\s+)(.*)$"
)
_SENDER_RE = re.compile(r"^([^:\"]{1,80}?): (.*)$", re.S)


def _empty_platforms():
    return {p: {"status": "missing", "detail": {}} for p in _PLATFORMS}


def scan(data_dir):
    root = Path(data_dir)
    out = _empty_platforms()
    chats = root / "whatsapp" / "chats"
    zips = sorted(chats.glob("*.zip")) if chats.is_dir() else []
    if zips:
        out["whatsapp"] = {"status": "ready", "detail": {"chat_zips": len(zips), "format": "zip"}}
    ig_inbox = root / "instagram" / "export" / "your_instagram_activity" / "messages" / "inbox"
    dm = len(list(ig_inbox.glob("*/message_*.json")) + list(ig_inbox.glob("*/message_*.html"))) if ig_inbox.is_dir() else 0
    if dm:
        out["instagram"] = {"status": "ready", "detail": {"dm_files": dm}}
    rd = root / "reddit" / "export"
    csvs = list(rd.glob("*.csv")) if rd.is_dir() else []
    if csvs:
        out["reddit"] = {"status": "ready", "detail": {"csv_files": len(csvs), "format": "csv"}}
    takeout = root / "google" / "export" / "Takeout"
    photos = root / "google" / "photos"
    sidecars = len(list(photos.rglob("*.json"))) if photos.is_dir() else 0
    if takeout.is_dir() or sidecars:
        out["google"] = {"status": "ready", "detail": {"takeout": takeout.is_dir(), "photo_sidecars": sidecars}}
    steam = root / "steam"
    txts = list(steam.glob("*.txt")) if steam.is_dir() else []
    if txts:
        out["steam"] = {"status": "ready", "detail": {"txt_files": len(txts), "format": "txt"}}
    return json.dumps(out)


def _whatsapp_senders(chats_dir):
    common = None
    if not chats_dir.is_dir():
        return []
    for zp in sorted(chats_dir.glob("*.zip")):
        try:
            with zipfile.ZipFile(zp) as zf:
                txts = [n for n in zf.namelist() if n.lower().endswith(".txt")]
                if not txts:
                    continue
                raw = zf.read(txts[0]).decode("utf-8-sig", errors="replace")
        except Exception:
            continue
        senders = set()
        for line in raw.splitlines():
            m = _WA_LINE_RE.match(line)
            if m:
                sm = _SENDER_RE.match(m.group(9))
                if sm:
                    senders.add(sm.group(1).strip())
        common = senders if common is None else common & senders
    return sorted(common or [])


def _instagram_senders(export_dir):
    counts = Counter()
    inbox = export_dir / "your_instagram_activity" / "messages" / "inbox"
    if inbox.is_dir():
        for jf in inbox.glob("*/message_*.json"):
            try:
                data = json.loads(jf.read_text(encoding="utf-8"))
            except Exception:
                continue
            for msg in data.get("messages", []):
                name = msg.get("sender_name") or msg.get("sender")
                if name:
                    counts[name] += 1
    return [name for name, _ in counts.most_common(3)]


def _reddit_candidates(export_dir):
    path = export_dir / "chat_history.csv"
    if not path.is_file():
        return []
    counts = Counter()
    with open(path, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            name = (row.get("username") or "").strip().removeprefix("/u/")
            if name:
                counts[name] += 1
    top = counts.most_common(1)
    return [top[0][0]] if top else []


def candidates(data_dir, cfg_json):
    root = Path(data_dir)
    return json.dumps({
        "whatsapp": _whatsapp_senders(root / "whatsapp" / "chats"),
        "instagram": _instagram_senders(root / "instagram" / "export"),
        "reddit": _reddit_candidates(root / "reddit" / "export"),
    })


def _tiny_stats(year):
    hours = [0] * 24
    return {
        "schema_version": 1,
        "generated_at": "2026-12-31T23:59:00+00:00",
        "year": year,
        "whatsapp": None,
        "instagram": None,
        "reddit": None,
        "youtube": None,
        "google": None,
        "steam": None,
        "github": None,
        "overall": {
            "totals": {"messages": 0, "interactions": 0},
            "platforms": [],
            "hours": hours,
            "top_people": [],
        },
    }


def build(data_dir, cfg_json, out_dir, progress=None):
    cfg = json.loads(cfg_json or "{}")
    year = int(cfg.get("year", 2026))
    if progress is not None:
        progress("whatsapp", 0.2)
        progress("overall", 0.6)
    media_rel = "media/stickers/fake.webp"
    dest = Path(out_dir) / media_rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(b"RIFF\x1a\x00\x00\x00WEBPVP8 \x0e\x00\x00\x00" + bytes(14))
    if progress is not None:
        progress("done", 1.0)
    return json.dumps({
        "stats": _tiny_stats(year),
        "warnings": ["dev stub: real pipeline/wrapped/web.py not merged yet"],
        "media": [media_rel],
    })
