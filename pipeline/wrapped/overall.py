"""Cross-platform aggregation: contact-name scrubbing, people matching, and `overall` section.

Real names exist only in the builders' third return value (`private`) and are never written to stats.json.
"""

from collections import Counter

from wrapped.whatsapp.build import initial
from wrapped.whatsapp.text import name_words, top


def scrub_top_words(cfg: dict, privates: list[dict]) -> int:
    """When anonymize_contacts is enabled, remove contact names from all top_words lists."""
    if not cfg.get("anonymize_contacts", True):
        return 0
    language = cfg.get("language", "auto")
    names = set().union(*(p["names"] for p in privates))
    for person in cfg.get("people") or []:
        names.add(person.get("whatsapp") or "")
        names |= set(person.get("instagram") or []) | set(person.get("instagram_threads") or [])
    for v in (cfg.get("me") or {}).values():
        names |= {v} if isinstance(v, str) else set(v or [])
    exclude = name_words(names, language=language)
    removed = 0
    for target, counter in (wl for p in privates for wl in p["word_lists"]):
        before = {w["word"] for w in target["top_words"]}
        target["top_words"] = top(counter, 20, "word", exclude)
        removed += len(before - {w["word"] for w in target["top_words"]})
    return removed


def _top_people(cfg: dict, wa: dict, ig: dict, warnings: list[str]) -> tuple[list[dict], list[dict]]:
    wa_direct: Counter = wa.get("direct", Counter())
    ig_direct: list[dict] = ig.get("direct", [])
    owners = ig.get("owners", {})
    rows, matched = [], []
    used_wa, used_ig = set(), set()
    for i, person in enumerate(cfg.get("people") or []):
        wa_name = (person.get("whatsapp") or "").strip()
        ig_names = {n.strip() for n in person.get("instagram") or [] if n and n.strip()}
        threads = {t.strip() for t in person.get("instagram_threads") or [] if t and t.strip()}

        if wa_name and wa_name not in wa_direct:
            warnings.append(f"people[{i}].whatsapp: name not matched")
        missing = ig_names - ig.get("names", set())
        if missing and not threads:  # deactivated accounts have no display name in export
            warnings.append(f"people[{i}].instagram: {len(missing)} name(s) not matched")
        missing_threads = threads - ig.get("folders", set())
        if missing_threads:
            warnings.append(f"people[{i}].instagram_threads: {len(missing_threads)} folder(s) not matched")

        chats = [j for j, c in enumerate(ig_direct) if j not in used_ig and (
            c["folder"] in threads or c["title"] in ig_names or c["others"] & ig_names)]
        used_ig.update(chats)
        wa_n = wa_direct.get(wa_name, 0)
        if wa_n:
            used_wa.add(wa_name)
        ig_n = sum(ig_direct[j]["n"] for j in chats)
        interactions = {k: sum(owners.get(k, Counter())[u] for u in ig_names) for k in ("story_likes", "liked_posts")}
        name = wa_name or next(iter(sorted(ig_names)), "Person")
        found = [p for p, ok in (("whatsapp", wa_n), ("instagram", ig_n or sum(interactions.values()))) if ok]
        matched.append({"name": initial(name), "found": found})  # report only; always initial
        if wa_n + ig_n:
            rows.append({"name": name, "total": wa_n + ig_n,
                         "platforms": {"whatsapp": wa_n, "instagram": ig_n}, "interactions": interactions})

    for name, n in wa_direct.items():
        if name not in used_wa:
            rows.append({"name": name, "total": n, "platforms": {"whatsapp": n, "instagram": 0}, "interactions": None})
    for j, c in enumerate(ig_direct):
        if j not in used_ig:
            name = next(iter(c["others"])) if len(c["others"]) == 1 else c["title"]
            rows.append({"name": name, "total": c["n"], "platforms": {"whatsapp": 0, "instagram": c["n"]},
                         "interactions": None})
    rows.sort(key=lambda r: r["total"], reverse=True)
    return rows[:10], matched


def build_overall(stats: dict, cfg: dict, wa: dict, ig: dict, warnings: list[str]) -> tuple[dict, list[dict]]:
    """Return (overall_section, matched_people_report: [{name, found}])."""
    w, i, r = stats.get("whatsapp"), stats.get("instagram"), stats.get("reddit")
    yt = stats.get("youtube")
    messages = {}
    if w:
        messages["whatsapp"] = w["totals"]["messages"]["total"]
    if i:
        messages["instagram"] = i["dms"]["totals"]["messages"]["total"]
    if r:
        messages["reddit"] = r["comments"]["total"] + r["posts"]["total"] + r["chat"]["messages"]["total"]
    interactions = 0
    if i:
        a = i["activity"]
        interactions = a["liked_posts"] + a["liked_comments"] + a["comments"] + a["story_likes"]
    hours = [0] * 24
    for h in (w and w["totals"]["hours"], i and i["dms"]["totals"]["hours"], r and r["hours"],
              yt and yt["hours"]):
        for k, v in enumerate(h or []):
            hours[k] += v

    people, matched = _top_people(cfg, wa if w else {}, ig if i else {}, warnings)
    if cfg.get("anonymize_contacts", True):
        for row in people:
            row["name"] = initial(row["name"])
    overall = {
        "totals": {"messages": sum(messages.values()), "interactions": interactions},
        "platforms": [{"name": k, "messages": v} for k, v in sorted(messages.items(), key=lambda kv: -kv[1])],
        "hours": hours,
        "top_people": people,
    }
    return overall, matched
