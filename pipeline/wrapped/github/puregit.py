"""Pure-Python reader for bare git repositories (no `git` binary, no subprocess).

Reads loose objects and packfiles (idx v1/v2, OFS_DELTA and REF_DELTA)
directly from a bare repo directory such as GitHub export archives contain
(``repositories/<owner>/<repo>.git``), using only the stdlib. Packfiles are
accessed by seeking to individual objects; a whole pack is never read into
memory. Resolved objects are cached in a bounded LRU (see CACHE_MAX_BYTES).

Only commit, tree and tag objects are ever resolved: blob contents are not
needed because changed paths come from tree diffs (blob ids are compared by
id only, which is also what makes exact-SHA rename pairing possible).

Known residual difference vs `git log --numstat`: git's default rename
detection also pairs a deleted path with an added path whose content was
*edited* (similarity >= 50%) and reports only the new path. This reader
pairs only exact-SHA renames (deleted + added path with the same blob id ->
only the new path is reported). A similarity rename therefore appears as
old path + new path here vs. just the new path from git; if the rename also
changes the file extension, the language set for that commit can differ.

Thin packs (delta bases that live outside the pack) are not supported:
bare repositories shipped in an export are self-contained, so every base
resolves inside the same pack (or a loose object).
"""

import hashlib
import heapq
import os
import struct
import zlib
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import NamedTuple
from zoneinfo import ZoneInfo

CACHE_MAX_BYTES = 64 * 1024 * 1024
_TREE_CACHE_MAX_ENTRIES = 65536

_TYPE_NAMES = {1: "commit", 2: "tree", 3: "blob", 4: "tag"}
_TREE_MODE = 0o40000


class _CommitInfo(NamedTuple):
    tree: str
    parents: tuple[str, ...]
    author_email: str
    author_epoch: int
    author_offset: str
    committer_epoch: int


def _object_id(type_name: str, data: bytes) -> str:
    h = hashlib.sha1()
    h.update(f"{type_name} {len(data)}\0".encode())
    h.update(data)
    return h.hexdigest()


def _delta_varint(delta: bytes, pos: int) -> tuple[int, int]:
    result = 0
    shift = 0
    while True:
        if pos >= len(delta):
            raise ValueError("truncated delta size header")
        byte = delta[pos]
        pos += 1
        result |= (byte & 0x7F) << shift
        shift += 7
        if not byte & 0x80:
            return result, pos


def apply_delta(base: bytes, delta: bytes) -> bytes:
    """Apply a git pack delta (copy/insert ops) to `base`."""
    src_size, pos = _delta_varint(delta, 0)
    if src_size != len(base):
        raise ValueError(f"delta source size {src_size} != base size {len(base)}")
    dst_size, pos = _delta_varint(delta, pos)
    out = bytearray()
    while pos < len(delta):
        op = delta[pos]
        pos += 1
        if op & 0x80:
            offset = 0
            size = 0
            for i in range(4):
                if op & (1 << i):
                    offset |= delta[pos] << (8 * i)
                    pos += 1
            for i in range(3):
                if op & (0x10 << i):
                    size |= delta[pos] << (8 * i)
                    pos += 1
            if size == 0:
                size = 0x10000
            if offset + size > len(base):
                raise ValueError("delta copy reads past end of base")
            out += base[offset : offset + size]
        elif op:
            if pos + op > len(delta):
                raise ValueError("delta insert runs past end of delta")
            out += delta[pos : pos + op]
            pos += op
        else:
            raise ValueError("delta opcode 0 is invalid")
    if len(out) != dst_size:
        raise ValueError(f"delta result size {len(out)} != header {dst_size}")
    return bytes(out)


def parse_packed_refs(text: str) -> tuple[dict[str, str], dict[str, str]]:
    """Parse packed-refs content -> (refs, peeled). Peeled (`^`) lines map a
    ref to the non-tag object its annotated tag points at."""
    refs: dict[str, str] = {}
    peeled: dict[str, str] = {}
    last_ref: str | None = None
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        if line.startswith("^"):
            if last_ref is not None:
                peeled[last_ref] = line[1:].strip().lower()
            continue
        sha, sep, refname = line.partition(" ")
        if not sep:
            continue
        refname = refname.strip()
        refs[refname] = sha.strip().lower()
        last_ref = refname
    return refs, peeled


class _Pack:
    """One packfile + its idx, accessed with seek/read only."""

    def __init__(self, idx_path: Path):
        self.idx_path = idx_path
        self.pack_path = idx_path.with_suffix(".pack")
        self._idx = open(idx_path, "rb")
        self._pack = open(self.pack_path, "rb")
        self._lookup_cache: dict[bytes, int] = {}
        magic = self._idx.read(4)
        if magic == b"\xfftOc":
            version = struct.unpack(">I", self._idx.read(4))[0]
            if version != 2:
                raise ValueError(f"unsupported idx version {version} in {idx_path}")
            self._version = 2
        else:
            self._idx.seek(0)
            self._version = 1
        self._fanout = struct.unpack(">256I", self._idx.read(256 * 4))
        self._count = self._fanout[255]
        if self._version == 2:
            self._sha_start = 8 + 256 * 4
            self._offset_start = self._sha_start + self._count * 20 + self._count * 4
            self._large_start = self._offset_start + self._count * 4
        else:
            self._entry_start = 256 * 4

    def close(self) -> None:
        self._idx.close()
        self._pack.close()

    def lookup(self, sha: bytes) -> int | None:
        """Offset of `sha` in this pack, or None (binary search over the idx)."""
        if sha in self._lookup_cache:
            return self._lookup_cache[sha]
        first = sha[0]
        # fanout[n] is the cumulative count of objects with first byte <= n.
        lo = self._fanout[first - 1] if first > 0 else 0
        hi = self._fanout[first]
        found: int | None = None
        while lo < hi:
            mid = (lo + hi) // 2
            if self._version == 2:
                self._idx.seek(self._sha_start + mid * 20)
            else:
                self._idx.seek(self._entry_start + mid * 24 + 4)
            entry_sha = self._idx.read(20)
            hint = _compare_sha(entry_sha, sha)
            if hint == 0:
                found = self._read_offset(mid)
                break
            if hint < 0:
                lo = mid + 1
            else:
                hi = mid
        if found is not None:
            if len(self._lookup_cache) > 262144:
                self._lookup_cache.clear()
            self._lookup_cache[sha] = found
        return found

    def _read_offset(self, index: int) -> int:
        if self._version == 2:
            self._idx.seek(self._offset_start + index * 4)
            offset = struct.unpack(">I", self._idx.read(4))[0]
            if offset & 0x80000000:
                self._idx.seek(self._large_start + (offset & 0x7FFFFFFF) * 8)
                offset = struct.unpack(">Q", self._idx.read(8))[0]
            return offset
        self._idx.seek(self._entry_start + index * 24)
        return struct.unpack(">I", self._idx.read(4))[0]

    def parse_header(self, offset: int) -> tuple[int, int, int, int | bytes | None]:
        """Parse the object header at `offset`.

        Returns (type_number, size, data_pos, base) where base is an int
        offset for OFS_DELTA, the 20-byte base sha for REF_DELTA, else None.
        """
        self._pack.seek(offset)
        byte = self._read_byte()
        type_num = (byte >> 4) & 0x07
        size = byte & 0x0F
        shift = 4
        while byte & 0x80:
            byte = self._read_byte()
            size |= (byte & 0x7F) << shift
            shift += 7
        base: int | bytes | None = None
        if type_num == 6:  # OFS_DELTA
            byte = self._read_byte()
            ofs = byte & 0x7F
            while byte & 0x80:
                byte = self._read_byte()
                ofs = ((ofs + 1) << 7) | (byte & 0x7F)
            base = offset - ofs
        elif type_num == 7:  # REF_DELTA
            base = self._pack.read(20)
            if len(base) != 20:
                raise ValueError("truncated REF_DELTA base sha")
        return type_num, size, self._pack.tell(), base

    def _read_byte(self) -> int:
        raw = self._pack.read(1)
        if not raw:
            raise ValueError("unexpected end of packfile")
        return raw[0]

    def decompress_from(self, pos: int) -> bytes:
        """Inflate the zlib stream starting at `pos` (reads forward only
        until the stream ends; the remainder of the chunk is discarded)."""
        self._pack.seek(pos)
        decomp = zlib.decompressobj()
        out = bytearray()
        while not decomp.eof:
            chunk = self._pack.read(65536)
            if not chunk:
                raise ValueError("unexpected end of packfile in zlib stream")
            out += decomp.decompress(chunk)
        out += decomp.flush()
        return bytes(out)


def _compare_sha(a: bytes, b: bytes) -> int:
    if a == b:
        return 0
    return -1 if a < b else 1


class BareRepo:
    """Reader for one bare repository directory."""

    def __init__(self, path: Path):
        self.path = Path(path)
        self.objects_dir = self.path / "objects"
        pack_dir = self.objects_dir / "pack"
        self.packs: list[_Pack] = []
        if pack_dir.is_dir():
            for idx_path in sorted(pack_dir.glob("*.idx")):
                self.packs.append(_Pack(idx_path))
        self._cache: OrderedDict[str, tuple[str, bytes]] = OrderedDict()
        self._cache_bytes = 0
        self._sha_to_location: dict[str, tuple[int, int]] = {}
        self._offset_to_sha: dict[tuple[int, int], str] = {}
        self._tree_cache: OrderedDict[str, tuple[tuple[str, int, str], ...]] = OrderedDict()
        self._tree_cache_entries = 0
        self._peeled: dict[str, str] = {}
        self._loose_set: set[str] | None = None
        self._commit_info_cache: dict[str, _CommitInfo] = {}

    def __enter__(self) -> "BareRepo":
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    def close(self) -> None:
        for pack in self.packs:
            pack.close()

    # -- object cache (bounded LRU) -------------------------------------

    def _cache_get(self, sha: str) -> tuple[str, bytes] | None:
        hit = self._cache.get(sha)
        if hit is not None:
            self._cache.move_to_end(sha)
        return hit

    def _cache_put(self, sha: str, value: tuple[str, bytes]) -> None:
        size = len(value[1])
        if size > CACHE_MAX_BYTES:
            return
        old = self._cache.pop(sha, None)
        if old is not None:
            self._cache_bytes -= len(old[1])
        self._cache[sha] = value
        self._cache_bytes += size
        while self._cache_bytes > CACHE_MAX_BYTES and len(self._cache) > 1:
            _, evicted = self._cache.popitem(last=False)
            self._cache_bytes -= len(evicted[1])

    # -- object resolution ----------------------------------------------

    def _has_loose(self, sha: str) -> bool:
        # Scan the fanout dirs once instead of stat-ing per object lookup
        # (matters in packed repos, where almost every lookup would miss).
        if self._loose_set is None:
            loose: set[str] = set()
            if self.objects_dir.is_dir():
                for entry in os.scandir(self.objects_dir):
                    if len(entry.name) == 2 and entry.is_dir(follow_symlinks=False):
                        for f in os.scandir(entry.path):
                            loose.add(entry.name + f.name)
            self._loose_set = loose
        return sha in self._loose_set

    def _read_loose(self, sha: str) -> tuple[str, bytes]:
        raw = zlib.decompress(
            Path(f"{self.objects_dir}/{sha[:2]}/{sha[2:]}").read_bytes()
        )
        header, sep, data = raw.partition(b"\0")
        if not sep:
            raise ValueError(f"malformed loose object {sha}")
        type_name, _, size_text = header.partition(b" ")
        if int(size_text) != len(data):
            raise ValueError(f"loose object {sha} size mismatch")
        return type_name.decode(), data

    def _clear_aux_if_large(self) -> None:
        # Location maps are an optimization only; drop them wholesale
        # rather than letting them grow without bound on huge repos.
        if len(self._sha_to_location) > 262144 or len(self._offset_to_sha) > 262144:
            self._sha_to_location.clear()
            self._offset_to_sha.clear()

    def _locate(self, sha: str) -> tuple[int, int] | None:
        known = self._sha_to_location.get(sha)
        if known is not None:
            return known
        sha_bytes = bytes.fromhex(sha)
        for index, pack in enumerate(self.packs):
            offset = pack.lookup(sha_bytes)
            if offset is not None:
                location = (index, offset)
                self._clear_aux_if_large()
                self._sha_to_location[sha] = location
                return location
        return None

    def get_object(self, sha: str) -> tuple[str, bytes]:
        sha = sha.lower()
        cached = self._cache_get(sha)
        if cached is not None:
            return cached
        if self._has_loose(sha):
            result = self._read_loose(sha)
        else:
            location = self._locate(sha)
            if location is None:
                raise KeyError(f"object {sha} not found")
            result = self._resolve_at(*location)
        self._cache_put(sha, result)
        return result

    def _resolve_at(self, pack_index: int, start_offset: int) -> tuple[str, bytes]:
        known = self._offset_to_sha.get((pack_index, start_offset))
        if known is not None:
            cached = self._cache_get(known)
            if cached is not None:
                return cached
        deltas: list[bytes] = []
        base_type: str | None = None
        base_data: bytes | None = None
        cur_pack, cur_offset = pack_index, start_offset
        while True:
            known = self._offset_to_sha.get((cur_pack, cur_offset))
            if known is not None and deltas:
                cached = self._cache_get(known)
                if cached is not None:
                    base_type, base_data = cached
                    break
            pack = self.packs[cur_pack]
            type_num, size, data_pos, base = pack.parse_header(cur_offset)
            raw = pack.decompress_from(data_pos)
            if len(raw) != size:
                raise ValueError(
                    f"pack object at {cur_offset}: inflated size {len(raw)} != header {size}"
                )
            if type_num in _TYPE_NAMES:
                base_type = _TYPE_NAMES[type_num]
                base_data = raw
                plain_sha = _object_id(base_type, base_data)
                self._clear_aux_if_large()
                self._offset_to_sha[(cur_pack, cur_offset)] = plain_sha
                self._cache_put(plain_sha, (base_type, base_data))
                break
            if type_num == 6:
                assert isinstance(base, int)
                deltas.append(raw)
                cur_offset = base
                continue
            if type_num == 7:
                assert isinstance(base, bytes)
                deltas.append(raw)
                base_sha = base.hex()
                cached = self._cache_get(base_sha)
                if cached is not None:
                    base_type, base_data = cached
                    break
                if self._has_loose(base_sha):
                    base_type, base_data = self._read_loose(base_sha)
                    break
                location = self._locate(base_sha)
                if location is None:
                    raise KeyError(f"REF_DELTA base {base_sha} not found (thin pack?)")
                cur_pack, cur_offset = location
                self._clear_aux_if_large()
                self._offset_to_sha[(cur_pack, cur_offset)] = base_sha
                continue
            raise ValueError(f"unknown pack object type {type_num}")
        assert base_type is not None and base_data is not None
        data = base_data
        for delta in reversed(deltas):
            data = apply_delta(data, delta)
        result = (base_type, data)
        result_sha = _object_id(base_type, data)
        self._clear_aux_if_large()
        self._offset_to_sha[(pack_index, start_offset)] = result_sha
        self._cache_put(result_sha, result)
        return result

    # -- refs -------------------------------------------------------------

    def read_refs(self) -> dict[str, str]:
        """All refs (packed + loose, HEAD included) resolved to object ids."""
        refs: dict[str, str] = {}
        packed_file = self.path / "packed-refs"
        if packed_file.exists():
            packed, self._peeled = parse_packed_refs(
                packed_file.read_text(encoding="utf-8", errors="surrogateescape")
            )
            refs.update(packed)
        symbolic: dict[str, str] = {}
        refs_dir = self.path / "refs"
        if refs_dir.is_dir():
            for ref_file in sorted(refs_dir.rglob("*")):
                if not ref_file.is_file():
                    continue
                name = "refs/" + ref_file.relative_to(refs_dir).as_posix()
                content = ref_file.read_text(
                    encoding="utf-8", errors="surrogateescape"
                ).strip()
                if content.startswith("ref:"):
                    symbolic[name] = content[4:].strip()
                elif content:
                    refs[name] = content.lower()
        head_file = self.path / "HEAD"
        if head_file.exists():
            content = head_file.read_text(
                encoding="utf-8", errors="surrogateescape"
            ).strip()
            if content.startswith("ref:"):
                symbolic["HEAD"] = content[4:].strip()
            elif content:
                refs["HEAD"] = content.lower()
        for name, target in symbolic.items():
            seen: set[str] = set()
            current = target
            while current in symbolic and current not in seen:
                seen.add(current)
                current = symbolic[current]
            if current in refs:
                refs[name] = refs[current]
        return refs

    def object_type(self, sha: str) -> str:
        """Type of an object without inflating its data (a blob must never
        be read just to learn it is a blob)."""
        sha = sha.lower()
        cached = self._cache_get(sha)
        if cached is not None:
            return cached[0]
        if self._has_loose(sha):
            path = Path(f"{self.objects_dir}/{sha[:2]}/{sha[2:]}")
            decomp = zlib.decompressobj()
            buf = bytearray()
            with open(path, "rb") as f:
                while b"\0" not in buf and not decomp.eof:
                    chunk = f.read(8192)
                    if not chunk:
                        break
                    buf += decomp.decompress(chunk)
            return bytes(buf).split(b"\0", 1)[0].split(b" ")[0].decode()
        location = self._locate(sha)
        if location is None:
            raise KeyError(f"object {sha} not found")
        pack_index, offset = location
        while True:
            type_num, _size, _pos, base = self.packs[pack_index].parse_header(offset)
            if type_num in _TYPE_NAMES:
                return _TYPE_NAMES[type_num]
            if type_num == 6:
                assert isinstance(base, int)
                offset = base
            elif type_num == 7:
                assert isinstance(base, bytes)
                return self.object_type(base.hex())
            else:
                raise ValueError(f"unknown pack object type {type_num}")

    def peel_to_commit(self, sha: str, peeled: str | None = None) -> str | None:
        """Follow annotated tag objects to a commit; None for refs that do
        not (eventually) point at a commit."""
        if peeled is not None:
            return peeled if self.object_type(peeled) == "commit" else None
        current = sha
        for _ in range(64):
            type_name = self.object_type(current)
            if type_name == "commit":
                return current
            if type_name != "tag":
                return None
            _, data = self.get_object(current)
            target = None
            for line in data.splitlines():
                if not line:
                    break
                if line.startswith(b"object "):
                    target = line[7:].strip().decode()
                    break
            if target is None:
                return None
            current = target
        return None

    # -- commits and trees ------------------------------------------------

    def parse_commit(self, sha: str) -> _CommitInfo:
        cached = self._commit_info_cache.get(sha)
        if cached is not None:
            return cached
        type_name, data = self.get_object(sha)
        if type_name != "commit":
            raise ValueError(f"object {sha} is a {type_name}, expected commit")
        header = data.split(b"\n\n", 1)[0]
        tree = ""
        parents: list[str] = []
        author_email = ""
        author_epoch = 0
        author_offset = "+0000"
        committer_epoch = 0
        for line in header.splitlines():
            if line.startswith(b" "):
                continue  # continuation of a multi-line header (e.g. gpgsig)
            if line.startswith(b"tree "):
                tree = line[5:].strip().decode()
            elif line.startswith(b"parent "):
                parents.append(line[7:].strip().decode())
            elif line.startswith(b"author "):
                author_email, author_epoch, author_offset = _parse_ident(line)
            elif line.startswith(b"committer "):
                _, committer_epoch, _ = _parse_ident(line)
        info = _CommitInfo(
            tree, tuple(parents), author_email, author_epoch, author_offset, committer_epoch
        )
        if len(self._commit_info_cache) > 65536:
            self._commit_info_cache.clear()
        self._commit_info_cache[sha] = info
        return info

    def tree_entries(self, tree_sha: str | None) -> tuple[tuple[str, int, str], ...]:
        """(name, mode, sha) entries of a tree object; () for the empty tree."""
        if tree_sha is None:
            return ()
        cached = self._tree_cache.get(tree_sha)
        if cached is not None:
            self._tree_cache.move_to_end(tree_sha)
            return cached
        type_name, data = self.get_object(tree_sha)
        if type_name != "tree":
            raise ValueError(f"object {tree_sha} is a {type_name}, expected tree")
        entries: list[tuple[str, int, str]] = []
        pos = 0
        while pos < len(data):
            space = data.index(b" ", pos)
            mode = int(data[pos:space], 8)
            nul = data.index(b"\0", space + 1)
            name = data[space + 1 : nul].decode("utf-8", errors="surrogateescape")
            sha = data[nul + 1 : nul + 21].hex()
            entries.append((name, mode, sha))
            pos = nul + 21
        result = tuple(entries)
        self._tree_cache[tree_sha] = result
        self._tree_cache_entries += len(result)
        while self._tree_cache_entries > _TREE_CACHE_MAX_ENTRIES and len(self._tree_cache) > 1:
            _, evicted = self._tree_cache.popitem(last=False)
            self._tree_cache_entries -= len(evicted)
        return result

    def _collect_leaves(
        self, tree_sha: str, prefix: str, out: dict[str, tuple[str, int]]
    ) -> None:
        for name, mode, sha in self.tree_entries(tree_sha):
            path = prefix + name
            if mode == _TREE_MODE:
                self._collect_leaves(sha, path + "/", out)
            else:
                out[path] = (sha, mode)

    def _diff_trees(
        self,
        old_tree: str | None,
        new_tree: str | None,
        prefix: str,
        added: dict[str, tuple[str, int]],
        deleted: dict[str, tuple[str, int]],
        modified: list[str],
    ) -> None:
        if old_tree == new_tree:
            return
        old_entries = {name: (mode, sha) for name, mode, sha in self.tree_entries(old_tree)}
        new_entries = {name: (mode, sha) for name, mode, sha in self.tree_entries(new_tree)}
        for name in sorted(set(old_entries) | set(new_entries)):
            path = prefix + name
            old = old_entries.get(name)
            new = new_entries.get(name)
            if old is not None and new is not None:
                old_mode, old_sha = old
                new_mode, new_sha = new
                if old_mode == _TREE_MODE and new_mode == _TREE_MODE:
                    if old_sha != new_sha:
                        self._diff_trees(old_sha, new_sha, path + "/", added, deleted, modified)
                elif old_mode == _TREE_MODE:
                    self._collect_leaves(old_sha, path + "/", deleted)
                    added[path] = (new_sha, new_mode)
                elif new_mode == _TREE_MODE:
                    deleted[path] = (old_sha, old_mode)
                    self._collect_leaves(new_sha, path + "/", added)
                elif old_sha != new_sha or old_mode != new_mode:
                    modified.append(path)
            elif new is not None:
                mode, sha = new
                if mode == _TREE_MODE:
                    self._collect_leaves(sha, path + "/", added)
                else:
                    added[path] = (sha, mode)
            else:
                assert old is not None
                mode, sha = old
                if mode == _TREE_MODE:
                    self._collect_leaves(sha, path + "/", deleted)
                else:
                    deleted[path] = (sha, mode)

    def changed_paths(self, info: _CommitInfo) -> list[str]:
        """Paths reported by `git log --numstat` for one non-merge commit:
        the recursive tree diff against the first parent (empty tree for a
        root commit), with exact-SHA renames collapsed to the new path.
        Similarity renames are not detected (see module docstring)."""
        parent_tree: str | None = None
        if info.parents:
            parent_tree = self.parse_commit(info.parents[0]).tree
        added: dict[str, tuple[str, int]] = {}
        deleted: dict[str, tuple[str, int]] = {}
        modified: list[str] = []
        self._diff_trees(parent_tree, info.tree, "", added, deleted, modified)
        added_by_sha: dict[str, list[str]] = {}
        for path, (sha, _mode) in added.items():
            added_by_sha.setdefault(sha, []).append(path)
        deleted_by_sha: dict[str, list[str]] = {}
        for path, (sha, _mode) in deleted.items():
            deleted_by_sha.setdefault(sha, []).append(path)
        paired_deleted: set[str] = set()
        for sha in added_by_sha.keys() & deleted_by_sha.keys():
            paired_deleted.update(sorted(deleted_by_sha[sha])[: len(added_by_sha[sha])])
        files = (
            list(added)
            + modified
            + [p for p in deleted if p not in paired_deleted]
        )
        return sorted(files)

    # -- the walk ----------------------------------------------------------

    def log(self, year: int, tz: ZoneInfo) -> list[dict]:
        """Same result as build.py's git-backed `_log`: commits from all
        refs, merges skipped, committer date inside the +-2 day padded
        window around `year`, then author date (in `tz`) within `year`."""
        refs = self.read_refs()
        seeds: list[str] = []
        for refname in sorted(refs):
            peeled = self._peeled.get(refname)
            commit = self.peel_to_commit(refs[refname], peeled)
            if commit is not None:
                seeds.append(commit)
        since = int(datetime(year - 1, 12, 30, tzinfo=timezone.utc).timestamp())
        until = int(datetime(year + 1, 1, 2, 23, 59, 59, tzinfo=timezone.utc).timestamp())
        # git log walks a priority queue keyed by committer date (newest
        # first); mirror that so commit order matches the binary reader.
        parsed: dict[str, _CommitInfo] = {}
        ordered: list[str] = []
        seen: set[str] = set()
        queue: list[tuple[int, int, str]] = []
        counter = 0

        def push(sha: str) -> None:
            nonlocal counter
            if sha in seen:
                return
            seen.add(sha)
            info = self.parse_commit(sha)
            parsed[sha] = info
            heapq.heappush(queue, (-info.committer_epoch, counter, sha))
            counter += 1

        for seed in seeds:
            push(seed)
        while queue:
            _, _, sha = heapq.heappop(queue)
            ordered.append(sha)
            for parent in parsed[sha].parents:
                push(parent)
        commits: list[dict] = []
        for sha in ordered:
            info = parsed[sha]
            if len(info.parents) > 1:
                continue
            if not since <= info.committer_epoch <= until:
                continue
            ts = _author_datetime(info.author_epoch, info.author_offset, tz)
            if ts.year != year:
                continue
            commits.append(
                {
                    "sha": sha,
                    "email": info.author_email.lower(),
                    "ts": ts,
                    "files": self.changed_paths(info),
                }
            )
        return commits


def _parse_ident(line: bytes) -> tuple[str, int, str]:
    """b'author Name <email> 1700000000 +0300' -> (email, epoch, offset)."""
    lt = line.index(b"<")
    gt = line.index(b">", lt)
    email = line[lt + 1 : gt].decode("utf-8", errors="surrogateescape")
    rest = line[gt + 1 :].split()
    epoch = int(rest[0])
    offset = rest[1].decode() if len(rest) > 1 else "+0000"
    return email, epoch, offset


def _author_datetime(epoch: int, offset: str, tz: ZoneInfo) -> datetime:
    sign = -1 if offset.startswith("-") else 1
    hours = int(offset[1:3])
    minutes = int(offset[3:5])
    offset_tz = timezone(sign * timedelta(hours=hours, minutes=minutes))
    return datetime.fromtimestamp(epoch, tz=offset_tz).astimezone(tz)


def log(repo: Path, year: int, tz: ZoneInfo) -> list[dict]:
    """Pure-Python equivalent of build.py's git-backed `_log`."""
    with BareRepo(repo) as bare:
        return bare.log(year, tz)
