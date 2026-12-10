"""Build the `whatsapp` section of stats.json from WhatsApp chat zips and optional media folders."""

import shutil
import tempfile
import zipfile
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from wrapped.whatsapp import media
from wrapped.whatsapp.chat_parser import ParsedChat, clean, clean_name, parse_chat
from wrapped.whatsapp.stats import Raw, collect, finalize

CHAT_PREFIX = "WhatsApp Chat with "
CHAT_SUFFIX = " ile WhatsApp Sohbeti"


@dataclass
class Chat:
    title: str
    parsed: ParsedChat
    zip_path: Path
    members: dict[str, str]  # cleaned filename -> zip member name


def display_name(name: str) -> str:
    """'88 | Alex Morgan' -> 'Alex Morgan' (strip optional contact label prefix)."""
    return clean_name(name.split("|")[-1])


def initial(name: str) -> str:
    for ch in name:
        if ch.isalpha():
            return ("I" if ch == "İ" else ch.upper()) + "."
    return "Person"


def candidate_names(chats: list[Chat]) -> list[str]:
    """Display names present as a sender in every chat (the CLI's candidate logic)."""
    if not chats:
        return []
    common = set.intersection(*(c.parsed.senders for c in chats))
    return sorted(common)


def candidates(wa_dir: Path) -> list[str]:
    """Candidate ``me`` names for the chats under ``wa_dir`` (see candidate_names)."""
    return candidate_names(load_chats(wa_dir / "chats"))


def load_chats(chats_dir: Path) -> list[Chat]:
    if not chats_dir.is_dir():
        return []
    chats = []
    for zp in sorted(chats_dir.glob("*.zip")):
        with zipfile.ZipFile(zp) as zf:
            members = {clean(Path(n).name).strip(): n for n in zf.namelist() if not n.endswith("/")}
            txt = [n for n in members if n.lower().endswith(".txt")]
            if not txt:
                continue
            raw = zf.read(members[txt[0]]).decode("utf-8-sig", errors="replace")
        title = clean(zp.stem).strip()
        if title.startswith(CHAT_PREFIX):
            title = title[len(CHAT_PREFIX):]
        if title.endswith(CHAT_SUFFIX):
            title = title[: -len(CHAT_SUFFIX)]
        chats.append(Chat(title=title, parsed=parse_chat(raw), zip_path=zp, members=members))
    return chats


def _gif_files(chat: Chat, names: set[str], tmp: Path) -> set[str]:
    """Identify .mp4 attachments inside a chat zip that have no audio and are short (GIFs).

    One member at a time. The pure-Python path (always taken under
    Pyodide, where extracting hundreds of MB of video into MEMFS would
    exhaust Wasm memory) probes straight from the ``ZipExtFile`` stream
    and never touches ``tmp``. The ffprobe path extracts a single member
    to ``tmp``, probes it, and deletes it before moving on.
    """
    wanted = [n for n in names if n in chat.members and n.lower().endswith(".mp4")]
    gifs: set[str] = set()
    with zipfile.ZipFile(chat.zip_path) as zf:
        if media.has_ffprobe():
            for n in wanted:
                dest = tmp / "0.mp4"
                with zf.open(chat.members[n]) as src, open(dest, "wb") as out:
                    shutil.copyfileobj(src, out)
                try:
                    info = media.probe(dest)
                finally:
                    dest.unlink(missing_ok=True)
                if media.is_gif(info):
                    gifs.add(n)
        else:
            for n in wanted:
                member = chat.members[n]
                with zf.open(member) as src:
                    info = media.probe_mp4_stream(src, size=zf.getinfo(member).file_size)
                if media.is_gif(info):
                    gifs.add(n)
    return gifs


def _top_stickers(sent: list[tuple[Chat, str]], media_out: Path, n: int = 5) -> list[dict]:
    blobs, hashes = [], []
    by_zip: dict[Path, list[tuple[Chat, str]]] = {}
    for chat, name in sent:
        by_zip.setdefault(chat.zip_path, []).append((chat, name))
    for zp, items in by_zip.items():
        with zipfile.ZipFile(zp) as zf:
            for chat, name in items:
                if name not in chat.members:
                    continue
                data = zf.read(chat.members[name])
                try:
                    hashes.append(media.image_phash(data))
                except Exception:
                    continue
                blobs.append(data)
    groups = sorted(media.cluster(hashes), key=len, reverse=True)[:n]
    out_dir = media_out / "stickers"
    out_dir.mkdir(parents=True, exist_ok=True)
    result = []
    for rank, group in enumerate(groups, 1):
        name = f"top-{rank}.webp"
        (out_dir / name).write_bytes(blobs[group[-1]])
        result.append({"path": f"media/stickers/{name}", "count": len(group)})
    return result


def build_whatsapp(wa_dir: Path, cfg: dict, media_out: Path, warnings: list[str]) -> tuple[dict | None, dict, dict]:
    """Return (section, report, private). `private` holds real names for cross-platform matching and is never written."""
    year = int(cfg["year"])
    language = cfg.get("language", "auto")
    anonymize = bool(cfg.get("anonymize_contacts", True))
    me = {clean_name(n) for n in (cfg.get("me") or {}).get("whatsapp") or [] if n}

    for sub in ("stickers", "gifs"):  # clear outputs from previous runs
        shutil.rmtree(media_out / sub, ignore_errors=True)

    chats = load_chats(wa_dir / "chats")
    report = {"chats": len(chats), "messages_parsed": 0, "messages_in_year": 0, "per_chat": []}
    private = {"names": set(), "direct": Counter(), "word_lists": []}

    has_media_dirs = any((wa_dir / d).is_dir() for d in ("WhatsApp Animated Gifs", "WhatsApp Stickers", "WhatsApp Voice Notes"))
    if not chats and not has_media_dirs:
        warnings.append("data/whatsapp/chats has no chat zips: whatsapp section null")
        return None, report, private
    if not chats:
        warnings.append("No chat zip files found in data/whatsapp/chats")

    me_known = bool(me)
    if not me_known:
        cand = candidate_names(chats)
        # Candidate names are printed only when explicitly requested
        names = ", ".join(cand) if cfg.get("show_candidates") else "pass --show-candidates to view"
        warnings.append(f"Add your display name to me.whatsapp in config.yaml; {len(cand)} candidate(s) ({names})")
    elif chats and not any(me & c.parsed.senders for c in chats):
        warnings.append("None of the names in me.whatsapp matched a sender in the chats")

    has_ff = media.has_ffprobe()
    if not has_ff:
        warnings.append("ffmpeg/ffprobe not found: GIF detection uses built-in MP4 parser; voice note durations skipped")

    total = Raw()
    entries, sent_stickers = [], []
    with tempfile.TemporaryDirectory() as tmp:
        for chat in chats:
            p = chat.parsed
            msgs = [m for m in p.messages if m.ts.year == year]
            others = p.senders - me if me_known else p.senders
            is_group = p.group_hint or len(others) >= (2 if me_known else 3)
            mp4s = {m.media_file for m in msgs if m.media_file}
            gifs = _gif_files(chat, mp4s, Path(tmp))  # ffprobe, else pure-Python MP4 parser
            raw = collect(msgs, me, gifs, language=language)
            total.merge(raw)
            if me_known:
                sent_stickers += [(chat, m.media_file) for m in msgs
                                  if m.sender in me and m.media_type == "sticker" and m.media_file]
            if len(others) == 1 and not is_group:
                name = display_name(next(iter(others)))
            else:
                name = display_name(chat.title)
            stats = finalize(raw, me_known)
            entries.append({"name": name, "type": "group" if is_group else "direct", "stats": stats, "_n": len(msgs)})
            private["names"] |= {display_name(s) for s in p.senders} | {display_name(chat.title)}
            private["word_lists"].append((stats, raw.words))
            if not is_group and msgs:
                private["direct"][name] += len(msgs)
            report["messages_parsed"] += len(p.messages)
            report["messages_in_year"] += len(msgs)
            report["per_chat"].append({"name": name, "group": is_group, "messages_in_year": len(msgs),
                                       "unparsed_lines": p.unparsed_lines, "system_lines": p.system_lines})

    entries = [e for e in entries if e["_n"]]
    entries.sort(key=lambda e: e["_n"], reverse=True)
    group_no = 0
    for e in entries:
        if anonymize:
            if e["type"] == "group":
                group_no += 1
                e["name"] = f"Group {group_no}"
            else:
                e["name"] = initial(e["name"])
        del e["_n"]
    if anonymize:
        for r in report["per_chat"]:
            r["name"] = "group" if r["group"] else initial(r["name"])

    def ranking(kind: str) -> list[dict]:
        return [{"name": e["name"], **e["stats"]["messages"]} for e in entries if e["type"] == kind]

    totals = finalize(total, me_known)
    totals["top_stickers"] = _top_stickers(sent_stickers, media_out) if me_known else None
    private["word_lists"].append((totals, total.words))
    data = {
        "me_configured": me_known,
        "totals": totals,
        "top_contacts": ranking("direct"),
        "top_groups": ranking("group"),
        "chats": entries,
        "gifs": media.gif_folder_stats(wa_dir / "WhatsApp Animated Gifs", year, media_out, warnings)
        if has_ff or (wa_dir / "WhatsApp Animated Gifs").is_dir() else None,
        "sticker_collection": media.sticker_folder_stats(wa_dir / "WhatsApp Stickers", year, media_out, warnings, samples=0),
        "voice_notes": media.voice_folder_stats(wa_dir / "WhatsApp Voice Notes", year, warnings) if has_ff else None,
    }
    return data, report, private
