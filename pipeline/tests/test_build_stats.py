import io
import json
import zipfile
from datetime import datetime

import pytest
from PIL import Image

import build_stats
from wrapped.demo import build_demo
from wrapped.doctor import check_workspace
from wrapped.whatsapp.chat_parser import parse_chat

LRM = "\u200e"

DIRECT_TR = (
    "1.03.2026 09:00 - Mesajlar ve aramalar uçtan uca şifrelidir. Daha fazla bilgi edinin.\n"
    "1.03.2026 09:05 - Deniz: Pazartesi sabahı mavi bisikletle kütüphaneye gidiyorum 😀\n"
    "ikinci satırda portakal reçeli tarifi yazıyor\n"
    "01.03.2026 09:10 - Kerem: Harika fikir portakal reçeli 😀😀\n"
    "1.3.2026 08:30 - Deniz: Erken kalktım kahvaltı hazırlıyorum zeytinli poğaça\n"
    f"2.03.2026 10:00 - Kerem: {LRM}STK-20260302-WA0001.webp (dosya ekli)\n"
    "2.03.2026 10:01 - Kerem: <Medya dahil edilmedi>\n"
    "2.03.2026 10:02 - Deniz: Bu mesaj silindi\n"
    "2.03.2026 10:03 - Kerem: Bu mesajı sildiniz\n"
    "2.03.2026 22:00 - Deniz: Yarın sinemaya gidelim mi patlamış mısır <Bu mesaj düzenlendi>\n"
    f"3.03.2026 01:30 - Kerem: {LRM}PTT-20260303-WA0002.opus (dosya ekli)\n"
    "15.12.2025 12:00 - Deniz: Geçen yılın mesajı sayılmamalı uzun cümle\n"
)

GROUP_TR = (
    f"5.04.2026 12:00 - {LRM}Kerem grubu oluşturdu\n"
    f"5.04.2026 12:01 - {LRM}Kerem, Ayşe kişisini ekledi\n"
    "5.04.2026 12:02 - 88 | Ayşe: Toplantı perşembe öğleden sonra laboratuvarda yapılacak\n"
    "5.04.2026 12:03 - ~\u202fBora: Katılıyorum projeksiyon cihazını getiririm\n"
    "5.04.2026 12:04 - Kerem: Süper herkes hazırlıklı gelsin lütfen\n"
)

ANDROID_EN = (
    "3/15/26, 9:05 AM - Alex Morgan: Morning coffee run downtown 😀\n"
    "3/15/26, 9:10 PM - Sam Lee: Sounds amazing coffee <This message was edited>\n"
    "3/16/26, 12:30 AM - Sam Lee: STK-20260316-WA0001.webp (file attached)\n"
    "3/16/26, 12:31 AM - Alex Morgan: <Media omitted>\n"
    "3/16/26, 12:32 AM - Alex Morgan: This message was deleted\n"
)

IOS_EN = (
    "[15/03/2026, 09:05:10] Alex Morgan: created group \"Weekend Crew\"\n"
    "[15/03/2026, 09:05:12] Sam Lee: <attached: 00000001-PHOTO-2026-03-15.jpg>\n"
    "[15/03/2026, 09:06:00] Alex Morgan: image omitted\n"
    "[15/03/2026, 09:07:00] Sam Lee: You deleted this message\n"
)

SENTENCES = [
    "Pazartesi sabahı mavi bisikletle kütüphaneye gidiyorum",
    "ikinci satırda portakal reçeli tarifi yazıyor",
    "Harika fikir portakal reçeli",
    "Erken kalktım kahvaltı hazırlıyorum zeytinli poğaça",
    "Yarın sinemaya gidelim mi patlamış mısır",
    "Toplantı perşembe öğleden sonra laboratuvarda yapılacak",
    "Katılıyorum projeksiyon cihazını getiririm",
    "Süper herkes hazırlıklı gelsin lütfen",
    "Geçen yılın mesajı sayılmamalı",
]


def _sticker_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGBA", (64, 64), (200, 30, 30, 255)).save(buf, "WEBP")
    return buf.getvalue()


def test_multiline_and_zero_less_dates():
    chat = parse_chat(DIRECT_TR)
    first = chat.messages[1]
    assert chat.messages[0].ts.year == 2025
    assert first.ts == datetime(2026, 3, 1, 8, 30)
    deniz = chat.messages[2]
    assert "\n" in deniz.text and "portakal" in deniz.text
    assert chat.system_lines == 1
    assert chat.unparsed_lines == 0
    assert chat.senders == {"Deniz", "Kerem"}


def test_android_en_and_ios_en_formats():
    android = parse_chat(ANDROID_EN)
    assert len(android.messages) == 5
    assert android.messages[0].ts == datetime(2026, 3, 15, 9, 5)
    assert android.messages[1].ts == datetime(2026, 3, 15, 21, 10)
    assert android.messages[1].edited is True
    assert android.messages[2].ts == datetime(2026, 3, 16, 0, 30)
    assert android.messages[2].media_type == "sticker"
    assert android.messages[3].media_type == "unknown"
    assert android.messages[4].deleted is True

    ios = parse_chat(IOS_EN)
    assert len(ios.messages) == 4
    assert ios.messages[1].media_file == "00000001-PHOTO-2026-03-15.jpg"
    assert ios.messages[1].media_type == "photo"
    assert ios.messages[2].media_type == "unknown"
    assert ios.messages[3].deleted is True


def test_markers_media_deleted_edited():
    msgs = parse_chat(DIRECT_TR).messages
    sticker = next(m for m in msgs if m.media_type == "sticker")
    assert sticker.media_file == "STK-20260302-WA0001.webp"
    assert sum(m.media_type == "unknown" for m in msgs) == 1
    assert sum(m.deleted for m in msgs) == 2
    edited = next(m for m in msgs if m.edited)
    assert "düzenlendi" not in edited.text
    assert next(m for m in msgs if m.media_type == "voice").text == ""


def test_group_names_and_system_lines():
    chat = parse_chat(GROUP_TR)
    assert chat.system_lines == 2 and chat.group_hint
    assert chat.senders == {"88 | Ayşe", "Bora", "Kerem"}


def test_unparsed_lines_counted():
    chat = parse_chat("junk line\n32.13.2026 10:00 - Kerem: invalid date\n1.1.2026 10:00 - Kerem: ok\n")
    assert chat.unparsed_lines == 2
    assert len(chat.messages) == 1


@pytest.fixture
def dataset(tmp_path):
    chats = tmp_path / "data" / "whatsapp" / "chats"
    chats.mkdir(parents=True)
    with zipfile.ZipFile(chats / "Deniz ile WhatsApp Sohbeti.zip", "w") as zf:
        zf.writestr(f"{LRM}Deniz ile WhatsApp Sohbeti.txt", DIRECT_TR)
        zf.writestr(f"{LRM}STK-20260302-WA0001.webp", _sticker_bytes())
    with zipfile.ZipFile(chats / "WhatsApp Chat with Project Team.zip", "w") as zf:
        zf.writestr("WhatsApp Chat with Project Team.txt", GROUP_TR)
    return tmp_path


def _run(dataset, me):
    cfg = {"year": 2026, "timezone": "UTC", "language": "auto", "anonymize_contacts": True, "me": {"whatsapp": me}}
    warnings: list[str] = []
    stats, report = build_stats.build(cfg, dataset / "data", dataset / "web", warnings)
    return stats, report, warnings


def test_build_counts_and_anonymizes(dataset):
    stats, report, _ = _run(dataset, ["Kerem"])
    wa = stats["whatsapp"]
    assert stats["schema_version"] == 1 and stats["year"] == 2026
    assert report["messages_in_year"] == 12
    assert wa["top_contacts"] == [{"name": "D.", "total": 9, "me": 5, "others": 4}]
    assert wa["top_groups"][0]["name"] == "Group 1"
    t = wa["totals"]
    assert t["messages"] == {"total": 12, "me": 6, "others": 6}
    assert t["media"]["sticker"]["me"] == 1 and t["media"]["voice"]["me"] == 1
    assert t["media"]["unknown"]["me"] == 1
    assert t["night_messages"] == 1
    assert t["longest_streak"]["days"] == 3
    assert t["top_emojis"][0] == {"emoji": "😀", "count": 3}
    assert t["top_stickers"] == [{"path": "media/stickers/top-1.webp", "count": 1}]
    assert (dataset / "web" / "media" / "stickers" / "top-1.webp").exists()


def test_whatsapp_nullable_when_empty(tmp_path):
    cfg = {"year": 2026, "timezone": "UTC", "anonymize_contacts": True, "me": {}}
    warnings: list[str] = []
    stats, _ = build_stats.build(cfg, tmp_path / "data", tmp_path / "web", warnings)
    assert stats["whatsapp"] is None
    assert stats["overall"]["totals"] == {"messages": 0, "interactions": 0}
    assert any("whatsapp section null" in w for w in warnings)


def test_response_time_measured_from_first_unanswered_message():
    from wrapped.whatsapp.stats import collect

    raw = parse_chat(
        "1.05.2026 10:00 - Deniz: question one\n"
        "1.05.2026 10:20 - Deniz: question two\n"
        "1.05.2026 10:21 - Kerem: answer\n"
        "1.05.2026 10:25 - Deniz: thanks\n"
        "1.05.2026 20:00 - Kerem: new topic\n"
    )
    r = collect(raw.messages, {"Kerem"}, set())
    assert r.replies["me"] == [21 * 60]
    assert r.replies["others"] == [4 * 60]
    assert r.initiations == {"others": 1, "me": 1}


def test_missing_me_hides_candidates_by_default(dataset):
    stats, _, warnings = _run(dataset, [])
    assert any("me.whatsapp" in w for w in warnings) and not any("Kerem" in w for w in warnings)
    assert stats["whatsapp"]["totals"]["messages"]["me"] is None


def test_stats_json_contains_no_message_text(dataset):
    stats, _, _ = _run(dataset, ["Kerem"])
    dumped = json.dumps(stats, ensure_ascii=False)
    for sentence in SENTENCES:
        assert sentence not in dumped
    assert "Deniz" not in dumped and "Project Team" not in dumped


def test_doctor_and_demo(tmp_path):
    status = check_workspace(tmp_path / "data", tmp_path / "config.yaml", tmp_path / "web")
    assert status["platforms"]["whatsapp"]["status"] == "missing"
    assert status["config"]["exists"] is False

    demo = build_demo(tmp_path / "web" / "media", year=2026)
    assert demo["schema_version"] == 1
    assert demo["whatsapp"]["totals"]["messages"]["total"] > 0
    assert demo["steam"]["currency"] == "USD"
    assert (tmp_path / "web" / "media" / "stickers" / "top-1.webp").exists()
