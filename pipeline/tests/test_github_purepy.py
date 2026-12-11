"""Pure-Python git reader parity with the `git log` binary path.

Synthetic repos only (built with the real git binary in tmp_path). The
documented residual difference: similarity renames (content edited) are
reported by git as the single new path but by the pure reader as old + new
paths (see test_purepy_similarity_rename_residual).
"""

import json
import os
import shutil
import struct
import subprocess
from collections import Counter
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from wrapped.github.build import _languages, _log, _normalize_git_path, _use_pure_python, build_github
from wrapped.github.puregit import BareRepo, _Pack, apply_delta, parse_packed_refs

pytestmark = pytest.mark.skipif(shutil.which("git") is None, reason="git binary required")

ME = "me@example.com"
ME_MIXED = "Me@Example.COM"
OTHER = "other@example.com"
YEAR = 2026
TZ = ZoneInfo("Europe/Istanbul")
CFG = {"year": YEAR, "timezone": "Europe/Istanbul", "me": {"github": [ME]}}


def _git(cwd, *args, env=None, inp=None):
    full_env = {**os.environ, **(env or {})}
    out = subprocess.run(
        ["git", "-C", str(cwd), *args],
        check=True, env=full_env, input=inp, capture_output=True, text=True,
    )
    return out.stdout.strip()


def _git_global(*args, env=None, inp=None):
    full_env = {**os.environ, **(env or {})}
    out = subprocess.run(
        ["git", *args], check=True, env=full_env, input=inp, capture_output=True, text=True,
    )
    return out.stdout.strip()


def _write(work: Path, rel: str, content) -> None:
    path = work / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(content, bytes):
        path.write_bytes(content)
    else:
        path.write_text(content, encoding="utf-8")


def _commit(work, msg, *, author, committer=None, author_email=ME, stage=True):
    if stage:
        _git(work, "add", "-A")
    env = {
        "GIT_AUTHOR_DATE": author,
        "GIT_COMMITTER_DATE": committer or author,
        "GIT_AUTHOR_EMAIL": author_email,
        "GIT_AUTHOR_NAME": "x",
        "GIT_COMMITTER_NAME": "x",
        "GIT_COMMITTER_EMAIL": author_email.lower(),
    }
    _git(work, "commit", "-qm", msg, env=env)
    return _git(work, "rev-parse", "HEAD")


def _init_repo(path: Path) -> Path:
    path.mkdir(parents=True)
    _git_global("init", "-q", "-b", "main", str(path))
    _git(path, "config", "user.email", ME)
    _git(path, "config", "user.name", "x")
    return path


def _make_subrepo(tmp_path: Path) -> tuple[str, str]:
    sub = _init_repo(tmp_path / "subsrc")
    _write(sub, "s.txt", "one\n")
    first = _commit(sub, "sub1", author="2026-01-01T09:00:00+03:00")
    _write(sub, "s.txt", "two\n")
    second = _commit(sub, "sub1b", author="2026-01-02T09:00:00+03:00")
    return first, second


def _build_rich_work(tmp_path: Path) -> Path:
    sub1, sub2 = _make_subrepo(tmp_path)
    work = _init_repo(tmp_path / "work")
    # Outside the target year entirely.
    _write(work, "old2025.py", "x = 1\n")
    _commit(work, "old", author="2025-06-15T12:00:00+03:00")
    # Base commit: nested dirs, exact-rename source, symlink, gitlink, binary,
    # a path with a space, mixed-case author email.
    _write(work, "src/main.ts", "".join(f"line {i}\n" for i in range(8)))
    _write(work, "src/util.py", "def f():\n    pass\n")
    _write(work, "nested/deep/code.rs", "fn main() {}\n")
    _write(work, "old.ts", "export const x = 1\n")
    _write(work, "file.py", "print(1)\n")
    _write(work, "target.py", "TARGET = 1\n")
    _write(work, "binary.bin", b"\x00\x01\x02\x03\xff")
    _write(work, "dir with space/spaced.py", "spaced = 1\n")
    os.symlink("target.py", work / "link.py")
    _git(work, "add", "-A")
    _git(work, "update-index", "--add", "--cacheinfo", f"160000,{sub1},submod")
    _commit(work, "base", author="2026-01-02T10:00:00+03:00", author_email=ME_MIXED, stage=False)

    _git(work, "checkout", "-q", "-b", "feature")
    _write(work, "feature.ts", "export const f = 1\n")
    _commit(work, "feature", author="2026-02-01T10:00:00+03:00")
    _git(work, "checkout", "-q", "main")
    _write(work, "main2.py", "main2 = 2\n")
    main2 = _commit(work, "main2", author="2026-02-02T10:00:00+03:00")

    # Side branches: skew between author/committer dates and timezone edges.
    # (Kept off main so git's date-limited traversal cannot prune mainline.)
    _git(work, "checkout", "-q", "-b", "tzbranch", main2)
    _write(work, "tzfile.py", "tz = 1\n")
    _commit(work, "tz edge", author="2025-12-31T20:00:00-08:00")
    _write(work, "tz2.py", "tz2 = 2\n")
    _commit(work, "tz -08", author="2026-06-01T12:00:00-08:00")

    _git(work, "checkout", "-q", "-b", "skewout", main2)
    _write(work, "skewout.py", "out = 1\n")
    _commit(work, "committer before window", author="2026-04-01T12:00:00+03:00",
            committer="2025-06-01T12:00:00+03:00")

    _git(work, "checkout", "-q", "-b", "skewin", main2)
    _write(work, "skewin.py", "in_ = 1\n")
    _commit(work, "author before year", author="2025-06-01T12:00:00+03:00",
            committer="2026-06-01T12:00:00+03:00")

    _git(work, "checkout", "-q", "-b", "future", main2)
    _write(work, "future.py", "future = 1\n")
    _commit(work, "future", author="2027-06-01T12:00:00+03:00")

    _git(work, "checkout", "-q", "main")
    merge_env = {
        "GIT_AUTHOR_DATE": "2026-02-03T10:00:00+03:00",
        "GIT_COMMITTER_DATE": "2026-02-03T10:00:00+03:00",
        "GIT_AUTHOR_EMAIL": ME, "GIT_COMMITTER_EMAIL": ME,
        "GIT_AUTHOR_NAME": "x", "GIT_COMMITTER_NAME": "x",
    }
    _git(work, "merge", "-q", "--no-ff", "-m", "merge feature secret", "feature", env=merge_env)

    (work / "moved").mkdir(exist_ok=True)
    _git(work, "mv", "old.ts", "moved/new.ts")
    exact_rename = _commit(work, "exact rename", author="2026-03-01T10:00:00+03:00", stage=False)

    (work / "nested/deep/code.rs").unlink()
    _commit(work, "delete nested", author="2026-03-02T10:00:00+03:00")

    (work / "file.py").chmod(0o755)
    _commit(work, "mode change", author="2026-03-03T10:00:00+03:00")

    (work / "link.py").unlink()
    os.symlink("file.py", work / "link.py")
    _commit(work, "symlink retarget", author="2026-03-04T10:00:00+03:00")

    _git(work, "mv", "link.py", "renamed-link.py")
    _commit(work, "symlink rename", author="2026-03-05T10:00:00+03:00", stage=False)

    _git(work, "update-index", "--add", "--cacheinfo", f"160000,{sub2},submod")
    _commit(work, "gitlink update", author="2026-03-06T10:00:00+03:00", stage=False)

    _write(work, "other.py", "other = 1\n")
    _commit(work, "other author", author="2026-05-01T10:00:00+03:00", author_email=OTHER)

    _git(work, "tag", "light", main2)
    tag_env = {
        "GIT_COMMITTER_DATE": "2026-07-01T10:00:00+03:00",
        "GIT_COMMITTER_EMAIL": ME, "GIT_COMMITTER_NAME": "x",
    }
    _git(work, "tag", "-a", "annot", "-m", "annotated secret", exact_rename, env=tag_env)
    _git(work, "tag", "-a", "nested", "-m", "nested secret", "annot", env=tag_env)
    empty_tree = _git(work, "mktree", inp="")
    _git(work, "tag", "-a", "treetag", "-m", "tree tag", empty_tree, env=tag_env)
    blob = _git(work, "hash-object", "-w", "--stdin", inp="blobby\n")
    _git(work, "tag", "-a", "blobtag", "-m", "blob tag", blob, env=tag_env)
    return work


def _copy_bare(work: Path, dest: Path) -> Path:
    shutil.copytree(work / ".git", dest)
    _git(dest, "config", "core.bare", "true")
    return dest


def _pack_type_counts(bare: Path) -> Counter:
    """Object types in the (single) pack, read straight from pack headers."""
    idx_path = next((bare / "objects" / "pack").glob("*.idx"))
    data = idx_path.read_bytes()
    assert data[:4] == b"\xfftOc", "expected idx v2"
    fanout = struct.unpack(">256I", data[8:8 + 1024])
    count = fanout[255]
    offset_start = 8 + 1024 + count * 20 + count * 4
    counts: Counter = Counter()
    with open(idx_path.with_suffix(".pack"), "rb") as f:
        for i in range(count):
            offset = struct.unpack(">I", data[offset_start + i * 4 : offset_start + i * 4 + 4])[0]
            if offset & 0x80000000:
                large = offset & 0x7FFFFFFF
                at = offset_start + count * 4 + large * 8
                offset = struct.unpack(">Q", data[at : at + 8])[0]
            f.seek(offset)
            counts[(f.read(1)[0] >> 4) & 0x07] += 1
    return counts


def _pack_bare(bare: Path) -> None:
    _git(bare, "pack-refs", "--all")
    _git(bare, "repack", "-adf", "--depth=50", "-q")
    _git(bare, "prune-packed")


def _convert_to_ref_delta(bare: Path) -> None:
    shas = {line.split()[0] for line in _git(bare, "rev-list", "--objects", "--all").splitlines() if line}
    shas.update(_git(bare, "for-each-ref", "--format=%(objectname)").splitlines())
    pack_dir = bare / "objects" / "pack"
    new_hash = _git(
        bare, "pack-objects", "--no-delta-base-offset", "--depth=50", "--window=50",
        str(pack_dir / "pack"), inp="\n".join(sorted(shas)) + "\n",
    )
    for pack_file in pack_dir.glob("pack-*"):
        if not pack_file.name.startswith(f"pack-{new_hash}."):
            pack_file.unlink()
    _git(bare, "prune-packed")


def _normalized(commits):
    return {
        c["sha"]: (c["email"], c["ts"], tuple(sorted(_normalize_git_path(p) for p in c["files"])))
        for c in commits
    }


def _assert_parity(bare: Path, monkeypatch) -> None:
    monkeypatch.setenv("WRAPPED_GIT", "binary")
    binary = _log(bare, YEAR, TZ)
    monkeypatch.setenv("WRAPPED_GIT", "pure")
    pure = _log(bare, YEAR, TZ)
    assert _normalized(binary) == _normalized(pure)
    assert {c["sha"]: _languages(c["files"]) for c in binary} == {
        c["sha"]: _languages(c["files"]) for c in pure
    }


@pytest.fixture(scope="module")
def rich_work(tmp_path_factory):
    return _build_rich_work(tmp_path_factory.mktemp("rich"))


def test_purepy_parity_loose(rich_work, tmp_path, monkeypatch):
    bare = _copy_bare(rich_work, tmp_path / "loose.git")
    assert not list((bare / "objects" / "pack").glob("*.pack"))
    _assert_parity(bare, monkeypatch)


def test_purepy_parity_packed_ofs(rich_work, tmp_path, monkeypatch):
    bare = _copy_bare(rich_work, tmp_path / "ofs.git")
    _pack_bare(bare)
    assert (bare / "packed-refs").exists()
    counts = _pack_type_counts(bare)
    assert counts[6] > 0, f"expected OFS_DELTA objects, got {dict(counts)}"
    _assert_parity(bare, monkeypatch)


def test_purepy_parity_packed_ref_delta(rich_work, tmp_path, monkeypatch):
    bare = _copy_bare(rich_work, tmp_path / "ref.git")
    _pack_bare(bare)
    _convert_to_ref_delta(bare)
    counts = _pack_type_counts(bare)
    assert counts[7] > 0, f"expected REF_DELTA objects, got {dict(counts)}"
    assert counts[6] == 0, f"expected no OFS_DELTA objects, got {dict(counts)}"
    _assert_parity(bare, monkeypatch)


def test_purepy_build_github_identical(rich_work, tmp_path, monkeypatch):
    bare = _copy_bare(rich_work, tmp_path / "gh" / "repositories" / "me" / "rich.git")
    _pack_bare(bare)
    gh = bare.parent.parent.parent
    (gh / "repositories_000001.json").write_text(
        json.dumps([{"url": "https://github.com/me/rich", "private": False,
                     "created_at": "2026-01-15T00:00:00Z"}]),
        encoding="utf-8",
    )
    results = {}
    for mode in ("binary", "pure"):
        monkeypatch.setenv("WRAPPED_GIT", mode)
        warnings: list[str] = []
        results[mode] = (build_github(gh, CFG, warnings), warnings)
    assert results["binary"][1] == results["pure"][1] == []
    assert results["pure"][0] == results["binary"][0] is not None
    assert results["pure"][0]["commits"] > 5


def test_purepy_similarity_rename_residual(tmp_path, monkeypatch):
    """Documented difference: git collapses a similarity rename to the new
    path only; the pure reader (exact-SHA pairing only) reports old + new."""
    work = _init_repo(tmp_path / "simwork")
    _write(work, "sim.ts", "".join(f"content line {i}\n" for i in range(20)))
    _commit(work, "base", author="2026-01-01T10:00:00+03:00")
    lines = (work / "sim.ts").read_text(encoding="utf-8").splitlines()
    lines[3] = "edited line"
    _write(work, "sim.ts", "\n".join(lines) + "\n")
    _git(work, "mv", "sim.ts", "sim.py")
    # stage=True: `git mv` alone keeps the *old* blob in the index, so the
    # edited worktree content must be added for a true similarity rename.
    tip = _commit(work, "similarity rename", author="2026-01-02T10:00:00+03:00")
    bare = _copy_bare(work, tmp_path / "sim.git")

    monkeypatch.setenv("WRAPPED_GIT", "binary")
    binary = {c["sha"]: c for c in _log(bare, YEAR, TZ)}
    monkeypatch.setenv("WRAPPED_GIT", "pure")
    pure = {c["sha"]: c for c in _log(bare, YEAR, TZ)}

    assert set(binary) == set(pure)
    assert {_normalize_git_path(p) for p in binary[tip]["files"]} == {"sim.py"}
    assert set(pure[tip]["files"]) == {"sim.py", "sim.ts"}
    assert _languages(binary[tip]["files"]) == {"Python"}
    assert _languages(pure[tip]["files"]) == {"Python", "TypeScript"}


# -- unit tests -----------------------------------------------------------


def _varint(value: int) -> bytes:
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value:
            out.append(byte | 0x80)
        else:
            out.append(byte)
            return bytes(out)


def test_apply_delta_copy_and_insert():
    base = b"abcdefghij"
    # insert "XYZ", then copy base[2:5] == b"cde"
    delta = _varint(len(base)) + _varint(6) + bytes([3]) + b"XYZ" + bytes([0x80 | 0x01 | 0x10, 2, 3])
    assert apply_delta(base, delta) == b"XYZcde"


def test_apply_delta_large_copy_size_zero_means_64k():
    base = bytes(70000)
    # copy offset 0, size field 0 -> 0x10000 bytes
    delta = _varint(len(base)) + _varint(0x10000) + bytes([0x80 | 0x01, 0])
    result = apply_delta(base, delta)
    assert result == bytes(0x10000)


def test_apply_delta_rejects_bad_ops():
    base = b"abc"
    with pytest.raises(ValueError):
        apply_delta(base, _varint(99) + _varint(0))  # source size mismatch
    with pytest.raises(ValueError):
        apply_delta(base, _varint(3) + _varint(0) + bytes([0]))  # opcode 0
    with pytest.raises(ValueError):
        apply_delta(base, _varint(3) + _varint(1) + bytes([5]) + b"ab")  # truncated insert
    with pytest.raises(ValueError):
        apply_delta(base, _varint(3) + _varint(9) + bytes([0x80 | 0x01 | 0x10, 2, 9]))


def test_parse_packed_refs_with_peeled_tags():
    text = (
        "# pack-refs with: peeled fully-peeled sorted\n"
        "1111111111111111111111111111111111111111 refs/heads/main\n"
        "2222222222222222222222222222222222222222 refs/tags/annot\n"
        "^3333333333333333333333333333333333333333\n"
        "4444444444444444444444444444444444444444 refs/tags/light\n"
    )
    refs, peeled = parse_packed_refs(text)
    assert refs == {
        "refs/heads/main": "1" * 40,
        "refs/tags/annot": "2" * 40,
        "refs/tags/light": "4" * 40,
    }
    assert peeled == {"refs/tags/annot": "3" * 40}


def test_read_refs_symbolic_and_loose_overrides_packed(tmp_path):
    bare = tmp_path / "bare.git"
    (bare / "refs" / "heads").mkdir(parents=True)
    (bare / "refs" / "heads" / "main").write_text("a" * 40 + "\n", encoding="utf-8")
    (bare / "refs" / "heads" / "alias").write_text("ref: refs/heads/main\n", encoding="utf-8")
    (bare / "HEAD").write_text("ref: refs/heads/alias\n", encoding="utf-8")
    (bare / "packed-refs").write_text(
        "# pack-refs with: peeled fully-peeled sorted\n"
        + "b" * 40 + " refs/heads/main\n"
        + "c" * 40 + " refs/tags/annot\n"
        + "^" + "d" * 40 + "\n",
        encoding="utf-8",
    )
    with BareRepo(bare) as repo:
        refs = repo.read_refs()
    # Loose main (aaaa) overrides packed (bbbb); symbolic alias and HEAD
    # (a symbolic chain) resolve to it; the packed tag is kept.
    assert refs["refs/heads/main"] == "a" * 40
    assert refs["refs/heads/alias"] == "a" * 40
    assert refs["HEAD"] == "a" * 40
    assert refs["refs/tags/annot"] == "c" * 40


def test_idx_v1_lookup(tmp_path):
    sha_lo = bytes.fromhex("00" + "11" * 19)
    sha_hi = bytes.fromhex("ff" + "22" * 19)
    shas = [sha_lo, sha_hi]
    fanout = []
    total = 0
    for byte in range(256):
        total += sum(1 for s in shas if s[0] == byte)
        fanout.append(total)
    idx = tmp_path / "pack-test.idx"
    idx.write_bytes(
        struct.pack(">256I", *fanout)
        + struct.pack(">I", 111) + sha_lo
        + struct.pack(">I", 222) + sha_hi
        + bytes(20)  # trailer
    )
    idx.with_suffix(".pack").write_bytes(b"")  # _Pack opens the pack too
    pack = _Pack(idx)
    try:
        assert pack.lookup(sha_lo) == 111
        assert pack.lookup(sha_hi) == 222
        assert pack.lookup(bytes.fromhex("77" + "33" * 19)) is None
    finally:
        pack.close()


def test_use_pure_python_env_override(monkeypatch):
    monkeypatch.setenv("WRAPPED_GIT", "pure")
    assert _use_pure_python() is True
    monkeypatch.setenv("WRAPPED_GIT", "binary")
    assert _use_pure_python() is False
    monkeypatch.setenv("WRAPPED_GIT", "bogus")
    with pytest.raises(ValueError):
        _use_pure_python()
    monkeypatch.delenv("WRAPPED_GIT")
    assert _use_pure_python() is (shutil.which("git") is None)
