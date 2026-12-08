import json
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import pytest

import build_stats
from wrapped.instagram.build import build_instagram
from wrapped.instagram.html import fix_text, parse_ts

IST = ZoneInfo("Europe/Istanbul")
UTC = ZoneInfo("UTC")
REC = '<div class="pam _3-95 _2ph- _a6-g uiBoxWhite noborder">'

SENTENCES = [
    "Bringing watermelon to the Saturday picnic",
    "The fish in the aquarium grew so fast",
    "My new book cover is bright orange",
    "Do not add cinnamon to this recipe",
    "Front row at the concert was unforgettable",
    "Saw Saturn rings through the telescope",
    "Long caption of a liked post right here",
    "Caption of a shared reel in direct messages",
]
ACCOUNTS = ["alex_reads", "sam.dev", "alex_reads_alt"]


def page(body: str, title: str = "Chat") -> str:
    return (f'<html><head><meta charset="utf-8"><title>{title}</title></head><body>'
            f'<div role="main"><time datetime="2026-12-04T15:56Z">Dec 4, 2026, 07:56 UTC</time>'
            f'{body}</div></body></html>')


def dm(sender: str, ts: str, text: str = "", link: str | None = None) -> str:
    share = ""
    if link:
        share = f'<div><div>{SENTENCES[7]}</div><div>account</div><div><a href="{link}">{link}</a></div></div>'
    return (f'{REC}<h2 class="_3-95 _2pim _a6-h _a6-i">{sender}</h2>'
            f'<div class="_3-95 _a6-p"><div><div></div><div>{text}</div>{share}<div></div></div></div>'
            f'<div class="_3-94 _a6-o">{ts}</div></div>')


def owned(user: str, ts: str, owner_label: str = "Owner", user_label: str = "Username") -> str:
    """Like / story record with nested tables."""
    return (f'{REC}<div class="_3-95 _a6-p">{REC}<div class="_a6-p"><table>'
            f'<tr><td class="_a6_q">Caption</td><td class="_2piu _a6_r">{SENTENCES[6]}</td></tr>'
            f'<tr><td class="_a6_q"><div>{REC}<h2 class="_3-95 _2pim _a6-h _a6-i">{owner_label}</h2>'
            f'<div class="_a6-p"><table><tr><td class="_a6_q">Name</td><td class="_2piu _a6_r">Display Name</td></tr>'
            f'<tr><td class="_a6_q">{user_label}</td><td class="_2piu _a6_r">{user}</td></tr></table></div>'
            f'</div></div></td></tr></table></div></div></div><div class="_3-94 _a6-o">{ts}</div></div>')


def comment(text: str, ts: str) -> str:
    return (f'{REC}<div class="_a6-p"><table><tr><td class="_2pin _a6_q">Comment<div><div>{text}</div></div></td></tr>'
            f'<tr><td class="_2pin _a6_q">Time</td><td class="_2pin _2piu _a6_r">{ts}</td></tr></table></div></div>')


def follower(user: str) -> str:
    return (f'{REC}<div class="_a6-p"><div><div><a href="https://www.instagram.com/{user}">{user}</a></div>'
            f'<div>Dec 03, 2026 1:15 pm</div></div></div></div>')


def following(user: str) -> str:
    return (f'{REC}<h2 class="_3-95 _2pim _a6-h _a6-i">{user}</h2><div class="_a6-p"><div><div>'
            f'<a href="https://www.instagram.com/_u/{user}">link</a></div><div>Dec 03, 2026 1:14 pm</div></div></div></div>')


def test_parse_ts_en_and_tr():
    # December: PST (UTC-8) -> Istanbul (UTC+3) = +11h
    assert parse_ts("Dec 04, 2026 7:16 am", IST) == datetime(2026, 12, 4, 18, 16)
    assert parse_ts("Ara 04, 2026 7:16 am", IST) == datetime(2026, 12, 4, 18, 16)
    assert parse_ts("Jan 10, 2026 12:05 am", IST) == datetime(2026, 1, 10, 11, 5)
    assert parse_ts("Jul 15, 2026 12:30 pm", IST) == datetime(2026, 7, 15, 22, 30)
    assert parse_ts("Şub 01, 2026 11:59 pm", IST) == datetime(2026, 2, 2, 10, 59)
    assert parse_ts("Dec 31, 2025 2:00 pm", IST) == datetime(2026, 1, 1, 1, 0)
    assert parse_ts("Foo 01, 2026 1:00 am", IST) is None


def test_fix_text():
    broken = "Café résumé".encode("utf-8").decode("latin-1")
    assert broken != "Café résumé"
    assert fix_text(broken) == "Café résumé"
    assert fix_text("Café résumé") == "Café résumé"
    assert fix_text("AÇÃO") == "AÇÃO"
    broken_emoji = "😂❤️ — hello".encode("utf-8").decode("latin-1")
    assert fix_text(broken_emoji) == "😂❤️ — hello"


@pytest.fixture
def ig_html(tmp_path):
    root = tmp_path / "data" / "instagram" / "export"
    act = root / "your_instagram_activity"
    inbox = act / "messages" / "inbox"

    alex = inbox / "alex_123"
    alex.mkdir(parents=True)
    (alex / "message_1.html").write_text(page(
        dm("Alex Morgan", "Mar 02, 2026 9:00 am", "", "https://www.instagram.com/reel/AAA/")
        + dm("Me", "Mar 02, 2026 8:00 am", "You sent an attachment.", "https://www.instagram.com/reel/BBB/")
        + dm("Me", "Mar 01, 2026 11:00 pm", f"{SENTENCES[1]} 😀")
        + dm("Alex Morgan", "Mar 01, 2026 10:50 pm", "Reacted 😂 to your message"),
        "Alex Morgan"), encoding="utf-8")
    (alex / "message_2.html").write_text(page(
        dm("Alex Morgan", "Mar 01, 2026 10:40 pm", SENTENCES[0])
        + dm("Me", "Dec 30, 2025 1:00 am", "old year"),
        "Alex Morgan"), encoding="utf-8")

    grp = inbox / "group_456"
    grp.mkdir()
    (grp / "message_1.html").write_text(page(
        f'{REC}<h2 class="_a6-h">Participants: Me, Jordan, Taylor</h2></div>'
        + dm("Jordan", "Apr 05, 2026 1:00 pm", "Jordan joined the group.")
        + dm("Jordan", "Apr 05, 2026 1:05 pm", SENTENCES[2], "https://www.instagram.com/p/CCC/")
        + dm("Me", "Apr 05, 2026 1:06 pm", SENTENCES[3]),
        "Book Club"), encoding="utf-8")

    likes = act / "likes"
    likes.mkdir(parents=True)
    (likes / "liked_posts.html").write_text(page(
        owned(ACCOUNTS[0], "May 01, 2026 10:00 am") + owned(ACCOUNTS[0], "May 02, 2026 10:00 am")
        + owned(ACCOUNTS[1], "May 03, 2026 10:00 am") + owned(ACCOUNTS[1], "Jan 03, 2025 10:00 am")),
        encoding="utf-8")
    (likes / "liked_comments.html").write_text(page(""), encoding="utf-8")

    stories = act / "story_interactions"
    stories.mkdir()
    (stories / "stories_viewed.html").write_text(page(
        owned(ACCOUNTS[2], "Nov 10, 2026 9:00 am") + owned(ACCOUNTS[2], "Nov 11, 2026 9:00 am")
        + owned(ACCOUNTS[1], "Dec 01, 2026 9:00 am")), encoding="utf-8")

    (act / "comments").mkdir()
    (act / "comments" / "post_comments_1.html").write_text(page(
        comment(SENTENCES[4], "Jun 01, 2026 3:00 pm") + comment(SENTENCES[5], "Jun 01, 2025 3:00 pm")),
        encoding="utf-8")

    ff = root / "connections" / "followers_and_following"
    ff.mkdir(parents=True)
    (ff / "followers_1.html").write_text(page(follower("jordan") + follower("taylor")), encoding="utf-8")
    (ff / "following.html").write_text(page(following("jordan") + following("sam.dev") + following("alex_reads")),
                                       encoding="utf-8")

    for rel in ("posts/202606/a.jpg", "posts/202606/b.webp", "stories/202610/c.mp4",
                "reels/202611/d.mp4", "reels/202611/d.srt", "stories/202512/e.mp4"):
        f = root / "media" / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(b"")
    return tmp_path


def _cfg(me, tz="Europe/Istanbul"):
    return {"year": 2026, "timezone": tz, "anonymize_contacts": True, "me": {"instagram": me}}


def test_dms_multipart_shares_and_groups(ig_html):
    warnings: list[str] = []
    data, report, _ = build_instagram(ig_html / "data" / "instagram", _cfg(["Me", "sample_handle"]), warnings)
    assert report["dm_chats"] == 2 and report["dm_files"] == 3
    dms = data["dms"]
    assert dms["totals"]["messages"] == {"total": 6, "me": 3, "others": 3}
    assert dms["top_contacts"] == [{"name": "A.", "total": 4, "me": 2, "others": 2}]
    assert dms["top_groups"] == [{"name": "Group 1", "total": 2, "me": 1, "others": 1}]
    assert dms["shares"]["reel"] == {"total": 2, "me": 1, "others": 1}
    assert dms["shares"]["post"] == {"total": 1, "me": 0, "others": 1}
    assert dms["top_reel_contact"] == {"name": "A.", "count": 1}
    t = dms["totals"]
    assert t["top_emojis"] == [{"emoji": "😀", "count": 1}]
    assert all(w["word"] not in ("attachment", "sent") for w in t["top_words"])
    assert "media" not in t
    assert t["months"][2] == 4 and t["months"][3] == 2
    assert not any("me.instagram" in w for w in warnings)


def test_activity_counts_and_missing_files(ig_html):
    warnings: list[str] = []
    data, report, _ = build_instagram(ig_html / "data" / "instagram", _cfg(["Me"]), warnings)
    a = data["activity"]
    assert a["liked_posts"] == 3 and a["liked_comments"] == 0 and a["story_likes"] == 0
    assert a["comments"] == 1 and a["stories_viewed"] == 3 and a["searches"] == 0
    assert a["stories_viewed_months"][10] == 2 and a["stories_viewed_months"][11] == 1
    assert a["top_liked_accounts"] == [{"name": "A.", "count": 2}, {"name": "S.", "count": 1}]
    assert data["own_media"]["posts"] == {"total": 2, "months": [0] * 5 + [2] + [0] * 6}
    assert data["connections"] == {"followers": 2, "following": 3, "mutual": 1, "not_following_back": 2}
    assert report["files"]["liked_posts.html"] == 4
    assert any("no records found in liked_comments.html" in w for w in warnings)
    assert any("story_likes.html not found" in w for w in warnings)


def test_instagram_json_export(tmp_path):
    root = tmp_path / "data" / "instagram" / "export"
    act = root / "your_instagram_activity"
    inbox = act / "messages" / "inbox" / "alex_123"
    inbox.mkdir(parents=True)
    ts1 = int(datetime(2026, 4, 10, 12, 0, tzinfo=timezone.utc).timestamp())
    ts2 = int(datetime(2026, 4, 10, 12, 5, tzinfo=timezone.utc).timestamp())
    mojibake_name = "René".encode("utf-8").decode("latin-1")
    (inbox / "message_1.json").write_text(json.dumps({
        "title": mojibake_name,
        "participants": [{"name": "Me"}, {"name": mojibake_name}],
        "messages": [
            {"sender_name": "Me", "timestamp_ms": ts2 * 1000, "content": "Check this reel",
             "share": {"link": "https://www.instagram.com/reel/XYZ/"}},
            {"sender_name": mojibake_name, "timestamp_ms": ts1 * 1000, "content": "Coffee tomorrow?"},
        ],
    }), encoding="utf-8")

    (act / "likes").mkdir(parents=True)
    (act / "likes" / "liked_posts.json").write_text(json.dumps({
        "likes_media_likes": [{"title": "alex_reads", "string_list_data": [{"timestamp": ts1}]}]
    }), encoding="utf-8")
    (act / "likes" / "liked_comments.json").write_text(json.dumps({"likes_comment_likes": []}), encoding="utf-8")
    (act / "story_interactions").mkdir(parents=True)
    (act / "story_interactions" / "stories_viewed.json").write_text(json.dumps({
        "impressions_history_stories_viewed": [{"string_map_data": {"Author": {"value": "alex_reads"}, "Time": {"timestamp": ts1}}}]
    }), encoding="utf-8")
    (act / "story_interactions" / "story_likes.json").write_text(json.dumps({"story_activities_story_likes": []}), encoding="utf-8")
    (act / "comments").mkdir(parents=True)
    (act / "comments" / "post_comments_1.json").write_text(json.dumps([
        {"string_map_data": {"Time": {"timestamp": ts1}}}
    ]), encoding="utf-8")
    ff = root / "connections" / "followers_and_following"
    ff.mkdir(parents=True)
    (ff / "followers_1.json").write_text(json.dumps([{"string_list_data": [{"value": "alex_reads"}]}]), encoding="utf-8")
    (ff / "following.json").write_text(json.dumps({"relationships_following": [{"string_list_data": [{"value": "alex_reads"}]}]}), encoding="utf-8")

    warnings: list[str] = []
    data, _, _ = build_instagram(tmp_path / "data" / "instagram", _cfg(["Me"], tz="UTC"), warnings)
    assert data is not None
    assert data["dms"]["totals"]["messages"] == {"total": 2, "me": 1, "others": 1}
    assert data["dms"]["top_contacts"] == [{"name": "R.", "total": 2, "me": 1, "others": 1}]
    assert data["dms"]["shares"]["reel"] == {"total": 1, "me": 1, "others": 0}
    assert data["activity"]["liked_posts"] == 1 and data["activity"]["stories_viewed"] == 1 and data["activity"]["comments"] == 1
    assert data["connections"] == {"followers": 1, "following": 1, "mutual": 1, "not_following_back": 0}


def test_missing_me_and_missing_folder(ig_html, tmp_path):
    warnings: list[str] = []
    data, _, _ = build_instagram(ig_html / "data" / "instagram", _cfg(""), warnings)
    assert data["me_configured"] is False
    assert data["dms"]["totals"]["messages"]["me"] is None
    assert data["dms"]["top_reel_contact"] is None
    assert any("me.instagram" in w for w in warnings) and not any("Me" in w for w in warnings)
    warnings = []
    build_instagram(ig_html / "data" / "instagram", {**_cfg(""), "show_candidates": True}, warnings)
    assert any("me.instagram" in w and "Me" in w for w in warnings)

    warnings = []
    data, _, _ = build_instagram(tmp_path / "missing", _cfg(["Me"]), warnings)
    assert data is None and any("instagram" in w for w in warnings)


def test_stats_json_has_no_text_or_account_names(ig_html):
    cfg = _cfg(["Me"])
    stats, _ = build_stats.build(cfg, ig_html / "data", ig_html / "web", [])
    dumped = json.dumps(stats, ensure_ascii=False)
    for s in SENTENCES:
        assert s not in dumped
    for name in ACCOUNTS + ["Alex", "Book Club", "Jordan", "Taylor", "jordan"]:
        assert name not in dumped
