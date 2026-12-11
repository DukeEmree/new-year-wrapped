"""Media classification, media probing, and WhatsApp media folder statistics.

Probing prefers ffprobe when available (CLI unchanged) and falls back to a
pure-Python MP4/MOV box parser, so the browser (Pyodide) path needs no
subprocess. Perceptual hashing is a numpy-only reimplementation of
``imagehash.phash`` (see ``image_phash``); numpy is available under Pyodide.
"""

import hashlib
import io
import json
import os
import re
import shutil
import sys
from datetime import date
from pathlib import Path

import numpy as np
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
    if sys.platform == "emscripten":
        return False
    return shutil.which("ffprobe") is not None and shutil.which("ffmpeg") is not None


def _scan_boxes(data: bytes, start: int, end: int):
    """Yield ``(type_bytes, payload_start, payload_end)`` for boxes in data[start:end].

    Streaming generator: boxes are produced one at a time and never retained,
    so a moov full of tiny padding boxes costs O(1) memory. The generator's
    return value (``StopIteration.value``) is the truncated flag: True if the
    range does not tile exactly into boxes (incomplete header, a declared size
    running past ``end``, or a size smaller than its own header). The incomplete
    trailing box is not yielded -- callers discard results when truncated.
    Handles 32-bit, 64-bit (size==1) and to-EOF (size==0) box sizes.
    """
    pos = start
    while pos < end:
        if pos + 8 > end:
            return True
        size32 = int.from_bytes(data[pos:pos + 4], "big")
        box_type = bytes(data[pos + 4:pos + 8])
        header = 8
        if size32 == 1:
            if pos + 16 > end:
                return True
            size = int.from_bytes(data[pos + 8:pos + 16], "big")
            header = 16
        elif size32 == 0:
            size = end - pos
        else:
            size = size32
        if size < header:
            return True
        if pos + size > end:
            return True
        yield (box_type, pos + header, pos + size)
        pos += size
    return False


def _run_scan(data: bytes, start: int, end: int, handle) -> bool:
    """Call ``handle(box_type, payload_start, payload_end)`` per box; return truncated."""
    boxes = _scan_boxes(data, start, end)
    while True:
        try:
            box_type, s, e = next(boxes)
        except StopIteration as stop:
            return bool(stop.value)
        handle(box_type, s, e)


def _mvhd_duration(data: bytes, start: int, end: int) -> float | None:
    """Duration from an mvhd payload: version 0 or 1, duration / timescale."""
    if end - start < 4:
        return None
    version = data[start]
    if version == 1:
        if end - start < 4 + 8 + 8 + 4 + 8:
            return None
        timescale = int.from_bytes(data[start + 20:start + 24], "big")
        duration = int.from_bytes(data[start + 24:start + 32], "big")
    else:
        if end - start < 4 + 4 + 4 + 4 + 4:
            return None
        timescale = int.from_bytes(data[start + 12:start + 16], "big")
        duration = int.from_bytes(data[start + 16:start + 20], "big")
    if timescale <= 0:
        return None
    return duration / timescale


def _trak_has_audio(data: bytes, start: int, end: int) -> tuple[bool, bool]:
    """(has_audio, truncated) for one trak box's payload range."""
    state = {"has_audio": False, "truncated": False}

    def handle_mdia_inner(inner_type: bytes, s2: int, e2: int) -> None:
        # hdlr payload: version/flags(4) pre_defined(4) handler_type(4)
        if inner_type == b"hdlr" and e2 - s2 >= 12 and data[s2 + 8:s2 + 12] == b"soun":
            state["has_audio"] = True

    def handle_trak(box_type: bytes, s: int, e: int) -> None:
        if box_type != b"mdia":
            return
        state["truncated"] = _run_scan(data, s, e, handle_mdia_inner) or state["truncated"]

    state["truncated"] = _run_scan(data, start, end, handle_trak) or state["truncated"]
    return state["has_audio"], state["truncated"]


#: Upper bound on the moov payload the streaming prober will read into
#: memory. A larger moov is treated as unknown rather than buffered --
#: under Pyodide MEMFS is Wasm memory, so an unbounded read is a crash.
MAX_MOOV_BYTES = 16 * 1024 * 1024


def _unknown_probe() -> dict:
    return {"duration": None, "has_audio": False}


def _parse_moov_payload(payload: bytes) -> tuple[float | None, bool, bool]:
    """(duration, has_audio, truncated) from one moov box's payload bytes."""
    state = {"duration": None, "has_audio": False, "truncated": False}

    def handle(inner_type: bytes, s2: int, e2: int) -> None:
        if inner_type == b"mvhd" and state["duration"] is None:
            state["duration"] = _mvhd_duration(payload, s2, e2)
        elif inner_type == b"trak":
            trak_audio, trak_truncated = _trak_has_audio(payload, s2, e2)
            state["has_audio"] = state["has_audio"] or trak_audio
            state["truncated"] = state["truncated"] or trak_truncated

    state["truncated"] = _run_scan(payload, 0, len(payload), handle) or state["truncated"]
    return state["duration"], state["has_audio"], state["truncated"]


def probe_mp4_stream(f, size: int | None = None) -> dict:
    """Pure-Python MP4/MOV probe of a seekable binary file object.

    Walks top-level boxes reading only headers, seeks past every payload
    (``mdat`` is never read), and reads only the first ``moov`` payload --
    bounded by :data:`MAX_MOOV_BYTES`; a larger moov is unknown. ``size``
    is the uncompressed stream length when known (e.g. a ``ZipInfo``), so
    callers with a seekable-but-costly stream need not seek to EOF first.
    Truncated or garbage input returns the unknown result without raising.
    """
    try:
        if size is None:
            try:
                f.seek(0, io.SEEK_END)
                size = f.tell()
                f.seek(0)
            except Exception:
                return _unknown_probe()
        if size is None or size < 0:
            return _unknown_probe()
        duration: float | None = None
        has_audio = False
        found_moov = False
        truncated = False
        pos = 0
        while pos < size:
            if pos + 8 > size:
                truncated = True
                break
            f.seek(pos)
            header = f.read(8)
            if len(header) < 8:
                truncated = True
                break
            size32 = int.from_bytes(header[:4], "big")
            box_type = header[4:8]
            header_len = 8
            if size32 == 1:
                if pos + 16 > size:
                    truncated = True
                    break
                f.seek(pos + 8)
                ext = f.read(8)
                if len(ext) < 8:
                    truncated = True
                    break
                box_size = int.from_bytes(ext, "big")
                header_len = 16
            elif size32 == 0:
                box_size = size - pos
            else:
                box_size = size32
            if box_size < header_len:
                truncated = True
                break
            box_end = pos + box_size
            if box_end > size:
                truncated = True
                break
            if box_type == b"moov" and not found_moov:
                if box_size - header_len > MAX_MOOV_BYTES:
                    return _unknown_probe()
                f.seek(pos + header_len)
                payload = f.read(box_size - header_len)
                if len(payload) < box_size - header_len:
                    truncated = True
                    break
                duration, has_audio, moov_truncated = _parse_moov_payload(payload)
                truncated = truncated or moov_truncated
                found_moov = True
            pos = box_end
        if truncated:
            return _unknown_probe()
        return {"duration": duration, "has_audio": has_audio if found_moov else False}
    except Exception:
        return _unknown_probe()


def probe_mp4_bytes(data: bytes) -> dict:
    """Pure-Python MP4/MOV probe: {'duration': float|None, 'has_audio': bool}.

    Duration comes from the first moov/mvhd; audio is detected via any
    trak/mdia/hdlr with handler type ``soun``. Truncated or garbage input
    returns ``{'duration': None, 'has_audio': False}`` without raising.
    """
    try:
        return probe_mp4_stream(io.BytesIO(bytes(data)))
    except Exception:
        return _unknown_probe()


def probe_mp4_file(path: Path) -> dict:
    """Pure-Python MP4/MOV probe of a file (no ffprobe/subprocess).

    Streams box headers and the moov payload only; the file is never
    loaded whole, so a hundreds-of-MB video costs no extra memory.
    """
    try:
        with open(path, "rb") as f:
            try:
                size: int | None = os.fstat(f.fileno()).st_size
            except Exception:
                size = None
            return probe_mp4_stream(f, size=size)
    except OSError:
        return _unknown_probe()


def probe(path: Path) -> dict:
    """Return {'duration': float | None, 'has_audio': bool}.

    Uses ffprobe when available (and not on emscripten); otherwise falls
    back to the pure-Python MP4 parser (which yields no duration for
    non-MP4 containers such as Opus voice notes).
    """
    if sys.platform != "emscripten" and has_ffprobe():
        try:
            import subprocess

            out = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", str(path)],
                capture_output=True, text=True, check=False,
            )
        except (ImportError, OSError):
            return probe_mp4_file(path)
        try:
            data = json.loads(out.stdout or "{}")
        except json.JSONDecodeError:
            data = {}
        dur = data.get("format", {}).get("duration")
        try:
            duration = float(dur) if dur not in (None, "N/A") else None
        except (TypeError, ValueError):
            duration = None
        return {
            "duration": duration,
            "has_audio": any(s.get("codec_type") == "audio" for s in data.get("streams", [])),
        }
    return probe_mp4_file(path)


def probe_many(paths: list[Path]) -> list[dict]:
    # Threads/process-spawning probers are unavailable under Pyodide, and
    # the pure-Python parser is cheaper sequential; only the ffprobe CLI
    # path parallelises.
    if sys.platform == "emscripten" or not has_ffprobe():
        return [probe(p) for p in paths]
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=8) as pool:
        return list(pool.map(probe, paths))


def is_gif(info: dict) -> bool:
    return not info["has_audio"] and info["duration"] is not None and info["duration"] <= GIF_MAX_SECONDS


def _dct_ii_matrix(n: int = 32) -> np.ndarray:
    """Unnormalised DCT-II matrix matching scipy.fftpack.dct(type=2, norm=None).

    ``y[k] = 2 * sum_n x[n] * cos(pi * k * (2n + 1) / (2N))``.
    """
    k = np.arange(n)[:, None]
    idx = np.arange(n)[None, :]
    return 2.0 * np.cos(np.pi * k * (2 * idx + 1) / (2.0 * n))


_DCT32 = _dct_ii_matrix(32)
# scipy's FFT-based DCT yields exact 0.0 for analytically-zero coefficients,
# while a direct matrix product leaves ~1e-11 residue whose sign would
# flip median comparisons for constant/separable images. Coefficients
# below this magnitude are therefore snapped to 0 before the median cut;
# genuine uint8-derived coefficients from a single differing pixel are
# orders of magnitude larger.
_DCT_ZERO_ATOL = 1e-7


class ImageHash:
    """64-bit perceptual hash with the imagehash.ImageHash operations callers use.

    Supports ``-`` (Hamming distance), ``str`` (16 hex chars), ``==``/``!=``,
    ``hash()`` and ``len()``. ``hash`` holds the (8, 8) boolean array, so
    hashes from the imagehash package (which expose ``.hash``) also compare.
    """

    def __init__(self, binary_array):
        self.hash = np.asarray(binary_array, dtype=bool)

    @staticmethod
    def _other_array(other):
        arr = getattr(other, "hash", other)
        if arr is None or not isinstance(arr, np.ndarray):
            return None
        return arr

    def __str__(self) -> str:
        bit_string = "".join(str(int(b)) for b in self.hash.flatten())
        width = int(np.ceil(len(bit_string) / 4)) if bit_string else 0
        return "{:0>{width}x}".format(int(bit_string, 2) if bit_string else 0, width=width)

    def __repr__(self):
        return repr(self.hash)

    def __sub__(self, other):
        if other is None:
            raise TypeError("Other hash must not be None.")
        arr = self._other_array(other)
        if arr is None:
            raise TypeError("Other hash must be an ImageHash.")
        if self.hash.size != arr.size:
            raise TypeError("ImageHashes must be of the same shape.")
        return int(np.count_nonzero(self.hash.flatten() != arr.flatten()))

    def __eq__(self, other):
        arr = self._other_array(other)
        if arr is None:
            return NotImplemented
        return bool(np.array_equal(self.hash.flatten(), arr.flatten()))

    def __ne__(self, other):
        result = self.__eq__(other)
        return result if result is NotImplemented else not result

    def __hash__(self):
        # Same (intentionally weak) formula as imagehash.ImageHash.__hash__.
        return sum(2 ** (i % 8) for i, v in enumerate(self.hash.flatten()) if v)

    def __len__(self):
        return self.hash.size


def _phash_image(img: Image.Image) -> ImageHash:
    """imagehash.phash defaults (hash_size=8, highfreq_factor=4) with numpy only."""
    image = img.convert("L").resize((32, 32), Image.Resampling.LANCZOS)
    pixels = np.asarray(image, dtype=float)
    dct = _DCT32 @ pixels @ _DCT32.T
    low = dct[:8, :8].copy()
    low[np.abs(low) < _DCT_ZERO_ATOL] = 0.0
    return ImageHash(low > np.median(low))


def image_phash(data: bytes) -> ImageHash:
    img = Image.open(io.BytesIO(data))
    img.seek(0)
    img = img.convert("RGBA")
    bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
    return _phash_image(Image.alpha_composite(bg, img).convert("RGB"))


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
