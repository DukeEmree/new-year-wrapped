"""GitHub export: commit, language, and streak counts; other authors and private repo names never leak."""

import json
import os
import subprocess

from wrapped.github.build import build_github

CFG = {"year": 2026, "timezone": "Europe/Istanbul"}


def _commit(repo, path, when, email):
    (repo / path).parent.mkdir(parents=True, exist_ok=True)
    (repo / path).write_text(when, encoding="utf-8")
    env = {**os.environ, "GIT_AUTHOR_DATE": when, "GIT_COMMITTER_DATE": when, "GIT_AUTHOR_EMAIL": email,
           "GIT_AUTHOR_NAME": "x", "GIT_COMMITTER_NAME": "x", "GIT_COMMITTER_EMAIL": email}
    subprocess.run(["git", "-C", str(repo), "add", "-A"], check=True, env=env)
    subprocess.run(["git", "-C", str(repo), "commit", "-qm", "secret commit message"], check=True, env=env)


def _repo(tmp_path, name, commits):
    work = tmp_path / "work" / name
    work.mkdir(parents=True)
    subprocess.run(["git", "init", "-q", str(work)], check=True)
    for c in commits:
        _commit(work, *c)
    bare = tmp_path / "gh" / "repositories" / "me" / f"{name}.git"
    subprocess.run(["git", "clone", "-q", "--bare", str(work), str(bare)], check=True)


def test_github(tmp_path):
    me, other = "me@example.com", "other@example.com"
    _repo(tmp_path, "secret-project", [
        ("a.ts", "2026-08-10T23:30:00+03:00", me),
        ("b.py", "2026-08-11T01:00:00+03:00", me),
        ("node_modules/x.js", "2026-08-12T12:00:00+03:00", me),
        ("c.ts", "2026-08-12T13:00:00+03:00", other),
        ("old.ts", "2025-12-31T12:00:00+03:00", me),
    ])
    _repo(tmp_path, "public-project", [("d.ts", "2026-11-01T10:00:00+03:00", me)])
    (tmp_path / "gh" / "repositories_000001.json").write_text(json.dumps([
        {"url": "https://github.com/me/secret-project", "private": True, "created_at": "2026-08-01T00:00:00Z"},
        {"url": "https://github.com/me/public-project", "private": False, "created_at": "2025-01-01T00:00:00Z"},
    ]), encoding="utf-8")
    warnings: list[str] = []
    g = build_github(tmp_path / "gh", CFG, warnings)
    assert g is not None and len(warnings) == 1
    assert g["commits"] == 4 and g["repos_active"] == 2
    assert (g["repos_created"], g["repos_created_private"]) == (1, 1)
    assert g["longest_streak"]["days"] == 3 and g["active_days"] == 4
    assert g["languages"][0] == {"name": "TypeScript", "commits": 2}
    assert {"name": "JavaScript", "commits": 1} not in g["languages"]
    assert g["months"][7] == 3 and g["night_share"] == 25
    assert g["top_repo"] == {"name": None, "commits": 3, "private": True}
    out = json.dumps(g)
    assert "secret" not in out and "example.com" not in out


def test_github_me_from_config(tmp_path):
    """When me.github is configured, only those emails count (fork maintainers are excluded)."""
    me, other = "me@example.com", "maintainer@example.com"
    _repo(tmp_path, "fork", [("a.ts", f"2026-03-0{d}T12:00:00+03:00", other) for d in range(1, 4)]
          + [("b.py", "2026-03-05T12:00:00+03:00", me)])
    (tmp_path / "gh" / "repositories_000001.json").write_text(json.dumps([
        {"url": "https://github.com/me/fork", "private": False, "created_at": "2025-01-01T00:00:00Z"},
        {"url": "https://github.com/other/fork", "private": True, "created_at": "2025-01-01T00:00:00Z"},
    ]), encoding="utf-8")
    warnings: list[str] = []
    g = build_github(tmp_path / "gh", {**CFG, "me": {"github": ["ME@example.com"]}}, warnings)
    assert warnings == [] and g["commits"] == 1 and g["languages"] == [{"name": "Python", "commits": 1}]
    assert g["top_repo"] == {"name": "fork", "commits": 1, "private": False}


def test_github_renamed_file_language():
    from wrapped.github.build import _languages

    assert _languages(["src/{old.ts => new.ts}", "lib/a.py => lib/b.rs"]) == {"TypeScript", "Rust"}
