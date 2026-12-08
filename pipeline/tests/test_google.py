import csv
import json
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from wrapped.google.activity import parse_ts
from wrapped.google.build import build_google, cleaned_name
from wrapped.google.youtube import artist_name, song_of

IST = ZoneInfo("Europe/Istanbul")
UTC = ZoneInfo("UTC")
CFG_IST = {"year": 2026, "timezone": "Europe/Istanbul"}
CFG_UTC = {"year": 2026, "timezone": "UTC"}
SECRETS = ["secret google search", "secret youtube search", "Secret vlog title", "secret comment body"]


def cell(product: str, body: str) -> str:
    return (
        '<div class="outer-cell mdl-cell mdl-cell--12-col mdl-shadow--2dp"><div class="mdl-grid">'
        f'<div class="header-cell mdl-cell mdl-cell--12-col"><p class="mdl-typography--title">{product}<br></p></div>'
        f'<div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1">{body}</div>'
        '<div class="content-cell mdl-cell mdl-cell--12-col mdl-typography--caption"><b>Products:</b><br>'
        f"&emsp;{product}<br></div></div></div>"
    )


def page(cells: list[str]) -> str:
    return f"<html><body><div class=\"mdl-grid\">{''.join(cells)}</div></body></html>"


def watch_tr(product: str, vid: str, title: str, channel: str | None, ts: str) -> str:
    ch = f'<a href="https://www.youtube.com/channel/x">{channel}</a><br>' if channel else ""
    return cell(product, f'<a href="https://music.youtube.com/watch?v={vid}">{title}</a>\xa0adlı videoyu izlediniz<br>'
                         f"{ch}{ts}<br>")


def used_tr(app: str, ts: str) -> str:
    return cell("Google Play Store", f"Kullanıldı:\xa0{app}<br>{ts}<br>")


def search_tr(q: str, ts: str) -> str:
    return cell("Arama", f'<a href="https://www.google.com/search?q=x">{q}</a>\xa0araması yaptınız<br>{ts}<br>')


@pytest.fixture
def google_tr(tmp_path):
    t = tmp_path / "google" / "export" / "Takeout"
    yt = t / "YouTube ve YouTube Music"
    (yt / "geçmiş").mkdir(parents=True)
    (yt / "yorumlar").mkdir()
    (yt / "geçmiş" / "izleme geçmişi.html").write_text(page([
        watch_tr("YouTube Music", "aaaaaaaaaaa", "Paradise", "Coldplay - Topic", "5 Ağu 2026 01:30:00 GMT+03:00"),
        watch_tr("YouTube Music", "aaaaaaaaaaa", "Paradise", "Coldplay - Topic", "6 Ağu 2026 22:00:00 GMT+03:00"),
        watch_tr("YouTube Music", "bbbbbbbbbbb", "Gym Class Heroes: Stereo Hearts [OFFICIAL VIDEO]", "Fueled By Ramen",
                 "7 Ağu 2026 10:00:00 GMT+03:00"),
        watch_tr("YouTube", "ccccccccccc", SECRETS[2], "Sample Channel", "8 Ağu 2026 10:00:00 GMT+03:00"),
        watch_tr("YouTube", "ddddddddddd", "https://www.youtube.com/watch?v=ddddddddddd", None,
                 "9 Ağu 2026 10:00:00 GMT+03:00"),
        watch_tr("YouTube", "eeeeeeeeeee", "New Year", "Sample Channel", "31 Ara 2026 22:30:00 GMT+00:00"),
    ]), encoding="utf-8")
    (yt / "geçmiş" / "arama geçmişi.html").write_text(page([
        search_tr(SECRETS[1], "1 Eyl 2026 12:00:00 GMT+03:00"), search_tr(SECRETS[1], "1 Eyl 2024 12:00:00 GMT+03:00"),
    ]), encoding="utf-8")
    with open(yt / "yorumlar" / "yorumlar.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Yorum Kimliği", "Yorumun Oluşturulma Zaman Damgası", "Yorum Metni"])
        w.writerow(["1", "2026-03-01T10:00:00.000+00:00", SECRETS[3]])
        w.writerow(["2", "2024-03-01T10:00:00.000+00:00", SECRETS[3]])

    act = t / "Etkinliğim"
    for name, cells in {
        "YouTube": [
            cell("YouTube", 'Beğendiniz\xa0<a href="x">A video</a><br>2 Eyl 2026 12:00:00 GMT+03:00<br>'),
            cell("YouTube", 'Beğenmediniz\xa0<a href="x">A video</a><br>2 Eyl 2026 12:00:00 GMT+03:00<br>'),
            cell("YouTube", '<a href="x">Poll</a>\xa0yayınına oy verildi<br>2 Eyl 2026 12:00:00 GMT+03:00<br>'),
            cell("YouTube", 'Beğendiniz\xa0<a href="x">Old</a><br>2 Eyl 2023 12:00:00 GMT+03:00<br>'),
        ],
        "Arama": [
            search_tr(SECRETS[0], "3 Eki 2026 03:00:00 GMT+03:00"),
            search_tr(SECRETS[0], "3 Eki 2026 14:00:00 GMT+03:00"),
            search_tr(SECRETS[0], "4 Eki 2026 14:00:00 GMT+03:00"),
            cell("Arama", '<a href="x">A page</a>\xa0sayfasını ziyaret ettiniz<br>3 Eki 2026 14:00:00 GMT+03:00<br>'),
        ],
        "Google Play Store": [
            used_tr("WhatsApp Messenger", "1 Kas 2026 09:00:00 GMT+03:00"),
            used_tr("Vanced", "1 Kas 2026 09:00:00 GMT+03:00"),
            used_tr("app.morphe.android.youtube", "1 Kas 2026 09:00:00 GMT+03:00"),
            used_tr("Notein: Handwriting Notes &amp; PDF", "1 Kas 2026 09:00:00 GMT+03:00"),
            used_tr("com.samsung.android.dialer", "1 Kas 2026 09:00:00 GMT+03:00"),
            used_tr("Clock", "1 Kas 2026 09:00:00 GMT+03:00"),
            used_tr("WhatsApp Messenger", "1 Kas 2025 09:00:00 GMT+03:00"),
        ],
    }.items():
        (act / name).mkdir(parents=True)
        (act / name / "Etkinliğim.html").write_text(page(cells), encoding="utf-8")
    return tmp_path / "google"


def test_parse_ts_en_tr_and_iso():
    assert parse_ts("4 Ara 2026 13:04:28 GMT+03:00", IST) == datetime(2026, 12, 4, 13, 4, 28)
    assert parse_ts("31 Ara 2026 22:30:00 GMT+00:00", IST) == datetime(2027, 1, 1, 1, 30)
    assert parse_ts("Dec 4, 2026, 1:04:28\u202fPM GMT+03:00", IST) == datetime(2026, 12, 4, 13, 4, 28)
    assert parse_ts("4 Dec 2026, 13:04:28 UTC", UTC) == datetime(2026, 12, 4, 13, 4, 28)
    assert parse_ts("2026-12-04T10:04:28.123Z", IST) == datetime(2026, 12, 4, 13, 4, 28, 123000)
    assert parse_ts("Dec 4, 2026", IST) is None


def test_song_and_artist_names():
    assert artist_name("Coldplay - Topic") == "Coldplay"
    assert artist_name("ArtistVEVO") == "Artist"
    assert song_of("Paradise", "Coldplay - Topic") == ("Paradise", "Coldplay")
    assert song_of("Gym Class Heroes: Stereo Hearts [OFFICIAL VIDEO]", "Fueled By Ramen") == (
        "Stereo Hearts", "Gym Class Heroes")
    assert song_of("Daft Punk - Instant Crush (Official Video)", "Daft Punk") == ("Instant Crush", "Daft Punk")


def test_app_names_cleaned():
    assert cleaned_name("Vanced") == "YouTube"
    assert cleaned_name("Notein: Handwriting Notes & PDF") == "Notein"
    assert cleaned_name("Brave Private Web Browser, VPN") == "Brave"
    assert cleaned_name("com.samsung.android.dialer") is None
    assert cleaned_name("Clock") is None


def test_build_google_turkish_html(google_tr):
    warnings: list[str] = []
    yt, g, report = build_google(google_tr, CFG_IST, warnings)
    assert warnings == ["data/google/photos is empty: google.photos null"]
    assert report["watch_in_year"] == 5
    assert yt["watches"]["total"] == 5 and yt["watches"]["music"] == 3 and yt["watches"]["video"] == 2
    assert yt["music"]["top_artists"][0] == {"name": "Coldplay", "count": 2}
    assert yt["top_channels"] == [{"name": "Sample Channel", "count": 1}]
    assert yt["searches"] == 1 and yt["comments"] == 1
    assert yt["votes"] == {"liked": 1, "disliked": 1, "poll_votes": 1}
    assert g["search"]["total"] == 3 and g["search"]["night_activity"] == 1
    assert g["apps"]["top_apps"] == [{"name": "YouTube", "count": 2}, {"name": "WhatsApp", "count": 1}, {"name": "Notein", "count": 1}]

    out = json.dumps([yt, g], ensure_ascii=False)
    for s in SECRETS:
        assert s not in out


def test_build_google_english_json(tmp_path):
    t = tmp_path / "google" / "export" / "Takeout"
    yt = t / "YouTube and YouTube Music"
    (yt / "history").mkdir(parents=True)
    (yt / "comments").mkdir()
    (yt / "history" / "watch-history.json").write_text(json.dumps([
        {"header": "YouTube Music", "title": "Watched Instant Crush", "titleUrl": "https://music.youtube.com/watch?v=11111111111",
         "subtitles": [{"name": "Daft Punk - Topic", "url": "https://youtube.com/channel/1"}], "time": "2026-05-10T02:00:00.000Z"},
        {"header": "YouTube", "title": f"Watched {SECRETS[2]}", "titleUrl": "https://www.youtube.com/watch?v=22222222222",
         "subtitles": [{"name": "Veritasium", "url": "https://youtube.com/channel/2"}], "time": "2026-05-11T15:00:00.000Z"},
        {"header": "YouTube", "title": "Watched Deleted Video",
         "subtitles": [{"name": "Veritasium", "url": "https://youtube.com/channel/2"}], "time": "2026-05-11T16:00:00.000Z"},
    ]), encoding="utf-8")
    (yt / "history" / "search-history.json").write_text(json.dumps([
        {"header": "YouTube", "title": f"Searched for {SECRETS[1]}", "time": "2026-05-12T10:00:00.000Z"},
    ]), encoding="utf-8")
    with open(yt / "comments" / "comments.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Comment ID", "Comment Create Timestamp", "Comment Text"])
        w.writerow(["1", "2026-05-12T10:00:00Z", SECRETS[3]])

    act = t / "My Activity"
    (act / "YouTube").mkdir(parents=True)
    (act / "YouTube" / "MyActivity.json").write_text(json.dumps([
        {"header": "YouTube", "title": "Liked a video", "time": "2026-05-12T10:00:00Z"},
        {"header": "YouTube", "title": "Voted on a poll", "time": "2026-05-12T10:05:00Z"},
    ]), encoding="utf-8")
    (act / "Search").mkdir(parents=True)
    (act / "Search" / "MyActivity.json").write_text(json.dumps([
        {"header": "Search", "title": f"Searched for {SECRETS[0]}", "time": "2026-05-12T01:00:00Z"},
        {"header": "Search", "title": "Visited Example", "time": "2026-05-12T01:05:00Z"},
    ]), encoding="utf-8")
    (act / "Google Play Store").mkdir(parents=True)
    (act / "Google Play Store" / "MyActivity.json").write_text(json.dumps([
        {"header": "Google Play Store", "title": "Used WhatsApp Messenger", "time": "2026-05-12T09:00:00Z"},
        {"header": "Google Play Store", "title": "Used One UI Home", "time": "2026-05-12T09:05:00Z"},
    ]), encoding="utf-8")

    warnings: list[str] = []
    yt_data, g_data, _ = build_google(tmp_path / "google", CFG_UTC, warnings)
    assert yt_data["watches"]["total"] == 3 and yt_data["watches"]["music"] == 1
    assert yt_data["music"]["top_artists"] == [{"name": "Daft Punk", "count": 1}]
    assert yt_data["top_channels"] == [{"name": "Veritasium", "count": 2}]
    assert yt_data["searches"] == 1 and yt_data["comments"] == 1
    assert yt_data["votes"] == {"liked": 1, "disliked": 0, "poll_votes": 1}
    assert g_data["search"]["total"] == 1 and g_data["search"]["night_activity"] == 1
    assert g_data["apps"]["top_apps"] == [{"name": "WhatsApp", "count": 1}]

    out = json.dumps([yt_data, g_data], ensure_ascii=False)
    for s in SECRETS:
        assert s not in out


def test_missing_takeout_gives_null(tmp_path):
    warnings: list[str] = []
    assert build_google(tmp_path / "google", CFG_UTC, warnings)[:2] == (None, None)
    assert warnings
