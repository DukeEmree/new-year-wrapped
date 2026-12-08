"""Media classification, ffprobe helpers, and WhatsApp media folder statistics."""

import hashlib
import io
import json
import re
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import imagehash
from PIL import Image

MEDIA_TYPES = ["sticker", "gif", "photo", "video", "voice", "audio", "document", "unknown"]
_PREFIX = {"IMG": "photo", "VID": "video", "STK": "sticker", "PTT": "voice", "AUD": "audio", "DOC": "document"}
_EXT = {
    ".jpg": "photo", ".jpeg": "photo", ".png": "photo", ".heic": "photo",
    ".mp4": "video", ".3gp": "video", ".mov": "video",
    ".webp": "sticker", ".opus": "voice",
    ".mp3": "audio", ".m4a": "audio", ".aac": "audio", ".ogg": "audio",
}
NAME_DATE_RE = re.compile(r"^(?:IMG|VID|STK|PTT|AUD|DOC)-(\d{4})(\d{2})(\d{2})-WA(\d+)")
GIF_MAX_SECONDS = 20.0


def classify_attachment(filename: str) -> str:
    prefix = filename[:3].upper()
    if filename[3:4] == "-" and prefix in _PREFIX:
        return _PREFIX[prefix]
    return _EXT.get(Path(filename).suffix.lower(), "document")


def name_date(filename: str) -> tuple[date, int] | None:
    """`STK-20261112-WA0006.webp` -> (2026-11-12, 6). mtime is unreliable; parse date from filename."""
    m = NAME_DATE_RE.match(filename)
    if not m:
        return None
    try:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3))), int(m.group(4))
    except ValueError:
        return None


def has_ffprobe() -> bool:
    return shutil.which("ffprobe") is not None and shutil.which("ffmpeg") is not None


def probe(path: Path) -> dict:
    """Return {'duration': float | None, 'has_audio': bool}."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", str(path)],
        capture_output=True, text=True, check=False,
    )
    try:
        data = json.loads(out.stdout or "{}")
    except json.JSONDecodeError:
        data = {}
    dur = data.get("format", {}).get("duration")
    return {
        "duration": float(dur) if dur not in (None, "N/A") else None,
        "has_audio": any(s.get("codec_type") == "audio" for s in data.get("streams", [])),
    }


def probe_many(paths: list[Path]) -> list[dict]:
    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(probe, paths))


def is_gif(info: dict) -> bool:
    return not info["has_audio"] and info["duration"] is not None and info["duration"] <= GIF_MAX_SECONDS


def image_phash(data: bytes) -> imagehash.ImageHash:
    img = Image.open(io.BytesIO(data))
    img.seek(0)
    img = img.convert("RGBA")
    bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
    return imagehash.phash(Image.alpha_composite(bg, img).convert("RGB"))


def cluster(hashes: list, threshold: int = 4) -> list[list[int]]:
    """Greedily cluster perceptual hashes; returns lists of indices."""
    groups: list[tuple[object, list[int]]] = []
    for i, h in enumerate(hashes):
        if h is None:
            groups.append((None, [i]))
            continue
        for rep, members in groups:
            if rep is not None and h - rep <= threshold:
                members.append(i)
                break
        else:
            groups.append((h, [i]))
    return [m for _, m in groups]


def _sort_key(path: Path):
    nd = name_date(path.name)
    return (nd or (date.min, 0), path.name)


def gif_folder_stats(folder: Path, year: int, media_out: Path, warnings: list[str]) -> dict | None:
    if not folder.is_dir():
        warnings.append(f"GIF folder not found: {folder.name}")
        return None
    files = {"sent": [], "received": []}
    for key, sub in (("sent", "Sent"), ("received", "Private")):
        for p in sorted((folder / sub).glob("*.mp4")):
            nd = name_date(p.name)
            if nd and nd[0].year == year:
                files[key].append(p)
    all_files = files["sent"] + files["received"]
    infos = probe_many(all_files)
    gifs = [(p, i) for p, i in zip(all_files, infos) if is_gif(i)]
    skipped = len(all_files) - len(gifs)
    if skipped:
        warnings.append(f"Skipped {skipped} non-GIF video(s) in GIF folder (has audio or too long)")
    sent_set = set(files["sent"])
    return {
        "sent": sum(1 for p, _ in gifs if p in sent_set),
        "received": sum(1 for p, _ in gifs if p not in sent_set),
        "gif_of_the_year": None,
    }


def sticker_folder_stats(folder: Path, year: int, media_out: Path, warnings: list[str], samples: int = 24) -> dict | None:
    if not folder.is_dir():
        warnings.append(f"Sticker folder not found: {folder.name}")
        return None
    by_hash: dict[str, Path] = {}
    in_year: set[str] = set()
    for p in sorted(folder.glob("*.webp"), key=_sort_key):
        h = hashlib.sha256(p.read_bytes()).hexdigest()
        by_hash[h] = p  # sorted traversal keeps the latest copy
        nd = name_date(p.name)
        if nd and nd[0].year == year:
            in_year.add(h)
    pool = sorted(in_year, key=lambda h: _sort_key(by_hash[h]), reverse=True)
    if len(pool) < samples:
        rest = sorted(set(by_hash) - in_year, key=lambda h: _sort_key(by_hash[h]), reverse=True)
        pool += rest
    out_dir = media_out / "stickers"
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = []
    for n, h in enumerate(pool[:samples], 1):
        name = f"collection-{n:02d}.webp"
        shutil.copyfile(by_hash[h], out_dir / name)
        paths.append(f"media/stickers/{name}")
    return {"unique_total": len(by_hash), "unique_in_year": len(in_year), "samples": paths}


def voice_folder_stats(folder: Path, year: int, warnings: list[str]) -> dict | None:
    if not folder.is_dir():
        warnings.append(f"Voice notes folder not found: {folder.name}")
        return None
    files = []
    for p in sorted(folder.glob("*/*.opus")):
        nd = name_date(p.name)
        if nd and nd[0].year == year:
            files.append(p)
    infos = probe_many(files)
    durations = [i["duration"] for i in infos if i["duration"] is not None]
    if len(durations) < len(files):
        warnings.append(f"Could not read duration for {len(files) - len(durations)} voice note(s)")
    weeks: dict[str, int] = {}
    for p in files:
        weeks[p.parent.name] = weeks.get(p.parent.name, 0) + 1
    busiest = max(weeks.items(), key=lambda kv: (kv[1], kv[0])) if weeks else None
    total = sum(durations)
    return {
        "count": len(files),
        "total_seconds": round(total, 1),
        "average_seconds": round(total / len(durations), 1) if durations else None,
        "longest_seconds": round(max(durations), 1) if durations else None,
        "busiest_week": (
            {"year": int(busiest[0][:4]), "week": int(busiest[0][4:]), "count": busiest[1]}
            if busiest and busiest[0].isdigit() and len(busiest[0]) == 6 else None
        ),
    }
