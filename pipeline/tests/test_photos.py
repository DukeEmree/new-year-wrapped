"""Google Photos sidecars: counts accurate, locations and filenames never leak."""

import json
from datetime import datetime
from zoneinfo import ZoneInfo

from wrapped.google.photos import build_photos

TZ = ZoneInfo("UTC")
SECRET_PLACE = 41.0123456
SECRET_NAME = "secret_filename"


def _sidecar(d, name, when, pkg=None, origin=None, fav=False):
    ts = int(datetime(*when, tzinfo=TZ).timestamp())
    meta = {
        "title": name,
        "description": "secret description",
        "photoTakenTime": {"timestamp": str(ts), "formatted": "x"},
        "creationTime": {"timestamp": str(ts), "formatted": "x"},
        "geoData": {"latitude": SECRET_PLACE, "longitude": 29.0, "altitude": 0, "latitudeSpan": 0, "longitudeSpan": 0},
        "url": "https://photos.google.com/secret",
        "googlePhotosOrigin": origin or {"mobileUpload": {}},
    }
    if pkg:
        meta["appSource"] = {"androidPackageName": pkg}
    if fav:
        meta["favorited"] = True
    (d / f"{name}.supplemental-metadata.json").write_text(json.dumps(meta), encoding="utf-8")


def test_photos(tmp_path):
    sub = tmp_path / "Photos from 2026"
    sub.mkdir()
    _sidecar(sub, f"{SECRET_NAME}1.jpg", (2026, 7, 3, 23, 30), pkg="com.sec.android.app.camera", fav=True)
    _sidecar(sub, f"{SECRET_NAME}2.MP4", (2026, 7, 3, 10, 0), pkg="com.whatsapp")
    _sidecar(tmp_path, f"{SECRET_NAME}3.heic", (2026, 8, 1, 9, 0), origin={"fromSharedAlbum": {}})
    _sidecar(tmp_path, f"{SECRET_NAME}4.jpg", (2025, 12, 31, 9, 0), pkg="com.whatsapp")
    (tmp_path / "metadata.json").write_text(json.dumps({"title": "Album"}), encoding="utf-8")
    (tmp_path / "list.json").write_text(json.dumps([1, 2, 3]), encoding="utf-8")

    warnings: list[str] = []
    p = build_photos(tmp_path, 2026, TZ, warnings)
    assert p is not None
    assert (p["total"], p["photos"], p["videos"]) == (3, 2, 1)
    assert p["months"][6] == 2 and p["months"][7] == 1
    assert p["hours"][23] == 1
    assert p["busiest_day"] == {"date": "2026-07-03", "count": 2}
    assert p["active_days"] == 2
    assert p["favorites"] == 1
    assert {s["name"] for s in p["sources"]} == {"Camera", "WhatsApp", "Shared album"}

    dumped = json.dumps(p)
    for secret in (SECRET_NAME, str(SECRET_PLACE), "secret", "photos.google.com"):
        assert secret not in dumped


def test_photos_missing(tmp_path):
    warnings: list[str] = []
    assert build_photos(tmp_path / "missing", 2026, TZ, warnings) is None
    assert warnings
