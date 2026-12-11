"""Browser (Pyodide) entry points: scan / candidates / build.

All three functions are JSON-in/JSON-out strings so the Web Worker can call
them through Pyodide without proxies:

- ``scan(data_dir)`` -> JSON of ``ScanResult["platforms"]`` for the 6 web
  platforms: ``{platform: {"status": ..., "detail": {format, counts...}}}``
  derived from ``wrapped.doctor._platforms_status`` (``unrecognized`` is
  filled in by JS).
- ``candidates(data_dir, cfg_json)`` -> JSON ``{"whatsapp": [...],
  "instagram": [...], "reddit": [...], "github": [...]}`` of candidate
  ``me`` names (GitHub candidates are commit author emails in the target
  year, most frequent first — shown locally only, never in stats), reusing
  the same helpers the CLI ``--show-candidates`` path uses.
- ``people_candidates(data_dir, cfg_json)`` -> JSON ``{"whatsapp":
  [{"name", "count"}], "instagram": [{"folder", "title", "others",
  "count"}]}`` of 1:1 chats for the target year (real names, local page
  only — never logged), used by the wizard's same-person linking step.
- ``build(data_dir, cfg_json, out_dir, progress=None)`` -> JSON
  ``{"stats": {...}, "warnings": [...], "media": ["media/stickers/x.webp"]}``
  running the shared build (``wrapped.build_core``); GitHub is included
  exactly when ``github/repositories_000001.json`` exists in the data dir
  (the pure-Python git reader runs it under Pyodide, where there is no
  ``git`` binary). Media files are written under ``out_dir/media/...`` and
  listed by path relative to ``out_dir``. ``progress(stage, fraction)`` is
  called between platform stages and finally with ``("done", 1.0)``.

``cfg_json`` is the ``BuildConfig`` JSON shape from ``web/src/engine/types.ts``
(``candidates`` also tolerates the ``Pick<BuildConfig, "year"|"timezone">``
subset its Engine caller passes, and ``people_candidates`` the
``"year"|"timezone"|"me"`` subset). Defaults mirror
``wrapped.config.load_config``; ``people`` is validated defensively and
passed through to the shared build (malformed entries are ignored), as is
``me.github`` (the picked commit author emails).

Importing this module needs no selectolax, imagehash or scipy, and never
imports ``wrapped.github.build`` (the lazily-loaded github builder inside
``build_core`` is the single place that module enters).
"""

import json
import re
import shutil
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.build_core import build_core
from wrapped.doctor import _platforms_status
from wrapped.instagram.build import _parse_dm_dir
from wrapped.instagram.build import candidates as _instagram_candidates
from wrapped.reddit.build import candidates as _reddit_candidates
from wrapped.whatsapp.build import candidates as _whatsapp_candidates
from wrapped.whatsapp.build import display_name, load_chats
from wrapped.whatsapp.chat_parser import clean_name

_WEB_PLATFORMS = ("whatsapp", "instagram", "reddit", "google", "steam", "github")

# Warnings for platforms the user never uploaded: the shared builders report
# the missing CLI data/ roots, which browser users cannot act on. Omitted.
_ABSENT_PLATFORM_PREFIXES = (
    "data/whatsapp/chats has no chat zips",
    "data/instagram/export not found",
    "data/reddit/export not found",
    "data/google/export/Takeout not found",
    "data/google/photos is empty",
    "data/steam is empty",
    # GitHub only builds when repositories_000001.json is present, so this
    # warning can only fire for a metadata-less upload the user didn't make.
    "data/github is empty",
    # The CLI counts stickers from a loose "WhatsApp Stickers" folder next to
    # the chat zips; the browser builder only ever receives chat ZIPs, so
    # this warning would fire on every browser build and is unactionable.
    "Sticker folder not found:",
)

_CANDIDATE_RE = {
    "whatsapp_candidates": (
        re.compile(r"^Add your display name to me\.whatsapp in config\.yaml; (\d+) candidate\(s\)"),
        "Pick your WhatsApp display name in “Who are you?” to separate your messages ({n} candidate(s) found).",
    ),
    "instagram_candidates": (
        re.compile(r"^Add your display name to me\.instagram in config\.yaml; (\d+) candidate\(s\)"),
        "Pick your Instagram display name in “Who are you?” to separate your messages ({n} candidate(s) found).",
    ),
    "reddit_candidate": (
        re.compile(r"^Add your username to me\.reddit in config\.yaml; most frequent:"),
        "Pick your Reddit username in “Who are you?” to separate your messages",
    ),
}

_UNMATCHED_REWRITES = (
    (
        "whatsapp_unmatched",
        "None of the names in me.whatsapp matched a sender in the chats",
        "Your WhatsApp name didn’t match any sender in the chats — check your pick in “Who are you?”.",
    ),
    (
        "instagram_unmatched",
        "None of the names in me.instagram matched a sender in DMs",
        "Your Instagram name didn’t match any sender in your DMs — check your pick in “Who are you?”.",
    ),
)

_SECTION_NULL_RE = re.compile(r"^(.*): [a-z0-9_.]+(?: and [a-z0-9_.]+)? sections? null$")


def _web_warnings(warnings: list[str]) -> list[dict]:
    """Map shared-build warnings to structured browser-facing items.

    CLI output is unchanged (the shared builders still emit the original
    strings); this mapping exists only on the web path. Known warnings get
    ``{"code", "params", "text"}`` — ``text`` is the English fallback the UI
    shows when it has no translation for the code (or an older build's
    unknown code) — while unknown warnings pass through as ``{"text"}``
    only. CLI-only hints (``config.yaml``, ``me.*``, ``--show-candidates``)
    become Who-step instructions that keep candidate counts but never names.
    Absent platforms are omitted; remaining ``: <section> null`` suffixes
    are dropped into the ``section_null`` param.
    """
    out: list[dict] = []
    for warning in warnings:
        if warning.startswith(_ABSENT_PLATFORM_PREFIXES):
            continue
        item: dict | None = None
        for code, (pattern, template) in _CANDIDATE_RE.items():
            m = pattern.match(warning)
            if m:
                params = {"n": int(m.group(1))} if m.groups() else {}
                item = {
                    "code": code,
                    "params": params,
                    "text": template.format(**params) if params else template,
                }
                break
        if item is None:
            for code, original, replacement in _UNMATCHED_REWRITES:
                if warning == original:
                    item = {"code": code, "params": {}, "text": replacement}
                    break
        if item is None and warning.startswith("ffmpeg/ffprobe not found"):
            item = {
                "code": "voice_note_durations",
                "params": {},
                "text": "Voice note durations are not available in the browser builder.",
            }
        if item is None and warning == "No chat zip files found in data/whatsapp/chats":
            item = {
                "code": "no_whatsapp_zips",
                "params": {},
                "text": "No WhatsApp chat ZIPs were found.",
            }
        if item is None and warning.startswith("me.github not set in config.yaml"):
            item = {
                "code": "github_no_email",
                "params": {},
                "text": "Pick your GitHub commit email in “Who are you?” — otherwise the most frequent commit email is used.",
            }
        if item is None:
            m = re.match(r"^GitHub: no commits found in (\d+): github section null$", warning)
            if m:
                item = {
                    "code": "github_no_commits",
                    "params": {"year": int(m.group(1))},
                    "text": f"No GitHub commits were found in {m.group(1)}.",
                }
        if item is None and warning.startswith("GitHub: no commits matched me.github emails"):
            item = {
                "code": "github_unmatched",
                "params": {},
                "text": "None of the GitHub emails you picked matched a commit author — check your picks in “Who are you?”.",
            }
        if item is None:
            m = _SECTION_NULL_RE.match(warning)
            if m:
                item = {
                    "code": "section_null",
                    "params": {"message": m.group(1)},
                    "text": f"{m.group(1)}.",
                }
        out.append(item if item is not None else {"text": warning})
    return out


def _name_list(value) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [value] if value.strip() else []
    return [str(v) for v in value if v and str(v).strip()]


def _clean_people(value) -> list[dict]:
    """Validate BuildConfig ``people`` defensively (same shape as config.yaml
    ``people:``); malformed entries are dropped, never raised on."""
    if not isinstance(value, list):
        return []

    def names(entry: dict, key: str) -> list[str]:
        v = entry.get(key)
        if isinstance(v, str):
            return [v.strip()] if v.strip() else []
        if isinstance(v, (list, tuple, set)):
            return [str(x).strip() for x in v if x is not None and str(x).strip()]
        return []

    out: list[dict] = []
    for entry in value:
        if not isinstance(entry, dict):
            continue
        whatsapp = names(entry, "whatsapp")
        instagram = names(entry, "instagram")
        threads = names(entry, "instagram_threads")
        if not whatsapp and not instagram and not threads:
            continue
        person: dict = {}
        if whatsapp:
            person["whatsapp"] = whatsapp[0]
        if instagram:
            person["instagram"] = instagram
        if threads:
            person["instagram_threads"] = threads
        out.append(person)
    return out


def _config_from_json(cfg_json) -> dict:
    """BuildConfig JSON (or an already-decoded dict) -> builder cfg dict."""
    if isinstance(cfg_json, (str, bytes, bytearray)):
        parsed = json.loads(cfg_json) if cfg_json else {}
    elif isinstance(cfg_json, dict):
        parsed = cfg_json
    elif cfg_json is None:
        parsed = {}
    else:
        raise TypeError("cfg_json must be a JSON string or dict")
    if not isinstance(parsed, dict):
        raise ValueError("cfg_json must decode to an object")

    me_raw = parsed.get("me") or {}
    if not isinstance(me_raw, dict):
        me_raw = {}
    reddit = me_raw.get("reddit") or ""
    if not isinstance(reddit, str):
        reddit_list = _name_list(reddit)
        reddit = reddit_list[0] if reddit_list else ""
    year = parsed.get("year")
    return {
        "year": int(year) if year is not None else 2026,
        "timezone": str(parsed.get("timezone") or "UTC"),
        "language": str(parsed.get("language") or "auto"),
        "anonymize_contacts": bool(parsed.get("anonymize_contacts", True)),
        "me": {
            "whatsapp": _name_list(me_raw.get("whatsapp")),
            "instagram": _name_list(me_raw.get("instagram")),
            "reddit": reddit,
            "github": _name_list(me_raw.get("github")),
        },
        "people": _clean_people(parsed.get("people")),
    }


def scan(data_dir: str) -> str:
    """JSON of ScanResult["platforms"] for the 6 web platforms (counts/formats only)."""
    status = _platforms_status(Path(data_dir))
    platforms = {}
    for name in _WEB_PLATFORMS:
        info = status[name]
        detail = {k: v for k, v in info.items() if k != "status"}
        platforms[name] = {"status": info["status"], "detail": detail}
    return json.dumps(platforms, ensure_ascii=False)


def _github_candidates(root: Path, year: int, tz: ZoneInfo) -> list[str]:
    """Commit author emails in the target year, most frequent first (top 10).

    Uses the pure-Python git reader directly: it must work under Pyodide
    (no git binary) and must not pull in the CLI github builder. Emails are
    returned to the local page only — never written to stats or warnings.
    A repo that fails to read contributes no candidates instead of failing
    the whole lookup for the other platforms."""
    gh_dir = root / "github"
    if not (gh_dir / "repositories_000001.json").is_file():
        return []
    from wrapped.github.puregit import log as _pure_log

    counts: Counter = Counter()
    for repo in sorted(gh_dir.glob("repositories/*/*.git")):
        try:
            commits = _pure_log(repo, year, tz)
        except Exception:
            continue
        counts.update(c["email"] for c in commits)
    return [email for email, _ in counts.most_common(10)]


def candidates(data_dir: str, cfg_json: str) -> str:
    """JSON {"whatsapp": [...], "instagram": [...], "reddit": [...], "github": [...]} candidate names/emails."""
    cfg = _config_from_json(cfg_json)
    tz = ZoneInfo(cfg["timezone"])
    root = Path(data_dir)
    result = {
        "whatsapp": _whatsapp_candidates(root / "whatsapp"),
        "instagram": _instagram_candidates(root / "instagram", tz),
        "reddit": _reddit_candidates(root / "reddit", int(cfg["year"]), tz),
        "github": _github_candidates(root, int(cfg["year"]), tz),
    }
    return json.dumps(result, ensure_ascii=False)


_PEOPLE_CANDIDATES_LIMIT = 30


def people_candidates(data_dir: str, cfg_json: str) -> str:
    """JSON {"whatsapp": [{"name", "count"}], "instagram": [{"folder",
    "title", "others", "count"}]}: 1:1 chats for the target year, sorted by
    message count descending (capped). Mirrors how ``build_whatsapp`` /
    ``_dms`` classify direct chats and name the other side, reusing their
    parsers; ``me`` comes from cfg. Real names return to the local page
    only and are never logged."""
    cfg = _config_from_json(cfg_json)
    tz = ZoneInfo(cfg["timezone"])
    year = int(cfg["year"])
    root = Path(data_dir)

    me_wa = {clean_name(n) for n in cfg["me"]["whatsapp"] if n}
    direct_wa: Counter = Counter()
    for chat in load_chats(root / "whatsapp" / "chats"):
        msgs = [m for m in chat.parsed.messages if m.ts.year == year]
        others = chat.parsed.senders - me_wa if me_wa else chat.parsed.senders
        is_group = chat.parsed.group_hint or len(others) >= (2 if me_wa else 3)
        if not is_group and msgs:
            name = display_name(next(iter(others))) if len(others) == 1 else display_name(chat.title)
            direct_wa[name] += len(msgs)
    whatsapp = [
        {"name": name, "count": n}
        for name, n in sorted(direct_wa.items(), key=lambda kv: (-kv[1], kv[0]))[:_PEOPLE_CANDIDATES_LIMIT]
    ]

    me_ig = {n.strip() for n in cfg["me"]["instagram"] if n and n.strip()}
    instagram: list[dict] = []
    inbox = root / "instagram" / "export" / "your_instagram_activity" / "messages" / "inbox"
    if inbox.is_dir():
        warnings: list[str] = []
        for chat_dir in sorted(inbox.iterdir()):
            if not chat_dir.is_dir():
                continue
            chat = _parse_dm_dir(chat_dir, tz, warnings)
            msgs = [m for m in chat.messages if m.ts.year == year]
            others = chat.senders - me_ig if me_ig else chat.senders
            is_group = chat.group_hint or len(others) >= (2 if me_ig else 3)
            if not is_group and msgs:
                instagram.append({
                    "folder": chat.folder,
                    "title": chat.title,
                    "others": sorted(others),
                    "count": len(msgs),
                })
    instagram.sort(key=lambda c: (-c["count"], c["folder"]))
    return json.dumps(
        {"whatsapp": whatsapp, "instagram": instagram[:_PEOPLE_CANDIDATES_LIMIT]},
        ensure_ascii=False,
    )


def build(data_dir: str, cfg_json: str, out_dir: str,
          progress: Callable[[str, float], None] | None = None) -> str:
    """Run the shared build (GitHub only when its metadata file is present); JSON {"stats", "warnings", "media"}."""
    cfg = _config_from_json(cfg_json)
    warnings: list[str] = []
    data_path = Path(data_dir)
    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)
    # The returned media list is every file under out_dir/media, so clear
    # leftovers from an earlier build first -- the result must only ever
    # contain this run's files (the worker also rmtrees /out/media, but
    # web.build stays correct on its own).
    shutil.rmtree(out_path / "media", ignore_errors=True)
    include_github = (data_path / "github" / "repositories_000001.json").is_file()
    stats, _report = build_core(
        cfg, data_path, out_path, warnings, include_github=include_github, progress=progress
    )
    media: list[str] = []
    media_root = out_path / "media"
    if media_root.is_dir():
        media = [
            p.relative_to(out_path).as_posix()
            for p in sorted(media_root.rglob("*"))
            if p.is_file()
        ]
    return json.dumps(
        {"stats": stats, "warnings": _web_warnings(warnings), "media": media}, ensure_ascii=False
    )
