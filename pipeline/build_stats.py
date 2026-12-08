"""Build web/public/stats.json from local platform exports, or run preflight/demo helpers.

Usage:
  uv run python build_stats.py                 # build stats.json from data/
  uv run python build_stats.py --check         # inspect tools, config, and data/
  uv run python build_stats.py --check --json  # machine-readable check for AI agents
  uv run python build_stats.py --demo          # write synthetic demo stats.json + stickers
"""

import argparse
import json
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.config import ROOT, load_config
from wrapped.demo import build_demo
from wrapped.doctor import check_workspace, print_report
from wrapped.github.build import build_github
from wrapped.google.build import build_google
from wrapped.instagram.build import build_instagram
from wrapped.overall import build_overall, scrub_top_words
from wrapped.reddit.build import build_reddit
from wrapped.steam.build import build_steam
from wrapped.whatsapp.build import build_whatsapp

SCHEMA_VERSION = 1


def build(cfg: dict, data_dir: Path, web_public: Path, warnings: list[str]) -> tuple[dict, dict]:
    whatsapp, report, wa_private = build_whatsapp(data_dir / "whatsapp", cfg, web_public / "media", warnings)
    instagram, report["instagram"], ig_private = build_instagram(data_dir / "instagram", cfg, warnings)
    reddit, report["reddit"], rd_private = build_reddit(data_dir / "reddit", cfg, warnings)
    youtube, google, report["google"] = build_google(data_dir / "google", cfg, warnings)
    report["words_removed"] = scrub_top_words(cfg, [wa_private, ig_private, rd_private])
    stats = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": datetime.now(ZoneInfo(cfg["timezone"])).isoformat(timespec="seconds"),
        "year": int(cfg["year"]),
        "whatsapp": whatsapp,
        "instagram": instagram,
        "reddit": reddit,
        "youtube": youtube,
        "google": google,
        "steam": build_steam(data_dir / "steam", int(cfg["year"]), warnings),
        "github": build_github(data_dir / "github", cfg, warnings),
    }
    stats["overall"], report["people"] = build_overall(stats, cfg, wa_private, ig_private, warnings)
    drop_unused(stats)
    return stats, report


def drop_unused(stats: dict) -> None:
    """Clear per-chat derived lists not used by any slide while preserving schema shape."""
    for platform in ("whatsapp", "instagram"):
        section = stats.get(platform) or {}
        for chat in section.get("chats", []) + (section.get("dms") or {}).get("chats", []):
            data = chat.get("stats", chat)
            if "top_words" in data:
                data["top_words"], data["top_emojis"] = [], []
    activity = (stats.get("instagram") or {}).get("activity") or {}
    for key in ("top_liked_accounts", "top_viewed_stories"):
        if key in activity:
            activity[key] = []


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="Build stats.json from personal data exports.")
    ap.add_argument("--config", type=Path, help="default: ../config.yaml")
    ap.add_argument("--data", type=Path, default=ROOT / "data")
    ap.add_argument("--out", type=Path, default=ROOT / "web" / "public")
    ap.add_argument("--show-candidates", action="store_true", help="print candidate names when `me` is unset (real names)")
    ap.add_argument("--check", action="store_true", help="inspect tools, config, and data/ without building")
    ap.add_argument("--json", action="store_true", help="with --check, print JSON output")
    ap.add_argument("--demo", action="store_true", help="generate synthetic demo stats.json and placeholder stickers")
    args = ap.parse_args(argv)

    if args.check:
        status = check_workspace(args.data, args.config, args.out)
        print_report(status, as_json=args.json)
        return

    if args.demo:
        warnings: list[str] = []
        cfg = load_config(args.config, warnings)
        stats = build_demo(args.out / "media", year=int(cfg["year"]))
        out_file = args.out / "stats.json"
        out_file.parent.mkdir(parents=True, exist_ok=True)
        out_file.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Wrote synthetic demo stats: {out_file} ({out_file.stat().st_size / 1024:.1f} KB)")
        return

    warnings = []
    cfg = load_config(args.config, warnings)
    cfg["show_candidates"] = args.show_candidates
    stats, report = build(cfg, args.data, args.out, warnings)

    out_file = args.out / "stats.json"
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")

    # Report: counts only; raw message text is never printed.
    if stats.get("whatsapp"):
        print(f"WhatsApp: {report['chats']} chats, parsed {report['messages_parsed']}, "
              f"in {cfg['year']}: {report['messages_in_year']}")
        for i, r in enumerate(report["per_chat"], 1):
            kind = "group" if r["group"] else "direct"
            print(f"  - chat {i} ({kind}): {r['messages_in_year']} messages, unparsed lines: {r['unparsed_lines']}")
    ig = report["instagram"]
    if "dm_chats" in ig:
        print(f"Instagram DMs: {ig['dm_chats']} chats ({ig['dm_files']} files), parsed {ig['dm_messages_parsed']}, "
              f"in {cfg['year']}: {ig['dm_messages_in_year']}")
    for name, n in ig["files"].items():
        print(f"  - {name}: {n} records")
    rd = report["reddit"]
    if "comments_in_year" in rd:
        print(f"Reddit {cfg['year']}: {rd['comments_in_year']} comments, {rd['posts_in_year']} posts, "
              f"{rd['chat_in_year']} chat messages")
    for name, n in rd.items():
        if name.endswith(".csv"):
            print(f"  - {name}: {n} rows")
    gg = report["google"]
    if "watch_parsed" in gg:
        print(f"YouTube: {gg['watch_parsed']} watch entries (undated {gg['watch_bad_dates']}), "
              f"in {cfg['year']}: {gg['watch_in_year']}")
    if "search_in_year" in gg:
        print(f"Google {cfg['year']}: {gg['search_in_year']} searches")
    if "app_events_in_year" in gg:
        print(f"App usage {cfg['year']}: {gg['app_events_in_year']} events "
              f"(system components filtered: {gg['app_events_system']})")
    if "photos" in gg:
        print(f"Google Photos {cfg['year']}: {gg['photos']} items (JSON sidecars only)")
    if stats.get("steam"):
        st = stats["steam"]
        print(f"Steam {cfg['year']}: {st['orders']} orders, {st['items']} items, net {st['spent']} {st.get('currency', 'USD')}")
    if stats.get("github"):
        gh = stats["github"]
        print(f"GitHub {cfg['year']}: {gh['commits']} commits, {gh['repos_active']} repos, {gh['active_days']} active days")
    print(f"Name scrubbing: removed {report['words_removed']} contact-name token(s) from top_words")
    for i, p in enumerate(report["people"], 1):
        print(f"  - person {i}: {' + '.join(p['found']) or 'not found in data'}")
    ov = stats["overall"]
    platforms_str = ", ".join(f"{p['name']} {p['messages']}" for p in ov["platforms"]) or "none"
    print(f"Overall: {platforms_str} — total messages {ov['totals']['messages']}, interactions {ov['totals']['interactions']}")
    for w in warnings:
        print(f"WARNING: {w}")
    print(f"Wrote: {out_file} ({out_file.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
