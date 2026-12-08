"""WhatsApp chat export (.txt) parser supporting Android & iOS in English and Turkish."""

import re
from dataclasses import dataclass, field
from datetime import datetime

from wrapped.whatsapp.media import classify_attachment

_INVISIBLE = dict.fromkeys(
    map(ord, "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\ufeff"),
    None,
)

# Android: "1.03.2026 09:05 - Sender: msg" or "3/1/26, 9:05 AM - Sender: msg"
_ANDROID_RE = re.compile(
    r"^(\d{1,2})([./])(\d{1,2})\2(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AaPp][Mm]))?\s+-\s+(.*)$"
)
# iOS: "[01.03.2026, 09:05:12] Sender: msg" or "[3/1/26, 9:05:12 AM] Sender: msg"
_IOS_RE = re.compile(
    r"^\[(\d{1,2})([./])(\d{1,2})\2(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AaPp][Mm]))?\]\s+(.*)$"
)

SENDER_RE = re.compile(r"^([^:\"]{1,80}?): (.*)$", re.S)
ATTACHMENT_RE = re.compile(r"^(?:(.+?)\s*\((?:file attached|dosya ekli)\)|<attached:\s*(.+?)>)\s*(.*)$", re.S)

EDITED_MARKS = ("<This message was edited>", "<Bu mesaj düzenlendi>")
GROUP_HINTS = (
    # English
    "created group",
    "created this group",
    " added ",
    "joined using",
    " left",
    " removed ",
    "changed the subject",
    "changed this group",
    "changed the group",
    # Turkish
    "grubu oluşturdu",
    "grubunu oluşturdu",
    " ekledi",
    "katıldı",
    "ayrıldı",
    "çıkardı",
)
DELETED_TEXTS = {
    "This message was deleted",
    "You deleted this message",
    "Bu mesaj silindi",
    "Bu mesajı sildiniz",
}
MEDIA_OMITTED = {
    "<Media omitted>",
    "<Medya dahil edilmedi>",
    "image omitted",
    "video omitted",
    "sticker omitted",
    "audio omitted",
    "GIF omitted",
    "document omitted",
    "null",
}


def clean(text: str) -> str:
    """Strip invisible directional characters and normalize narrow/non-breaking spaces."""
    return text.translate(_INVISIBLE).replace("\u202f", " ").replace("\xa0", " ")


def clean_name(name: str) -> str:
    return clean(name).strip().lstrip("~").strip()


@dataclass
class Message:
    ts: datetime
    sender: str
    text: str = field(default="", repr=False)  # user text only; hidden in repr
    media_type: str | None = None
    media_file: str | None = None
    deleted: bool = False
    edited: bool = False


@dataclass
class ParsedChat:
    messages: list[Message] = field(default_factory=list)
    system_lines: int = 0
    unparsed_lines: int = 0
    senders: set[str] = field(default_factory=set)
    group_hint: bool = False  # whether a group system line was seen


def _match_line(line: str) -> re.Match | None:
    return _ANDROID_RE.match(line) or _IOS_RE.match(line)


def _infer_mdy(lines: list[str]) -> bool:
    """Infer whether numeric dates use MM/DD/YY(YY) (True) or DD/MM/YY(YY) (False)."""
    saw_slash_ampm = False
    saw_dot = False
    for line in lines:
        m = _match_line(line)
        if not m:
            continue
        p1, sep, p2, _yr, _h, _mi, _s, ampm = m.group(1, 2, 3, 4, 5, 6, 7, 8)
        a, b = int(p1), int(p2)
        if a > 12:
            return False
        if b > 12:
            return True
        if sep == ".":
            saw_dot = True
        elif sep == "/" and ampm:
            saw_slash_ampm = True
    if saw_dot:
        return False
    return saw_slash_ampm


def _parse_ts(m: re.Match, mdy: bool) -> datetime:
    p1, _sep, p2, year, hour, minute, sec, ampm = m.group(1, 2, 3, 4, 5, 6, 7, 8)
    month, day = (int(p1), int(p2)) if mdy else (int(p2), int(p1))
    y = int(year)
    if y < 100:
        y += 2000
    h = int(hour)
    if ampm:
        ap = ampm.lower()
        h = h % 12 + (12 if ap == "pm" else 0)
    return datetime(y, month, day, h, int(minute), int(sec or 0))


def _finish(ts: datetime, sender: str, body: str) -> Message:
    msg = Message(ts=ts, sender=sender)
    body = body.strip()
    for mark in EDITED_MARKS:
        if body.endswith(mark):
            msg.edited = True
            body = body[: -len(mark)].rstrip()
            break
    if body in DELETED_TEXTS:
        msg.deleted = True
        return msg
    if body in MEDIA_OMITTED or body.lower().endswith(" omitted"):
        msg.media_type = "unknown"
        return msg
    att = ATTACHMENT_RE.match(body)
    if att:
        filename = (att.group(1) or att.group(2) or "").strip()
        msg.media_file = filename
        msg.media_type = classify_attachment(filename)
        body = (att.group(3) or "").strip()  # optional caption text
    msg.text = body
    return msg


def parse_chat(raw: str) -> ParsedChat:
    """Parse raw WhatsApp export text into chronologically sorted messages."""
    chat = ParsedChat()
    lines = clean(raw).splitlines()
    mdy = _infer_mdy(lines)
    current: tuple[datetime, str, list[str]] | None = None
    in_system = False

    def flush():
        if current is not None:
            ts, sender, parts = current
            chat.messages.append(_finish(ts, sender, "\n".join(parts)))

    for line in lines:
        m = _match_line(line)
        if not m:
            if current is not None:
                current[2].append(line)
            elif not in_system and line.strip():
                chat.unparsed_lines += 1
            continue
        try:
            ts = _parse_ts(m, mdy)
        except ValueError:
            chat.unparsed_lines += 1
            continue
        flush()
        current = None
        rest = m.group(9)
        sm = SENDER_RE.match(rest)
        if sm:
            sender = clean_name(sm.group(1))
            chat.senders.add(sender)
            current = (ts, sender, [sm.group(2)])
            in_system = False
        else:
            chat.system_lines += 1
            chat.group_hint |= any(h in rest for h in GROUP_HINTS)
            in_system = True
    flush()
    chat.messages.sort(key=lambda msg: msg.ts)  # exports are not always chronological
    return chat
