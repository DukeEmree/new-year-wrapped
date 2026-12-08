"""Instagram HTML DMs: converts chat folders into WhatsApp `Message` objects."""

from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from zoneinfo import ZoneInfo

from wrapped.instagram import html
from wrapped.whatsapp.chat_parser import Message


@dataclass
class DmChat:
    title: str
    folder: str
    messages: list[Message] = field(default_factory=list)
    shares: list[str | None] = field(default_factory=list)  # per message: "reel" / "post" / None
    senders: set[str] = field(default_factory=set)
    group_hint: bool = False
    files: int = 0


def _content(rec) -> html.LexborNode | None:
    for c in rec.iter():
        if html.CONTENT_CLASS in (c.attributes.get("class") or "").split():
            return c
    return None


def _text(content) -> str:
    """Extract message text, excluding attachment placeholders."""
    outer = html.child_divs(content)
    parts = html.child_divs(outer[0]) if outer else []
    text = html.fix_text(parts[1].text(strip=True)) if len(parts) > 1 else ""
    if any(p.search(text) for p in html.DM_PLACEHOLDERS):
        return ""
    return text


def _share(rec) -> str | None:
    for a in rec.css("a"):
        m = html.SHARE_RE.match(a.attributes.get("href") or "")
        if m:
            return "reel" if m.group(1) == "reel" else "post"
    return None


def parse_chat(chat_dir: Path, tz: ZoneInfo, warnings: list[str]) -> DmChat:
    files = sorted(chat_dir.glob("message_*.html"), key=lambda p: int(p.stem.split("_")[1]))
    chat = DmChat(title=chat_dir.name, folder=chat_dir.name, files=len(files))
    items = []  # (Message, share); files and blocks are reverse-chronological
    for f in files:
        tree = html.load(f, warnings)
        title = tree.css_first("title")
        if title is not None and title.text(strip=True):
            chat.title = html.fix_text(title.text(strip=True))
        for rec in html.records(tree, f"{chat_dir.name}/{f.name}", warnings):
            h2 = rec.css_first("h2")
            if h2 is None:
                continue
            if h2.text(strip=True).startswith(html.GROUP_HEADERS):
                chat.group_hint = True
                continue
            ts = html.record_time(rec, tz)
            content = _content(rec)
            if ts is None or content is None:
                continue
            text = _text(content)
            if any(p.search(text) for p in html.DM_EVENTS):
                continue
            sender = html.fix_text(h2.text(strip=True))
            items.append((Message(ts=ts, sender=sender, text=text), _share(rec)))
    items.reverse()  # oldest to newest; preserves intra-minute order
    items.sort(key=lambda it: it[0].ts)
    chat.messages = [m for m, _ in items]
    chat.shares = [s for _, s in items]
    chat.senders = {m.sender for m in chat.messages}
    return chat


def share_counts(chat: DmChat, me: set[str], year: int) -> dict[str, Counter]:
    out = {"reel": Counter(), "post": Counter()}
    for msg, kind in zip(chat.messages, chat.shares):
        if kind and msg.ts.year == year:
            out[kind]["me" if msg.sender in me else "others"] += 1
    return out
