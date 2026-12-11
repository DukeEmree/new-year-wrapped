"""Synthetic raw-export fixtures generator (all content obviously fake).

Writes the ZIP/file shapes users actually receive from each platform into an
output directory::

    <out>/
      whatsapp/WhatsApp Chat with Sam Sample.zip      (direct chat: txt + stickers + short mp4)
      whatsapp/WhatsApp Chat with Sample Team.zip     (group chat: txt + sticker)
      instagram-export.zip                            (JSON Meta export, inbox + activity)
      reddit-export.zip                               (GDPR CSVs at the zip root)
      google-takeout.zip                              (Takeout/... YouTube + My Activity + Photos sidecars)
      steam-purchases.txt                             (pasted Steam purchase history)
      github-export.tar.gz                            (GitHub "Export account data" archive)

Command line (from ``pipeline/``, documented in the Lane A report)::

    uv run python -m tests.fixtures_raw <out_dir>

``extract_to_cli_data(raw_dir, data_dir)`` expands the generated files into
the CLI ``data/`` layout (see ``docs/DATA_EXPORT.md``) so the pipeline / web
builders can run on them: WhatsApp zips are copied into ``whatsapp/chats/``,
Instagram/Reddit zips extracted to ``<platform>/export/``, the Takeout ZIP
extracted to ``google/export/`` with Photos sidecars additionally copied to
``google/photos/``, and the Steam txt to ``steam/purchases.txt``.

Used by Lane A tests and available to lanes B/C end-to-end tests.
"""

import argparse
import csv
import io
import json
import os
import shutil
import subprocess
import tarfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageDraw

ME = "Alex Example"
FRIEND = "Sam Sample"
TEAMMATE = "Jamie Example"
IG_ME = "Alex Example"
REDDIT_ME = "alex_example"
GITHUB_ME_EMAIL = "alex.example@example.com"
GITHUB_OTHER_EMAIL = "sam.sample@example.com"
GITHUB_OWNER = "alex-example"
GITHUB_PUBLIC_REPO = "sample-public"
GITHUB_PRIVATE_REPO = "sample-private"
# "me" commits inside the fixture year: 3 in the public repo + 1 in the private
# repo (one extra public commit is dated the year before and must not count).
GITHUB_ME_COMMITS = 4

# ---------------------------------------------------------------------------
# small helpers
# ---------------------------------------------------------------------------

def _box(box_type: bytes, payload: bytes) -> bytes:
    return (len(payload) + 8).to_bytes(4, "big") + box_type + payload


def _mvhd_v0(timescale: int, duration: int) -> bytes:
    payload = b"\x00\x00\x00\x00"  # version 0 + flags
    payload += (0).to_bytes(4, "big")  # creation
    payload += (0).to_bytes(4, "big")  # modification
    payload += timescale.to_bytes(4, "big")
    payload += duration.to_bytes(4, "big")
    return payload + b"\x00" * 80  # remaining mvhd fields, unused by parsers


def _hdlr(handler: bytes) -> bytes:
    # version/flags(4) pre_defined(4) handler_type(4) reserved(12) name
    return _box(b"hdlr", b"\x00" * 8 + handler + b"\x00" * 12 + b"synthetic\x00")


def synthetic_mp4(duration_seconds: float = 2.0, with_audio: bool = False) -> bytes:
    """Minimal structurally valid MP4: ftyp + moov(mvhd v0, one trak) + mdat."""
    timescale = 1000
    mvhd = _box(b"mvhd", _mvhd_v0(timescale, int(duration_seconds * timescale)))
    traks = _box(b"trak", _box(b"mdia", _hdlr(b"soun" if with_audio else b"vide")))
    moov = _box(b"moov", mvhd + traks)
    ftyp = _box(b"ftyp", b"isom" + (512).to_bytes(4, "big") + b"isomiso2")
    return ftyp + moov + _box(b"mdat", b"\x00" * 16)


def _sticker_bytes(color, shape="circle") -> bytes:
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    if shape == "circle":
        draw.ellipse([8, 8, 56, 56], fill=color)
    else:
        draw.rectangle([10, 18, 54, 46], fill=color)
    buf = io.BytesIO()
    img.save(buf, "WEBP")
    return buf.getvalue()


def _csv_text(header, rows) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(header)
    writer.writerows(rows)
    return buf.getvalue()


def _ts_ms(year, month, day, hour=12, minute=0) -> int:
    return int(datetime(year, month, day, hour, minute, tzinfo=timezone.utc).timestamp() * 1000)


def _ts_s(year, month, day, hour=12, minute=0, second=0) -> int:
    return int(datetime(year, month, day, hour, minute, second, tzinfo=timezone.utc).timestamp())


# ---------------------------------------------------------------------------
# per-platform writers (zip entries are written raw; zips are not extracted)
# ---------------------------------------------------------------------------

_DIRECT_CHAT_TXT = """\
3/1/26, 9:00 AM - Sam Sample: Morning! Synthetic planning note one here.
3/1/26, 9:05 AM - Alex Example: Hello, synthetic reply with a banana banana smoothie.
3/1/26, 9:06 AM - Alex Example: STK-20260301-WA0001.webp (file attached)
3/1/26, 9:07 AM - Alex Example: STK-20260301-WA0002.webp (file attached)
3/1/26, 9:10 AM - Sam Sample: VID-20260301-WA0001.mp4 (file attached)
3/1/26, 9:11 AM - Sam Sample: Nice, that short clip looks like a friendly looping animation.
3/1/26, 9:12 AM - Alex Example: Great, see you at the synthetic example meetup tomorrow.
"""

_GROUP_CHAT_TXT = """\
3/2/26, 9:00 AM - Alex Example created group "Sample Team"
3/2/26, 9:01 AM - Sam Sample: Welcome to the synthetic sample team chat everyone.
3/2/26, 9:02 AM - Jamie Example: Hello hello, bringing synthetic example calculators.
3/2/26, 9:03 AM - Alex Example: STK-20260302-WA0001.webp (file attached)
3/2/26, 9:04 AM - Alex Example: Thanks all, synthetic agenda is ready for review.
3/2/26, 9:05 AM - Sam Sample: Perfect, reviewing the synthetic example agenda now.
"""


def _write_whatsapp(out: Path) -> list[Path]:
    wa_dir = out / "whatsapp"
    wa_dir.mkdir(parents=True, exist_ok=True)
    written = []

    direct = wa_dir / f"WhatsApp Chat with {FRIEND}.zip"
    with zipfile.ZipFile(direct, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"WhatsApp Chat with {FRIEND}.txt", _DIRECT_CHAT_TXT)
        zf.writestr("STK-20260301-WA0001.webp", _sticker_bytes((220, 40, 40, 255), "circle"))
        zf.writestr("STK-20260301-WA0002.webp", _sticker_bytes((220, 40, 40, 255), "rect"))
        zf.writestr("VID-20260301-WA0001.mp4", synthetic_mp4(2.0, with_audio=False))
    written.append(direct)

    group = wa_dir / "WhatsApp Chat with Sample Team.zip"
    with zipfile.ZipFile(group, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("WhatsApp Chat with Sample Team.txt", _GROUP_CHAT_TXT)
        zf.writestr("STK-20260302-WA0001.webp", _sticker_bytes((40, 80, 220, 255), "circle"))
    written.append(group)
    return written


def _instagram_files(year: int) -> dict[str, str]:
    base = "your_instagram_activity"
    messages = [
        {
            "sender_name": ME,
            "timestamp_ms": _ts_ms(year, 3, 1, 13, 5),
            "content": "Synthetic example reel reply with banana smoothie.",
            "share": {"link": "https://www.instagram.com/reel/SAMPLE123/"},
        },
        {
            "sender_name": FRIEND,
            "timestamp_ms": _ts_ms(year, 3, 1, 12, 0),
            "content": "Hello from the synthetic sample inbox message.",
        },
        {
            "sender_name": ME,
            "timestamp_ms": _ts_ms(year, 3, 1, 11, 0),
            "content": "Second synthetic example message for counting.",
        },
    ]
    dm_json = {
        "title": FRIEND,
        "participants": [{"name": ME}, {"name": FRIEND}],
        "messages": messages,
    }
    liked_posts = {
        "likes_media_likes": [
            {"title": "sample.creator", "string_list_data": [{"timestamp": _ts_s(year, 4, 1, 10)}]},
            {"title": "sample.creator", "string_list_data": [{"timestamp": _ts_s(year, 4, 2, 10)}]},
            {"title": "other.creator", "string_list_data": [{"timestamp": _ts_s(year, 4, 3, 10)}]},
        ]
    }
    liked_comments = {
        "likes_comment_likes": [
            {"title": "sample.creator", "string_list_data": [{"timestamp": _ts_s(year, 4, 4, 10)}]},
        ]
    }
    stories_viewed = {
        "impressions_history_stories_viewed": [
            {
                "string_map_data": {
                    "Author": {"value": "sample.creator"},
                    "Time": {"timestamp": _ts_s(year, 5, 1, 9)},
                }
            }
        ]
    }
    story_likes = {"story_activities_story_likes": []}
    comments = [{"string_map_data": {"Time": {"timestamp": _ts_s(year, 6, 1, 15)}}}]
    followers = [
        {"string_list_data": [{"value": "sam.sample"}]},
        {"string_list_data": [{"value": "jamie.sample"}]},
    ]
    following = {
        "relationships_following": [
            {"string_list_data": [{"value": "sam.sample"}]},
            {"string_list_data": [{"value": "sample.creator"}]},
        ]
    }
    searches = [{"string_map_data": {"Time": {"timestamp": _ts_s(year, 7, 1, 8)}}}]
    team_dm_json = {
        "title": "Sample Team",
        "participants": [{"name": ME}, {"name": TEAMMATE}, {"name": "Taylor Sample"}],
        "messages": [
            {"sender_name": ME, "timestamp_ms": _ts_ms(year, 3, 2, 13, 3),
             "content": "Synthetic team agenda message from the example account."},
            {"sender_name": TEAMMATE, "timestamp_ms": _ts_ms(year, 3, 2, 12, 30),
             "content": "Synthetic team reply from a teammate."},
        ],
    }
    files = {
        f"{base}/messages/inbox/sam_sample_111/message_1.json": json.dumps(dm_json),
        f"{base}/messages/inbox/sample_team_222/message_1.json": json.dumps(team_dm_json),
        f"{base}/likes/liked_posts.json": json.dumps(liked_posts),
        f"{base}/likes/liked_comments.json": json.dumps(liked_comments),
        f"{base}/story_interactions/stories_viewed.json": json.dumps(stories_viewed),
        f"{base}/story_interactions/story_likes.json": json.dumps(story_likes),
        f"{base}/comments/post_comments_1.json": json.dumps(comments),
        "connections/followers_and_following/followers_1.json": json.dumps(followers),
        "connections/followers_and_following/following.json": json.dumps(following),
        "logged_information/recent_searches/recent_searches.json": json.dumps(searches),
    }
    return files


def _write_instagram(out: Path, year: int) -> Path:
    path = out / "instagram-export.zip"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, content in _instagram_files(year).items():
            zf.writestr(name, content)
        # own-media entries: builders count these by path only
        zf.writestr(f"media/posts/{year}06/sample_post.jpg", b"")
        zf.writestr(f"media/stories/{year}10/sample_story.mp4", b"")
    return path


def _write_reddit(out: Path, year: int) -> Path:
    path = out / "reddit-export.zip"
    files = {
        "comments.csv": _csv_text(
            ["body", "id", "subreddit", "ip", "date", "permalink"],
            [
                ["Synthetic example comment about sample cats and banana smoothies.", "c1", "SampleCats", "0.0.0.0", f"{year}-07-23 10:00:00 UTC", "https://www.reddit.com/r/SampleCats/comments/sample1/x/"],
                ["Another synthetic sample comment for the example year.", "c2", "SampleCats", "0.0.0.0", f"{year}-07-24 11:00:00 UTC", "https://www.reddit.com/r/SampleCats/comments/sample2/x/"],
                ["Old synthetic comment outside the example year.", "c3", "SampleBooks", "0.0.0.0", f"{year - 1}-07-24 11:00:00 UTC", "https://www.reddit.com/r/SampleBooks/comments/sample3/x/"],
            ],
        ),
        "posts.csv": _csv_text(
            ["id", "permalink", "date", "ip", "subreddit", "gildings", "title", "url", "body"],
            [
                ["p1", "https://www.reddit.com/r/SampleCats/comments/samplep/x/", f"{year}-07-20 12:00:00 UTC", "0.0.0.0", "SampleCats", "0", "Synthetic sample post title", "", "Synthetic sample post body"],
            ],
        ),
        "comment_votes.csv": _csv_text(
            ["id", "permalink", "direction"],
            [
                ["v1", "https://www.reddit.com/r/SampleCats/comments/x/y/", "up"],
                ["v2", "https://www.reddit.com/r/SampleBooks/comments/x/y/", "down"],
            ],
        ),
        "post_votes.csv": _csv_text(
            ["id", "permalink", "direction"],
            [["v3", "https://www.reddit.com/r/SampleCats/comments/x/y/", "up"]],
        ),
        "chat_history.csv": _csv_text(
            ["message_id", "created_at", "updated_at", "username", "message", "channel_url", "conversation_type"],
            [
                ["m1", f"{year}-08-02 14:00:00 UTC", "", f"/u/{REDDIT_ME}", "Synthetic sample chat message", "samplechan1", "direct"],
                ["m2", f"{year}-08-02 14:05:00 UTC", "", "/u/sam_sample", "Synthetic sample chat reply", "samplechan1", "direct"],
                ["m3", f"{year}-08-02 14:10:00 UTC", "", REDDIT_ME, "Another synthetic sample chat message", "samplechan1", "direct"],
            ],
        ),
        "subscribed_subreddits.csv": _csv_text(["subreddit"], [["SampleCats"], ["SampleBooks"]]),
        "saved_posts.csv": _csv_text(
            ["id", "permalink"],
            [["s1", "https://www.reddit.com/r/SampleCats/comments/x/y/"]],
        ),
    }
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, content in files.items():
            zf.writestr(name, content)
    return path


def _photo_sidecar(title: str, year: int, month: int, day: int, hour: int = 10, pkg=None, favorited=False) -> str:
    ts = _ts_s(year, month, day, hour)
    meta = {
        "title": title,
        "description": "Synthetic example photo metadata",
        "photoTakenTime": {"timestamp": str(ts), "formatted": "synthetic"},
        "creationTime": {"timestamp": str(ts), "formatted": "synthetic"},
        "googlePhotosOrigin": {"mobileUpload": {}},
    }
    if pkg:
        meta["appSource"] = {"androidPackageName": pkg}
    if favorited:
        meta["favorited"] = True
    return json.dumps(meta)


def _write_google(out: Path, year: int) -> Path:
    path = out / "google-takeout.zip"
    yt = "Takeout/YouTube and YouTube Music"
    act = "Takeout/My Activity"
    watch = [
        {
            "header": "YouTube Music",
            "title": "Watched Sample Song",
            "titleUrl": "https://music.youtube.com/watch?v=AAAAAAAAAAA",
            "subtitles": [{"name": "Sample Artist - Topic", "url": "https://youtube.com/channel/sample"}],
            "time": f"{year}-05-10T12:00:00.000Z",
        },
        {
            "header": "YouTube Music",
            "title": "Watched Sample Song",
            "titleUrl": "https://music.youtube.com/watch?v=AAAAAAAAAAA",
            "subtitles": [{"name": "Sample Artist - Topic", "url": "https://youtube.com/channel/sample"}],
            "time": f"{year}-05-11T12:00:00.000Z",
        },
        {
            "header": "YouTube",
            "title": "Watched Sample Video Title",
            "titleUrl": "https://www.youtube.com/watch?v=BBBBBBBBBBB",
            "subtitles": [{"name": "Sample Channel", "url": "https://youtube.com/channel/sample2"}],
            "time": f"{year}-05-12T15:00:00.000Z",
        },
    ]
    yt_search = [
        {"header": "YouTube", "title": "Searched for synthetic sample query", "time": f"{year}-05-12T10:00:00.000Z"}
    ]
    my_search = [
        {"header": "Search", "title": "Searched for synthetic sample query", "time": f"{year}-05-12T01:00:00.000Z"},
        {"header": "Search", "title": "Visited Example Page", "time": f"{year}-05-12T02:00:00.000Z"},
    ]
    play = [
        {"header": "Google Play Store", "title": "Used WhatsApp Messenger", "time": f"{year}-05-12T09:00:00.000Z"},
        {"header": "Google Play Store", "title": "Used Sample Browser", "time": f"{year}-05-13T09:00:00.000Z"},
    ]
    yt_activity = [
        {"header": "YouTube", "title": "Liked a sample video", "time": f"{year}-05-14T10:00:00.000Z"},
    ]
    comments_csv = _csv_text(
        ["Comment ID", "Comment Create Timestamp", "Comment Text"],
        [["1", f"{year}-05-15T10:00:00Z", "Synthetic sample comment text"]],
    )
    photos_dir = f"Takeout/Google Photos/Photos from {year}"
    files: dict[str, str | bytes] = {
        f"{yt}/history/watch-history.json": json.dumps(watch),
        f"{yt}/history/search-history.json": json.dumps(yt_search),
        f"{yt}/comments/comments.csv": comments_csv,
        f"{act}/Search/MyActivity.json": json.dumps(my_search),
        f"{act}/Google Play Store/MyActivity.json": json.dumps(play),
        f"{act}/YouTube/MyActivity.json": json.dumps(yt_activity),
        f"{photos_dir}/sample_photo1.jpg.supplemental-metadata.json": _photo_sidecar(
            "sample_photo1.jpg", year, 7, 3, 10, pkg="com.sec.android.app.camera", favorited=True
        ),
        f"{photos_dir}/sample_clip1.mp4.supplemental-metadata.json": _photo_sidecar(
            "sample_clip1.mp4", year, 7, 4, 11, pkg="com.whatsapp"
        ),
        f"{photos_dir}/sample_photo1.jpg": b"",
        f"{photos_dir}/sample_clip1.mp4": synthetic_mp4(1.0, with_audio=False),
    }
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, content in files.items():
            zf.writestr(name, content)
    return path


_STEAM_TXT = """\
Dec 1, {year}
Example Game Alpha
Example Game Beta
Purchase
Visa **00
-50%
40,00€ 20,00€
20,00€
Oct 15, {year}
Example Game Gamma
Gift Purchase
Visa **00
14,99€
"""


def _write_steam(out: Path, year: int) -> Path:
    path = out / "steam-purchases.txt"
    path.write_text(_STEAM_TXT.format(year=year), encoding="utf-8")
    return path


def _git(cwd: Path, *args: str, env: dict | None = None) -> str:
    out = subprocess.run(
        ["git", "-C", str(cwd), *args],
        check=True,
        env={**os.environ, **(env or {})},
        capture_output=True,
        text=True,
    )
    return out.stdout.strip()


def _git_global(*args: str) -> str:
    out = subprocess.run(["git", *args], check=True, capture_output=True, text=True)
    return out.stdout.strip()


def _github_commit(work: Path, files: dict[str, str], *, when: str, email: str) -> None:
    for rel, content in files.items():
        path = work / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
    _git(work, "add", "-A")
    _git(
        work,
        "commit",
        "-qm",
        "synthetic fixture commit",
        env={
            "GIT_AUTHOR_DATE": when,
            "GIT_COMMITTER_DATE": when,
            "GIT_AUTHOR_EMAIL": email,
            "GIT_AUTHOR_NAME": "Synthetic",
            "GIT_COMMITTER_EMAIL": email,
            "GIT_COMMITTER_NAME": "Synthetic",
        },
    )


def _write_github(out: Path, year: int) -> Path | None:
    """GitHub "Export account data" tar.gz: metadata JSON + packed bare repos.

    Returns None when no git binary is available (the fixture generator then
    simply omits GitHub, like a user who never exported it)."""
    if shutil.which("git") is None:
        return None
    import tempfile

    with tempfile.TemporaryDirectory(prefix="wrapped-gh-fixture-") as td:
        root = Path(td)

        def make_work(name: str, commits: list[tuple[dict[str, str], str, str]]) -> Path:
            work = root / name
            work.mkdir(parents=True)
            _git_global("init", "-q", "-b", "main", str(work))
            _git(work, "config", "user.email", GITHUB_ME_EMAIL)
            _git(work, "config", "user.name", "Synthetic")
            for files, when, email in commits:
                _github_commit(work, files, when=when, email=email)
            return work

        # Repetitive, growing file content so repacking produces deltas.
        grown = {n: "".join(f"synthetic line {i}\n" for i in range(60 * n)) for n in (1, 2, 3)}
        public_work = make_work(
            "public-work",
            [
                ({"src/main.ts": grown[1], "README.md": "synthetic public repo\n"}, f"{year - 1}-06-01T10:00:00+00:00", GITHUB_ME_EMAIL),
                ({"src/main.ts": grown[2]}, f"{year}-03-01T10:00:00+00:00", GITHUB_ME_EMAIL),
                ({"src/util.py": "def synthetic() -> int:\n    return 1\n"}, f"{year}-03-02T11:00:00+00:00", GITHUB_ME_EMAIL),
                ({"src/util.py": "def synthetic() -> int:\n    return 2\n"}, f"{year}-03-03T12:00:00+00:00", GITHUB_OTHER_EMAIL),
                ({"src/main.ts": grown[3], "src/util.py": "def synthetic() -> int:\n    return 3\n"}, f"{year}-03-04T13:00:00+00:00", GITHUB_ME_EMAIL),
            ],
        )
        private_work = make_work(
            "private-work",
            [
                ({"secret-notes.ts": "synthetic private work\n"}, f"{year}-04-01T09:00:00+00:00", GITHUB_ME_EMAIL),
            ],
        )

        export = root / "export"
        (export / "repositories" / GITHUB_OWNER).mkdir(parents=True)
        for work, repo in ((public_work, GITHUB_PUBLIC_REPO), (private_work, GITHUB_PRIVATE_REPO)):
            bare = export / "repositories" / GITHUB_OWNER / f"{repo}.git"
            _git_global("clone", "-q", "--bare", str(work), str(bare))
            _git(bare, "pack-refs", "--all")
            _git(bare, "repack", "-adf", "--depth=50", "-q")
            _git(bare, "prune-packed")

        meta = [
            {
                "name": GITHUB_PUBLIC_REPO,
                "url": f"https://github.com/{GITHUB_OWNER}/{GITHUB_PUBLIC_REPO}",
                "private": False,
                "created_at": f"{year}-01-15T00:00:00Z",
            },
            {
                "name": GITHUB_PRIVATE_REPO,
                "url": f"https://github.com/{GITHUB_OWNER}/{GITHUB_PRIVATE_REPO}",
                "private": True,
                "created_at": f"{year}-02-01T00:00:00Z",
            },
        ]
        (export / "repositories_000001.json").write_text(json.dumps(meta), encoding="utf-8")
        # Junk that a browser extractor must discard while streaming.
        (export / "profile.json").write_text(json.dumps({"login": GITHUB_OWNER}), encoding="utf-8")
        (export / "notes.txt").write_text("synthetic discard me\n", encoding="utf-8")

        path = out / "github-export.tar.gz"
        with tarfile.open(path, "w:gz") as tf:
            for item in sorted(export.rglob("*")):
                # Directory entries too: a bare repo whose refs were all
                # packed into packed-refs has empty refs/ dirs, and git
                # only recognizes the directory as a git dir with them.
                tf.add(item, arcname=item.relative_to(export).as_posix(), recursive=False)
        return path


# ---------------------------------------------------------------------------
# public API
# ---------------------------------------------------------------------------

def generate_fixtures(out_dir, year: int = 2026) -> dict[str, list[str]]:
    """Write all synthetic raw-export fixtures under ``out_dir``; return their paths."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    github = _write_github(out, year)
    written = {
        "whatsapp": [str(p) for p in _write_whatsapp(out)],
        "instagram": [str(_write_instagram(out, year))],
        "reddit": [str(_write_reddit(out, year))],
        "google": [str(_write_google(out, year))],
        "steam": [str(_write_steam(out, year))],
        "github": [str(github)] if github else [],
    }
    return written


def extract_to_cli_data(raw_dir, data_dir) -> Path:
    """Expand generated raw fixtures into the CLI ``data/`` layout at ``data_dir``."""
    raw = Path(raw_dir)
    data = Path(data_dir)

    chats = data / "whatsapp" / "chats"
    chats.mkdir(parents=True, exist_ok=True)
    for zp in sorted((raw / "whatsapp").glob("*.zip")):
        shutil.copyfile(zp, chats / zp.name)

    def _extract(zip_path: Path, dest: Path) -> None:
        if zip_path.is_file():
            dest.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(zip_path) as zf:
                zf.extractall(dest)

    _extract(raw / "instagram-export.zip", data / "instagram" / "export")
    _extract(raw / "reddit-export.zip", data / "reddit" / "export")
    _extract(raw / "google-takeout.zip", data / "google" / "export")

    google_photos_root = data / "google" / "export" / "Takeout" / "Google Photos"
    if google_photos_root.is_dir():
        for sidecar in sorted(google_photos_root.rglob("*.json")):
            dest = data / "google" / "photos" / sidecar.relative_to(google_photos_root)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(sidecar, dest)

    steam_src = raw / "steam-purchases.txt"
    if steam_src.is_file():
        steam_dest = data / "steam" / "purchases.txt"
        steam_dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(steam_src, steam_dest)

    github_src = raw / "github-export.tar.gz"
    if github_src.is_file():
        github_dest = data / "github"
        github_dest.mkdir(parents=True, exist_ok=True)
        with tarfile.open(github_src, "r:gz") as tf:
            tf.extractall(github_dest, filter="data")
    return data


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write synthetic raw-export fixtures (fake data only).")
    parser.add_argument("out_dir", help="directory to write the fixture ZIPs/txt into")
    parser.add_argument("--year", type=int, default=2026, help="target year for timestamps (default 2026)")
    args = parser.parse_args(argv)
    written = generate_fixtures(args.out_dir, year=args.year)
    for platform, paths in written.items():
        for p in paths:
            print(f"{platform}: {p}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
