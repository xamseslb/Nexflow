# Tolker eksplisitte telefonopplysninger og tilhørende navn/rolle fra HTML.
# Kildebelegg beholdes; usikre personkoblinger skal ikke fylles inn ved gjetting.

"""Conservative extraction of explicitly labelled public business numbers."""

import json
import re
from html.parser import HTMLParser
from urllib.parse import unquote, urljoin, urlsplit


# SEKSJON: Normaliser norske telefonnumre før sammenligning og deduplisering.
def normal_phone(value):
    if not isinstance(value, str):
        return ""
    digits = re.sub(r"[\s().-]", "", value)
    if digits.startswith("0047"):
        digits = "+47" + digits[4:]
    if re.fullmatch(r"[2-9][0-9]{7}", digits):
        digits = "+47" + digits
    return digits if re.fullmatch(r"\+47[2-9][0-9]{7}", digits) else ""


# SEKSJON: HTML-parseren samler eksplisitte telefonlenker, tekst og strukturerte kontaktdata.
class ContactPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hidden = []
        self.lines = []
        self.links = []
        self.phones = []
        self.anchor = None
        self.structured = []
        self.json_buffer = None
        self.phone_labels = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and (attrs.get("type") or "").lower() == "application/ld+json":
            self.json_buffer = []
        if tag in {"script", "style", "noscript", "template"}:
            self.hidden.append(tag)
        if self.hidden:
            return
        if tag in {"p", "div", "li", "br", "tr"}:
            self.lines.append("\n")
        if tag == "a":
            # A bare <a href> yields None; treat it like a missing link.
            href = attrs.get("href") or ""
            self.anchor = [href, ""]

    def handle_endtag(self, tag):
        if tag == "script" and self.json_buffer is not None:
            try:
                self.structured.append(json.loads("".join(self.json_buffer)))
            except (ValueError, RecursionError):
                pass
            self.json_buffer = None
        if self.hidden:
            if self.hidden[-1] == tag:
                self.hidden.pop()
            return
        if tag == "a" and self.anchor:
            href, label = self.anchor
            context = "".join(self.lines).split("\n")[-1]
            if href.lower().startswith("tel:") and not re.search(
                r"\b(?:fax|faks)\b", context + " " + label, re.I
            ):
                phone = normal_phone(unquote(href[4:]))
                if phone:
                    self.phones.append(phone)
                    # Only explicit link labels describe a department. Nearby
                    # employee headings are deliberately not treated as ownership.
                    label_key = label.strip().casefold()
                    departments = {
                        "sentralbord": "Sentralbord",
                        "resepsjon": "Resepsjon",
                        "kundeservice": "Kundeservice",
                        "salg": "Salg",
                        "support": "Support",
                    }
                    if label_key in departments:
                        self.phone_labels[phone] = {"contact_role": departments[label_key]}
            self.links.append(tuple(self.anchor))
            self.anchor = None
        if tag in {"p", "div", "li", "tr"}:
            self.lines.append("\n")

    def handle_data(self, data):
        if self.json_buffer is not None:
            self.json_buffer.append(data)
        if not self.hidden:
            self.lines.append(data)
            if self.anchor:
                self.anchor[1] += data


# Personnavn/rolle bindes bare til et entydig nummer i de strukturerte dataene.
def contact_labels(documents):
    """Read identity only from a Person/ContactPoint with its own exact number.

    Do not inherit a company telephone into an employee object. Ambiguous shared
    numbers are left unassigned instead of guessing which employee will answer.
    """
    candidates = {}
    pending = list(documents)
    for _ in range(2000):
        if not pending:
            break
        value = pending.pop()
        if isinstance(value, list):
            pending.extend(value)
        elif isinstance(value, dict):
            pending.extend(value.values())
            kinds = value.get("@type", [])
            if isinstance(kinds, str):
                kinds = [kinds]
            if not isinstance(kinds, list):
                continue
            phone = normal_phone(value.get("telephone"))
            fields = {}
            if "Person" in kinds:
                fields = {"contact_name": value.get("name"), "contact_role": value.get("jobTitle")}
            elif "ContactPoint" in kinds:
                fields = {"contact_role": value.get("contactType")}
            fields = {
                key: " ".join(item.split())[:120]
                for key, item in fields.items()
                if isinstance(item, str) and item.strip()
            }
            if phone and fields:
                candidates.setdefault(phone, []).append(fields)
    return {
        phone: rows[0] for phone, rows in candidates.items() if all(row == rows[0] for row in rows)
    }


# SEKSJON: Kombiner kildefunn og velg inntil to relevante kontaktlenker på samme nettsted.
def contacts(html, url):
    page = ContactPage()
    page.feed(html)
    # Never interpret an unlabelled invoice, org number or price as a phone.
    labelled = re.compile(
        r"\b(?:telefon|telephone|phone|tlf|tel|mobil|sentralbord)\.?\s*:?\s*([+\d][\d ()\u00a0.\t-]{6,24})",
        re.I,
    )
    for line in "".join(page.lines).splitlines():
        if re.search(r"\b(?:fax|faks)\b", line, re.I):
            continue
        for match in labelled.finditer(line):
            phone = normal_phone(match.group(1).strip())
            if phone:
                page.phones.append(phone)
    links = []
    for href, label in page.links:
        if not re.search(r"kontakt|contact|om[- /]?oss|about[- /]?us", href + " " + label, re.I):
            continue
        target = urljoin(url, href).split("#")[0]
        if (
            urlsplit(target).netloc == urlsplit(url).netloc
            and urlsplit(target).scheme == "https"
            and target != url
            and target not in links
        ):
            links.append(target)
    labels = {**page.phone_labels, **contact_labels(page.structured)}
    return [
        {"phone": p, "source_url": url, **labels.get(p, {})} for p in dict.fromkeys(page.phones)
    ][:5], links[:2]
