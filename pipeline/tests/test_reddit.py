import csv
import json
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

import build_stats
from wrapped.reddit.build import build_reddit, parse_ts, subreddit_of

IST = ZoneInfo("Europe/Istanbul")
SECRETS = [
    "Long comment about campus stray cat feeding schedule 😀",
    "Library study room recommendations for finals week",
    "Post title must stay private",
    "Post body must also stay private",
    "Private chat message text",
    "https://www.reddit.com/r/Cats/comments/abc123/secret_title/",
    "10.20.30.40",
    "secret_chat_partner",
]


def write_csv(path, header, rows):
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


@pytest.fixture
def rd(tmp_path):
    root = tmp_path / "data" / "reddit" / "export"
    root.mkdir(parents=True)
    write_csv(root / "comments.csv", ["body", "id", "subreddit", "ip", "date", "permalink"], [
        [SECRETS[0], "c1", "Cats", SECRETS[6], "2026-07-23 22:30:00 UTC", SECRETS[5]],
        [SECRETS[1], "c2", "Cats", SECRETS[6], "2026-07-24 10:00:00 UTC", SECRETS[5]],
        ["short reply", "c3", "Books", SECRETS[6], "2026-07-25 09:00:00 UTC", SECRETS[5]],
        # UTC Dec 31 22:00 -> Istanbul Jan 1 2027: out of year
        ["newyear", "c4", "Books", SECRETS[6], "2026-12-31 22:00:00 UTC", SECRETS[5]],
    ])
    write_csv(root / "posts.csv", ["id", "permalink", "date", "ip", "subreddit", "gildings", "title", "url", "body"], [
        ["p1", SECRETS[5], "2026-07-20 12:00:00 UTC", SECRETS[6], "Cats", "0", SECRETS[2], "", SECRETS[3]],
    ])
    write_csv(root / "comment_votes.csv", ["id", "permalink", "direction"], [
        ["v1", "https://www.reddit.com/r/Cats/comments/x/y/z/", "up"],
        ["v2", "https://www.reddit.com/r/Cats/comments/x/y/", "up"],
        ["v3", "https://www.reddit.com/r/Movies/comments/x/y/", "down"],
        ["v4", "https://www.reddit.com/r/Movies/comments/x/y/", "none"],
    ])
    write_csv(root / "chat_history.csv",
              ["message_id", "created_at", "updated_at", "username", "message", "channel_url", "conversation_type"], [
        ["m1", "2026-08-02 14:00:00 UTC", "", "/u/my_handle", SECRETS[4], "chan1", "direct"],
        ["m2", "2026-08-02 14:05:00 UTC", "", "/u/" + SECRETS[7], SECRETS[4], "chan1", "direct"],
        ["m3", "2026-08-02 14:06:00 UTC", "", "my_handle", SECRETS[4], "chan1", "direct"],
        ["m4", "2025-08-02 14:06:00 UTC", "", "my_handle", SECRETS[4], "chan2", "direct"],
    ])
    write_csv(root / "subscribed_subreddits.csv", ["subreddit"], [["Cats"], ["Movies"]])
    write_csv(root / "saved_posts.csv", ["id", "permalink"], [["s1", SECRETS[5]]])
    return tmp_path


def _cfg(me):
    return {"year": 2026, "timezone": "Europe/Istanbul", "anonymize_contacts": True, "me": {"reddit": me}}


def test_parse_ts_and_subreddit():
    assert parse_ts("2026-11-03 19:55:21 UTC", IST) == datetime(2026, 11, 3, 22, 55, 21)
    assert parse_ts("2026-12-31 22:00:00 UTC", IST) == datetime(2027, 1, 1, 1, 0)
    assert parse_ts("", IST) is None
    assert subreddit_of("https://www.reddit.com/r/Photography/comments/a/b/") == "Photography"
    assert subreddit_of("https://www.reddit.com/user/x/") is None


def test_counts_filters_and_votes(rd):
    warnings: list[str] = []
    data, report, _ = build_reddit(rd / "data" / "reddit", _cfg("u/my_handle"), warnings)
    assert data["comments"]["total"] == 3 and data["posts"]["total"] == 1
    assert data["comments"]["months"][6] == 3
    assert data["first_activity"] == "2026-07-20T15:00:00"
    assert data["hours"][1] == 1
    assert data["night_activity"] == 1
    assert data["longest_streak"] == {"days": 2, "start": "2026-07-24", "end": "2026-07-25"}
    assert data["top_subreddits"] == [{"name": "Community 1", "count": 3}, {"name": "Community 2", "count": 1}]
    assert data["comment_words"]["longest"] == 9
    assert data["top_emojis"] == [{"emoji": "😀", "count": 1}]
    v = data["votes"]
    assert v["scope"] == "all_time" and v["up"] == 2 and v["down"] == 1 and v["up_ratio"] == 0.667
    assert v["top_subreddits"] == [{"name": "Community 1", "count": 2}, {"name": "Community 3", "count": 1}]
    c = data["chat"]
    assert c["messages"] == {"total": 3, "me": 2, "others": 1} and c["conversations"] == 1
    assert c["top_chats"] == [{"name": "S.", "total": 3, "me": 2, "others": 1}]
    assert data["subscribed_subreddits"] == 2 and data["saved_posts"] == 1
    assert report["post_votes.csv"] == 0
    assert any("post_votes.csv not found" in w for w in warnings)


def test_missing_me_and_missing_folder(rd, tmp_path):
    warnings: list[str] = []
    data, _, _ = build_reddit(rd / "data" / "reddit", _cfg(""), warnings)
    assert data["chat"]["messages"]["me"] is None and data["chat"]["top_chats"] is None
    assert any("me.reddit" in w for w in warnings) and not any("my_handle" in w for w in warnings)
    warnings = []
    build_reddit(rd / "data" / "reddit", {**_cfg(""), "show_candidates": True}, warnings)
    assert any("me.reddit" in w and "my_handle" in w for w in warnings)

    warnings = []
    data, _, _ = build_reddit(tmp_path / "missing", _cfg("x"), warnings)
    assert data is None and any("reddit" in w for w in warnings)


def test_stats_json_has_no_reddit_text(rd):
    stats, _ = build_stats.build(_cfg("my_handle"), rd / "data", rd / "web", [])
    dumped = json.dumps(stats, ensure_ascii=False)
    for s in SECRETS:
        assert s not in dumped
    assert "Cats" not in dumped and "Movies" not in dumped
    assert "secret_title" not in dumped and "abc123" not in dumped


def test_subreddit_names_kept_when_not_anonymized(rd):
    cfg = {**_cfg("my_handle"), "anonymize_contacts": False}
    data, _, _ = build_reddit(rd / "data" / "reddit", cfg, [])
    assert data["top_subreddits"][0]["name"] == "Cats"
