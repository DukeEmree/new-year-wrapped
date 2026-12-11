"""The emoji fast path in wrapped.whatsapp.text must not change results."""

import emoji

from wrapped.whatsapp import text


def _slow_words(s: str, language: str = "auto") -> list[str]:
    s = text._MENTION_RE.sub(" ", text._URL_RE.sub(" ", s))
    s = emoji.replace_emoji(s, " ")
    stop = text.stopwords_for(language)
    return [w for w in text._WORD_RE.findall(text.normalize_lower(s, language)) if len(w) >= 3 and w not in stop]


SAMPLES = [
    "plain ascii message about coffee tomorrow",
    "Türkçe şarkı çok güzel, İstanbul'da buluşalım",
    "numbers 1 2 3 # * and keycap 1️⃣ #️⃣",
    "copyright © and ® marks ‼",
    "family 👨‍👩‍👧 flags 🇹🇷 skin 👍🏽 heart ❤️ text",
    "emoji😂glued😂words and https://example.com/x @someone",
    "",
]


def test_every_known_emoji_has_a_trigger_char():
    for key in emoji.EMOJI_DATA:
        assert text._may_have_emoji(key), repr(key)


def test_fast_path_matches_emoji_package():
    for s in SAMPLES:
        for lang in ("auto", "en", "tr"):
            assert text.words(s, lang) == _slow_words(s, lang), s
        assert text.emojis(s) == [e["emoji"] for e in emoji.emoji_list(s)], s


def test_ascii_and_turkish_text_skip_the_tokenizer():
    assert not text._may_have_emoji("plain ascii 123 #*")
    assert not text._may_have_emoji("çğıöşü ÇĞİÖŞÜ")
