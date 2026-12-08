"""Steam Purchase History (pasted page text) -> `steam` section of stats.json (EN & TR, multi-currency).

Input: data/steam/*.txt, text copied directly from Steam's Account Details -> View Purchase History page.
Never stored: payment methods, card digits, or gift recipient usernames. Game titles are kept.
"""

import re
from collections import Counter
from datetime import date
from pathlib import Path

MONTHS = {
    # English
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
    "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
    # Turkish
    "Oca": 1, "Şub": 2, "Nis": 4, "Haz": 6, "Tem": 7, "Ağu": 8, "Eyl": 9, "Eki": 10, "Kas": 11, "Ara": 12,
}
_MON = "|".join(MONTHS)
_DMY_RE = re.compile(rf"^(\d{{1,2}}) ({_MON}) (\d{{4}})\s*$")
_MDY_RE = re.compile(rf"^({_MON}) (\d{{1,2}}), (\d{{4}})\s*$")

KINDS = {
    "Purchase": "purchase",
    "Gift Purchase": "gift",
    "Refund": "refund",
    "Satın Alım": "purchase",
    "Hediye Satın Alımı": "gift",
    "İade": "refund",
}
GIFT_NOTE_RE = re.compile(r"^(?:Gift sent to .+|Hediye .* gönderildi)$")
DISCOUNT_RE = re.compile(r"^-(\d+)%$")

# Match USD ($19.99 / $19.99 USD), EUR (€19.99 / 19,99€), GBP (£19.99), TRY (19,99 TL / 19.99 TRY)
_AMOUNT_RE = re.compile(
    r"(?P<usd>\$([\d.,]+)(?:\s*USD)?)"
    r"|(?P<eur_pre>€([\d.,]+))"
    r"|(?P<eur_post>([\d.,]+)\s*€)"
    r"|(?P<gbp>£([\d.,]+))"
    r"|(?P<try>([\d.,]+)\s*(?:TL|TRY))"
)


def _money(raw: str) -> float:
    s = raw.strip()
    if "," in s and "." in s:
        # 1,234.56 vs 1.234,56
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        # 19,99 (decimal comma) vs 1,200 (thousands)
        parts = s.split(",")
        if len(parts[-1]) == 2:
            s = s.replace(",", ".")
        else:
            s = s.replace(",", "")
    return float(s)


def _parse_date(line: str) -> date | None:
    m = _DMY_RE.match(line)
    if m:
        return date(int(m[3]), MONTHS[m[2]], int(m[1]))
    m = _MDY_RE.match(line)
    if m:
        return date(int(m[3]), MONTHS[m[1]], int(m[2]))
    return None


def _extract_amounts(lines: list[str]) -> tuple[list[float], list[str]]:
    vals: list[float] = []
    currencies: list[str] = []
    for line in lines:
        for m in _AMOUNT_RE.finditer(line):
            if m.group("usd"):
                vals.append(_money(m.group(2)))
                currencies.append("USD")
            elif m.group("eur_pre"):
                vals.append(_money(m.group(4)))
                currencies.append("EUR")
            elif m.group("eur_post"):
                vals.append(_money(m.group(6)))
                currencies.append("EUR")
            elif m.group("gbp"):
                vals.append(_money(m.group(8)))
                currencies.append("GBP")
            elif m.group("try"):
                vals.append(_money(m.group(10)))
                currencies.append("TRY")
    return vals, currencies


def parse(text: str) -> list[dict]:
    """Return records: {date, kind, items, discount, list, paid, currency}. Drops payment/gift notes."""
    blocks: list[tuple[date, list[str]]] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        day = _parse_date(line)
        if day:
            blocks.append((day, []))
        elif blocks:
            blocks[-1][1].append(line)
    records = []
    for day, lines in blocks:
        kind_at = next((i for i, l in enumerate(lines) if l in KINDS), None)
        if kind_at is None:
            continue
        items = [l for l in lines[:kind_at] if not GIFT_NOTE_RE.match(l)]
        if not items:
            continue
        rest = lines[kind_at + 1:]
        discount = next((int(m[1]) for l in rest if (m := DISCOUNT_RE.match(l))), None)
        amounts, currencies = _extract_amounts(rest)
        if not amounts:
            continue
        kind = KINDS[lines[kind_at]]
        if kind == "refund":
            listed = paid = amounts[0]
        elif discount is not None:
            listed, paid = amounts[0], amounts[-1]
        else:
            listed = paid = amounts[-1]
        currency = Counter(currencies).most_common(1)[0][0] if currencies else "USD"
        records.append({
            "date": day,
            "kind": kind,
            "items": items,
            "discount": discount,
            "list": listed,
            "paid": paid,
            "currency": currency,
        })
    return records


def build_steam(steam_dir: Path, year: int, warnings: list[str]) -> dict | None:
    files = sorted(steam_dir.glob("*.txt")) if steam_dir.is_dir() else []
    if not files:
        warnings.append("data/steam is empty: steam section null")
        return None
    every = sorted((r for f in files for r in parse(f.read_text(encoding="utf-8"))), key=lambda r: r["date"])
    # Match each refund to the latest prior purchase containing the same item (may cross year boundaries)
    for r in every:
        r["refunded"] = Counter()
    for ref in (r for r in every if r["kind"] == "refund"):
        match = next((b for b in reversed(every) if b["kind"] == "purchase" and b["date"] <= ref["date"]
                      and any(b["refunded"][i] < b["items"].count(i) for i in ref["items"])), None)
        ref["match"] = match
        if match:
            match["refunded"].update(i for i in ref["items"] if i in match["items"])
    records = [r for r in every if r["date"].year == year]
    buys = [r for r in records if r["kind"] != "refund"]
    if not buys:
        warnings.append(f"Steam: no purchases found in {year}: steam section null")
        return None
    # Subtract only refunds for purchases made in the same year
    refunds = [r for r in every if r["kind"] == "refund" and r.get("match") and r["match"]["date"].year == year]
    owned = [i for r in buys if r["kind"] == "purchase" for i in (Counter(r["items"]) - r["refunded"]).elements()]
    gifted = sum(len(r["items"]) for r in buys if r["kind"] == "gift")
    # Fully refunded purchases do not count toward discount/savings totals
    kept = [r for r in buys if r["refunded"].total() < len(r["items"])]
    listed = sum(r["list"] for r in kept)
    paid = sum(r["paid"] for r in kept)
    refund_total = sum(r["paid"] for r in refunds)
    months = [0.0] * 12
    for r in buys:
        months[r["date"].month - 1] += r["paid"]
    for r in refunds:
        months[r["match"]["date"].month - 1] -= r["paid"]
    deepest = max((r for r in kept if r["discount"] is not None), key=lambda r: (r["discount"], r["date"]), default=None)
    biggest = max(buys, key=lambda r: (len(r["items"]), r["paid"]))
    currency = Counter(r["currency"] for r in buys).most_common(1)[0][0]
    return {
        "currency": currency,
        "orders": len(buys),
        "items": len(owned),
        "gifted": gifted,
        "refunds": len(refunds),
        "spent": round(sum(r["paid"] for r in buys) - refund_total, 2),
        "list_value": round(listed, 2),
        "saved": round(listed - paid, 2),
        "average_discount": round(100 * (listed - paid) / listed) if listed else 0,
        "deepest_discount": {"percent": deepest["discount"], "item": deepest["items"][0], "date": deepest["date"].isoformat()} if deepest else None,
        "biggest_cart": {"date": biggest["date"].isoformat(), "items": biggest["items"], "paid": round(biggest["paid"], 2)},
        "months": [round(m, 2) for m in months],
        "first_purchase": min(r["date"] for r in buys).isoformat(),
    }
