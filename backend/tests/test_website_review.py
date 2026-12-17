import shutil

import httpx
import pytest

from app import company_site
from app.company_registry import company_data, public_facts
from app.site_layout import measure
from app.website_review import observe


def test_actions_not_plain_mentions():
    assert not observe("""
    <p>Booking, telefon og e-post</p><script>book()</script>
    <template><a href="/booking">Bestill time</a></template>
    <form><input type="email"></form><form><textarea></textarea></form>
    <button disabled>Bestill time</button>""")
    assert observe('<nav><a href="/timer"><span>Bestill time</span></a></nav>') == {"booking"}


def test_checked_pages_are_bounded_and_partial(monkeypatch):
    monkeypatch.delenv("NEXFLOW_LAYOUT", raising=False)

    def read(url, deadline, *, origin=None):
        if url.endswith("om-oss"):
            raise company_site.SiteUnavailable("restricted")
        if url.endswith("kontakt"):
            return (
                url,
                '<form><input type="email"><textarea></textarea></form><a href="mailto:a@example.org">Skriv</a>',
            )
        return (
            url,
            """
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <a href="/kontakt">Kontakt</a><a href="/om-oss">Om oss</a>
        <a href="tel:22000000">Ring</a>""",
        )

    monkeypatch.setattr(company_site, "read_page", read)
    data = company_site.website_data("example.org")
    expected = dict(
        version=1,
        pages=2,
        partial=True,
        phone=True,
        email=True,
        form=True,
        viewport=True,
        booking=False,
    )
    data["website_review"]["untrusted"] = "hidden"
    assert public_facts(data)["website_review"] == expected
    assert public_facts({"website_review": {**expected, "pages": 100}}) == {}
    assert "website_review" not in company_site.website_data("")


def test_failed_refresh_retains_date_and_marks_stale():
    org = "123456789"
    old = dict(
        organization_number=org,
        website_checked_at="2026-01-01",
        website_review=dict(
            version=1,
            pages=1,
            partial=False,
            phone=True,
            email=False,
            form=False,
            viewport=True,
            booking=False,
        ),
    )

    def unavailable(url):
        raise httpx.ReadTimeout("timed out")

    def registry(req):
        if req.url.path.endswith("/enheter/" + org):
            return httpx.Response(
                200, json={"organisasjonsnummer": org, "hjemmeside": "example.org"}
            )
        return httpx.Response(404)

    with httpx.Client(transport=httpx.MockTransport(registry)) as client:
        data = company_data(org, client, old, read_site=unavailable)
    assert data["website_status"] == "temporary_error"
    assert data["website_checked_at"] == old["website_checked_at"]
    assert data["website_review"] == old["website_review"]


def test_offline_layout_compares_mobile_and_desktop():
    playwright = pytest.importorskip("playwright.sync_api")
    with playwright.sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=shutil.which("google-chrome"))
        try:
            result = measure(
                browser,
                """
              <link rel="stylesheet" href="/theme.css">
              <script>document.body.innerHTML = ''</script>
              <p>Her ligger det en lang nok tekst til at vi kan måle lesbarheten.</p>
              <a href="/kontakt">Kontakt oss</a>""",
                {
                    "https://preview.invalid/theme.css": "p{width:600px} @media(max-width:450px){p{font-size:11px}a{display:none}}"
                },
            )
            assert result["mobile"] == dict(contact=False, small=True, overflow=True)
            assert result["desktop"] == dict(contact=True, small=False, overflow=False)
            assert measure(browser, '<div id="app"></div>', {}) is None
        finally:
            browser.close()
