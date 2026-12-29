"""Phase 15 authorization regression tests; no live MongoDB needed."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import jwt
from bson import ObjectId
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routes.organizations import router
from app.core.config import settings
from app.db.dependencies import get_database

SECRET = "phase15-test-only-secret-not-for-production"
ADMIN_ID = ObjectId()
ORG_ID = ObjectId()


def make_token(scope="platform", version=0):
    now = datetime.now(timezone.utc)
    claims = {
        "sub": str(ADMIN_ID), "iat": now, "exp": now + timedelta(minutes=5),
        "iss": settings.JWT_ISSUER, "aud": settings.JWT_AUDIENCE, "ver": version,
        "scope": scope, "type": "platform_access" if scope == "platform" else "access",
    }
    if scope != "platform":
        claims["org_id"] = str(ORG_ID)
    return jwt.encode(claims, SECRET, algorithm="HS256")


def setup_client(monkeypatch, *, role="super_admin", status="active", version=0):
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", SECRET)
    db = SimpleNamespace(platform_admins=SimpleNamespace(find_one=AsyncMock(return_value={
        "_id": ADMIN_ID, "full_name": "Test Admin", "email": "admin@example.com",
        "role": role, "status": status, "token_version": version,
        "password_hash": "never-return-this",
    })))
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    app.dependency_overrides[get_database] = lambda: db
    return TestClient(app)


def test_anonymous_blocked(monkeypatch):
    with setup_client(monkeypatch) as client:
        assert client.get("/api/v1/organizations").status_code == 401
        assert client.get("/api/v1/organizations/summary").status_code == 401
        assert client.get(f"/api/v1/organizations/{ORG_ID}/admins").status_code == 401
        assert client.patch(f"/api/v1/organizations/{ORG_ID}/status", json={"status": "inactive"}).status_code == 401


def test_organization_token_blocked(monkeypatch):
    with setup_client(monkeypatch) as client:
        response = client.get("/api/v1/organizations/session", headers={"Authorization": f"Bearer {make_token('organization')}"})
        assert response.status_code == 401


def test_inactive_platform_admin_blocked(monkeypatch):
    with setup_client(monkeypatch, status="inactive") as client:
        response = client.get("/api/v1/organizations/session", headers={"Authorization": f"Bearer {make_token()}"})
        assert response.status_code == 403


def test_non_super_admin_blocked(monkeypatch):
    with setup_client(monkeypatch, role="viewer") as client:
        response = client.get("/api/v1/organizations/session", headers={"Authorization": f"Bearer {make_token()}"})
        assert response.status_code == 403


def test_old_platform_token_blocked(monkeypatch):
    # Requires your Phase 13 token-version dependency.
    with setup_client(monkeypatch, version=1) as client:
        response = client.get("/api/v1/organizations/session", headers={"Authorization": f"Bearer {make_token(version=0)}"})
        assert response.status_code == 401


def test_platform_session_is_safe(monkeypatch):
    with setup_client(monkeypatch) as client:
        response = client.get("/api/v1/organizations/session", headers={"Authorization": f"Bearer {make_token()}"})
        assert response.status_code == 200
        assert response.json()["role"] == "super_admin"
        assert "password_hash" not in response.json()
        assert "token_version" not in response.json()


def test_validation_does_not_echo_password(monkeypatch):
    with setup_client(monkeypatch) as client:
        response = client.post(
            f"/api/v1/organizations/{ORG_ID}/admins",
            headers={"Authorization": f"Bearer {make_token()}"},
            json={"full_name": "Test Admin", "email": "admin@example.com", "password": "short-pw"},
        )
        assert response.status_code == 422
        assert "short-pw" not in response.text
