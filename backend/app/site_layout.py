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
        if tag == "link" and "stylesheet" in (values.get("rel") or "").lower().split():
            self.urls.append(values.get("href") or "")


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
                else:
                    route.abort()

            page.route("**/*", intercept)
            # All requests are intercepted, even redirects and preloads.
            page.goto(url, wait_until="load")
            results[mode] = page.evaluate(MEASURE)
        finally:
            context.close()
    return public_layout(results)


def check_layout(url, html, deadline, read_page):
    if os.environ.get("NEXFLOW_LAYOUT") != "1":
        return None
    try:
        from playwright.sync_api import sync_playwright

        styles = Styles()
        styles.feed(html)
        if len(styles.urls) > 3 or not (styles.urls or "<style" in html.lower()):
            return None
        origin = urlsplit(url).netloc
        local = {}
        for href in styles.urls:
            target = urljoin(url, href)
            if not href or urlsplit(target).scheme != "https" or urlsplit(target).netloc != origin:
                return None
            if time.monotonic() >= deadline:
                return None
            _, css = read_page(target, deadline, origin=origin, stylesheet=True)
            if not css or len(css) > 500_000 or "@import" in css.lower():
                return None
            local[target] = css
        if time.monotonic() >= deadline:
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
