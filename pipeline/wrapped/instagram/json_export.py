"""Instagram Meta JSON export parser (auto-detected alongside HTML)."""

import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.instagram import html
from wrapped.instagram.dm import DmChat
from wrapped.whatsapp.chat_parser import Message


def _from_ts(seconds: int | float, tz: ZoneInfo) -> datetime:
    return datetime.fromtimestamp(seconds, tz=timezone.utc).astimezone(tz).replace(tzinfo=None)


def _load_json(path: Path, warnings: list[str]):
    if not path.exists():
        warnings.append(f"Instagram: {path.name} not found")
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        warnings.append(f"Instagram: could not parse {path.name}")
        return None


def parse_chat_json(chat_dir: Path, tz: ZoneInfo, warnings: list[str]) -> DmChat:
    files = sorted(chat_dir.glob("message_*.json"), key=lambda p: int(p.stem.split("_")[1]))
    chat = DmChat(title=chat_dir.name, folder=chat_dir.name, files=len(files))
    items: list[tuple[Message, str | None]] = []
    for f in files:
        data = _load_json(f, warnings)
        if not isinstance(data, dict):
            continue
        if data.get("title"):
            chat.title = html.fix_text(str(data["title"]))
        participants = data.get("participants") or []
        if len(participants) > 2:
            chat.group_hint = True
        for msg in data.get("messages") or []:
            ts_ms = msg.get("timestamp_ms")
            sender_raw = msg.get("sender_name")
            if ts_ms is None or not sender_raw:
                continue
            text = html.fix_text(str(msg.get("content") or "")).strip()
            if any(p.search(text) for p in html.DM_EVENTS):
                continue
            if any(p.search(text) for p in html.DM_PLACEHOLDERS):
                text = ""
            link = (msg.get("share") or {}).get("link") or ""
            m = html.SHARE_RE.match(link)
            share = ("reel" if m.group(1) == "reel" else "post") if m else None
            ts = _from_ts(ts_ms / 1000.0, tz)
            sender = html.fix_text(str(sender_raw))
            items.append((Message(ts=ts, sender=sender, text=text), share))
    items.reverse()
    items.sort(key=lambda it: it[0].ts)
    chat.messages = [m for m, _ in items]
    chat.shares = [s for _, s in items]
    chat.senders = {m.sender for m in chat.messages}
    return chat


def _extract_entries(data) -> list[dict]:
    if isinstance(data, list):
        return [x for x in data if isinstance(x, dict)]
    if isinstance(data, dict):
        for v in data.values():
            if isinstance(v, list):
                return [x for x in v if isinstance(x, dict)]
    return []


def timed_owned_json(path: Path, year: int, tz: ZoneInfo, warnings: list[str], report: dict) -> tuple[list[datetime], Counter]:
    """Parse likes / story_interactions JSON -> (timestamps in year, owner counts in year)."""
    data = _load_json(path, warnings)
    entries = _extract_entries(data)
    report["files"][path.name] = len(entries)
    times: list[datetime] = []
    owners: Counter = Counter()
    for entry in entries:
        owner = html.fix_text(str(entry.get("title") or "")).strip() or None
        sdata = entry.get("string_list_data") or []
        if sdata:
            for item in sdata:
                raw_ts = item.get("timestamp")
                if raw_ts is None:
                    continue
                ts = _from_ts(raw_ts, tz)
                if ts.year == year:
                    times.append(ts)
                    who = owner or (html.fix_text(str(item.get("value") or "")).strip() or None)
                    if who:
                        owners[who] += 1
        elif isinstance(entry.get("string_map_data"), dict):
            smap = entry["string_map_data"]
            raw_ts = (smap.get("Time") or smap.get("Timestamp") or {}).get("timestamp")
            if raw_ts is not None:
                ts = _from_ts(raw_ts, tz)
                if ts.year == year:
                    times.append(ts)
                    who = owner or (html.fix_text(str((smap.get("Author") or smap.get("Username") or {}).get("value") or "")).strip() or None)
                    if who:
                        owners[who] += 1
    return times, owners


def count_comments_json(files: list[Path], year: int, tz: ZoneInfo, warnings: list[str], report: dict) -> int:
    total = 0
    for path in files:
        data = _load_json(path, warnings)
        entries = _extract_entries(data)
        report["files"][path.name] = len(entries)
        for entry in entries:
            smap = entry.get("string_map_data") or {}
            raw_ts = (smap.get("Time") or {}).get("timestamp")
            if raw_ts is None:
                sdata = entry.get("string_list_data") or []
                raw_ts = sdata[0].get("timestamp") if sdata else None
            if raw_ts is not None and _from_ts(raw_ts, tz).year == year:
                total += 1
    return total


def count_searches_json(paths: list[Path], year: int, tz: ZoneInfo, warnings: list[str], report: dict) -> int:
    total = 0
    for path in paths:
        if not path.exists():
            continue
        data = _load_json(path, warnings)
        entries = _extract_entries(data)
        report["files"][path.name] = len(entries)
        for entry in entries:
            smap = entry.get("string_map_data") or {}
            raw_ts = (smap.get("Time") or {}).get("timestamp")
            if raw_ts is None:
                sdata = entry.get("string_list_data") or []
                raw_ts = sdata[0].get("timestamp") if sdata else None
            if raw_ts is not None and _from_ts(raw_ts, tz).year == year:
                total += 1
    return total


def usernames_json(path: Path, warnings: list[str], report: dict) -> set[str]:
    data = _load_json(path, warnings)
    entries = _extract_entries(data)
    report["files"][path.name] = len(entries)
    names = set()
    for entry in entries:
        sdata = entry.get("string_list_data") or []
        val = (sdata[0].get("value") if sdata else None) or entry.get("title")
        if val:
            names.add(html.fix_text(str(val)).strip().lower())
    return names
