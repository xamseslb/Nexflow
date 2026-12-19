"""Optional offline layout measurements. The browser receives only public HTML
and approved styles. It never navigates to the company's actual network address.
"""

import os
import shutil
import time
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

import httpx


class Styles(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag != "link":
            return
        rel = (values.get("rel") or "").lower().split()
        href = (values.get("href") or "").strip()
        # WordPress themes may emit placeholder links alongside real bundles.
        if (
            "stylesheet" not in rel
            or "alternate" in rel
            or "disabled" in values
            or not href
            or href.startswith("#")
            or (values.get("media") or "").strip().lower() == "print"
        ):
            return
        self.urls.append(href)


MAX_STYLES = 12
MAX_CSS_BYTES = 2_000_000


def collect_styles(url, html, deadline, read_page):
    """Resolve once for both viewports. Never report a partial set of screen styles as complete."""
    parser = Styles()
    parser.feed(html)
    origin = urlsplit(url).netloc
    targets = {}
    for href in parser.urls:
        target = urljoin(url, href).split("#", 1)[0]
        parts = urlsplit(target)
        if parts.scheme != "https" or parts.netloc != origin or "\\" in target:
            return None
        targets[target] = None
        if len(targets) > MAX_STYLES:
            return None
    if not targets and "<style" not in html.lower() and "style=" not in html.lower():
        return None
    sheets = {}
    remaining = MAX_CSS_BYTES
    robots_cache = {}
    for target in targets:
        if time.monotonic() >= deadline:
            return None
        _, css = read_page(
            target, deadline, origin=origin, stylesheet=True, robots_cache=robots_cache
        )
        size = len(css.encode("utf-8"))
        remaining -= size
        if size > 500_000 or remaining < 0 or "@import" in css.lower():
            return None
        sheets[target] = css
    return sheets


# The thresholds are prompts for human review, not an accessibility rating.
MEASURE = r"""() => {
  const visible = (el, partial = false) => {
    const r = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && (partial ? r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0 :
      r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth) &&
      style.visibility === 'visible' && Number(style.opacity) > 0
  }
  if (!document.body || document.body.innerText.trim().length < 30) return null
  const actions = [...document.querySelectorAll('a[href], button')].filter(el=>visible(el))
  const contact = actions.some(el => /kontakt|contact|bestill|booking|book time|ring oss|få tilbud|tel:|mailto:/i.test(
    [el.innerText, el.getAttribute('aria-label'), el.getAttribute('href')].join(' ')))
  const small = [...document.querySelectorAll('p,li')].some(el => visible(el, true) &&
    el.innerText.trim().length >= 25 && parseFloat(getComputedStyle(el).fontSize) < 14)
  return {contact, small, overflow:document.documentElement.scrollWidth > innerWidth + 4}
}"""


def public_layout(value):
    if not isinstance(value, dict):
        return None
    result = {}
    for mode in ("mobile", "desktop"):
        data = value.get(mode)
        keys = ("contact", "small", "overflow")
        if not isinstance(data, dict) or not all(type(data.get(k)) is bool for k in keys):
            return None
        result[mode] = {k: data[k] for k in keys}
    return result


def measure(browser, html, styles, url="https://preview.invalid/"):
    results = {}
    for mode, width, height in (("mobile", 390, 844), ("desktop", 1366, 768)):
        context = browser.new_context(
            viewport={"width": width, "height": height},
            java_script_enabled=False,
            accept_downloads=False,
            service_workers="block",
            offline=True,
        )
        try:
            page = context.new_page()
            page.set_default_timeout(2400)
            policy = "default-src 'none'; style-src 'unsafe-inline' https:; form-action 'none'; base-uri 'none'"
            served = False
            delivered = set()

            def intercept(route):
                nonlocal served
                resource = route.request
                if not served and resource.resource_type == "document" and resource.url == url:
                    served = True
                    route.fulfill(
                        content_type="text/html; charset=utf-8",
                        body=html,
                        headers={"Content-Security-Policy": policy},
                    )
                elif resource.resource_type == "stylesheet" and resource.url in styles:
                    route.fulfill(content_type="text/css", body=styles[resource.url])
                    delivered.add(resource.url)
                else:
                    route.abort()

            page.route("**/*", intercept)
            # All requests are intercepted, even redirects and preloads.
            page.goto(url, wait_until="load")
            if not served or not page.evaluate(
                """delivered => [...document.querySelectorAll('link[rel~="stylesheet" i]')].every(link => {
                    const href = (link.getAttribute('href') || '').trim()
                    return !href || href.startsWith('#') || link.hasAttribute('disabled') ||
                        link.relList.contains('alternate') || !matchMedia(link.media || 'all').matches ||
                        (!!link.sheet && delivered.includes(link.href.split("#")[0]))
                })""",
                sorted(delivered),
            ):
                return None
            results[mode] = page.evaluate(MEASURE)
        finally:
            context.close()
    return public_layout(results)


def check_layout(url, html, deadline, read_page):
    if os.environ.get("NEXFLOW_LAYOUT") != "1":
        return None
    try:
        from playwright.sync_api import sync_playwright

        local = collect_styles(url, html, deadline, read_page)
        if local is None or time.monotonic() >= deadline:
            return None
        with sync_playwright() as driver:
            browser = driver.chromium.launch(
                executable_path=shutil.which("google-chrome"),
                timeout=4500,
                env={k: os.environ[k] for k in ("HOME", "PATH", "LANG") if k in os.environ},
            )
            try:
                return measure(browser, html, local, url)
            finally:
                browser.close()
    except (OSError, ValueError, httpx.HTTPError, ImportError):
        return None
    except Exception:
        # A failed renderer must neither break phone enrichment nor print customer data.
        print("Layout check unavailable", flush=True)
        return None
