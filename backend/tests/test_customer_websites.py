"""Website classifications filter the full authorized directory before paging."""

import pytest
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.customer import customer_directory
from app.models import Lead
from db_helpers import as_user


@pytest.mark.postgres
def test_website_filter_paging_order_and_tenant_isolation(tenant_data):
    engine, users, partners, projects, lead_id = tenant_data
    with Session(engine) as db, db.begin():
        for index in range(31):
            db.add(
                Lead(
                    project_id=projects[0],
                    partner_id=partners[0],
                    company=f"A Found {index:02}",
                    phone="+4722001122",
                    enrichment={"website_status": "ok"},
                )
            )
            db.add(
                Lead(
                    project_id=projects[0],
                    partner_id=partners[0],
                    company=f"Z Missing {index:02}",
                    phone="+4722001122",
                    enrichment={"website_status": "missing"},
                )
            )
        db.get(Lead, lead_id).enrichment = {"website_status": "temporary_error"}
        db.add(
            Lead(
                project_id=projects[0],
                partner_id=partners[0],
                company="Cached website",
                phone="+4722001122",
                enrichment={
                    "website_status": "temporary_error",
                    "website_url": "https://example.no/",
                },
            )
        )
        db.add(
            Lead(
                project_id=projects[1],
                partner_id=partners[1],
                company="Foreign missing website",
                phone="+4722001122",
                enrichment={"website_status": "missing"},
            )
        )
    with as_user(engine, users[0]) as db:
        first = customer_directory(projects[0], "", 0, "", db, "missing", "name")
        assert len(first["items"]) == 30 and first["has_more"]
        assert all(row["company"].startswith("Z Missing") for row in first["items"])
        second = customer_directory(projects[0], "", 1, "", db, "missing", "name")
        assert len(second["items"]) == 1 and not second["has_more"]
        unknown = customer_directory(projects[0], "", 0, "", db, "unknown", "name")
        assert [str(row["id"]) for row in unknown["items"]] == [str(lead_id)]
        cached = customer_directory(projects[0], "Cached", 0, "", db, "found", "name")
        assert len(cached["items"]) == 1
        ordered = customer_directory(projects[0], "", 0, "", db, "", "opportunity")
        assert all(row["company"].startswith("Z Missing") for row in ordered["items"])
    with as_user(engine, users[2]) as db, pytest.raises(HTTPException):
        customer_directory(projects[0], "", 0, "", db, "missing", "name")
