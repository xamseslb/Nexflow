import shutil
from time import monotonic

import pytest

from app import company_site
from app.site_layout import collect_styles, MAX_STYLES, measure

URL = "https://example.org/"


def load(html):
    return collect_styles(URL, html, monotonic() + 10, company_site.read_page)


def link(href):
    return f'<link rel="stylesheet" href="{href}">'


def test_placeholder_links_and_duplicates_do_not_hide_responsive_layout(monkeypatch):
    # A real browser must apply the last bundle to the mobile viewport only.
    visited = []

    def fetch(url, deadline):
        visited.append(url)
        if url.endswith("robots.txt"):
            return 404, "", ""
        return (
            200,
            "text/css",
            (
                "@media(max-width:450px){a{display:none}p{width:600px;font-size:12px}}"
                if url.endswith("5.css?v=2")
                else "p{color:black}"
            ),
        )

    monkeypatch.setattr(company_site, "fetch", fetch)
    html = link("#") + link(" #unused ") + link("") + link("1.css#repeat") + link("/1.css")
    html += '<link rel="stylesheet" media="print" href="print.css"><link rel="stylesheet" href="off.css" disabled>'
    html += "".join(link(f"/{i}.css") for i in range(2, 5)) + link("5.css?v=2")
    html += (
        '<p>Her er en lang nok tekst til å måle skriftstørrelsen.</p><a href="/kontakt">Kontakt</a>'
    )
    css = load(html)
    assert len(css) == 5 and len(visited) == 6
    assert visited.count(URL + "robots.txt") == 1
    playwright = pytest.importorskip("playwright.sync_api")

    with playwright.sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=shutil.which("google-chrome"))
        try:
            result = measure(browser, html, css, URL)
            assert result["mobile"] == dict(contact=False, overflow=True, small=True)
            assert result["desktop"] == dict(contact=True, overflow=False, small=False)
            assert measure(browser, html, {}, URL) is None
        finally:
            browser.close()


def test_robots_checked_per_path_and_no_external_css(monkeypatch):
    seen = []

    def fetch(url, deadline):
        seen.append(url)
        if url.endswith("robots.txt"):
            return 200, "text/plain", "User-agent: *\nDisallow: /blocked.css"
        return 200, "text/css", "p{color:red}"

    monkeypatch.setattr(company_site, "fetch", fetch)
    assert load(link("https://other.example.org/css")) is None
    assert load("".join(link(f"{i}.css") for i in range(MAX_STYLES + 1))) is None
    assert not seen
    with pytest.raises(company_site.SiteUnavailable, match="restricted"):
        load(link("ok.css") + link("blocked.css"))
    assert seen == [URL + "robots.txt", URL + "ok.css"]


def test_shared_css_budget_and_deadline():
    html = "".join(link(f"{i}.css") for i in range(5))
    read = lambda *args, **kw: (URL, "a" * 450_000)
    assert collect_styles(URL, html, monotonic() + 1, read) is None
    assert collect_styles(URL, link("single.css"), 0, read) is None
