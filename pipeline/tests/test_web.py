"""wrapped.web entry points + fixtures_raw end-to-end (CLI layout and web build)."""

import importlib
import json
import sys
from pathlib import Path

import build_stats
from tests.fixtures_raw import extract_to_cli_data, generate_fixtures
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
    assert stats["github"] is None
    assert stats["whatsapp"]["totals"]["messages"]["total"] > 0
    assert stats["instagram"]["dms"]["totals"]["messages"]["total"] > 0
    assert stats["reddit"]["comments"]["total"] > 0
    assert stats["youtube"]["watches"]["total"] > 0
    assert stats["steam"]["orders"] > 0


def test_web_scan_candidates_build(tmp_path):
    data = _fixture_data(tmp_path)
    scan = json.loads(web.scan(str(data)))
    assert set(scan) == {"whatsapp", "instagram", "reddit", "google", "steam"}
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

    calls: list[tuple] = []
    out = tmp_path / "out"
    result = json.loads(
        web.build(str(data), json.dumps(CFG), str(out), progress=lambda s, f: calls.append((s, f)))
    )
    assert calls[-1] == ("done", 1.0)
    assert [stage for stage, _ in calls] == [
        "whatsapp", "instagram", "reddit", "google", "steam", "overall", "done",
    ]
    assert all(0.0 <= frac <= 1.0 for _, frac in calls)
    assert [frac for _, frac in calls] == sorted(frac for _, frac in calls)

    stats = result["stats"]
    assert stats["github"] is None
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
    assert stats["github"] is None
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
    assert cand == {"whatsapp": [], "instagram": [], "reddit": []}
