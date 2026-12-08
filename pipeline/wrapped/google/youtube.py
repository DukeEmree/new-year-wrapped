"""Build the `youtube` section of stats.json from Google Takeout (English or Turkish, JSON or HTML).

Video titles (outside music songs), search queries, and comment texts are never written to stats.json.
Artist, song, and channel names are public metadata and are included.
"""

import csv
import re
from collections import Counter
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.google.activity import hours_of, in_year, read_activity
from wrapped.reddit.build import _months
from wrapped.whatsapp.stats import NIGHT_HOURS, longest_streak

YT_DIRS = ("YouTube and YouTube Music", "YouTube ve YouTube Music")
WATCH_CANDIDATES = (
    Path("history") / "watch-history.json",
    Path("history") / "watch-history.html",
    Path("geçmiş") / "izleme geçmişi.json",
    Path("geçmiş") / "izleme geçmişi.html",
)
SEARCH_CANDIDATES = (
    Path("history") / "search-history.json",
    Path("history") / "search-history.html",
    Path("geçmiş") / "arama geçmişi.json",
    Path("geçmiş") / "arama geçmişi.html",
)
COMMENT_DIRS = ("comments", "yorumlar")
COMMENT_TS_COLS = ("Comment Create Timestamp", "Yorumun Oluşturulma Zaman Damgası")
ACTIVITY_CANDIDATES = (
    Path("My Activity") / "YouTube" / "MyActivity.json",
    Path("My Activity") / "YouTube" / "MyActivity.html",
    Path("Etkinliğim") / "YouTube" / "MyActivity.json",
    Path("Etkinliğim") / "YouTube" / "Etkinliğim.html",
)

MUSIC = "YouTube Music"
VIDEO_ID_RE = re.compile(r"[?&]v=([\w-]{11})")


def _first_existing(root: Path, candidates: tuple[Path, ...]) -> Path | None:
    for rel in candidates:
        p = root / rel
        if p.exists():
            return p
    return None


def _yt_root(takeout: Path) -> Path | None:
    for d in YT_DIRS:
        p = takeout / d
        if p.is_dir():
            return p
    return None


def artist_name(channel: str) -> str:
    """'Coldplay - Topic' / 'ArtistVEVO' -> artist name."""
    name = channel.removesuffix(" - Topic")
    if name.endswith("VEVO") and len(name) > 4:
        name = name[:-4]
    return name.strip()


SPLIT_RE = re.compile(r"^(.+?)\s+[-–—]\s+(.+)$|^([^:]+?):\s+(.+)$")
NOISE_RE = re.compile(r"\s*[\[(][^\])]*\b(official|lyrics?|video|audio|klip|clip|visuali[sz]er)\b[^\])]*[\])]", re.I)


def song_of(title: str, channel: str) -> tuple[str, str]:
    """Return (song, artist). Topic channels use title as song; other channels split 'Artist - Song'."""
    clean = NOISE_RE.sub("", title).strip()
    if not channel.endswith(" - Topic"):
        m = SPLIT_RE.match(clean)
        if m:
            artist, song = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
            return song.strip(), artist.strip()
    return clean, artist_name(channel)


def count_comments(folder: Path, year: int, tz: ZoneInfo) -> int:
    """Read only creation timestamps from YouTube comment CSVs; comment text is never stored."""
    n = 0
    for f in sorted(folder.glob("*.csv")):
        with open(f, encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                raw = next((row.get(col) for col in COMMENT_TS_COLS if row.get(col)), "") or ""
                raw = raw.replace("Z", "+00:00")
                try:
                    t = datetime.fromisoformat(raw).astimezone(tz)
                except ValueError:
                    continue
                n += t.year == year
    return n


def _ranked(c: Counter, n: int = 5) -> list[dict]:
    return [{"name": k, "count": v} for k, v in c.most_common(n)]


def _votes(records: list[dict]) -> dict:
    """My Activity / YouTube: likes, dislikes, and community poll votes (titles ignored)."""
    out = {"liked": 0, "disliked": 0, "poll_votes": 0}
    for r in records:
        a = r["action"]
        if a.startswith("Liked ") or a.startswith("Beğendiniz "):
            out["liked"] += 1
        elif a.startswith("Disliked ") or a.startswith("Beğenmediniz "):
            out["disliked"] += 1
        elif a.startswith("Voted on ") or a.endswith("yayınına oy verildi") or a.endswith("yayına oy verdiniz"):
            out["poll_votes"] += 1
    return out


def build_youtube(takeouts: list[Path], cfg: dict, warnings: list[str]) -> tuple[dict | None, dict]:
    """Return (section, report). Merges watch/search/comment/vote history across multiple Google Takeouts."""
    report: dict = {"accounts": 0}
    pairs: list[tuple[Path, Path]] = []
    for t in takeouts:
        yr = _yt_root(t)
        if yr is None:
            continue
        watch_file = _first_existing(yr, WATCH_CANDIDATES)
        if watch_file is not None:
            pairs.append((yr, watch_file))
    if not pairs:
        warnings.append("Google: YouTube watch history not found: youtube section null")
        return None, report
    year = int(cfg["year"])
    tz = ZoneInfo(cfg["timezone"])

    watched: list[dict] = []
    for _, wf in pairs:
        watched += read_activity(wf, tz)
    report["accounts"] = len(pairs)
    report["watch_parsed"] = len(watched)
    report["watch_bad_dates"] = sum(1 for w in watched if w["ts"] is None)
    watched = in_year(watched, year)
    # Deduplicate overlapping exports by (timestamp, URL)
    seen: set = set()
    unique = []
    for w in watched:
        key = (w["ts"], w["links"][0][0] if w["links"] else None)
        if key not in seen:
            seen.add(key)
            unique.append(w)
    report["watch_duplicates"] = len(watched) - len(unique)
    watched = unique
    report["watch_in_year"] = len(watched)
    if not watched:
        warnings.append(f"YouTube: no watch history entries in {year}: youtube section null")
        return None, report
    for w in watched:
        links = w["links"]
        m = VIDEO_ID_RE.search(links[0][0]) if links else None
        w["video"] = m.group(1) if m else None
        w["title"] = links[0][1] if links else None
        w["channel"] = links[1][1] if len(links) > 1 else None

    music = [w for w in watched if w["product"] == MUSIC]
    video = [w for w in watched if w["product"] != MUSIC]
    times = [w["ts"] for w in watched]
    hours = hours_of(watched)

    songs = Counter(song_of(w["title"], w["channel"]) for w in music if w["title"] and w["channel"])
    artists = Counter()
    for (_, artist), c in songs.items():
        artists[artist] += c
    channels = Counter(w["channel"] for w in video if w["channel"])

    roots = [yr for yr, _ in pairs]
    searches = 0
    for r in roots:
        sf = _first_existing(r, SEARCH_CANDIDATES)
        if sf is not None:
            searches += len(in_year(read_activity(sf, tz), year))

    activity = [p for t in takeouts if (p := _first_existing(t, ACTIVITY_CANDIDATES)) is not None]
    votes = None
    if activity:
        votes = _votes(in_year([a for f in activity for a in read_activity(f, tz)], year))
    else:
        warnings.append("Google: My Activity/YouTube not found: youtube.votes null")

    comments_total = 0
    for r in roots:
        for cd in COMMENT_DIRS:
            if (r / cd).is_dir():
                comments_total += count_comments(r / cd, year, tz)

    data = {
        "first_activity": min(times).isoformat(timespec="seconds"),
        "watches": {"total": len(watched), "music": len(music), "video": len(video),
                    "months": _months(times)},
        "unique_videos": len({w["video"] for w in watched if w["video"]}),
        "hours": hours,
        "night_activity": sum(hours[h] for h in NIGHT_HOURS),
        "active_days": len({t.date() for t in times}),
        "longest_streak": longest_streak({t.date() for t in times}),
        "music": {
            "artists": len(artists),
            "songs": len(songs),
            "top_artists": _ranked(artists),
            "top_songs": [{"title": t, "artist": a, "count": c} for (t, a), c in songs.most_common(5)],
        },
        "channels": len(channels),
        "top_channels": _ranked(channels),
        "searches": searches,
        "comments": comments_total,
        "votes": votes,
    }
    return data, report
