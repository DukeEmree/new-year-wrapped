"""Build the `instagram` section of stats.json from Instagram HTML or JSON exports."""

from collections import Counter
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.instagram import html, json_export
from wrapped.instagram.dm import DmChat, parse_chat, share_counts
from wrapped.whatsapp.build import initial
from wrapped.whatsapp.stats import Raw, collect, finalize

MEDIA_EXT = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".mp4", ".mov"}
WA_ONLY = ("media", "deleted", "edited")  # not tracked in Instagram DMs


def _stats(raw: Raw, me_known: bool) -> dict:
    s = finalize(raw, me_known)
    for k in WA_ONLY:
        del s[k]
    return s


def _split(c: Counter, me_known: bool) -> dict:
    total = c["me"] + c["others"]
    return {"total": total, "me": c["me"] if me_known else None, "others": c["others"] if me_known else None}


def _parse_dm_dir(chat_dir: Path, tz: ZoneInfo, warnings: list[str]) -> DmChat:
    if list(chat_dir.glob("message_*.json")):
        return json_export.parse_chat_json(chat_dir, tz, warnings)
    return parse_chat(chat_dir, tz, warnings)


def candidate_names(chats) -> list[str]:
    """Top-3 most frequent DM senders (the CLI's candidate logic)."""
    seen = Counter(s for c in chats for s in c.senders)
    return [s for s, _ in seen.most_common(3)]


def candidates(ig_dir: Path, tz: ZoneInfo) -> list[str]:
    """Candidate ``me`` names from the DM inbox under ``ig_dir``."""
    inbox = ig_dir / "export" / "your_instagram_activity" / "messages" / "inbox"
    if not inbox.is_dir():
        return []
    warnings: list[str] = []
    chats = [_parse_dm_dir(d, tz, warnings) for d in sorted(inbox.iterdir()) if d.is_dir()]
    return candidate_names(chats)


def _dms(inbox: Path, me: set[str], year: int, tz: ZoneInfo, anonymize: bool, language: str,
         warnings: list[str], report: dict, private: dict, show_candidates: bool = False) -> dict:
    chats: list[DmChat] = []
    if inbox.is_dir():
        chats = [_parse_dm_dir(d, tz, warnings) for d in sorted(inbox.iterdir()) if d.is_dir()]
    if not chats:
        warnings.append("Instagram: no DM chats found")

    private["folders"] = {c.folder for c in chats}
    me_known = bool(me)
    if not me_known:
        cand = candidate_names(chats)
        names = ", ".join(cand) if show_candidates else "pass --show-candidates to view"
        warnings.append(f"Add your display name to me.instagram in config.yaml; {len(cand)} candidate(s) ({names})")
    elif chats and not any(me & c.senders for c in chats):
        warnings.append("None of the names in me.instagram matched a sender in DMs")

    total, shares = Raw(), {"reel": Counter(), "post": Counter()}
    entries = []
    report.update(dm_chats=len(chats), dm_files=0, dm_messages_parsed=0, dm_messages_in_year=0)
    for chat in chats:
        msgs = [m for m in chat.messages if m.ts.year == year]
        raw = collect(msgs, me, set(), language=language)
        total.merge(raw)
        sc = share_counts(chat, me, year)
        for k in shares:
            shares[k] += sc[k]
        others = chat.senders - me if me_known else chat.senders
        is_group = chat.group_hint or len(others) >= (2 if me_known else 3)
        name = next(iter(others)) if me_known and len(others) == 1 and not is_group else chat.title
        stats = _stats(raw, me_known)
        entries.append({"name": name, "type": "group" if is_group else "direct",
                        "stats": stats, "_n": len(msgs), "_reels_me": sc["reel"]["me"]})
        private["names"] |= chat.senders | {chat.title}
        private["word_lists"].append((stats, raw.words))
        if not is_group and msgs:
            private["direct"].append({"folder": chat.folder, "title": chat.title, "others": others, "n": len(msgs)})
        report["dm_files"] += chat.files
        report["dm_messages_parsed"] += len(chat.messages)
        report["dm_messages_in_year"] += len(msgs)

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

    top_reel = None
    direct = [e for e in entries if e["type"] == "direct" and e["_reels_me"]]
    if me_known and direct:
        best = max(direct, key=lambda e: e["_reels_me"])
        top_reel = {"name": best["name"], "count": best["_reels_me"]}
    for e in entries:
        del e["_n"], e["_reels_me"]

    def ranking(kind: str) -> list[dict]:
        return [{"name": e["name"], **e["stats"]["messages"]} for e in entries if e["type"] == kind]

    totals = _stats(total, me_known)
    private["word_lists"].append((totals, total.words))
    return {
        "totals": totals,
        "shares": {k: _split(v, me_known) for k, v in shares.items()},
        "top_reel_contact": top_reel,
        "top_contacts": ranking("direct"),
        "top_groups": ranking("group"),
        "chats": entries,
    }


def _timed_html(path: Path, year: int, tz: ZoneInfo, warnings: list[str], report: dict) -> list:
    """Records in HTML file belonging to `year`: [(datetime, node)]."""
    recs = html.records(html.load(path, warnings), path.name, warnings)
    report["files"][path.name] = len(recs)
    out = []
    for rec in recs:
        ts = html.record_time(rec, tz)
        if ts and ts.year == year:
            out.append((ts, rec))
    return out


def _owners_html(items: list) -> Counter:
    counts = Counter(html.owner(rec) for _, rec in items)
    counts.pop(None, None)
    return counts


def _timed_owned(base: Path, stem: str, year: int, tz: ZoneInfo, warnings: list[str], report: dict) -> tuple[list, Counter]:
    """Auto-detect `<stem>.json` vs `<stem>.html` -> (timestamps, owner Counter)."""
    jp = base / f"{stem}.json"
    if jp.exists():
        return json_export.timed_owned_json(jp, year, tz, warnings, report)
    items = _timed_html(base / f"{stem}.html", year, tz, warnings, report)
    return [ts for ts, _ in items], _owners_html(items)


def _top_accounts(counts: Counter, anonymize: bool, n: int = 5) -> list[dict]:
    return [{"name": initial(u) if anonymize else u, "count": c} for u, c in counts.most_common(n)]


def _own_media(media_dir: Path, year: int) -> dict:
    out = {}
    for kind in ("posts", "stories", "reels"):
        months = [0] * 12
        for f in (media_dir / kind).glob("*/*"):
            ym = f.parent.name
            if f.suffix.lower() in MEDIA_EXT and len(ym) == 6 and ym.isdigit() and int(ym[:4]) == year:
                months[int(ym[4:]) - 1] += 1
        out[kind] = {"total": sum(months), "months": months}
    return out


def _usernames_html(path: Path, warnings: list[str], report: dict) -> set[str]:
    recs = html.records(html.load(path, warnings), path.name, warnings)
    report["files"][path.name] = len(recs)
    names = set()
    for rec in recs:
        node = rec.css_first("h2") or rec.css_first("a")
        if node is not None and node.text(strip=True):
            names.add(html.fix_text(node.text(strip=True)).lower())
    return names


def build_instagram(ig_dir: Path, cfg: dict, warnings: list[str]) -> tuple[dict | None, dict, dict]:
    """Return (section, report, private). `private` is never written to stats.json."""
    report: dict = {"files": {}}
    private: dict = {"names": set(), "direct": [], "folders": set(), "word_lists": [], "owners": {}}
    root = ig_dir / "export"
    if not root.is_dir():
        warnings.append("data/instagram/export not found: instagram section null")
        return None, report, private

    year = int(cfg["year"])
    tz = ZoneInfo(cfg["timezone"])
    language = cfg.get("language", "auto")
    anonymize = bool(cfg.get("anonymize_contacts", True))
    me_cfg = (cfg.get("me") or {}).get("instagram") or []
    me = {n.strip() for n in ([me_cfg] if isinstance(me_cfg, str) else me_cfg) if n and n.strip()}

    act = root / "your_instagram_activity"
    dms = _dms(act / "messages" / "inbox", me, year, tz, anonymize, language, warnings, report, private, bool(cfg.get("show_candidates")))

    liked_posts_ts, liked_posts_owners = _timed_owned(act / "likes", "liked_posts", year, tz, warnings, report)
    liked_comments_ts, _ = _timed_owned(act / "likes", "liked_comments", year, tz, warnings, report)
    viewed_ts, viewed_owners = _timed_owned(act / "story_interactions", "stories_viewed", year, tz, warnings, report)
    story_likes_ts, story_likes_owners = _timed_owned(act / "story_interactions", "story_likes", year, tz, warnings, report)

    owners = private["owners"] = {
        "liked_posts": liked_posts_owners,
        "story_likes": story_likes_owners,
        "stories_viewed": viewed_owners,
    }
    for c in owners.values():
        private["names"] |= set(c)

    comment_json = sorted((act / "comments").glob("post_comments_*.json"))
    comment_html = sorted((act / "comments").glob("post_comments_*.html"))
    if comment_json:
        comments_count = json_export.count_comments_json(comment_json, year, tz, warnings, report)
    elif comment_html:
        comments_count = sum(len(_timed_html(f, year, tz, warnings, report)) for f in comment_html)
    else:
        warnings.append("Instagram: post_comments_*.json/html not found")
        comments_count = 0

    viewed_months = [0] * 12
    for ts in viewed_ts:
        viewed_months[ts.month - 1] += 1

    search_dir = root / "logged_information" / "recent_searches"
    search_jsons = [search_dir / "word_or_phrase_searches.json", search_dir / "profile_searches.json", search_dir / "recent_searches.json"]
    if any(p.exists() for p in search_jsons):
        searches = json_export.count_searches_json(search_jsons, year, tz, warnings, report)
    else:
        searches = (
            len(_timed_html(search_dir / "recent_searches.html", year, tz, warnings, report))
            + len(_timed_html(search_dir / "profile_searches.html", year, tz, warnings, report))
        )

    ff = root / "connections" / "followers_and_following"
    follower_jsons = sorted(ff.glob("followers_*.json"))
    if follower_jsons:
        followers = set().union(*(json_export.usernames_json(f, warnings, report) for f in follower_jsons))
    else:
        followers = set().union(*(_usernames_html(f, warnings, report) for f in sorted(ff.glob("followers_*.html")))) if ff.is_dir() else set()

    if (ff / "following.json").exists():
        following = json_export.usernames_json(ff / "following.json", warnings, report)
    else:
        following = _usernames_html(ff / "following.html", warnings, report)

    data = {
        "me_configured": bool(me),
        "dms": dms,
        "activity": {
            "liked_posts": len(liked_posts_ts),
            "liked_comments": len(liked_comments_ts),
            "comments": comments_count,
            "story_likes": len(story_likes_ts),
            "stories_viewed": len(viewed_ts),
            "stories_viewed_months": viewed_months,
            "searches": searches,
            "top_liked_accounts": _top_accounts(owners["liked_posts"], anonymize),
            "top_viewed_stories": _top_accounts(owners["stories_viewed"], anonymize),
        },
        "own_media": _own_media(root / "media", year),
        "connections": {
            "followers": len(followers),
            "following": len(following),
            "mutual": len(followers & following),
            "not_following_back": len(following - followers),
        },
    }
    return data, report, private
