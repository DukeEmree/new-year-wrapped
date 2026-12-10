"""HTML parsing adapter used by the Instagram and Google Takeout HTML parsers.

The callers only need a small slice of the selectolax/lexbor API:

- ``css(selector)`` / ``css_first(selector)`` for the selectors actually used
  (``tag``, ``tag.class``, ``tag.class1.class2`` and comma-separated groups;
  descendant/child combinators are also supported)
- ``node.tag``, ``node.attributes`` (dict with ``.get``), ``node.parent``
- ``node.iter(include_text=False, skip_empty=False)`` -- direct children
  (selectolax semantics; elements/comments, plus text nodes when requested)
- ``node.text(deep=True, separator='', strip=False, skip_empty=False)``
- ``node.inner_html``

Semantics intentionally mirror selectolax/lexbor where callers depend on it:
``css`` includes the node itself when it matches, ``text(strip=True)`` strips
each text fragment before joining, entities are decoded in text and
attribute values, void elements have no children/end tag, common implied
end tags (``p``, ``li``, table cells/rows, ...) are closed, and a ``tbody``
is implied between ``table`` and ``tr``.

Backend: selectolax when importable (CLI speed), otherwise a pure-stdlib
``html.parser`` tree builder. Selection is per ``parse_html`` call so tests
can force the fallback by blocking the selectolax import.
"""

from html.parser import HTMLParser

__all__ = [
    "Node",
    "HtmlNode",
    "parse_html",
    "parse_html_stdlib",
    "parse_html_selectolax",
    "has_selectolax",
]

_VOID_ELEMENTS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}
_P_CLOSERS = {
    "address", "article", "aside", "blockquote", "details", "div", "dl",
    "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3",
    "h4", "h5", "h6", "header", "hgroup", "hr", "li", "main", "menu", "nav",
    "ol", "p", "pre", "section", "table", "ul",
}
_HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
_SCOPE_BOUNDARY = {
    "applet", "caption", "html", "table", "td", "th", "marquee", "object",
    "template", "button",
}


def _escape_text(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\xa0", "&nbsp;")
    )


def _escape_attr(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\xa0", "&nbsp;")
        .replace('"', "&quot;")
    )


class Node:
    """One node in the stdlib parse tree (document, element, text or comment)."""

    __slots__ = ("tag", "attributes", "parent", "children", "_data", "_kind")

    def __init__(self, tag, attributes=None, parent=None, data="", kind="element"):
        self.tag = tag
        self.attributes = attributes or {}
        self.parent = parent
        self.children: list[Node] = []
        self._data = data
        self._kind = kind

    def __repr__(self):  # debugging only; callers compare text/attrs, not nodes
        if self._kind == "text":
            return f"<text {self._data!r}>"
        return f"<{self.tag} {self.attributes}>" if self.attributes else f"<{self.tag}>"

    # -- traversal ---------------------------------------------------------
    def iter(self, include_text: bool = False, skip_empty: bool = False):
        """Yield direct children, mirroring selectolax ``LexborNode.iter``.

        Element and comment nodes are yielded; text nodes only when
        ``include_text`` (and not dropped by ``skip_empty``).
        """
        for node in self.children:
            if node._kind == "text":
                if include_text and not (skip_empty and _is_ascii_ws_only(node._data)):
                    yield node
            else:
                yield node

    def _descendant_elements(self):
        stack = list(reversed(self.children))
        while stack:
            node = stack.pop()
            if node._kind == "element":
                yield node
                stack.extend(reversed(node.children))

    def _iter_self_and_descendants(self):
        if self._kind == "element":
            yield self
        yield from self._descendant_elements()

    # -- selectors ---------------------------------------------------------
    def css(self, selector: str) -> list["Node"]:
        groups = _parse_selector(selector)
        return [
            node
            for node in self._iter_self_and_descendants()
            if any(_matches_complex(node, group) for group in groups)
        ]

    def css_first(self, selector: str) -> "Node | None":
        groups = _parse_selector(selector)
        for node in self._iter_self_and_descendants():
            if any(_matches_complex(node, group) for group in groups):
                return node
        return None

    # -- text --------------------------------------------------------------
    def text(self, deep: bool = True, separator: str = "", strip: bool = False,
             skip_empty: bool = False) -> str:
        if self._kind == "text":
            fragments = [self._data]
        elif deep:
            fragments = [
                n._data for n in self._iter_text_nodes(self.children)
            ]
        else:
            fragments = [c._data for c in self.children if c._kind == "text"]
        if skip_empty:
            # selectolax drops fragments that are only ASCII whitespace
            fragments = [f for f in fragments if not _is_ascii_ws_only(f)]
        if strip:
            fragments = [f.strip() for f in fragments]
        return separator.join(fragments)

    def _iter_text_nodes(self, nodes):
        for node in nodes:
            if node._kind == "text":
                yield node
            elif node._kind == "element":
                yield from self._iter_text_nodes(node.children)

    # -- serialization -----------------------------------------------------
    @property
    def inner_html(self) -> str:
        return "".join(_serialize(child) for child in self.children)

    @property
    def html(self) -> str:
        return _serialize(self)


HtmlNode = Node


def _is_ascii_ws_only(text: str) -> bool:
    return text != "" and all(c in " \t\n\f\r" for c in text)


def _serialize(node: Node) -> str:
    if node._kind == "text":
        return _escape_text(node._data)
    if node._kind == "comment":
        return f"<!--{node._data}-->"
    if node._kind == "document":
        return "".join(_serialize(c) for c in node.children)
    attrs = "".join(
        f' {name}="{_escape_attr(value or "")}"'
        for name, value in node.attributes.items()
    )
    if node.tag in _VOID_ELEMENTS:
        return f"<{node.tag}{attrs}>"
    inner = "".join(_serialize(c) for c in node.children)
    return f"<{node.tag}{attrs}>{inner}</{node.tag}>"


# -- selector parsing/matching ---------------------------------------------

def _parse_compound(token: str):
    pieces = token.split(".")
    tag = pieces[0].lower() if pieces[0] else None
    if tag == "*":
        tag = None
    classes = tuple(p for p in pieces[1:] if p)
    if "#" in token or "[" in token or ":" in token:
        raise ValueError(f"unsupported selector: {token!r}")
    return (tag, classes)


def _parse_selector(selector: str):
    """Return list of groups; each group is [(combinator, compound), ...]."""
    groups = []
    for group in selector.split(","):
        group = group.strip()
        if not group:
            continue
        parts = []
        token = ""
        combinator = None

        def flush():
            nonlocal token, combinator
            token = token.strip()
            if token:
                parts.append((combinator, _parse_compound(token)))
                token = ""
                combinator = " "

        i = 0
        while i < len(group):
            ch = group[i]
            if ch == ">":
                # finish current compound; next compound is a child
                token = token.strip()
                if token:
                    parts.append((combinator, _parse_compound(token)))
                    token = ""
                combinator = ">"
                i += 1
                while i < len(group) and group[i].isspace():
                    i += 1
            elif ch.isspace():
                flush()
                i += 1
                while i < len(group) and group[i].isspace():
                    i += 1
                if i < len(group) and group[i] == ">":
                    continue  # handled by the '>' branch next iteration
            else:
                token += ch
                i += 1
        flush()
        if parts:
            # first compound has no combinator constraint within this query
            parts[0] = (None, parts[0][1])
            groups.append(parts)
    if not groups:
        raise ValueError(f"empty selector: {selector!r}")
    return groups


def _matches_compound(node: Node, compound) -> bool:
    if node._kind != "element":
        return False
    tag, classes = compound
    if tag is not None and node.tag != tag:
        return False
    if classes:
        present = (node.attributes.get("class") or "").split()
        return all(c in present for c in classes)
    return True


def _matches_complex(node: Node, parts) -> bool:
    combinator, compound = parts[-1]
    if not _matches_compound(node, compound):
        return False
    if len(parts) == 1:
        return True
    rest = parts[:-1]
    if combinator == ">":
        parent = node.parent
        return parent is not None and _matches_compound(parent, rest[-1][1]) and (
            len(rest) == 1 or _matches_complex(parent, rest)
        )
    # descendant combinator
    ancestor = node.parent
    while ancestor is not None:
        if _matches_complex(ancestor, rest):
            return True
        ancestor = ancestor.parent
    return False


# -- stdlib tree builder -----------------------------------------------------

class _TreeBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("-document", kind="document")
        self._stack: list[Node] = [self.root]

    # stack helpers
    def _pop_through(self, tags, boundaries=()) -> bool:
        for idx in range(len(self._stack) - 1, 0, -1):
            tag = self._stack[idx].tag
            if tag in boundaries:
                return False
            if tag in tags:
                del self._stack[idx:]
                return True
        return False

    def _close_implied(self, new_tag: str) -> None:
        if new_tag in _P_CLOSERS:
            self._pop_through({"p"}, _SCOPE_BOUNDARY)
        if new_tag == "li":
            self._pop_through({"li"}, {"ul", "ol", "menu"} | _SCOPE_BOUNDARY)
        elif new_tag in ("dt", "dd"):
            self._pop_through({"dt", "dd"}, {"dl"} | _SCOPE_BOUNDARY)
        elif new_tag == "option":
            self._pop_through({"option"}, {"select"})
        elif new_tag == "optgroup":
            self._pop_through({"option", "optgroup"}, {"select"})
        elif new_tag in _HEADINGS and self._stack[-1].tag in _HEADINGS:
            self._stack.pop()
        elif new_tag == "tr":
            self._pop_through({"tr"}, {"table", "thead", "tbody", "tfoot"})
        elif new_tag in ("td", "th"):
            self._pop_through({"td", "th"}, {"tr", "table"})
        elif new_tag in ("thead", "tbody", "tfoot"):
            self._pop_through({"thead", "tbody", "tfoot"}, {"table"})
        elif new_tag == "a":
            self._pop_through({"a"}, _SCOPE_BOUNDARY)

    def _append(self, node: Node) -> Node:
        node.parent = self._stack[-1]
        self._stack[-1].children.append(node)
        return node

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        self._close_implied(tag)
        if tag == "tr" and self._stack[-1].tag == "table":
            tbody = self._append(Node("tbody"))
            self._stack.append(tbody)
        attr_dict: dict[str, str | None] = {}
        for name, value in attrs:
            name = name.lower()
            if name not in attr_dict:  # HTML: first duplicate attribute wins
                attr_dict[name] = value
        node = self._append(Node(tag, attr_dict))
        if tag not in _VOID_ELEMENTS:
            self._stack.append(node)

    def handle_startendtag(self, tag, attrs):
        # HTML ignores the self-closing flag on non-void elements (lexbor too):
        # `<span/>tail` puts "tail" inside the span.
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in _VOID_ELEMENTS:
            return
        self._pop_through({tag})

    def handle_data(self, data):
        if not data:
            return
        siblings = self._stack[-1].children
        if siblings and siblings[-1]._kind == "text":
            siblings[-1]._data += data
        else:
            self._append(Node("-text", data=data, kind="text"))

    def handle_comment(self, data):
        self._append(Node("-comment", data=data, kind="comment"))

    def handle_decl(self, decl):
        pass

    def handle_pi(self, data):
        pass

    def unknown_decl(self, data):
        pass


def _decode(source) -> str:
    if isinstance(source, str):
        return source
    if isinstance(source, (bytes, bytearray)):
        raw = bytes(source)
        try:
            return raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            return raw.decode("latin-1")
    raise TypeError(f"expected str or bytes, got {type(source).__name__}")


def parse_html_stdlib(source) -> Node:
    """Parse with stdlib ``html.parser``; returns the ``-document`` root Node."""
    builder = _TreeBuilder()
    builder.feed(_decode(source))
    builder.close()
    return builder.root


def has_selectolax() -> bool:
    try:
        import selectolax.lexbor  # noqa: F401
    except Exception:
        return False
    return True


def parse_html_selectolax(source):
    """Parse with selectolax/lexbor; returns the LexborHTMLParser."""
    from selectolax.lexbor import LexborHTMLParser

    return LexborHTMLParser(source)


def parse_html(source, backend: str = "auto"):
    """Parse HTML returning a document object with the adapter API above.

    backend: "auto" (selectolax if importable else stdlib), "selectolax"
    (alias "lexbor"), or "stdlib" (aliases "fallback", "std"). The
    selectolax import is attempted per call so blocking it via
    ``sys.modules[...] = None`` reliably forces the stdlib fallback.
    """
    if backend in ("stdlib", "fallback", "std"):
        return parse_html_stdlib(source)
    if backend in ("selectolax", "lexbor"):
        return parse_html_selectolax(source)
    if backend != "auto":
        raise ValueError(f"unknown backend: {backend!r}")
    try:
        return parse_html_selectolax(source)
    except Exception:
        return parse_html_stdlib(source)
