"""HTML parser adapter: stdlib fallback must match selectolax behaviour.

Covers the operations the Instagram/Google parsers actually use (css/css_first
with the real selectors, text(strip=True), attributes, parent, direct-child
iter(), inner_html) on synthetic HTML with nested tags, <br>, entities,
Turkish text, empty cells and multiple records. When selectolax is not
installed the selectolax-side comparisons are skipped (the stdlib side still
runs).
"""

import sys
from zoneinfo import ZoneInfo

import pytest

from wrapped.htmlparse import has_selectolax, parse_html

IST = ZoneInfo("Europe/Istanbul")

# Instagram-flavoured page: DM records + an owned/liked record with tables.
IG_HTML = """<html><head><meta charset="utf-8"><title>Sam Şeker</title></head><body>
<div class="pam _a6-g uiBoxWhite"><h2 class="_a6-h">Alex &amp; &#39;Şeker&#39;</h2><div class="_a6-p"><div><div></div><div>Merhaba &amp; günaydın<br>ikinci satır</div><div></div></div></div><div class="_a6-o">Mar 02, 2026 9:00 am</div></div>
<div class="pam _a6-g uiBoxWhite"><h2 class="_a6-h">Sam Sample</h2><div class="_a6-p"><div><div></div><div></div><div></div></div></div><div class="_a6-o">Mar 01, 2026 10:50 pm</div></div>
<div class="pam _a6-g uiBoxWhite"><div class="_a6-p"><div class="_a6-g"><h2 class="_a6-h">Owner</h2><div class="_a6-p"><table><tr><td>Username</td><td>sample.creator</td></tr><tr><td>Empty</td><td></td></tr></table></div></div></div><div class="_a6-o">May 01, 2026 10:00 am</div></div>
</body></html>"""

# Google-activity-flavoured page: outer cells with <br>-separated lines.
GOOGLE_HTML = """<html><body><div class="mdl-grid">
<div class="outer-cell"><div class="header-cell"><p class="mdl-typography--title">YouTube Music<br></p></div><div class="content-cell mdl-typography--body-1"><a href="https://music.youtube.com/watch?v=AAAAAAAAAAA">Paradise \xa0şarkısı</a><br><a href="https://youtube.com/channel/x">Coldplay - Topic</a><br>5 Ağu 2026 01:30:00 GMT+03:00<br></div></div>
<div class="outer-cell"><div class="header-cell"><p class="mdl-typography--title">Arama<br></p></div><div class="content-cell mdl-typography--body-1"><a href="https://www.google.com/search?q=x">secret &amp; &#39;query&#39;</a>\xa0araması yaptınız<br>3 Eki 2026 03:00:00 GMT+03:00<br></div></div>
<div class="outer-cell"><div class="header-cell"><p class="mdl-typography--title">Google Play Store<br></p></div><div class="content-cell mdl-typography--body-1">Kullanıldı:\xa0Notein: Handwriting Notes &amp; PDF<br>1 Kas 2026 09:00:00 GMT+03:00<br></div></div>
</div></body></html>"""

SELECTORS = [
    "div._a6-g", "div._a6-o", "div, td", "h2", "tr", "a", "title",
    "div.outer-cell", "p.mdl-typography--title",
    "div.content-cell.mdl-typography--body-1", "div", "td", "span",
]


def _snapshot(doc):
    out = {}
    for selector in SELECTORS:
        out[selector] = [
            (node.tag, dict(node.attributes), node.text(strip=True))
            for node in doc.css(selector)
        ]
    # direct-child iter() + parent chain on concrete nodes
    first_h2 = doc.css_first("h2")
    out["h2_iter"] = (
        [(n.tag, n.text(strip=True)) for n in first_h2.iter()] if first_h2 else None
    )
    out["h2_parent_tag"] = first_h2.parent.tag if first_h2 else None
    out["h2_parent_css_tr"] = [
        (n.tag, n.text(strip=True)) for n in (first_h2.parent.css("tr") if first_h2 else [])
    ]
    out["title_text"] = (
        doc.css_first("title").text(strip=True) if doc.css_first("title") else None
    )
    # inner_html of every div (exercises <br> serialization for Google lines)
    out["div_inner_html"] = [node.inner_html for node in doc.css("div")]
    return out


@pytest.mark.parametrize("source", [IG_HTML, GOOGLE_HTML])
def test_both_backends_agree(source):
    stdlib = _snapshot(parse_html(source, backend="stdlib"))
    if not has_selectolax():
        pytest.skip("selectolax not installed")
    selectolax = _snapshot(parse_html(source, backend="selectolax"))
    assert stdlib == selectolax


def test_stdlib_backend_semantics_without_selectolax():
    doc = parse_html(IG_HTML, backend="stdlib")
    records = doc.css("div._a6-g")
    assert len(records) == 4  # 3 top-level DM/owned records + 1 nested in the owned record
    # text(strip=True) strips each fragment: sender keeps internal spacing of one fragment
    assert records[0].css_first("h2").text(strip=True) == "Alex & 'Şeker'"
    assert doc.css_first("title").text(strip=True) == "Sam Şeker"
    assert [t.text(strip=True) for t in doc.css("td")] == [
        "Username", "sample.creator", "Empty", "",
    ]
    body = parse_html(GOOGLE_HTML, backend="stdlib").css_first(
        "div.content-cell.mdl-typography--body-1"
    )
    assert "<br>" in body.inner_html
    lines = body.inner_html.split("<br>")
    assert lines[0].endswith("Paradise \xa0şarkısı</a>") or "Paradise" in lines[0]


def test_instagram_helpers_agree_across_backends():
    """records/record_time/owner/child_divs identical on both backends (CodeRabbit parity check)."""
    from wrapped.instagram.html import child_divs, owner, record_time, records

    snapshots = {}
    for backend in ("stdlib", "selectolax"):
        if backend == "selectolax" and not has_selectolax():
            continue
        doc = parse_html(IG_HTML, backend=backend)
        warnings: list[str] = []
        recs = records(doc, "fixture", warnings)
        snapshots[backend] = (
            [r.text(strip=True)[:40] for r in recs],
            [record_time(r, IST) for r in recs],
            [owner(r) for r in recs],
            [[c.tag for c in child_divs(r)] for r in recs],
        )
    assert snapshots["stdlib"] == snapshots.get("selectolax", snapshots["stdlib"])
    # and the stdlib side alone is meaningful: 3 outermost records, owner found
    assert len(snapshots["stdlib"][0]) == 3
    assert snapshots["stdlib"][2] == [None, None, "sample.creator"]
    assert snapshots["stdlib"][1][0] is not None


def _force_stdlib(monkeypatch):
    monkeypatch.setitem(sys.modules, "selectolax", None)
    monkeypatch.setitem(sys.modules, "selectolax.lexbor", None)


def _ig_dm_record(sender: str, ts: str, text: str) -> str:
    return (
        '<div class="pam _a6-g uiBoxWhite">'
        f'<h2 class="_a6-h">{sender}</h2>'
        f'<div class="_a6-p"><div><div></div><div>{text}</div><div></div></div></div>'
        f'<div class="_a6-o">{ts}</div></div>'
    )


def test_instagram_html_build_with_forced_fallback(tmp_path, monkeypatch):
    _force_stdlib(monkeypatch)
    from wrapped.instagram.build import build_instagram

    root = tmp_path / "data" / "instagram" / "export"
    inbox = root / "your_instagram_activity" / "messages" / "inbox" / "sam_111"
    inbox.mkdir(parents=True)
    page = (
        "<html><head><title>Sam Sample</title></head><body>"
        + _ig_dm_record("Sam Sample", "Mar 02, 2026 9:00 am", "Synthetic&nbsp;hello &amp; goodbye")
        + _ig_dm_record("Alex Example", "Mar 01, 2026 10:50 pm", "Şeker gibi tatlı synthetic reply")
        + "</body></html>"
    )
    (inbox / "message_1.html").write_text(page, encoding="utf-8")
    cfg = {"year": 2026, "timezone": "Europe/Istanbul", "anonymize_contacts": True,
           "me": {"instagram": ["Alex Example"]}}
    warnings: list[str] = []
    data, _report, _private = build_instagram(tmp_path / "data" / "instagram", cfg, warnings)
    assert data is not None
    assert data["dms"]["totals"]["messages"] == {"total": 2, "me": 1, "others": 1}
    assert data["dms"]["top_contacts"][0]["name"] == "S."


def test_google_html_build_with_forced_fallback(tmp_path, monkeypatch):
    _force_stdlib(monkeypatch)
    from wrapped.google.build import build_google

    t = tmp_path / "google" / "export" / "Takeout"
    yt = t / "YouTube and YouTube Music" / "history"
    yt.mkdir(parents=True)
    (yt / "watch-history.html").write_text(GOOGLE_HTML, encoding="utf-8")
    act = t / "My Activity" / "Search"
    act.mkdir(parents=True)
    search_page = """<html><body><div class="outer-cell"><div class="header-cell"><p class="mdl-typography--title">Arama<br></p></div><div class="content-cell mdl-typography--body-1">Searched for synthetic sample<br>3 Eki 2026 03:00:00 GMT+03:00<br></div></div></body></html>"""
    (act / "MyActivity.html").write_text(search_page, encoding="utf-8")
    cfg = {"year": 2026, "timezone": "Europe/Istanbul"}
    warnings: list[str] = []
    youtube, google, report = build_google(tmp_path / "google", cfg, warnings)
    assert youtube is not None
    assert youtube["watches"]["total"] == 3
    assert youtube["music"]["top_artists"] == [{"name": "Coldplay", "count": 1}]
    assert google is not None and google["search"]["total"] == 1
    assert report["search_in_year"] == 1
