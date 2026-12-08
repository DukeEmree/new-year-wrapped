import json
import zipfile

import pytest

import build_stats
from test_instagram import dm, owned, page

WORDS = ("apple pear cherry banana fig plum quince pomegranate mulberry sourcherry melon watermelon lemon orange tangerine "
         "grapefruit pineapple coconut avocado mango papaya kiwi peach apricot blackberry").split()
FAKE_NAMES = ["alex", "morgan", "alex_88", "smith", "camsmith_x", "sam", "riley", "ghost",
              "instagramuser_111", "instagramuser_222", "other_999", "missing"]
PEOPLE = [
    {"whatsapp": "Alex Morgan", "instagram": ["Alex M.", "alex_88"]},
    {"whatsapp": "Cam Smith", "instagram": ["camsmith_x"],
     "instagram_threads": ["instagramuser_111", "instagramuser_222"]},
    {"whatsapp": "Missing Person", "instagram": ["ghost_account"]},
]


def _wa_zip(chats_dir, title, lines):
    with zipfile.ZipFile(chats_dir / f"WhatsApp Chat with {title}.zip", "w") as zf:
        zf.writestr(f"WhatsApp Chat with {title}.txt", "\n".join(lines) + "\n")


def _ig_chat(inbox, folder, title, msgs):
    d = inbox / folder
    d.mkdir(parents=True)
    d.joinpath("message_1.html").write_text(page("".join(dm(s, ts, t) for s, ts, t in msgs), title),
                                            encoding="utf-8")


@pytest.fixture
def data(tmp_path):
    chats = tmp_path / "data" / "whatsapp" / "chats"
    chats.mkdir(parents=True)
    _wa_zip(chats, "Alex Morgan", [
        f"1.03.2026 10:{i:02d} - {'Sam' if i % 2 else 'Alex Morgan'}: {w} {w} alex morgan"
        for i, w in enumerate(WORDS)])
    _wa_zip(chats, "Cam Smith", [f"2.03.2026 11:0{i} - {s}: hello" for i, s in enumerate(["Cam Smith", "Sam", "Cam Smith"])])
    _wa_zip(chats, "Sam", ["3.03.2026 12:00 - Sam: sam here", "3.03.2026 12:01 - Sam: okay"])
    _wa_zip(chats, "Family", [f"4.03.2026 13:0{i} - {s}: hello" for i, s in enumerate(["Mom", "Dad", "Sam"])])

    root = tmp_path / "data" / "instagram" / "export"
    act = root / "your_instagram_activity"
    inbox = act / "messages" / "inbox"
    _ig_chat(inbox, "alex_88_123", "Alex M.", [
        ("Alex M.", "Mar 05, 2026 10:00 am", "alex hey"), ("Me", "Mar 05, 2026 10:01 am", "good"),
        ("Alex M.", "Mar 05, 2026 10:02 am", "alex arrived"), ("Me", "Mar 05, 2026 10:03 am", "great")])
    for folder in ("instagramuser_111", "instagramuser_222"):
        _ig_chat(inbox, folder, "Instagram User", [
            ("Instagram User", "Apr 01, 2026 9:00 am", "hey"), ("Me", "Apr 01, 2026 9:01 am", "hey")])
    _ig_chat(inbox, "other_999", "Riley Green", [("Riley Green", "May 01, 2026 9:00 am", "hey")])

    likes = act / "likes"
    likes.mkdir(parents=True)
    likes.joinpath("liked_posts.html").write_text(page(
        owned("alex_88", "Jun 01, 2026 9:00 am") + owned("alex_88", "Jun 02, 2026 9:00 am")
        + owned("alex_88", "Jun 02, 2025 9:00 am")), encoding="utf-8")
    stories = act / "story_interactions"
    stories.mkdir()
    stories.joinpath("story_likes.html").write_text(page(owned("alex_88", "Jun 03, 2026 9:00 am")), encoding="utf-8")
    return tmp_path


def _build(data, anonymize=True, people=PEOPLE):
    cfg = {"year": 2026, "timezone": "UTC", "language": "auto", "anonymize_contacts": anonymize,
           "me": {"whatsapp": ["Sam"], "instagram": ["Me"], "reddit": ""}, "people": people}
    warnings: list[str] = []
    stats, report = build_stats.build(cfg, data / "data", data / "web", warnings)
    return stats, report, warnings


def _all_top_words(stats):
    wa, ig = stats["whatsapp"], stats["instagram"]["dms"]
    lists = [wa["totals"]["top_words"], ig["totals"]["top_words"]]
    lists += [c["stats"]["top_words"] for c in wa["chats"] + ig["chats"]]
    return lists


def test_names_removed_from_top_words(data):
    stats, report, _ = _build(data)
    for words in _all_top_words(stats):
        assert not {"alex", "morgan", "sam", "smith"} & {w["word"] for w in words}
    assert len(stats["whatsapp"]["totals"]["top_words"]) == 20
    assert report["words_removed"] > 0


def test_names_kept_when_not_anonymized(data):
    stats, report, _ = _build(data, anonymize=False)
    assert stats["whatsapp"]["totals"]["top_words"][0]["word"] in ("alex", "morgan")
    assert report["words_removed"] == 0


def test_matching_and_overall(data):
    stats, report, warnings = _build(data)
    ov = stats["overall"]
    assert ov["top_people"] == [
        {"name": "A.", "total": 29, "platforms": {"whatsapp": 25, "instagram": 4},
         "interactions": {"story_likes": 1, "liked_posts": 2}},
        {"name": "C.", "total": 7, "platforms": {"whatsapp": 3, "instagram": 4},
         "interactions": {"story_likes": 0, "liked_posts": 0}},
        {"name": "S.", "total": 2, "platforms": {"whatsapp": 2, "instagram": 0}, "interactions": None},
        {"name": "R.", "total": 1, "platforms": {"whatsapp": 0, "instagram": 1}, "interactions": None},
    ]
    assert stats["reddit"] is None
    assert ov["platforms"] == [{"name": "whatsapp", "messages": 33}, {"name": "instagram", "messages": 9}]
    assert ov["totals"] == {"messages": 42, "interactions": 3}
    assert len(ov["hours"]) == 24 and sum(ov["hours"]) == 42
    assert "people[2].whatsapp: name not matched" in warnings
    assert "people[2].instagram: 1 name(s) not matched" in warnings
    assert not any("people[1]" in w for w in warnings)
    assert not any("Missing" in w or "ghost" in w for w in warnings)
    assert report["people"][0] == {"name": "A.", "found": ["whatsapp", "instagram"]}
    assert platform_sections_unchanged(data, stats)


def platform_sections_unchanged(data, stats):
    """Matching only affects `overall`."""
    without, _, _ = _build(data, people=[])
    return all(stats[k] == without[k] for k in ("whatsapp", "instagram")) and "people" not in without["overall"]


def test_no_real_names_in_stats_json(data):
    stats, _, _ = _build(data)
    dumped = json.dumps(stats, ensure_ascii=False).lower()
    for name in FAKE_NAMES:
        assert name not in dumped
