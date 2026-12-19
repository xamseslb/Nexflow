from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from fastapi import HTTPException
from sqlalchemy.orm import Session
import pytest

from app import site_refresh as refresh
from app.main import app
from app.db import session
from app.models import Lead
from app.website_review import SIGNALS
from db_helpers import as_user

REPORT = {**dict.fromkeys(SIGNALS, False), "pages": 1, "partial": False, "version": 1}
RESULT = {"website_review": REPORT, "website_status": "ok", "website_url": "https://example.org/"}


def test_automatic_and_manual_refresh_windows():
    info = {
        **RESULT,
        "website_checked_at": (datetime.now(timezone.utc) - timedelta(days=2)).isoformat(),
    }
    assert not refresh.fresh(info, False)
    info["website_review"] = {**REPORT, "layout_status": "unavailable"}
    assert refresh.fresh(info, False)
    view = dict(contact=True, small=False, overflow=False)
    info["website_review"] = {**REPORT, "layout": dict(mobile=view, desktop=view)}
    assert refresh.fresh(info, False) and not refresh.fresh(info, True)
    assert not refresh.fresh({**info, "website_review": None}, False)
    for stamp in ("bad", "2011-01-01T00:00:00Z", None):
        assert not refresh.fresh({**info, "website_checked_at": stamp}, False)


def test_only_verified_registry_site(monkeypatch):
    calls = []
    row = {"organisasjonsnummer": "123456789", "hjemmeside": "example.org"}
    monkeypatch.setattr(refresh, "get_json", lambda client, url: row)
    monkeypatch.setattr(refresh, "website_data", lambda url: calls.append(url) or RESULT)
    with pytest.raises(HTTPException):
        refresh.inspect_site("111111111")
    assert refresh.inspect_site("123456789") == RESULT
    assert calls == ["example.org"]
    monkeypatch.setattr(refresh, "website_data", lambda url: {"website_status": "restricted"})
    with pytest.raises(HTTPException, match="tillater ikke"):
        refresh.inspect_site("123456789")


@pytest.mark.postgres
def test_real_api_access_and_preservation(tenant_data, monkeypatch):
    engine, users, _, projects, lead_id = tenant_data
    with Session(engine) as db, db.begin():
        item = db.get(Lead, lead_id)
        item.kind = "b2b"
        item.org_number = "123456789"
        item.enrichment = {"employees": 12}
    actor = users[2]

    def scoped():
        with as_user(engine, actor) as db:
            yield db

    calls = []
    monkeypatch.setattr(refresh, "inspect_site", lambda num: calls.append(num) or RESULT)
    app.dependency_overrides[session] = scoped
    try:
        client = TestClient(app)
        path = f"/api/v1/projects/{projects[0]}/leads/{lead_id}/website-review"
        assert client.post(path).status_code == 403
        actor = users[0]
        first = client.post(path)
        assert first.status_code == 200, first.text
        assert first.json()["updated"]
        second = client.post(path + "?force=true").json()
        assert not second["updated"]
        assert second["enrichment"]["employees"] == 12
        assert second["enrichment"]["website_review"] == REPORT
        with Session(engine) as db, db.begin():
            db.get(Lead, lead_id).blocked = True
        assert client.post(path).status_code == 403
        assert calls == ["123456789"]
    finally:
        app.dependency_overrides.pop(session, None)
