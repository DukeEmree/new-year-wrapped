"""Build the `reddit` section of stats.json from Reddit GDPR CSV exports."""

import csv
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.whatsapp.build import initial
from wrapped.whatsapp.stats import NIGHT_HOURS, longest_streak
from wrapped.whatsapp.text import emojis, top, words

SUBREDDIT_RE = re.compile(r"/r/([^/]+)/")


def read_csv(path: Path, cols: list[str], warnings: list[str], report: dict) -> list[dict]:
    """Read only `cols` columns (sensitive columns like `ip` are never read)."""
    if not path.exists():
        warnings.append(f"Reddit: {path.name} not found")
        report[path.name] = 0
        return []
    with open(path, encoding="utf-8", newline="") as f:
        reader = csv.reader(f)
        header = next(reader, [])
        idx = {c: header.index(c) for c in cols if c in header}
        rows = [{c: (row[i] if i < len(row) else "") for c, i in idx.items()} for row in reader]
    report[path.name] = len(rows)
    return rows


def username(name: str) -> str:
    """Chat exports use '/u/name'; config.yaml may use 'name' or 'u/name'."""
    return name.strip().removeprefix("/u/").removeprefix("u/")


def parse_ts(text: str, tz: ZoneInfo) -> datetime | None:
    """'2026-11-03 19:55:21 UTC' -> naive local time in `tz`."""
    try:
        utc = datetime.strptime(text.strip(), "%Y-%m-%d %H:%M:%S UTC").replace(tzinfo=timezone.utc)
    except ValueError:
        return None
    return utc.astimezone(tz).replace(tzinfo=None)


def subreddit_of(permalink: str) -> str | None:
    m = SUBREDDIT_RE.search(permalink)
    return m.group(1) if m else None


def candidate_names(chat_rows: list[dict]) -> list[str]:
    """Most frequent chat username among already year-filtered rows (CLI logic)."""
    cand = Counter(r.get("username") for r in chat_rows if r.get("username")).most_common(1)
    return [cand[0][0]] if cand else []


def candidates(rd_dir: Path, year: int, tz: ZoneInfo) -> list[str]:
    """Candidate ``me`` username from ``chat_history.csv`` under ``rd_dir``."""
    warnings: list[str] = []
    report: dict = {}
    rows = read_csv(rd_dir / "export" / "chat_history.csv", ["created_at", "username", "channel_url"], warnings, report)
    for r in rows:
        r["ts"] = parse_ts(r.get("created_at", ""), tz)
        r["username"] = username(r.get("username", ""))
    rows = [r for r in rows if r["ts"] and r["ts"].year == year]
    return candidate_names(rows)


def _months(times: list[datetime]) -> list[int]:
    out = [0] * 12
    for t in times:
        out[t.month - 1] += 1
    return out


def build_reddit(rd_dir: Path, cfg: dict, warnings: list[str]) -> tuple[dict | None, dict, dict]:
    """Return (section, report, private). `private` is never written to stats.json."""
    report: dict = {}
    private: dict = {"names": set(), "word_lists": []}
    root = rd_dir / "export"
    if not root.is_dir():
        warnings.append("data/reddit/export not found: reddit section null")
        return None, report, private

    year = int(cfg["year"])
    tz = ZoneInfo(cfg["timezone"])
    language = cfg.get("language", "auto")
    anonymize = bool(cfg.get("anonymize_contacts", True))
    me_cfg = (cfg.get("me") or {}).get("reddit") or []
    me = {username(n) for n in ([me_cfg] if isinstance(me_cfg, str) else me_cfg) if n and n.strip()}

    def read(name: str, cols: list[str]) -> list[dict]:
        return read_csv(root / name, cols, warnings, report)

    comments = read("comments.csv", ["date", "subreddit", "body"])
    posts = read("posts.csv", ["date", "subreddit"])
    for r in comments + posts:
        r["ts"] = parse_ts(r.get("date", ""), tz)
    dated = [r["ts"] for r in comments + posts if r["ts"]]
    first = min(dated) if dated else None
    comments = [r for r in comments if r["ts"] and r["ts"].year == year]
    posts = [r for r in posts if r["ts"] and r["ts"].year == year]
    report["comments_in_year"], report["posts_in_year"] = len(comments), len(posts)

    times = [r["ts"] for r in comments + posts]
    hours = [0] * 24
    for t in times:
        hours[t.hour] += 1
    lengths = [len(r.get("body", "").split()) for r in comments]
    emo, wrd = Counter(), Counter()
    for r in comments:
        emo.update(emojis(r.get("body", "")))
        wrd.update(words(r.get("body", ""), language=language))
    subs = Counter(r["subreddit"] for r in comments + posts if r.get("subreddit"))

    votes = {"up": Counter(), "down": Counter()}
    for name in ("comment_votes.csv", "post_votes.csv"):
        for r in read(name, ["permalink", "direction"]):
            d = r.get("direction")
            if d in votes:
                votes[d][subreddit_of(r.get("permalink", ""))] += 1
    up, down = sum(votes["up"].values()), sum(votes["down"].values())
    voted = votes["up"] + votes["down"]
    voted.pop(None, None)

    chat = read("chat_history.csv", ["created_at", "username", "channel_url"])
    for r in chat:
        r["ts"] = parse_ts(r.get("created_at", ""), tz)
        r["username"] = username(r.get("username", ""))
    chat = [r for r in chat if r["ts"] and r["ts"].year == year]
    report["chat_in_year"] = len(chat)
    me_known = bool(me)
    if not me_known:
        cand = candidate_names(chat)
        name = (cand[0] if cand else "(none)") if cfg.get("show_candidates") else "pass --show-candidates to view"
        warnings.append(f"Add your username to me.reddit in config.yaml; most frequent: {name}")
    channels: dict[str, Counter] = {}
    partners: dict[str, set] = {}
    for r in chat:
        ch = r.get("channel_url", "")
        side = "me" if r.get("username") in me else "others"
        channels.setdefault(ch, Counter())[side] += 1
        if side == "others":
            partners.setdefault(ch, set()).add(r.get("username", ""))
    sides = sum(channels.values(), Counter())
    private["names"] = {n for ps in partners.values() for n in ps}

    # Subreddit names are anonymized by default with consistent "Community N" labels across lists.
    labels: dict[str, str] = {}
    if anonymize:
        for name, _ in subs.most_common() + voted.most_common():
            labels.setdefault(name, f"Community {len(labels) + 1}")

    def ranked(c: Counter) -> list[dict]:
        return [{"name": labels.get(r["name"], r["name"]), "count": r["count"]} for r in top(c, 5, "name")]

    top_chats = None
    if me_known:
        top_chats = []
        for ch, c in sorted(channels.items(), key=lambda kv: -sum(kv[1].values()))[:5]:
            names = sorted(partners.get(ch, set())) or ["?"]
            label = ", ".join(initial(n) if anonymize else n for n in names)
            top_chats.append({"name": label, "total": c["me"] + c["others"], "me": c["me"], "others": c["others"]})

    data = {
        "me_configured": me_known,
        "first_activity": first.isoformat(timespec="seconds") if first else None,
        "comments": {"total": len(comments), "months": _months([r["ts"] for r in comments])},
        "posts": {"total": len(posts), "months": _months([r["ts"] for r in posts])},
        "hours": hours,
        "night_activity": sum(hours[h] for h in NIGHT_HOURS),
        "active_days": len({t.date() for t in times}),
        "longest_streak": longest_streak({t.date() for t in times}),
        "top_subreddits": ranked(subs),
        "comment_words": {
            "average": round(sum(lengths) / len(lengths), 1) if lengths else None,
            "longest": max(lengths) if lengths else None,
        },
        "top_emojis": top(emo, 10, "emoji"),
        "top_words": top(wrd, 20, "word"),
        "votes": {
            "scope": "all_time",
            "up": up,
            "down": down,
            "up_ratio": round(up / (up + down), 3) if up + down else None,
            "top_subreddits": ranked(voted),
        },
        "chat": {
            "messages": {"total": len(chat), "me": sides["me"] if me_known else None,
                         "others": sides["others"] if me_known else None},
            "conversations": len(channels),
            "top_chats": top_chats,
        },
        "subscribed_subreddits": len(read("subscribed_subreddits.csv", ["subreddit"])),
        "saved_posts": len(read("saved_posts.csv", ["id"])),
    }
    private["word_lists"].append((data, wrd))
    return data, report, private
