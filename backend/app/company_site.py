# Nettstedinnhenting: URL/DNS-kontroll, robots.txt, HTML-tekst og kontaktlenker.
# Telefonuttrekk ligger i company_phone.py; dette er ikke en JavaScript-nettleser.

"""Read bounded, public HTML from the company's registered website."""

import ipaddress
import os
import socket
import time
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpx

from .company_phone import contacts
from .site_layout import check_layout
from .website_review import SIGNALS, observe

BOT = "NexflowBot"
LIMIT = 800_000


class SiteUnavailable(ValueError):
    pass


# SEKSJON: Avgrens URL-er før nettverkskall. Brukerinfo og vilkårlige porter godtas ikke.
def site_url(value):
    if not isinstance(value, str) or not value.strip():
        raise SiteUnavailable("missing")
    value = value.strip()
    parts = urlsplit(value if "://" in value else "https://" + value)
    if (
        parts.scheme not in {"http", "https"}
        or not parts.hostname
        or parts.username is not None
        or parts.password is not None
        or parts.port not in {None, 443}
        or "\\" in value
    ):
        raise SiteUnavailable("unsupported")
    host = parts.hostname.encode("idna").decode("ascii")
    if "." not in host or ":" in host:
        raise SiteUnavailable("unsupported")
    return "https://" + host + (parts.path or "/") + ("?" + parts.query if parts.query else "")


# DNS kontrolleres før tilkobling, og den validerte IP-en brukes med originalt TLS-vertsnavn.
def fetch(url, deadline):
    host = urlsplit(url).hostname
    addresses = [
        ipaddress.ip_address(row[4][0])
        for row in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    ]
    if not addresses or any(
        not a.is_global or a.is_multicast or getattr(a, "ipv4_mapped", None) for a in addresses
    ):
        raise SiteUnavailable("unsupported")
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise httpx.TimeoutException("Website time limit")
    # Connect to the verified address. TLS still authenticates the registered hostname.
    target = httpx.URL(url).copy_with(host=str(addresses[0]))
    with httpx.Client(trust_env=False, timeout=min(5, remaining)) as client:
        with client.stream(
            "GET",
            target,
            headers={"Host": host, "User-Agent": BOT, "Accept-Encoding": "identity"},
            extensions={"sni_hostname": host},
        ) as response:
            if response.is_redirect:
                return response.status_code, response.headers.get("location", ""), ""
            if response.status_code != 200:
                return response.status_code, "", ""
            media = response.headers.get("content-type", "").split(";")[0].strip().lower()
            if media not in {"text/html", "application/xhtml+xml", "text/plain", "text/css"}:
                raise SiteUnavailable("unsupported")
            if response.headers.get("content-encoding", "identity").lower() != "identity":
                raise SiteUnavailable("unsupported")
            content = bytearray()
            for block in response.iter_raw(8192):
                content.extend(block)
                if time.monotonic() >= deadline:
                    raise httpx.TimeoutException("Website time limit")
                if len(content) >= LIMIT:
                    break
            return (
                200,
                media,
                content[:LIMIT].decode(response.encoding or "utf-8", errors="replace"),
            )


# SEKSJON: Tekstuttrekk fra HTML. Navigasjon, skript og annet støyinnhold utelates.
class PageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.description = ""
        self.paragraphs = []
        self.hidden = []
        self.current = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in {"script", "style", "nav", "footer", "header", "noscript", "template"}:
            self.hidden.append(tag)
        if self.hidden:
            return
        if tag == "meta" and (attrs.get("name") or attrs.get("property") or "").lower() in {
            "description",
            "og:description",
        }:
            self.description = self.description or attrs.get("content") or ""
        if tag == "p":
            self.current = []

    def handle_endtag(self, tag):
        if self.hidden:
            if tag == self.hidden[-1]:
                self.hidden.pop()
            return
        if tag == "p" and self.current is not None:
            self.paragraphs.append("".join(self.current))
            self.current = None

    def handle_data(self, data):
        if not self.hidden and self.current is not None:
            self.current.append(data)


# Velger et kort utdrag fra metabeskrivelse/avsnitt; genererer ikke nye fakta med KI.
def summarize(html):
    page = PageText()
    page.feed(html)
    chosen = []
    for raw in [page.description, *page.paragraphs]:
        line = " ".join(raw.split())
        if len(line) < 40 or any(
            term in line.lower()
            for term in ("cookies", "informasjonskaps", "personvern", "javascript")
        ):
            continue
        if any(
            line.casefold() in old.casefold() or old.casefold() in line.casefold() for old in chosen
        ):
            continue
        chosen.append(line)
        if len(chosen) == 2 or len(line) >= 170:
            break
    result = " ".join(chosen)
    return result if len(result) <= 500 else result[:497].rsplit(" ", 1)[0] + "…"


# SEKSJON: Hvert sidehopp følger robots-regler og bruker det samme tidsbudsjettet.
def read_page(url, deadline, *, origin=None, stylesheet=False, robots_cache=None):
    """Every redirect and contact page gets DNS, robots and origin checks."""
    for _ in range(4):
        if origin and urlsplit(url).netloc != origin:
            raise SiteUnavailable("unsupported")
        robots_url = urljoin(url, "/robots.txt")
        # Shared only by this page's stylesheet reads. Check every path, including redirects.
        if robots_cache is None:
            robots_cache = {}
        if robots_url not in robots_cache:
            status, _, rules = fetch(robots_url, deadline)
            if status == 429 or status >= 500:
                raise httpx.RequestError("Website temporarily unavailable")
            robots = None
            if status == 200:
                robots = RobotFileParser()
                robots.parse(rules.splitlines())
            elif status not in {404, 410}:
                raise SiteUnavailable("restricted")
            robots_cache[robots_url] = robots
        robots = robots_cache[robots_url]
        if robots is not None and not robots.can_fetch(BOT, url):
            raise SiteUnavailable("restricted")
        status, kind, body = fetch(url, deadline)
        if status in {301, 302, 303, 307, 308} and kind:
            url = site_url(urljoin(url, kind))
            continue
        if status == 429 or status >= 500:
            raise httpx.RequestError("Website temporarily unavailable")
        allowed = {"text/css"} if stylesheet else {"text/html", "application/xhtml+xml"}
        if status != 200 or kind not in allowed:
            raise SiteUnavailable("unavailable")
        return url, body
    raise SiteUnavailable("unavailable")


# SEKSJON: Samle hovedside og kontaktfunn. Delvise feil skilles fra et fullført søk uten funn.
def website_data(homepage):
    if not homepage:
        return {
            "website_status": "missing",
            "website_phone_status": "missing_website",
            "website_phones": [],
        }
    try:
        url = site_url(homepage)
        deadline = time.monotonic() + 15
        url, body = read_page(url, deadline)
        summary = summarize(body)
        phones, links = contacts(body, url)
        signals = observe(body)
        pages = 1
        partial = False
        truncated = len(body) >= LIMIT
        ambiguous = set()
        for link in links:
            try:
                source, html = read_page(site_url(link), deadline, origin=urlsplit(url).netloc)
                found, _ = contacts(html, source)
                signals.update(observe(html) - {"viewport"})
                pages += 1
                truncated |= len(html) >= LIMIT
                for item in found:
                    previous = next((p for p in phones if p["phone"] == item["phone"]), None)
                    if previous is None:
                        phones.append(item)
                    elif item["phone"] in ambiguous:
                        continue
                    elif any(
                        previous.get(key) and item.get(key) and previous[key] != item[key]
                        for key in ("contact_name", "contact_role")
                    ):
                        # Contradictory pages do not establish a unique person.
                        ambiguous.add(item["phone"])
                        previous.pop("contact_name", None)
                        previous.pop("contact_role", None)
                    elif not previous.get("contact_name") and not previous.get("contact_role"):
                        # The contact page may identify a number first found in
                        # the homepage footer. Retain the page supplying that evidence.
                        previous.update(item)
            except (SiteUnavailable, httpx.HTTPError, OSError, ValueError):
                partial = True
        layout = None if truncated else check_layout(url, body, deadline, read_page)
        unavailable = layout is None and os.environ.get("NEXFLOW_LAYOUT") == "1"
        return {
            "website_url": url,
            "website_review": {
                "version": 1,
                "pages": pages,
                "partial": partial or truncated,
                "layout": layout,
                **({"layout_status": "unavailable"} if unavailable else {}),
                **{key: key in signals for key in SIGNALS},
            },
            "website_summary": summary,
            "website_status": "ok" if summary else "no_text",
            "website_phones": phones[:5],
            "website_phone_status": "found" if phones else "incomplete" if partial else "not_found",
        }
    except SiteUnavailable as exc:
        return {"website_status": str(exc), "website_phone_status": str(exc), "website_phones": []}
    except (UnicodeError, ValueError, LookupError):
        return {
            "website_status": "unsupported",
            "website_phone_status": "unsupported",
            "website_phones": [],
        }
