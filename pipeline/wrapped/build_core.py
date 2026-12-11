"""Shared stats-build orchestration for the CLI and the web (Pyodide) entry.

This lives inside the ``wrapped`` package (rather than in the top-level
``build_stats.py`` script) so the web build, which packages ``pipeline/wrapped``
automatically, contains the single shared implementation. ``build_stats.build``
is a thin delegating wrapper preserving its original signature/defaults.

GitHub is imported lazily and only when ``include_github`` (the web entry
sets it exactly when a GitHub export is present in the data dir).
"""

from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.google.build import build_google
from wrapped.instagram.build import build_instagram
from wrapped.overall import build_overall, scrub_top_words
from wrapped.reddit.build import build_reddit
from wrapped.steam.build import build_steam
from wrapped.whatsapp.build import build_whatsapp

SCHEMA_VERSION = 1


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


def build_core(
    cfg: dict,
    data_dir: Path,
    web_public: Path,
    warnings: list[str],
    include_github: bool = True,
    progress: Callable[[str, float], None] | None = None,
) -> tuple[dict, dict]:
    """Build the stats dict (see build_stats.build for the CLI contract).

    ``progress``, if given, is called as ``progress(stage, fraction)`` at the
    start of each platform stage (stage in whatsapp/instagram/reddit/google/
    steam/github/overall, fraction = completed-stage share in 0..1) and once
    with ``("done", 1.0)`` at the end.
    """
    stages = ["whatsapp", "instagram", "reddit", "google", "steam"]
    if include_github:
        stages.append("github")
    stages.append("overall")
    total = len(stages)
    step = 0

    def emit(stage: str) -> None:
        nonlocal step
        if progress is not None:
            progress(stage, step / total)
        step += 1

    emit("whatsapp")
    whatsapp, report, wa_private = build_whatsapp(data_dir / "whatsapp", cfg, web_public / "media", warnings)
    emit("instagram")
    instagram, report["instagram"], ig_private = build_instagram(data_dir / "instagram", cfg, warnings)
    emit("reddit")
    reddit, report["reddit"], rd_private = build_reddit(data_dir / "reddit", cfg, warnings)
    emit("google")
    youtube, google, report["google"] = build_google(data_dir / "google", cfg, warnings)
    report["words_removed"] = scrub_top_words(cfg, [wa_private, ig_private, rd_private])
    emit("steam")
    steam = build_steam(data_dir / "steam", int(cfg["year"]), warnings)
    if include_github:
        emit("github")
        from wrapped.github.build import build_github

        github = build_github(data_dir / "github", cfg, warnings)
    else:
        github = None
    stats = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": datetime.now(ZoneInfo(cfg["timezone"])).isoformat(timespec="seconds"),
        "year": int(cfg["year"]),
        "whatsapp": whatsapp,
        "instagram": instagram,
        "reddit": reddit,
        "youtube": youtube,
        "google": google,
        "steam": steam,
        "github": github,
    }
    emit("overall")
    stats["overall"], report["people"] = build_overall(stats, cfg, wa_private, ig_private, warnings)
    drop_unused(stats)
    if progress is not None:
        progress("done", 1.0)
    return stats, report
