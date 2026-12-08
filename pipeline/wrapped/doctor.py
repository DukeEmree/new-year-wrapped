"""Privacy-safe preflight doctor: checks tools, config.yaml, and data/ folder readiness.

Never reads or prints raw message text, contact names, usernames, emails, or file contents.
"""

import json
import shutil
from pathlib import Path

import yaml

from wrapped.config import ROOT


def _tool_status() -> dict[str, bool]:
    return {
        "python3": shutil.which("python3") is not None,
        "uv": shutil.which("uv") is not None,
        "node": shutil.which("node") is not None,
        "bun": shutil.which("bun") is not None,
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "ffprobe": shutil.which("ffprobe") is not None,
        "git": shutil.which("git") is not None,
    }


def _config_status(config_path: Path | None) -> dict:
    path = config_path or (ROOT / "config.yaml")
    exists = path.exists()
    target = path if exists else (ROOT / "config.yaml.example")
    cfg = {}
    if target.exists():
        cfg = yaml.safe_load(target.read_text(encoding="utf-8")) or {}
    me = cfg.get("me") or {}
    return {
        "exists": exists,
        "using_example": not exists,
        "year": cfg.get("year", 2026),
        "timezone": cfg.get("timezone", "UTC"),
        "language": cfg.get("language", "auto"),
        "anonymize_contacts": bool(cfg.get("anonymize_contacts", True)),
        "me_configured": {
            "whatsapp": bool(me.get("whatsapp")),
            "instagram": bool(me.get("instagram")),
            "reddit": bool(me.get("reddit")),
            "github": bool(me.get("github")),
        },
        "people_mappings": len(cfg.get("people") or []),
    }


def _platforms_status(data_dir: Path) -> dict[str, dict]:
    # WhatsApp
    wa_dir = data_dir / "whatsapp"
    wa_zips = list((wa_dir / "chats").glob("*.zip")) if (wa_dir / "chats").is_dir() else []
    wa_media = [d for d in ("WhatsApp Animated Gifs", "WhatsApp Stickers", "WhatsApp Voice Notes") if (wa_dir / d).is_dir()]
    wa = {
        "status": "ready" if wa_zips else ("partial" if wa_media else "missing"),
        "format": "zip" if wa_zips else None,
        "chat_zips": len(wa_zips),
        "media_folders": len(wa_media),
    }

    # Instagram
    ig_root = data_dir / "instagram" / "export"
    ig_inbox = ig_root / "your_instagram_activity" / "messages" / "inbox"
    ig_json = len(list(ig_inbox.glob("*/message_*.json"))) if ig_inbox.is_dir() else 0
    ig_html = len(list(ig_inbox.glob("*/message_*.html"))) if ig_inbox.is_dir() else 0
    ig_fmt = "json" if ig_json else ("html" if ig_html else None)
    ig = {
        "status": "ready" if (ig_json or ig_html) else ("partial" if ig_root.is_dir() else "missing"),
        "format": ig_fmt,
        "dm_files": ig_json + ig_html,
    }

    # Reddit
    rd_root = data_dir / "reddit" / "export"
    rd_csvs = list(rd_root.glob("*.csv")) if rd_root.is_dir() else []
    rd = {
        "status": "ready" if rd_csvs else "missing",
        "format": "csv" if rd_csvs else None,
        "csv_files": len(rd_csvs),
    }

    # Google Takeout (YouTube + Search + Play Store + Photos)
    gg_dir = data_dir / "google"
    takeouts = sorted(gg_dir.glob("export*/Takeout")) if gg_dir.is_dir() else []
    gg_json = sum(len(list(t.rglob("*.json"))) for t in takeouts)
    gg_html = sum(len(list(t.rglob("*.html"))) for t in takeouts)
    photos = list((gg_dir / "photos").rglob("*.json")) if (gg_dir / "photos").is_dir() else []
    gg_fmt = "json" if gg_json else ("html" if gg_html else None)
    gg = {
        "status": "ready" if (takeouts or photos) else "missing",
        "format": gg_fmt,
        "takeout_accounts": len(takeouts),
        "photo_sidecars": len(photos),
    }

    # Steam
    st_dir = data_dir / "steam"
    st_files = list(st_dir.glob("*.txt")) if st_dir.is_dir() else []
    st = {
        "status": "ready" if st_files else "missing",
        "format": "txt" if st_files else None,
        "txt_files": len(st_files),
    }

    # GitHub
    gh_dir = data_dir / "github"
    gh_meta = (gh_dir / "repositories_000001.json").exists()
    gh_repos = list(gh_dir.glob("repositories/*/*.git")) if gh_dir.is_dir() else []
    gh = {
        "status": "ready" if (gh_meta and gh_repos) else ("partial" if (gh_meta or gh_repos) else "missing"),
        "format": "git" if gh_repos else None,
        "bare_repos": len(gh_repos),
    }

    return {
        "whatsapp": wa,
        "instagram": ig,
        "reddit": rd,
        "google": gg,
        "steam": st,
        "github": gh,
    }


def check_workspace(data_dir: Path, config_path: Path | None = None, web_public: Path | None = None) -> dict:
    """Return a structured, privacy-safe status snapshot of the workspace."""
    pub = web_public or (ROOT / "web" / "public")
    return {
        "tools": _tool_status(),
        "config": _config_status(config_path),
        "platforms": _platforms_status(data_dir),
        "outputs": {
            "stats_json": (pub / "stats.json").exists(),
            "film_music": (pub / "music" / "film.wav").exists(),
            "fast_music": (pub / "music" / "film-fast.wav").exists(),
        },
    }


def print_report(status: dict, as_json: bool = False) -> None:
    if as_json:
        print(json.dumps(status, indent=2))
        return
    tools = status["tools"]
    ok_tools = [k for k, v in tools.items() if v]
    missing_tools = [k for k, v in tools.items() if not v]
    print(f"Tools available: {', '.join(ok_tools) or 'none'}")
    if missing_tools:
        print(f"Tools missing:   {', '.join(missing_tools)}")

    cfg = status["config"]
    cfg_state = "config.yaml" if cfg["exists"] else "config.yaml.example (copy to config.yaml)"
    print(f"Config: {cfg_state} · year={cfg['year']} · timezone={cfg['timezone']} · language={cfg['language']} · anonymize={cfg['anonymize_contacts']}")
    me_ok = [k for k, v in cfg["me_configured"].items() if v]
    print(f"Configured 'me': {', '.join(me_ok) or 'none yet'} · people mappings: {cfg['people_mappings']}")

    print("Platforms in data/:")
    for name, info in status["platforms"].items():
        details = [f"{k}={v}" for k, v in info.items() if k not in ("status", "format") and v]
        fmt = f" [{info['format']}]" if info.get("format") else ""
        extra = f" ({', '.join(details)})" if details else ""
        print(f"  - {name:<10} {info['status']}{fmt}{extra}")

    outs = status["outputs"]
    print(f"Outputs: stats.json={'yes' if outs['stats_json'] else 'no'} · film.wav={'yes' if outs['film_music'] else 'no'} · film-fast.wav={'yes' if outs['fast_music'] else 'no'}")
