"""Chat statistics: counts, distributions, streaks, initiations, and reply times."""

from collections import Counter
from dataclasses import dataclass, field
from datetime import date, timedelta
from statistics import mean, median

from wrapped.whatsapp.chat_parser import Message
from wrapped.whatsapp.media import MEDIA_TYPES
from wrapped.whatsapp.text import emojis, top, words

SILENCE = timedelta(hours=6)
NIGHT_HOURS = range(0, 5)  # 00:00-04:59


@dataclass
class Raw:
    """Mergeable raw counters (chats are merged into totals)."""

    count: Counter = field(default_factory=Counter)  # me / others
    hours: list[int] = field(default_factory=lambda: [0] * 24)
    weekdays: list[int] = field(default_factory=lambda: [0] * 7)
    months: list[int] = field(default_factory=lambda: [0] * 12)
    days: set[date] = field(default_factory=set)
    initiations: Counter = field(default_factory=Counter)
    replies: dict[str, list[float]] = field(default_factory=lambda: {"me": [], "others": []})
    emojis: Counter = field(default_factory=Counter)
    words: Counter = field(default_factory=Counter)
    media: dict[str, Counter] = field(default_factory=lambda: {t: Counter() for t in MEDIA_TYPES})
    deleted: int = 0
    edited: int = 0

    def merge(self, other: "Raw") -> None:
        self.count += other.count
        for a, b in ((self.hours, other.hours), (self.weekdays, other.weekdays), (self.months, other.months)):
            for i, v in enumerate(b):
                a[i] += v
        self.days |= other.days
        self.initiations += other.initiations
        for k in self.replies:
            self.replies[k] += other.replies[k]
        self.emojis += other.emojis
        self.words += other.words
        for t in MEDIA_TYPES:
            self.media[t] += other.media[t]
        self.deleted += other.deleted
        self.edited += other.edited


def collect(messages: list[Message], me: set[str], gif_files: set[str], language: str = "auto") -> Raw:
    """`messages` must be chronologically sorted and filtered to the target year."""
    raw = Raw()
    prev: Message | None = None
    prev_side = None
    burst_start = None  # first message in the other side's unanswered burst
    for msg in messages:
        side = "me" if msg.sender in me else "others"
        raw.count[side] += 1
        raw.hours[msg.ts.hour] += 1
        raw.weekdays[msg.ts.weekday()] += 1
        raw.months[msg.ts.month - 1] += 1
        raw.days.add(msg.ts.date())

        if prev is None or msg.ts - prev.ts > SILENCE:
            raw.initiations[side] += 1
            burst_start = msg.ts
        elif side != prev_side:
            # Reply time is measured from the FIRST message in the other side's burst.
            # Export timestamps have 1-minute resolution; measuring from the last message skews toward 0s.
            if me:
                raw.replies[side].append((msg.ts - burst_start).total_seconds())
            burst_start = msg.ts
        prev, prev_side = msg, side

        raw.deleted += msg.deleted
        raw.edited += msg.edited
        if msg.media_type:
            mtype = "gif" if msg.media_file in gif_files else msg.media_type
            raw.media[mtype][side] += 1
        if msg.text:
            raw.emojis.update(emojis(msg.text))
            raw.words.update(words(msg.text, language=language))
    return raw


def longest_streak(days: set[date]) -> dict:
    best = (0, None, None)
    run_start = prev = None
    for d in sorted(days):
        if prev is None or d - prev != timedelta(days=1):
            run_start = d
        length = (d - run_start).days + 1
        if length > best[0]:
            best = (length, run_start, d)
        prev = d
    return {
        "days": best[0],
        "start": best[1].isoformat() if best[1] else None,
        "end": best[2].isoformat() if best[2] else None,
    }


def _times(values: list[float]) -> dict:
    if not values:
        return {"count": 0, "mean": None, "median": None}
    return {"count": len(values), "mean": round(mean(values)), "median": round(median(values))}


def finalize(raw: Raw, me_known: bool) -> dict:
    def split(c: Counter) -> dict:
        total = c["me"] + c["others"]
        if not me_known:
            return {"total": total, "me": None, "others": None}
        return {"total": total, "me": c["me"], "others": c["others"]}

    init = split(raw.initiations)
    if me_known:
        init["me_percent"] = round(100 * init["me"] / init["total"], 1) if init["total"] else None
    return {
        "messages": split(raw.count),
        "hours": raw.hours,
        "weekdays": raw.weekdays,
        "months": raw.months,
        "night_messages": sum(raw.hours[h] for h in NIGHT_HOURS),
        "active_days": len(raw.days),
        "longest_streak": longest_streak(raw.days),
        "initiations": init,
        "response_seconds": (
            {"me": _times(raw.replies["me"]), "others": _times(raw.replies["others"])} if me_known else None
        ),
        "top_emojis": top(raw.emojis, 10, "emoji"),
        "top_words": top(raw.words, 20, "word"),
        "media": {t: split(raw.media[t]) for t in MEDIA_TYPES},
        "deleted": raw.deleted,
        "edited": raw.edited,
    }
