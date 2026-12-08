"""Google Takeout -> `youtube` and `google` sections of stats.json (EN & TR, JSON & HTML).

`google.search`: counts and distributions only; search query text is never stored.
`google.photos`: metadata counts from Google Photos JSON sidecars (photos themselves are never read).
`google.apps`: Play Store "Used" event counts (not screen time); system components filtered out.
"""

import re
from collections import Counter
from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.google.activity import hours_of, in_year, read_activity
from wrapped.google.photos import build_photos
from wrapped.google.youtube import build_youtube
from wrapped.reddit.build import _months
from wrapped.whatsapp.stats import NIGHT_HOURS

SEARCH_CANDIDATES = (
    Path("My Activity") / "Search" / "MyActivity.json",
    Path("My Activity") / "Search" / "MyActivity.html",
    Path("Etkinliğim") / "Arama" / "MyActivity.json",
    Path("Etkinliğim") / "Arama" / "Etkinliğim.html",
)
PLAY_CANDIDATES = (
    Path("My Activity") / "Google Play Store" / "MyActivity.json",
    Path("My Activity") / "Google Play Store" / "MyActivity.html",
    Path("Etkinliğim") / "Google Play Store" / "MyActivity.json",
    Path("Etkinliğim") / "Google Play Store" / "Etkinliğim.html",
)

# Merge alternate clients and store names (evaluated after cleaned_name() trimming)
APP_ALIASES = {
    "Vanced": "YouTube",
    "ReVanced": "YouTube",
    "app.morphe.android.youtube": "YouTube",
    "app.morphe.android.apps.youtube.music": "YouTube Music",
    "WhatsApp Messenger": "WhatsApp",
    "Brave Private Web Browser": "Brave",
    "Brave Hızlı Web Tarayıcı": "Brave",
    "Firefox Fast & Private Browser": "Firefox",
    "Firefox Hızlı ve Özel Tarayıcı": "Firefox",
    "Google Gemini on Wear OS": "Google Gemini",
    "Wear OS'te Google Gemini": "Google Gemini",
}
# OS/launcher components excluded from user-opened app rankings
SYSTEM_APPS = {
    "One UI Home",
    "Pixel Launcher",
    "Samsung Experience Home",
    "Samsung Experience Ana Ekranı",
    "Clock",
    "Permissions Controller",
    "Permission controller",
    "Captive Portal",
    "CaptivePortalLogin",
    "test_delete",
}
PACKAGE_RE = re.compile(r"^[a-z0-9_]+(\.[a-z0-9_]+)+$")
NAME_CUT_RE = re.compile(r"\s*(?::|,|\s[-–—]\s).*$")


def _first_existing(root: Path, candidates: tuple[Path, ...]) -> Path | None:
    for rel in candidates:
        p = root / rel
        if p.exists():
            return p
    return None


def cleaned_name(raw: str) -> str | None:
    """Shorten Play Store listing names ('Notein: Handwriting...' -> 'Notein'); return None for system apps."""
    raw = raw.strip()
    if raw in APP_ALIASES:
        return APP_ALIASES[raw]
    if raw in SYSTEM_APPS or PACKAGE_RE.match(raw):
        return None
    name = NAME_CUT_RE.sub("", raw).strip() or raw
    return APP_ALIASES.get(name, name)


def _busiest(days: Counter) -> dict | None:
    if not days:
        return None
    d, n = max(days.items(), key=lambda kv: (kv[1], -kv[0].toordinal()))
    return {"date": d.isoformat(), "count": n}


def _is_search(action: str) -> bool:
    return action.startswith("Searched for ") or action.endswith(" araması yaptınız")


def _used_app(action: str) -> str | None:
    for prefix in ("Used ", "Kullanıldı: "):
        if action.startswith(prefix):
            return action[len(prefix):]
    return None


def _search(path: Path, year: int, tz: ZoneInfo, report: dict) -> dict | None:
    records = in_year(read_activity(path, tz), year)
    searches = [r for r in records if _is_search(r["action"])]
    report["search_in_year"] = len(searches)
    if not searches:
        return None
    hours = hours_of(searches)
    days: Counter[date] = Counter(r["ts"].date() for r in searches)
    return {
        "total": len(searches),
        "months": _months([r["ts"] for r in searches]),
        "hours": hours,
        "night_activity": sum(hours[h] for h in NIGHT_HOURS),
        "active_days": len(days),
        "busiest_day": _busiest(days),
    }


def _apps(path: Path, year: int, tz: ZoneInfo, report: dict) -> dict | None:
    records = in_year(read_activity(path, tz), year)
    used = [(app, r) for r in records if (app := _used_app(r["action"])) is not None]
    named = [(cleaned_name(app), r) for app, r in used]
    kept = [(n, r) for n, r in named if n]
    report["app_events_in_year"], report["app_events_system"] = len(used), len(used) - len(kept)
    if not kept:
        return None
    counts = Counter(n for n, _ in kept)
    return {
        "events": len(kept),
        "apps": len(counts),
        "top_apps": [{"name": k, "count": v} for k, v in counts.most_common(5)],
        "months": _months([r["ts"] for _, r in kept]),
        "hours": hours_of([r for _, r in kept]),
    }


def build_google(google_dir: Path, cfg: dict, warnings: list[str]) -> tuple[dict | None, dict | None, dict]:
    """Return (youtube_section, google_section, report). Report contains counts only."""
    takeout = google_dir / "export" / "Takeout"
    photos_dir = google_dir / "photos"
    year = int(cfg["year"])
    tz = ZoneInfo(cfg["timezone"])

    if not takeout.is_dir():
        photos = build_photos(photos_dir, year, tz, warnings) if photos_dir.is_dir() else None
        if photos:
            return None, {"search": None, "apps": None, "photos": photos}, {"photos": photos["total"]}
        warnings.append("data/google/export/Takeout not found: youtube and google sections null")
        return None, None, {}

    # YouTube can merge multiple Google accounts: export/, export-2/, ...
    youtube, report = build_youtube(sorted(google_dir.glob("export*/Takeout")), cfg, warnings)

    search = apps = None
    search_file = _first_existing(takeout, SEARCH_CANDIDATES)
    if search_file is not None:
        search = _search(search_file, year, tz, report)
    else:
        warnings.append("Google: My Activity/Search not found: google.search null")

    play_file = _first_existing(takeout, PLAY_CANDIDATES)
    if play_file is not None:
        apps = _apps(play_file, year, tz, report)
    else:
        warnings.append("Google: My Activity/Google Play Store not found: google.apps null")

    photos = build_photos(photos_dir, year, tz, warnings)
    if photos:
        report["photos"] = photos["total"]
    google = {"search": search, "apps": apps, "photos": photos} if search or apps or photos else None
    return youtube, google, report
