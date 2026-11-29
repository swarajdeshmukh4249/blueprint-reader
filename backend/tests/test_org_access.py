"""Organization access rules: personal workspaces + Clerk-linked company orgs.

Runs against an in-memory SQLite DB and a minimal FastAPI app; Clerk token
verification and Clerk API lookups are stubbed. Run from backend/:  pytest -q
"""
import os
import sys

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import auth.clerk as clerk_auth  # noqa: E402
from models import Base, get_db, Organization, OrganizationMember, User  # noqa: E402
from api.organizations import router as organizations_router  # noqa: E402
from api.projects import router as projects_router  # noqa: E402


# ── fixtures ─────────────────────────────────────────────────────────────────

@pytest.fixture()
def db_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = Session()
    yield session
    session.close()


@pytest.fixture()
def tokens(monkeypatch):
    """Map fake bearer tokens -> Clerk claims; stub Clerk API lookups."""
    claims_by_token = {}

    async def fake_verify_jwt(token):
        if token not in claims_by_token:
            raise clerk_auth.HTTPException(status_code=401, detail="Invalid token")
        return claims_by_token[token]

    async def fake_get_user_from_clerk(user_id):
        return {
            "email_addresses": [{"email_address": f"{user_id}@example.test"}],
            "first_name": user_id.title(),
            "last_name": None,
            "profile_image_url": None,
        }

    monkeypatch.setattr(clerk_auth, "verify_jwt", fake_verify_jwt)
    monkeypatch.setattr(clerk_auth, "get_user_from_clerk", fake_get_user_from_clerk)
    monkeypatch.setattr(
        clerk_auth, "_fetch_clerk_org_name",
        lambda clerk_org_id, slug: ("Acme Builders", slug or "acme"),
    )
    return claims_by_token


@pytest.fixture()
def client(db_session, tokens):
    app = FastAPI()
    app.include_router(organizations_router, prefix="/api/v1")
    app.include_router(projects_router, prefix="/api/v1")
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app)


@pytest.fixture()
def files_client(db_session, tokens):
    from api.blueprint_files import router as blueprint_files_router
    app = FastAPI()
    app.include_router(blueprint_files_router, prefix="/api/v1")
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app)


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def _org_claim(org_id, role, slug="acme"):
    return {"id": org_id, "rol": role, "slg": slug}


# ── claim parsing ────────────────────────────────────────────────────────────

def test_active_org_from_v2_claims():
    active = clerk_auth.active_org_from_claims({"sub": "u", "o": _org_claim("org_1", "admin")})
    assert active == {"clerk_org_id": "org_1", "role": "admin", "slug": "acme"}


def test_active_org_from_v1_claims_maps_member_to_estimator():
    active = clerk_auth.active_org_from_claims(
        {"sub": "u", "org_id": "org_1", "org_role": "org:member", "org_slug": "acme"}
    )
    assert active["role"] == "estimator"


def test_unknown_role_defaults_to_viewer_and_no_org_is_none():
    assert clerk_auth.active_org_from_claims({"o": _org_claim("org_1", "org:weird")})["role"] == "viewer"
    assert clerk_auth.active_org_from_claims({"sub": "u"}) is None


# ── personal workspace ──────────────────────────────────────────────────────

def test_personal_workspace_created_and_scoped(client, tokens):
    tokens["tok_a"] = {"sub": "user_a"}

    current = client.get("/api/v1/organizations/current", headers=_auth("tok_a")).json()
    assert current["is_personal"] is True
    assert current["role"] == "admin" and current["can_edit"] is True

    created = client.post("/api/v1/projects/", json={"name": "Tower A"}, headers=_auth("tok_a"))
    assert created.status_code == 200, created.text
    assert created.json()["organization_id"] == current["id"]

    listed = client.get("/api/v1/projects/", headers=_auth("tok_a")).json()
    assert [p["name"] for p in listed] == ["Tower A"]


def test_users_cannot_see_each_others_personal_projects(client, tokens):
    tokens["tok_a"] = {"sub": "user_a"}
    tokens["tok_b"] = {"sub": "user_b"}
    project_id = client.post("/api/v1/projects/", json={"name": "Private"}, headers=_auth("tok_a")).json()["id"]

    assert client.get("/api/v1/projects/", headers=_auth("tok_b")).json() == []
    assert client.get(f"/api/v1/projects/{project_id}", headers=_auth("tok_b")).status_code == 403


# ── company organization (Clerk) ─────────────────────────────────────────────

def test_company_org_shared_between_members_and_switching(client, tokens):
    tokens["admin_in_acme"] = {"sub": "user_a", "o": _org_claim("org_acme", "admin")}
    tokens["member_in_acme"] = {"sub": "user_b", "o": _org_claim("org_acme", "member")}
    tokens["user_b_personal"] = {"sub": "user_b"}

    current = client.get("/api/v1/organizations/current", headers=_auth("admin_in_acme")).json()
    assert current["is_personal"] is False and current["name"] == "Acme Builders"
    assert current["can_manage"] is True

    project = client.post("/api/v1/projects/", json={"name": "Acme HQ"}, headers=_auth("admin_in_acme")).json()
    assert project["organization_id"] == current["id"]

    # Another member of the same Clerk org sees it and (as estimator) can edit it.
    member_view = client.get("/api/v1/projects/", headers=_auth("member_in_acme")).json()
    assert [p["name"] for p in member_view] == ["Acme HQ"]
    renamed = client.put(f"/api/v1/projects/{project['id']}", json={"name": "Acme HQ v2"}, headers=_auth("member_in_acme"))
    assert renamed.status_code == 200

    # Switching back to the personal workspace scopes the list to it.
    assert client.get("/api/v1/projects/", headers=_auth("user_b_personal")).json() == []


def test_removed_member_loses_access_despite_cached_membership(client, tokens, db_session):
    tokens["in_acme"] = {"sub": "user_b", "o": _org_claim("org_acme", "member")}
    tokens["admin"] = {"sub": "user_a", "o": _org_claim("org_acme", "admin")}
    project_id = client.post("/api/v1/projects/", json={"name": "Acme HQ"}, headers=_auth("admin")).json()["id"]
    assert client.get(f"/api/v1/projects/{project_id}", headers=_auth("in_acme")).status_code == 200

    # user_b removed from the org in Clerk: new tokens no longer carry org_acme,
    # but the cached organization_members row still exists.
    tokens["after_removal"] = {"sub": "user_b"}
    user_b = db_session.query(User).filter(User.clerk_user_id == "user_b").one()
    acme = db_session.query(Organization).filter(Organization.clerk_org_id == "org_acme").one()
    assert db_session.query(OrganizationMember).filter_by(user_id=user_b.id, organization_id=acme.id).count() == 1

    assert client.get(f"/api/v1/projects/{project_id}", headers=_auth("after_removal")).status_code == 403
    assert client.get(f"/api/v1/projects/?organization_id={acme.id}", headers=_auth("after_removal")).status_code == 403
    org_ids = [o["id"] for o in client.get("/api/v1/organizations/", headers=_auth("after_removal")).json()]
    assert str(acme.id) not in org_ids


def test_viewer_is_read_only(client, tokens):
    tokens["admin"] = {"sub": "user_a", "o": _org_claim("org_acme", "admin")}
    tokens["viewer"] = {"sub": "user_c", "o": _org_claim("org_acme", "viewer")}
    project_id = client.post("/api/v1/projects/", json={"name": "Acme HQ"}, headers=_auth("admin")).json()["id"]

    current = client.get("/api/v1/organizations/current", headers=_auth("viewer")).json()
    assert current["role"] == "viewer" and current["can_edit"] is False

    assert client.get(f"/api/v1/projects/{project_id}", headers=_auth("viewer")).status_code == 200
    assert client.post("/api/v1/projects/", json={"name": "Nope"}, headers=_auth("viewer")).status_code == 403
    assert client.put(f"/api/v1/projects/{project_id}", json={"name": "x"}, headers=_auth("viewer")).status_code == 403
    assert client.delete(f"/api/v1/projects/{project_id}", headers=_auth("viewer")).status_code == 403


def test_role_change_in_clerk_updates_cached_membership(client, tokens, db_session):
    tokens["as_member"] = {"sub": "user_b", "o": _org_claim("org_acme", "member")}
    tokens["as_admin"] = {"sub": "user_b", "o": _org_claim("org_acme", "admin")}
    client.get("/api/v1/organizations/current", headers=_auth("as_member"))
    client.get("/api/v1/organizations/current", headers=_auth("as_admin"))

    user_b = db_session.query(User).filter(User.clerk_user_id == "user_b").one()
    roles = [m.role for m in db_session.query(OrganizationMember).filter_by(user_id=user_b.id).all()]
    assert sorted(roles) == ["admin", "admin"]  # personal workspace + acme (updated)


SAMPLE_RESULT = {
    "rooms": [{"name": "Living", "area": 220.0, "unit": "sq ft", "confidence": 0.92}],
    "totals": {"total_area": 220.0, "room_count": 1, "boq_total": 1000.0},
    "boq": [{"sno": "1", "item": "Flooring", "quantity": 220, "unit": "sq ft", "rate": 4.5, "amount": 990, "category": "Finishes"}],
    "raw": {"room_data": [], "extraction_quality": {"level": "high"}},
}


def _save_analysis(client, token):
    res = client.post(
        "/api/v1/blueprint-files/save-analysis",
        json={"filename": "plan.pdf", "analysis_result": SAMPLE_RESULT, "total_area": 220, "room_count": 1},
        headers=_auth(token),
    )
    assert res.status_code == 200, res.text
    return res.json()["id"]


def test_saved_analysis_is_loaded_by_id_and_boq_edits_persist(files_client, tokens):
    tokens["admin"] = {"sub": "user_a", "o": _org_claim("org_acme", "admin")}
    tokens["estimator"] = {"sub": "user_b", "o": _org_claim("org_acme", "member")}
    file_id = _save_analysis(files_client, "admin")

    loaded = files_client.get(f"/api/v1/blueprint-files/{file_id}", headers=_auth("estimator")).json()
    assert loaded["analysis_result"]["boq"][0]["item"] == "Flooring"

    edited = [{**SAMPLE_RESULT["boq"][0], "rate": 5.0, "amount": 1100.0}]
    saved = files_client.put(
        f"/api/v1/blueprint-files/{file_id}/boq",
        json={"boq": edited, "totals": {"boq_total": 1100.0}},
        headers=_auth("estimator"),
    )
    assert saved.status_code == 200, saved.text
    reloaded = files_client.get(f"/api/v1/blueprint-files/{file_id}", headers=_auth("admin")).json()["analysis_result"]
    assert reloaded["boq"][0]["rate"] == 5.0
    assert reloaded["totals"]["boq_total"] == 1100.0
    assert reloaded["rooms"] == SAMPLE_RESULT["rooms"]  # untouched
    assert reloaded["boq_edited"]["by"]


def test_boq_edit_rejected_for_viewer_other_org_and_bad_values(files_client, tokens):
    tokens["admin"] = {"sub": "user_a", "o": _org_claim("org_acme", "admin")}
    tokens["viewer"] = {"sub": "user_c", "o": _org_claim("org_acme", "viewer")}
    tokens["outsider"] = {"sub": "user_d", "o": _org_claim("org_other", "admin")}
    file_id = _save_analysis(files_client, "admin")
    body = {"boq": SAMPLE_RESULT["boq"]}

    assert files_client.put(f"/api/v1/blueprint-files/{file_id}/boq", json=body, headers=_auth("viewer")).status_code == 403
    assert files_client.put(f"/api/v1/blueprint-files/{file_id}/boq", json=body, headers=_auth("outsider")).status_code == 403
    assert files_client.get(f"/api/v1/blueprint-files/{file_id}", headers=_auth("outsider")).status_code == 403
    negative = {"boq": [{**SAMPLE_RESULT["boq"][0], "rate": -1}]}
    assert files_client.put(f"/api/v1/blueprint-files/{file_id}/boq", json=negative, headers=_auth("admin")).status_code == 400


def test_orphan_files_without_project_are_not_readable(files_client, tokens, db_session):
    from models import BlueprintFile
    tokens["tok_a"] = {"sub": "user_a"}
    orphan = BlueprintFile(filename="old.pdf", status="analyzed", analysis_result=SAMPLE_RESULT)
    db_session.add(orphan)
    db_session.commit()
    assert files_client.get(f"/api/v1/blueprint-files/{orphan.id}", headers=_auth("tok_a")).status_code == 403


def test_deleted_projects_are_hidden(client, tokens):
    tokens["tok_a"] = {"sub": "user_a"}
    project_id = client.post("/api/v1/projects/", json={"name": "Old"}, headers=_auth("tok_a")).json()["id"]
    assert client.delete(f"/api/v1/projects/{project_id}", headers=_auth("tok_a")).status_code == 200
    assert client.get("/api/v1/projects/", headers=_auth("tok_a")).json() == []
    assert client.get(f"/api/v1/projects/{project_id}", headers=_auth("tok_a")).status_code == 404
