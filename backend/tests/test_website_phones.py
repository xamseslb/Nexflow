import httpx
from test_enrichment import ORG, registry

from app import company_site
from app.company_phone import contacts
from app.company_registry import company_data, public_facts


def test_contact_identity_requires_exact_phone_on_same_person():
    html = """<a href="tel:22001122">Ring</a><a href="tel:90000000">Salg</a>
    <script type="application/ld+json">{"@graph":[
      {"@type":"Person","name":"Ada Eksempel","jobTitle":"Daglig leder","telephone":"22 00 11 22"},
      {"@type":"Organization","telephone":"90000000","employee":{"@type":"Person","name":"Annen Person","jobTitle":"Direktør"}}
    ]}</script>"""
    phones, _ = contacts(html, "https://example.no/kontakt")
    assert phones[0]["contact_name"] == "Ada Eksempel"
    assert phones[0]["contact_role"] == "Daglig leder"
    assert phones[1]["contact_role"] == "Salg"
    assert "contact_name" not in phones[1]
    assert public_facts({"website_phones": phones})["website_phones"] == phones


def test_ambiguous_people_and_hidden_only_numbers_are_not_assigned():
    phones, _ = contacts(
        """<a href="tel:22001122">Ring</a>
    <script type="application/ld+json">[
      {"@type":"Person","name":"Ada","telephone":"22001122"},
      {"@type":"Person","name":"Bo","telephone":"22001122"},
      {"@type":"Person","name":"Ce","telephone":"90000000"}
    ]</script>""",
        "https://example.no/",
    )
    assert phones == [{"phone": "+4722001122", "source_url": "https://example.no/"}]
    # A broken or adversarial JSON-LD value must not break ordinary extraction.
    phones, _ = contacts(
        '<script type="application/ld+json">{broken</script><p>Tlf: 22001122</p>',
        "https://example.no/",
    )
    assert phones[0]["phone"] == "+4722001122"


def test_contact_page_enriches_existing_homepage_number(monkeypatch):
    def read(url, deadline, **kwargs):
        if url.endswith("/kontakt"):
            return (
                url,
                """<a href="tel:22001122">Ring</a><script type="application/ld+json">
            {"@type":"Person","name":"Ada Eksempel","jobTitle":"Salgssjef","telephone":"22001122"}</script>""",
            )
        return url, '<a href="tel:22001122">Ring</a><a href="/kontakt">Kontakt</a>'

    monkeypatch.setattr(company_site, "read_page", read)
    data = company_site.website_data("https://example.no/")
    assert len(data["website_phones"]) == 1
    assert data["website_phones"][0]["contact_role"] == "Salgssjef"
    assert data["website_phones"][0]["source_url"].endswith("/kontakt")


def test_conflicting_contact_pages_keep_number_without_guessing_person(monkeypatch):
    def read(url, deadline, **kwargs):
        name = "Ada" if url.endswith("/kontakt") else "Bo"
        return url, '<a href="/kontakt">Kontakt</a><a href="tel:22001122">Ring</a>' + (
            '<script type="application/ld+json">'
            '{"@type":"Person","name":"' + name + '","telephone":"22001122"}</script>'
        )

    monkeypatch.setattr(company_site, "read_page", read)
    phones = company_site.website_data("https://example.no/")["website_phones"]
    assert len(phones) == 1 and "contact_name" not in phones[0]


def test_only_explicit_phones_not_org_prices_scripts_or_fax():
    phones, links = contacts(
        """<footer><p>Tlf: <b>455 06 925</b></p>
      <a href="tel:+4745506925">Ring oss</a><p>Org.nr. 811549312</p>
      <p>Kontonummer 22000000</p><p>Faks: <a href="tel:22001122">22001122</a></p>
      <script>Telefon: 99887766</script><p>Telefon: +46 22001122</p>
      <a href="/pages/kontakt">Kontakt oss</a><a href="https://evil.example/kontakt">Kontakt</a></footer>""",
        "https://example.no/",
    )
    assert phones == [{"phone": "+4745506925", "source_url": "https://example.no/"}]
    assert links == ["https://example.no/pages/kontakt"]


def test_contact_pages_robots_redirects_and_multiple_numbers(monkeypatch):
    visited = []

    def fetch(url, deadline):
        visited.append(url)
        if url.endswith("robots.txt"):
            return 200, "text/plain", "User-agent: *\nDisallow: /about-us"
        if url.endswith("/kontakt"):
            return 200, "text/html", '<p>Telefon: 22 00 11 22</p><a href="tel:90000000">Salg</a>'
        assert url == "https://example.no/"
        return 200, "text/html", '<a href="/kontakt">Kontakt</a><a href="/about-us">Om oss</a>'

    monkeypatch.setattr(company_site, "fetch", fetch)
    data = company_site.website_data("example.no")
    assert [p["phone"] for p in data["website_phones"]] == ["+4790000000", "+4722001122"]
    assert data["website_phone_status"] == "found"
    assert "https://example.no/about-us" not in visited
    assert all(p["source_url"] == "https://example.no/kontakt" for p in data["website_phones"])


def test_cross_origin_redirect_not_followed_on_contact_page(monkeypatch):
    visited = []

    def fetch(url, deadline):
        visited.append(url)
        if url.endswith("robots.txt"):
            return 404, "", ""
        if url.endswith("/kontakt"):
            return 302, "https://another.example/contact", ""
        return 200, "text/html", '<a href="/kontakt">Kontakt</a>'

    monkeypatch.setattr(company_site, "fetch", fetch)
    data = company_site.website_data("example.no")
    assert data["website_phones"] == [] and data["website_phone_status"] == "incomplete"
    assert not any("another.example" in url for url in visited)


def test_missing_site_and_partial_refresh_preserve_source_timestamp():
    assert company_site.website_data(None)["website_phone_status"] == "missing_website"

    def unavailable(_):
        raise httpx.ConnectError("offline")

    previous = {
        "organization_number": ORG,
        "website_phones": [{"phone": "+4722001122", "source_url": "https://example.no/contact"}],
        "website_checked_at": "2026-01-01",
    }
    with httpx.Client(transport=httpx.MockTransport(registry)) as client:
        data = company_data(ORG, client, previous, read_site=unavailable)
    assert data["website_phones"] == previous["website_phones"]
    assert data["website_checked_at"] == "2026-01-01"
    assert data["website_phone_status"] == "temporary_error"
    assert (
        public_facts(
            {"website_phones": [{"phone": "+4722001122", "source_url": "javascript:alert(1)"}]}
        )["website_phones"]
        == []
    )


def test_bare_href_and_type_attributes_do_not_crash_parser():
    # Regression: <a href> without a value gave href=None and aborted the
    # hourly enrichment batch (AttributeError on None.lower()).
    html = """<script type>var x = 1;</script><a href>Kontakt</a>
    <a href="tel:22001122">Ring</a><a href="/kontakt">Kontakt oss</a>"""
    phones, links = contacts(html, "https://example.no/")
    assert [p["phone"] for p in phones] == ["+4722001122"]
    assert links == ["https://example.no/kontakt"]
