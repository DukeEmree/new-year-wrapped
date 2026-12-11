"""GitHub account export -> `github` section of stats.json.

Input: data/github/ (extracted GitHub "Export account data" archive): repositories_000001.json and
bare git repos under repositories/<owner>/<repo>.git.

Read: commit timestamps, author emails (only to identify "me"), changed file extensions.
Never stored: commit messages, file paths/contents, emails, other contributors, private repo names.
"""

import json
import os
import re
import shutil
import subprocess
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.github.puregit import log as _pure_log
from wrapped.whatsapp.stats import NIGHT_HOURS, longest_streak

LANGUAGES = {
    ".ts": "TypeScript", ".tsx": "TypeScript", ".mts": "TypeScript", ".cts": "TypeScript",
    ".js": "JavaScript", ".jsx": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript",
    ".py": "Python", ".css": "CSS", ".scss": "CSS", ".html": "HTML",
    ".cpp": "C++", ".cc": "C++", ".hpp": "C++", ".h": "C/C++", ".c": "C",
    ".rs": "Rust", ".go": "Go", ".java": "Java", ".kt": "Kotlin", ".swift": "Swift", ".dart": "Dart",
    ".cs": "C#", ".php": "PHP", ".rb": "Ruby", ".lua": "Lua", ".sh": "Shell", ".fish": "Shell",
    ".sql": "SQL", ".vue": "Vue", ".svelte": "Svelte", ".glsl": "GLSL",
}
# Exclude vendored/generated directories from language counts
SKIP_PARTS = {"node_modules", "dist", "build", "vendor", ".next", "out", "__pycache__", "venv", ".venv"}


def _use_pure_python() -> bool:
    override = os.environ.get("WRAPPED_GIT")
    if override == "pure":
        return True
    if override == "binary":
        return False
    if override is not None:
        raise ValueError(f"WRAPPED_GIT must be 'pure' or 'binary', got {override!r}")
    return sys.platform == "emscripten" or shutil.which("git") is None


def _log(repo: Path, year: int, tz: ZoneInfo) -> list[dict]:
    if _use_pure_python():
        return _pure_log(repo, year, tz)
    out = subprocess.run(
        ["git", "-C", str(repo), "log", "--all", "--no-merges", f"--since={year - 1}-12-30T00:00:00Z", f"--until={year + 1}-01-02T23:59:59Z",
         "--format=@%H%x09%ae%x09%aI", "--numstat"],
        capture_output=True, text=True, check=False,
    ).stdout
    commits: list[dict] = []
    for line in out.splitlines():
        if line.startswith("@"):
            sha, email, when = line[1:].split("\t")
            commits.append({"sha": sha, "email": email.lower(), "ts": datetime.fromisoformat(when).astimezone(tz), "files": []})
        elif line.strip() and commits:
            commits[-1]["files"].append(line.split("\t", 2)[2])
    return [c for c in commits if c["ts"].year == year]


_RENAME_BRACE_RE = re.compile(r"\{[^}]*=>\s*([^}]*)\}")


def _normalize_git_path(path_str: str) -> str:
    s = path_str.strip('"')
    if "=>" in s:
        s = _RENAME_BRACE_RE.sub(r"\1", s)
        if " => " in s:
            s = s.split(" => ")[-1]
    return s


def _languages(files: list[str]) -> set[str]:
    langs = set()
    for f in files:
        p = Path(_normalize_git_path(f))
        if SKIP_PARTS.intersection(p.parts) or ".min." in p.name:
            continue
        if lang := LANGUAGES.get(p.suffix.lower()):
            langs.add(lang)
    return langs


def build_github(github_dir: Path, cfg: dict, warnings: list[str]) -> dict | None:
    meta_file = github_dir / "repositories_000001.json"
    if not meta_file.exists():
        warnings.append("data/github is empty: github section null")
        return None
    year = int(cfg["year"])
    tz = ZoneInfo(cfg["timezone"])
    # Key by owner/name so public and private repos with the same name do not collide
    meta = {"/".join(Path(r["url"]).parts[-2:]): r for r in json.loads(meta_file.read_text(encoding="utf-8"))}

    commits: dict[str, dict] = {}  # deduplicate commits across forks
    for repo in sorted(github_dir.glob("repositories/*/*.git")):
        name = f"{repo.parent.name}/{repo.name.removesuffix('.git')}"
        for c in _log(repo, year, tz):
            c["repo"] = name
            commits.setdefault(c["sha"], c)
    if not commits:
        warnings.append(f"GitHub: no commits found in {year}: github section null")
        return None
    me = {e.lower() for e in ((cfg.get("me") or {}).get("github") or [])}
    if not me:
        me = {Counter(c["email"] for c in commits.values()).most_common(1)[0][0]}
        warnings.append("me.github not set in config.yaml: using the most frequent commit author email")
    mine = [c for c in commits.values() if c["email"] in me]
    if not mine:
        warnings.append("GitHub: no commits matched me.github emails: github section null")
        return None

    per_day = Counter(c["ts"].date() for c in mine)
    busiest = max(per_day.items(), key=lambda kv: (kv[1], kv[0]))
    hours = Counter(c["ts"].hour for c in mine)
    langs = Counter(lang for c in mine for lang in _languages(c["files"]))
    per_repo = Counter(c["repo"] for c in mine)
    top_name, top_count = per_repo.most_common(1)[0]
    top_private = bool(meta.get(top_name, {}).get("private", True))
    created = [r for r in meta.values() if r["created_at"].startswith(str(year))]
    return {
        "commits": len(mine),
        "repos_active": len(per_repo),
        "repos_created": len(created),
        "repos_created_private": sum(1 for r in created if r["private"]),
        "active_days": len(per_day),
        "longest_streak": longest_streak(set(per_day)),
        "busiest_day": {"date": busiest[0].isoformat(), "commits": busiest[1]},
        "months": [sum(1 for c in mine if c["ts"].month == m) for m in range(1, 13)],
        "hours": [hours[h] for h in range(24)],
        "night_share": round(100 * sum(hours[h] for h in NIGHT_HOURS) / len(mine)),
        "languages": [{"name": n, "commits": k} for n, k in langs.most_common(5)],
        # Private repository names are never exposed
        "top_repo": {"name": None if top_private else top_name.split("/")[1], "commits": top_count, "private": top_private},
        "first_commit": min(c["ts"] for c in mine).date().isoformat(),
    }
