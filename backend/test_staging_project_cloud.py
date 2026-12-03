import base64
import json

from fastapi.testclient import TestClient
from staging_preview import app, SUPABASE_URL


def test_project_cloud_uses_only_loopback_and_public_key(monkeypatch):
    client = TestClient(app)
    monkeypatch.setenv("VERTICE_AUTH_MODE", "isolated")
    monkeypatch.setenv("VERTICE_TEST_SUPABASE_URL", SUPABASE_URL)
    monkeypatch.setenv("VERTICE_TEST_SUPABASE_PUBLIC_KEY", "sb_publishable_test")
    assert client.get("/health").json()["cloud"] is False
    assert "FC_ISOLATED_PROJECT_CLOUD=true" not in client.get("/").text

    monkeypatch.setenv("VERTICE_TEST_SUPABASE_URL", "http://127.0.0.1:54321")
    elevated = base64.urlsafe_b64encode(json.dumps({"role": "service_role"}).encode()).decode().rstrip("=")
    monkeypatch.setenv("VERTICE_TEST_SUPABASE_PUBLIC_KEY", "test." + elevated + ".test")
    assert client.get("/health").json()["cloud"] is False

    monkeypatch.setenv("VERTICE_TEST_SUPABASE_PUBLIC_KEY", "sb_publishable_test")
    root = client.get("/")
    assert "http://127.0.0.1:54321" in root.headers["Content-Security-Policy"]
    assert SUPABASE_URL not in root.headers["Content-Security-Policy"]
    assert "FC_ISOLATED_PROJECT_CLOUD=true" in root.text
    assert client.get("/health").json()["cloud"] is True
    js = client.get("/app.js").text
    assert SUPABASE_URL not in js
    assert 'const SUPABASE_KEY="sb_publishable_test";' in js


def test_hosted_staging_only_exposes_pinned_origin_with_publishable_key(monkeypatch):
    from assistant_pilot import STAGING_SUPABASE_URL

    client = TestClient(app)
    monkeypatch.setenv("VERTICE_AUTH_MODE", "isolated")
    monkeypatch.setenv("VERTICE_TEST_SUPABASE_URL", STAGING_SUPABASE_URL)
    monkeypatch.setenv("VERTICE_TEST_SUPABASE_PUBLIC_KEY", "sb_secret_invalid_for_browser")
    assert not client.get("/health").json()["cloud"]

    monkeypatch.setenv("VERTICE_TEST_SUPABASE_PUBLIC_KEY", "sb_publishable_test")
    assert client.get("/health").json()["cloud"]
    root = client.get("/")
    assert STAGING_SUPABASE_URL in root.headers["Content-Security-Policy"]
    assert "FC_ISOLATED_LEGACY_PROJECTS" not in root.text
    script = client.get("/app.js").text
    assert STAGING_SUPABASE_URL in script
    assert SUPABASE_URL not in script


def test_password_link_page_is_isolated_and_never_serves_privileged_key(monkeypatch):
    from assistant_pilot import STAGING_SUPABASE_URL
    client = TestClient(app)
    monkeypatch.setenv("VERTICE_AUTH_MODE", "isolated")
    monkeypatch.setenv("VERTICE_TEST_SUPABASE_URL", STAGING_SUPABASE_URL)
    monkeypatch.setenv("VERTICE_TEST_SUPABASE_PUBLIC_KEY", "sb_secret_not_for_browser")
    assert client.get("/acceso").status_code == 404
    assert client.get("/acceso.js").status_code == 404
    monkeypatch.setenv("VERTICE_TEST_SUPABASE_PUBLIC_KEY", "sb_publishable_test")
    response = client.get("/acceso")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    assert f"connect-src {STAGING_SUPABASE_URL}/auth/v1/" in response.headers["Content-Security-Policy"]
    assert "cdn.jsdelivr" not in response.text
    assert 'href="/acceso"' in client.get("/").text
    script = client.get("/acceso.js").text
    assert STAGING_SUPABASE_URL in script and SUPABASE_URL not in script
    assert "sb_publishable_test" in script and "sb_secret" not in script
    assert "detectSessionInUrl:false" in client.get("/app.js").text
