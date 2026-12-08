"""Google Photos JSON sidecars -> `google.photos`.

Counts only: capture timestamp, photo/video split (by filename extension), source app, and favorites.
Locations (geoData, geoDataExif), filenames, descriptions, people, and URLs are never written.
Actual photo and video files are never read; data/google/photos/ needs only .json sidecars.
"""

import json
from collections import Counter
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

VIDEO_EXT = {"mp4", "mov", "3gp", "mkv", "webm", "avi", "m4v"}

# Android package name -> display source label
SOURCES = {
    "com.sec.android.app.camera": "Camera",
    "com.google.android.GoogleCamera": "Camera",
    "com.android.camera": "Camera",
    "com.whatsapp": "WhatsApp",
    "com.instagram.android": "Instagram",
    "com.google.android.apps.docs": "Google Drive",
    "dji.mimo": "DJI Mimo",
    "com.android.systemui": "Screenshot",
    "com.google.android.youtube": "YouTube",
    "app.morphe.android.apps.youtube.music": "YouTube Music",
}


def _source(meta: dict) -> str:
    pkg = (meta.get("appSource") or {}).get("androidPackageName")
    if pkg:
        return SOURCES.get(pkg, "Other apps")
    origin = meta.get("googlePhotosOrigin") or {}
    if "fromSharedAlbum" in origin:
        return "Shared album"
    if "webUpload" in origin:
        return "Web upload"
    return "Other"


def _kind(title: str) -> str:
    ext = title.rsplit(".", 1)[-1].lower() if "." in title else ""
    return "video" if ext in VIDEO_EXT else "photo"


def build_photos(photos_dir: Path, year: int, tz: ZoneInfo, warnings: list[str]) -> dict | None:
    files = sorted(photos_dir.rglob("*.json")) if photos_dir.is_dir() else []
    if not files:
        warnings.append("data/google/photos is empty: google.photos null")
        return None
    kinds: Counter = Counter()
    sources: Counter = Counter()
    days: Counter = Counter()
    months = [0] * 12
    hours = [0] * 24
    favorites = skipped = 0
    for f in files:
        try:
            meta = json.loads(f.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            skipped += 1
            continue
        if not isinstance(meta, dict):
            skipped += 1
            continue
        taken = (meta.get("photoTakenTime") or meta.get("creationTime") or {}).get("timestamp")
        if not taken or "title" not in meta:
            skipped += 1  # non-item files such as album metadata.json
            continue
        ts = datetime.fromtimestamp(int(taken), tz).replace(tzinfo=None)
        if ts.year != year:
            continue
        kinds[_kind(meta["title"])] += 1
        sources[_source(meta)] += 1
        days[ts.date()] += 1
        months[ts.month - 1] += 1
        hours[ts.hour] += 1
        favorites += bool(meta.get("favorited"))
    total = sum(kinds.values())
    if not total:
        warnings.append(f"Google Photos: no items found in {year}: google.photos null")
        return None
    day, count = max(days.items(), key=lambda kv: (kv[1], -kv[0].toordinal()))
    return {
        "total": total,
        "photos": kinds["photo"],
        "videos": kinds["video"],
        "months": months,
        "hours": hours,
        "active_days": len(days),
        "busiest_day": {"date": day.isoformat(), "count": count},
        "sources": [{"name": n, "count": c} for n, c in sources.most_common()],
        "favorites": favorites,
    }
