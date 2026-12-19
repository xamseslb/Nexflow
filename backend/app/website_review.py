"""Extract observable markup from the pages already fetched for the company card.

No rendering, form submissions or extra requests. A missing signal means only
that the checked HTML did not reveal it, never that the business lacks it.
"""

import re
from html.parser import HTMLParser
from urllib.parse import unquote

from .site_layout import public_layout

SIGNALS = ("booking", "form", "phone", "email", "viewport")
BOOKING = re.compile(
    r"\b(?:book(?:ing|e)?|bestill(?:e)?\s+(?:en\s+)?(?:time|bord|avtale|befaring)"
    r"|timebestilling|reserv(?:er|asjon)|schedule\s+appointment)\b",
    re.I,
)


class WebsiteSignals(HTMLParser):
    def __init__(self):
        super().__init__()
        self.signals = set()
        self.ignored = []
        self.action = None
        self.label = ""
        self.fields = None

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "template", "noscript"}:
            self.ignored.append(tag)
        if self.ignored:
            return
        attr = {k: (v or "").strip().lower() for k, v in attrs}
        if "hidden" in attr or "disabled" in attr or attr.get("aria-hidden") == "true":
            return
        if (
            tag == "meta"
            and attr.get("name") == "viewport"
            and re.search(r"\bwidth\s*=\s*device-width\b", attr.get("content", ""))
        ):
            self.signals.add("viewport")
        if tag == "form":
            self.fields = set()
        elif self.fields is not None:
            if tag == "textarea":
                self.fields.add("message")
            if tag == "input" and attr.get("type") != "hidden":
                if attr.get("type") in {"email", "tel"} or re.search(
                    "email|e-post|telefon|phone", attr.get("name", "")
                ):
                    self.fields.add("contact")
            if {"contact", "message"} <= self.fields:
                self.signals.add("form")
        if tag not in {"a", "button"}:
            return
        href = attr.get("href", "")
        if tag == "a" and (not href or href.startswith(("javascript:", "data:"))):
            return
        if href.startswith("tel:") and re.search(r"\d", href):
            self.signals.add("phone")
        if href.startswith("mailto:") and "@" in href:
            self.signals.add("email")
        self.action = tag
        self.label = attr.get("aria-label", "")[:200]
        path = unquote(href.split("?")[0][:500]).replace("-", " ").replace("_", " ")
        if BOOKING.search(path) or BOOKING.search(self.label):
            self.signals.add("booking")

    def handle_data(self, data):
        if self.action and not self.ignored and len(self.label) < 200:
            self.label += " " + data[:200]

    def handle_endtag(self, tag):
        if self.ignored:
            if self.ignored[-1] == tag:
                self.ignored.pop()
            return
        if tag == "form":
            self.fields = None
        if tag == self.action:
            if BOOKING.search(self.label):
                self.signals.add("booking")
            self.action = None


def observe(html):
    parser = WebsiteSignals()
    parser.feed(html)
    parser.close()
    return parser.signals


def public_review(value):
    """Never forward HTML, form contents, link parameters or arbitrary stored keys."""
    if not isinstance(value, dict) or value.get("version") != 1:
        return None
    pages = value.get("pages")
    if type(pages) is not int or not 1 <= pages <= 3 or type(value.get("partial")) is not bool:
        return None
    if not all(type(value.get(key)) is bool for key in SIGNALS):
        return None
    result = {key: value[key] for key in ("version", "pages", "partial", *SIGNALS)}
    layout = public_layout(value.get("layout"))
    if layout:
        result["layout"] = layout
    elif value.get("layout_status") == "unavailable":
        result["layout_status"] = "unavailable"
    return result
