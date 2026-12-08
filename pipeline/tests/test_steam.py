"""Steam purchase history: English & Turkish text, multi-currency, refunds, and privacy."""

import json

from wrapped.steam.build import build_steam

SAMPLE_TR = """1 Ara 2026\t
Game A
Game B
Satın Alım
MasterCard **50
-50%
$40.00 USD $20.00 USD
$3.30 USD\t\t$20.00 USD\t\t
28 Eki 2026\t
Game C
Hediye secretrecipient kullanıcısına gönderildi
Hediye Satın Alımı
Visa **41
$5.00 USD\t$0.80 USD\t\t$5.00 USD\t\t
3 Ağu 2026\t
Game D
İade
İade
Visa **41
$2.00 USD\t\t
2 Ağu 2026\t
Game D
Satın Alım
Visa **41
$2.00 USD\t$0.30 USD\t\t$2.00 USD\t\t
5 May 2025\t
Old Game
Satın Alım
Visa **41
$9.00 USD\t$1.00 USD\t\t$9.00 USD
"""

SAMPLE_EN_EUR = """Dec 1, 2026\t
Hades II
Celeste
Purchase
MasterCard **99
-50%
40,00€ 20,00€
20,00€\t\t
Oct 15, 2026\t
Balatro
Gift sent to secretfriend
Gift Purchase
Visa **12
14,99€\t\t
"""


def test_steam_turkish_usd(tmp_path):
    (tmp_path / "a.txt").write_text(SAMPLE_TR, encoding="utf-8")
    warnings: list[str] = []
    s = build_steam(tmp_path, 2026, warnings)
    assert s is not None and warnings == []
    assert s["currency"] == "USD"
    assert (s["orders"], s["items"], s["gifted"], s["refunds"]) == (3, 2, 1, 1)
    assert s["spent"] == 25.0
    assert s["list_value"] == 45.0 and s["saved"] == 20.0
    assert s["deepest_discount"] == {"percent": 50, "item": "Game A", "date": "2026-12-01"}
    assert s["biggest_cart"]["items"] == ["Game A", "Game B"]
    assert s["months"][11] == 20.0 and s["months"][7] == 0.0
    dumped = json.dumps(s, ensure_ascii=False)
    for secret in ("**50", "**41", "MasterCard", "Visa", "secretrecipient", "Old Game"):
        assert secret not in dumped


def test_steam_english_eur(tmp_path):
    (tmp_path / "en.txt").write_text(SAMPLE_EN_EUR, encoding="utf-8")
    warnings: list[str] = []
    s = build_steam(tmp_path, 2026, warnings)
    assert s is not None and warnings == []
    assert s["currency"] == "EUR"
    assert (s["orders"], s["items"], s["gifted"], s["refunds"]) == (2, 2, 1, 0)
    assert s["spent"] == 34.99 and s["saved"] == 20.0
    assert "secretfriend" not in json.dumps(s)


def test_steam_missing(tmp_path):
    warnings: list[str] = []
    assert build_steam(tmp_path / "missing", 2026, warnings) is None
    assert warnings


def test_refund_across_year_and_empty_item(tmp_path):
    """A January refund for a prior-year purchase must not subtract from this year's spend."""
    text = """3 Jan 2026\t
Old Game
Refund
Visa **41
$9.00 USD\t\t
2 Jan 2026\t
Purchase
Visa **41
$1.00 USD\t\t
1 Jan 2026\t
New Game
Purchase
Visa **41
-25%
$4.00 USD $3.00 USD
$3.00 USD\t\t
30 Dec 2025\t
Old Game
Purchase
Visa **41
$9.00 USD\t\t
"""
    (tmp_path / "a.txt").write_text(text, encoding="utf-8")
    s = build_steam(tmp_path, 2026, [])
    assert (s["orders"], s["items"], s["refunds"]) == (1, 1, 0)
    assert s["spent"] == 3.0 and s["saved"] == 1.0


def test_next_year_refund_subtracts_from_purchase_month(tmp_path):
    """A Jan 2027 refund for a Dec 2026 purchase must subtract from Dec 2026, not Jan 2026."""
    text = """5 Jan 2027\t
Winter Game
Refund
Visa **41
$10.00 USD\t\t
20 Dec 2026\t
Winter Game
Purchase
Visa **41
$10.00 USD\t\t
10 Jan 2026\t
Other Game
Purchase
Visa **41
$5.00 USD\t\t
"""
    (tmp_path / "b.txt").write_text(text, encoding="utf-8")
    s = build_steam(tmp_path, 2026, [])
    assert s["months"][0] == 5.0 and s["months"][11] == 0.0
    assert s["spent"] == 5.0
