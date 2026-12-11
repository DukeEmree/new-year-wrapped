"""wrapped.web entry points + fixtures_raw end-to-end (CLI layout and web build)."""

import importlib
import json
import sys
from pathlib import Path

import pytest

import build_stats
from tests.fixtures_raw import (
    GITHUB_ME_COMMITS,
    GITHUB_ME_EMAIL,
    GITHUB_OTHER_EMAIL,
    GITHUB_PRIVATE_REPO,
    extract_to_cli_data,
    generate_fixtures,
)
from wrapped import web

CFG = {
    "year": 2026,
    "timezone": "UTC",
    "language": "auto",
    "anonymize_contacts": True,
    "me": {
        "whatsapp": ["Alex Example"],
        "instagram": ["Alex Example"],
        "reddit": "alex_example",
    },
}


def _fixture_data(tmp_path: Path) -> Path:
    raw = tmp_path / "raw"
    generate_fixtures(raw)
    return extract_to_cli_data(raw, tmp_path / "data")


def test_fixtures_cli_build_all_platforms_non_null(tmp_path):
    data = _fixture_data(tmp_path)
    warnings: list[str] = []
    stats, _report = build_stats.build(dict(CFG, people=[]), data, tmp_path / "web", warnings)
    for section in ("whatsapp", "instagram", "reddit", "youtube", "google", "steam"):
        assert stats[section] is not None, section
    assert stats["github"] is not None
    assert stats["github"]["commits"] == GITHUB_ME_COMMITS
    assert GITHUB_PRIVATE_REPO not in json.dumps(stats)
    assert stats["whatsapp"]["totals"]["messages"]["total"] > 0
    assert stats["instagram"]["dms"]["totals"]["messages"]["total"] > 0
    assert stats["reddit"]["comments"]["total"] > 0
    assert stats["youtube"]["watches"]["total"] > 0
    assert stats["steam"]["orders"] > 0


def test_web_scan_candidates_build(tmp_path):
    data = _fixture_data(tmp_path)
    scan = json.loads(web.scan(str(data)))
    assert set(scan) == {"whatsapp", "instagram", "reddit", "google", "steam", "github"}
    assert scan["github"] == {"status": "ready", "detail": {"format": "git", "bare_repos": 2}}
    assert scan["whatsapp"] == {
        "status": "ready",
        "detail": {"format": "zip", "chat_zips": 2, "media_folders": 0},
    }
    assert scan["instagram"]["detail"]["format"] == "json"
    assert scan["instagram"]["detail"]["dm_files"] == 2
    assert scan["reddit"]["detail"]["format"] == "csv"
    assert scan["reddit"]["detail"]["csv_files"] == 7
    assert scan["google"]["detail"]["takeout_accounts"] == 1
    assert scan["google"]["detail"]["photo_sidecars"] == 2
    assert scan["steam"]["detail"] == {"format": "txt", "txt_files": 1}

    cand = json.loads(web.candidates(str(data), json.dumps({"year": 2026, "timezone": "UTC"})))
    assert cand["whatsapp"] == ["Alex Example", "Sam Sample"]
    assert cand["instagram"][0] == "Alex Example"
    assert "Sam Sample" in cand["instagram"]
    assert cand["reddit"] == ["alex_example"]
    # GitHub candidates: author emails in the year, most frequent first.
    assert cand["github"] == [GITHUB_ME_EMAIL, GITHUB_OTHER_EMAIL]

    calls: list[tuple] = []
    out = tmp_path / "out"
    result = json.loads(
        web.build(str(data), json.dumps(CFG), str(out), progress=lambda s, f: calls.append((s, f)))
    )
    assert calls[-1] == ("done", 1.0)
    assert [stage for stage, _ in calls] == [
        "whatsapp", "instagram", "reddit", "google", "steam", "github", "overall", "done",
    ]
    assert all(0.0 <= frac <= 1.0 for _, frac in calls)
    assert [frac for _, frac in calls] == sorted(frac for _, frac in calls)

    stats = result["stats"]
    # CFG picks no GitHub email: the fallback (most frequent author) applies.
    assert stats["github"] is not None
    assert stats["github"]["commits"] == GITHUB_ME_COMMITS
    assert stats["github"]["top_repo"] == {"name": "sample-public", "commits": 3, "private": False}
    assert stats["year"] == 2026
    for section in ("whatsapp", "instagram", "reddit", "youtube", "google", "steam"):
        assert stats[section] is not None, section
    assert isinstance(result["warnings"], list)

    # every listed media path exists under out_dir, and stats sticker paths are listed
    assert result["media"], "expected sticker media from the fixtures"
    for rel in result["media"]:
        assert rel.startswith("media/")
        assert (out / rel).is_file(), rel
    sticker_paths = [s["path"] for s in stats["whatsapp"]["totals"]["top_stickers"]]
    assert sticker_paths and all(p in result["media"] for p in sticker_paths)


def test_web_import_and_build_with_blocked_heavy_imports(tmp_path, monkeypatch):
    data = _fixture_data(tmp_path)
    for name in ("selectolax", "selectolax.lexbor", "imagehash", "scipy", "scipy.fftpack"):
        monkeypatch.setitem(sys.modules, name, None)
    importlib.reload(importlib.import_module("wrapped.htmlparse"))
    importlib.reload(importlib.import_module("wrapped.whatsapp.media"))
    web_mod = importlib.reload(web)
    try:
        scan = json.loads(web_mod.scan(str(data)))
        assert scan["instagram"]["status"] == "ready"
        out = tmp_path / "out-blocked"
        result = json.loads(web_mod.build(str(data), json.dumps(CFG), str(out)))
    finally:
        importlib.reload(web_mod)
    stats = result["stats"]
    assert set(stats) >= {"whatsapp", "instagram", "reddit", "youtube", "google", "steam", "github"}
    assert stats["github"] is not None
    assert stats["github"]["commits"] == GITHUB_ME_COMMITS
    for section in ("whatsapp", "instagram", "reddit", "youtube", "google", "steam"):
        assert stats[section] is not None, section
    assert result["media"]
    for rel in result["media"]:
        assert (out / rel).is_file(), rel


def test_web_build_ignores_stale_media_from_earlier_run(tmp_path):
    data = _fixture_data(tmp_path)
    out = tmp_path / "out"
    stale = out / "media" / "legacy" / "stale-from-earlier-build.webp"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"stale")
    result = json.loads(web.build(str(data), json.dumps(CFG), str(out)))
    assert "media/legacy/stale-from-earlier-build.webp" not in result["media"]
    assert not stale.exists()
    assert result["media"]
    for rel in result["media"]:
        assert (out / rel).is_file(), rel


def test_web_warnings_mapping_rewrites_cli_hints_and_omits_absent_platforms():
    cli = [
        "data/whatsapp/chats has no chat zips: whatsapp section null",
        "data/instagram/export not found: instagram section null",
        "data/reddit/export not found: reddit section null",
        "data/google/export/Takeout not found: youtube and google sections null",
        "data/google/photos is empty: google.photos null",
        "data/steam is empty: steam section null",
        "data/github is empty: github section null",
        "me.github not set in config.yaml: using the most frequent commit author email",
        "GitHub: no commits found in 2026: github section null",
        "GitHub: no commits matched me.github emails: github section null",
        "Add your display name to me.whatsapp in config.yaml; 2 candidate(s) (pass --show-candidates to view)",
        "Add your display name to me.instagram in config.yaml; 3 candidate(s) (pass --show-candidates to view)",
        "Add your username to me.reddit in config.yaml; most frequent: pass --show-candidates to view",
        "None of the names in me.whatsapp matched a sender in the chats",
        "None of the names in me.instagram matched a sender in DMs",
        "ffmpeg/ffprobe not found: GIF detection uses built-in MP4 parser; voice note durations skipped",
        "No chat zip files found in data/whatsapp/chats",
        "Steam: no purchases found in 2026: steam section null",
        "Google Photos: no items found in 2026: google.photos null",
        "Instagram: post_comments_*.json/html not found",
        # The browser builder cannot upload a "WhatsApp Stickers" folder, so
        # this CLI hint is unactionable there (WhatsApp itself is present).
        "Sticker folder not found: WhatsApp Stickers",
    ]
    mapped = web._web_warnings(list(cli))
    texts = [w["text"] for w in mapped]
    # Absent-platform warnings are omitted entirely.
    assert not any("section null" in t or "sections null" in t for t in texts)
    assert not any(t.startswith("data/") for t in texts)
    # Candidate hints become structured Who-step instructions; candidate
    # counts survive in params, and no CLI-only wording remains in text.
    assert {
        "code": "whatsapp_candidates",
        "params": {"n": 2},
        "text": "Pick your WhatsApp display name in “Who are you?” to separate your messages (2 candidate(s) found).",
    } in mapped
    assert {
        "code": "instagram_candidates",
        "params": {"n": 3},
        "text": "Pick your Instagram display name in “Who are you?” to separate your messages (3 candidate(s) found).",
    } in mapped
    assert {
        "code": "reddit_candidate",
        "params": {},
        "text": "Pick your Reddit username in “Who are you?” to separate your messages",
    } in mapped
    assert {
        "code": "whatsapp_unmatched",
        "params": {},
        "text": "Your WhatsApp name didn’t match any sender in the chats — check your pick in “Who are you?”.",
    } in mapped
    assert {
        "code": "instagram_unmatched",
        "params": {},
        "text": "Your Instagram name didn’t match any sender in your DMs — check your pick in “Who are you?”.",
    } in mapped
    assert {
        "code": "voice_note_durations",
        "params": {},
        "text": "Voice note durations are not available in the browser builder.",
    } in mapped
    assert {
        "code": "no_whatsapp_zips",
        "params": {},
        "text": "No WhatsApp chat ZIPs were found.",
    } in mapped
    assert {
        "code": "github_no_email",
        "params": {},
        "text": "Pick your GitHub commit email in “Who are you?” — otherwise the most frequent commit email is used.",
    } in mapped
    assert {
        "code": "github_no_commits",
        "params": {"year": 2026},
        "text": "No GitHub commits were found in 2026.",
    } in mapped
    assert {
        "code": "github_unmatched",
        "params": {},
        "text": "None of the GitHub emails you picked matched a commit author — check your picks in “Who are you?”.",
    } in mapped
    assert not any(t.startswith("data/github") for t in texts)
    # Section-null keeps only the prefix, as a structured param.
    assert {
        "code": "section_null",
        "params": {"message": "Steam: no purchases found in 2026"},
        "text": "Steam: no purchases found in 2026.",
    } in mapped
    # "<name>.<field> null" (no "section" word) never matched the section-null
    # rewrite, so it passes through unchanged as an unknown warning.
    assert {"text": "Google Photos: no items found in 2026: google.photos null"} in mapped
    assert not any("config.yaml" in t or "--show-candidates" in t or "me.whatsapp" in t or "me.instagram" in t or "me.reddit" in t or "me.github" in t for t in texts)
    assert not any("ffmpeg/ffprobe not found" in t for t in texts)
    assert not any(t.startswith("Sticker folder not found") for t in texts)
    # Unknown warnings pass through with text only (no code/params).
    assert {"text": "Instagram: post_comments_*.json/html not found"} in mapped


def test_web_build_warnings_are_browser_facing_and_cli_unchanged(tmp_path):
    data = _fixture_data(tmp_path)
    no_me = dict(CFG, me={"whatsapp": [], "instagram": [], "reddit": ""})
    out = tmp_path / "out-web"
    web_result = json.loads(web.build(str(data), json.dumps(no_me), str(out)))
    for w in web_result["warnings"]:
        # Structured items: known warnings carry code/params + English text.
        assert isinstance(w, dict) and isinstance(w.get("text"), str), w
        assert "config.yaml" not in w["text"], w
        assert "--show-candidates" not in w["text"], w
        assert "section null" not in w["text"] and "sections null" not in w["text"], w
        assert "Alex Example" not in w["text"] and "Sam Sample" not in w["text"] and "alex_example" not in w["text"], w
        if "code" in w:
            assert w.get("params", {}) is not None, w
            assert "Alex Example" not in json.dumps(w.get("params", {})), w
    assert any("Who are you?" in w["text"] for w in web_result["warnings"])
    assert any(w.get("code") == "whatsapp_candidates" for w in web_result["warnings"])

    # CLI output stays byte-identical: the shared builders still emit the
    # original config.yaml / --show-candidates wording.
    cli_warnings: list[str] = []
    build_stats.build(dict(no_me, people=[]), data, tmp_path / "web-cli", cli_warnings)
    assert "Add your display name to me.whatsapp in config.yaml; 2 candidate(s) (pass --show-candidates to view)" in cli_warnings
    assert "Add your username to me.reddit in config.yaml; most frequent: pass --show-candidates to view" in cli_warnings


def test_web_build_on_empty_data_has_no_warnings(tmp_path):
    data = tmp_path / "empty"
    data.mkdir()
    result = json.loads(web.build(str(data), "{}", str(tmp_path / "out")))
    assert result["warnings"] == []


def test_people_candidates_lists_direct_chats_only(tmp_path):
    data = _fixture_data(tmp_path)
    result = json.loads(web.people_candidates(str(data), json.dumps(CFG)))
    # Sam Sample is the one person with 1:1 chats on both platforms in the
    # fixtures: 7 WhatsApp messages, 3 Instagram DM messages in 2026. The
    # group/team chats are excluded.
    assert result["whatsapp"] == [{"name": "Sam Sample", "count": 7}]
    assert result["instagram"] == [
        {"folder": "sam_sample_111", "title": "Sam Sample", "others": ["Sam Sample"], "count": 3}
    ]
    # A year with no messages (and no me) yields no direct chats at all.
    empty = json.loads(web.people_candidates(str(data), json.dumps({"year": 1999, "timezone": "UTC"})))
    assert empty == {"whatsapp": [], "instagram": []}


def test_web_build_people_merges_and_anonymizes(tmp_path):
    data = _fixture_data(tmp_path)
    cfg = dict(CFG, people=[{"whatsapp": "Sam Sample", "instagram": ["Sam Sample"]}])
    raw = web.build(str(data), json.dumps(cfg), str(tmp_path / "out-people"))
    result = json.loads(raw)
    merged = {"name": "S.", "total": 10, "platforms": {"whatsapp": 7, "instagram": 3},
              "interactions": {"story_likes": 0, "liked_posts": 0}}
    assert merged in result["stats"]["overall"]["top_people"]
    # Anonymization runs last: the real merged name never reaches stats.json.
    assert "Sam Sample" not in raw


def test_web_build_people_malformed_entries_are_ignored(tmp_path):
    data = _fixture_data(tmp_path)
    # Non-list people and junk entries never crash the build and never merge.
    for junk in ("nonsense", 42, [42, "x", {}, {"whatsapp": "  "}, {"whatsapp": ["Sam Sample"]}]):
        cfg = dict(CFG, people=junk)
        result = json.loads(web.build(str(data), json.dumps(cfg), str(tmp_path / "out-junk")))
        assert result["stats"]["overall"]["top_people"]
        # A list-shaped whatsapp name is the one salvageable junk entry: it
        # merges by name like the plain string form.
        if junk == [{"whatsapp": "Sam Sample"}] or (isinstance(junk, list) and {"whatsapp": ["Sam Sample"]} in junk):
            assert any(r["platforms"]["whatsapp"] == 7 and r["platforms"]["instagram"] == 0
                       for r in result["stats"]["overall"]["top_people"])


def test_web_config_defaults(tmp_path):
    # empty data dir + minimal cfg: defaults (year/timezone/language/anonymize) apply
    data = tmp_path / "empty"
    data.mkdir()
    result = json.loads(web.build(str(data), "{}", str(tmp_path / "out")))
    assert result["stats"]["year"] == 2026
    assert result["stats"]["github"] is None
    assert result["stats"]["whatsapp"] is None
    assert result["media"] == []
    cand = json.loads(web.candidates(str(data), "{}"))
    assert cand == {"whatsapp": [], "instagram": [], "reddit": [], "github": []}


def _github_fixture_data(tmp_path: Path) -> Path:
    data = _fixture_data(tmp_path)
    if not (data / "github" / "repositories_000001.json").is_file():
        pytest.skip("git binary required to build the GitHub fixture")
    return data


def test_web_github_picked_email_builds_and_hides_private_repo(tmp_path):
    data = _github_fixture_data(tmp_path)
    cfg = dict(CFG, me={**CFG["me"], "github": [GITHUB_ME_EMAIL]})
    raw = web.build(str(data), json.dumps(cfg), str(tmp_path / "out-gh"))
    result = json.loads(raw)
    gh = result["stats"]["github"]
    assert gh is not None
    assert gh["commits"] == GITHUB_ME_COMMITS
    assert gh["repos_created"] == 2 and gh["repos_created_private"] == 1
    assert gh["top_repo"] == {"name": "sample-public", "commits": 3, "private": False}
    # Privacy: no emails and no private repo name anywhere in the web result
    # (stats or warnings).
    for secret in (GITHUB_PRIVATE_REPO, GITHUB_ME_EMAIL, GITHUB_OTHER_EMAIL):
        assert secret not in raw
    assert not any(w.get("code", "").startswith("github") for w in result["warnings"])


def test_web_github_unmatched_email_is_structured_warning(tmp_path):
    data = _github_fixture_data(tmp_path)
    cfg = dict(CFG, me={**CFG["me"], "github": ["nobody@example.com"]})
    result = json.loads(web.build(str(data), json.dumps(cfg), str(tmp_path / "out-ghbad")))
    assert result["stats"]["github"] is None
    assert any(
        w.get("code") == "github_unmatched" and "nobody@example.com" not in w["text"]
        for w in result["warnings"]
    )


def test_web_github_no_commits_in_year_warns(tmp_path):
    data = _github_fixture_data(tmp_path)
    cfg = dict(CFG, year=1999, me={**CFG["me"], "github": [GITHUB_ME_EMAIL]})
    result = json.loads(web.build(str(data), json.dumps(cfg), str(tmp_path / "out-gh1999")))
    assert result["stats"]["github"] is None
    assert {
        "code": "github_no_commits",
        "params": {"year": 1999},
        "text": "No GitHub commits were found in 1999.",
    } in result["warnings"]


def test_web_candidates_empty_without_github_metadata(tmp_path):
    data = tmp_path / "data"
    (data / "github" / "repositories").mkdir(parents=True)
    cand = json.loads(web.candidates(str(data), json.dumps({"year": 2026, "timezone": "UTC"})))
    assert cand["github"] == []
