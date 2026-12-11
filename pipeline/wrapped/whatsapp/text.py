"""Word and emoji counting with English and Turkish stopword filtering."""

import re
from collections import Counter
from itertools import islice

import emoji

EN_STOPWORDS = set(
    """
about above after again against all also am an and any are aren't around as at back
be because been before being below between both but by can can't cannot could couldn't
did didn't do does doesn't doing don't down during each even few for from further get
gets getting got had hadn't has hasn't have haven't having he he'd he'll he's her here
here's hers herself him himself his how how's i'd i'll i'm i've if in into is isn't
it it's its itself just know let's like lol make maybe me more most mustn't my myself
need nice no nor not now off okay ok one only or other ought our ours ourselves out
over own really right said same say see she she'd she'll she's should shouldn't so
some still such sure than that that's the their theirs them themselves then there
there's these they they'd they'll they're they've think this those through time to too
under until up very want was wasn't way we we'd we'll we're we've well were weren't
what what's when when's where where's which while who who's whom why why's will with
won't would wouldn't yeah yes yet you you'd you'll you're you've your yours yourself
yourselves gonna gotta wanna kinda sorta lmao haha hahaha omg idk tbh btw
""".split()
)

TR_STOPWORDS = set(
    """
acaba ama ancak artık aslında aynı az bana bazı belki ben beni benim beri bile bir
biraz birçok biri birkaç birşey biz bize bizi bizim bu buna bunda bundan bunlar bunu
bunun burada böyle çok çünkü da daha dahi de defa değil diğer diye dolayı en fakat
falan filan gibi göre hala hangi hani hem hep hepsi her herhangi herkes hiç hiçbir
için ile ilgili ise işte kadar kendi kendine keşke ki kim kimse mı mi mu mü na nasıl
ne neden nerde nerede nereye niye niçin o olan olarak oldu olduğu olsun olur on ona
ondan onlar onlara onları onların onu onun orada öyle sana sanki sen senden seni senin
siz size sizi sizin şey şimdi şöyle şu şuna şunda şunu tabi tamam tüm ve veya ya yani
yok zaten var bi bu da mı mi mu mü misin mısın musun müsün miyim mıyım değilim dedim
dedi diyor diyorum oluyor olmuş olacak etmek ediyor yaptım yapıyorum yap bende sende
onda bizde sizde benden senden bunu şunu öyleydi böyleydi tamamdır evet hayır yaa
yaaa hee hmm aynen abi kanka
""".split()
)

STOPWORDS = EN_STOPWORDS | TR_STOPWORDS

_URL_RE = re.compile(r"(https?://\S+|www\.\S+|\S+\.(?:com|net|org|io|tr|co|dev|app)\S*)", re.I)
_MENTION_RE = re.compile(r"@\S+")
_WORD_RE = re.compile(r"[^\W\d_]+")


def stopwords_for(language: str = "auto") -> set[str]:
    lang = (language or "auto").lower()
    if lang == "en":
        return EN_STOPWORDS
    if lang == "tr":
        return TR_STOPWORDS
    return STOPWORDS


def turkish_lower(text: str) -> str:
    return text.replace("I", "ı").replace("İ", "i").lower()


def normalize_lower(text: str, language: str = "auto") -> str:
    if (language or "auto").lower() == "tr":
        return turkish_lower(text)
    return text.replace("İ", "i").lower()


# Every emoji sequence the `emoji` package knows contains at least one
# non-ASCII character from this set. Text without any of them cannot hold an
# emoji, so the (slow, per-character) emoji tokenizer is skipped for it.
# (A frozenset is ~100x faster here than a regex character class.)
_EMOJI_CHARS = frozenset(c for k in emoji.EMOJI_DATA for c in k if not c.isascii())


def _may_have_emoji(text: str) -> bool:
    return not _EMOJI_CHARS.isdisjoint(text)


def words(text: str, language: str = "auto") -> list[str]:
    text = _MENTION_RE.sub(" ", _URL_RE.sub(" ", text))
    if _may_have_emoji(text):
        text = emoji.replace_emoji(text, " ")
    stop = stopwords_for(language)
    out = []
    for w in _WORD_RE.findall(normalize_lower(text, language)):
        if len(w) >= 3 and w not in stop:
            out.append(w)
    return out


def emojis(text: str) -> list[str]:
    if not _may_have_emoji(text):
        return []
    return [e["emoji"] for e in emoji.emoji_list(text)]


def name_words(names, language: str = "auto") -> set[str]:
    """Split contact names into normalized tokens like `words`: 'Alex Morgan' -> {'alex', 'morgan'}."""
    return {w for n in names if n for w in words(n, language)}


def top(counter: Counter, n: int, key: str, exclude: set[str] = frozenset()) -> list[dict]:
    """Top `n` items; `exclude` is filtered out before slicing."""
    items = ((k, c) for k, c in counter.most_common() if k not in exclude)
    return [{key: k, "count": c} for k, c in islice(items, n)]
