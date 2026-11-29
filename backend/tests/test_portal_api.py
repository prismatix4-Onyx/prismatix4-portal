import os
import tempfile

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(monkeypatch):
    fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    monkeypatch.setenv("PORTAL_DB_PATH", db_path)
    monkeypatch.setenv("OWNER_EMAIL", "owner@prismatix4.com")
    monkeypatch.setenv("OWNER_PASSWORD", "OwnerPass!123")
    monkeypatch.setenv("DEFAULT_UPI_ID", "9876543210@ybl")

    from app.config import settings
    settings.PORTAL_DB_PATH = db_path
    settings.OWNER_EMAIL = "owner@prismatix4.com"
    settings.OWNER_PASSWORD = "OwnerPass!123"
    settings.DEFAULT_UPI_ID = "9876543210@ybl"

    from app.main import app

    with TestClient(app) as c:
        yield c

    if os.path.exists(db_path):
        os.remove(db_path)


def test_full_user_and_owner_upi_subscription_flow(client: TestClient):
    # 0. Public guest can explore services without signing in
    guest_svcs = client.get("/api/services")
    assert guest_svcs.status_code == 200
    assert len(guest_svcs.json()["services"]) >= 1

    # 1. User registers
    reg = client.post(
        "/api/auth/register",
        json={"email": "alice@example.com", "name": "Alice", "password": "Password123"},
    )
    assert reg.status_code == 201
    user_token = reg.json()["access_token"]
    user_headers = {"Authorization": f"Bearer {user_token}"}

    # 2. Normal user cannot access owner endpoints
    forbidden = client.get("/api/owner/orders", headers=user_headers)
    assert forbidden.status_code == 403

    # 3. List seeded services (SARA)
    svcs = client.get("/api/services", headers=user_headers)
    assert svcs.status_code == 200
    sara = svcs.json()["services"][0]
    assert sara["slug"] == "sara"
    monthly_plan = [p for p in sara["plans"] if p["billing_cycle"] == "monthly"][0]

    # 4. Creating order without app verification fails
    unverified = client.post(
        "/api/orders/upi",
        json={"service_id": sara["id"], "plan_id": monthly_plan["id"]},
        headers=user_headers,
    )
    assert unverified.status_code == 403

    # 5. Verify SARA app credentials
    ver = client.post(
        f"/api/services/{sara['id']}/verify-account",
        json={"service_email": "alice.sara@gmail.com", "service_password": "SaraAppPassword1"},
        headers=user_headers,
    )
    assert ver.status_code == 200
    assert ver.json()["verified"] is True

    # 6. Create 5-minute UPI QR order
    order_res = client.post(
        "/api/orders/upi",
        json={"service_id": sara["id"], "plan_id": monthly_plan["id"]},
        headers=user_headers,
    )
    assert order_res.status_code == 201
    order = order_res.json()["order"]
    assert order["upi_uri"].startswith("upi://pay?pa=9876543210%40ybl") or "pa=9876543210@ybl" in order["upi_uri"]
    assert order["qr_data_url"].startswith("data:image/png;base64,")
    assert order["ttl_seconds"] == 300

    # 7. User submits UTR
    utr_res = client.post(
        f"/api/orders/{order['order_ref']}/submit-utr",
        json={"utr_number": "412345678901"},
        headers=user_headers,
    )
    assert utr_res.status_code == 200
    assert utr_res.json()["status"] == "pending_verification"

    # 8. Owner logs in and approves order -> generates subscription token
    owner_login = client.post(
        "/api/auth/login",
        json={"email": "owner@prismatix4.com", "password": "OwnerPass!123"},
    )
    assert owner_login.status_code == 200
    owner_headers = {"Authorization": f"Bearer {owner_login.json()['access_token']}"}

    approve = client.post(f"/api/owner/orders/{order['order_ref']}/approve", headers=owner_headers)
    assert approve.status_code == 200
    token_data = approve.json()["token"]
    assert token_data["token_code"].startswith("PX4-SARA-")
    assert token_data["status"] == "active"

    # 9. Verify & claim token for Alice (single-user binding)
    verify_tok = client.post(
        "/api/tokens/verify",
        json={
            "token_code": token_data["token_code"],
            "service_slug": "sara",
            "app_user_id": "uid_alice_123",
            "app_user_email": "alice.sara@gmail.com",
            "claim": True,
        },
    )
    assert verify_tok.status_code == 200
    assert verify_tok.json()["valid"] is True
    assert verify_tok.json()["service_account_email"] == "alice.sara@gmail.com"

    # 9b. Different email is rejected (403)
    wrong_email = client.post(
        "/api/tokens/verify",
        json={
            "token_code": token_data["token_code"],
            "service_slug": "sara",
            "app_user_id": "uid_bob_456",
            "app_user_email": "bob.sara@gmail.com",
            "claim": True,
        },
    )
    assert wrong_email.status_code == 403

    # 9c. Different UID (even without email) is rejected (409 Conflict)
    second_user = client.post(
        "/api/tokens/verify",
        json={
            "token_code": token_data["token_code"],
            "service_slug": "sara",
            "app_user_id": "uid_bob_456",
            "claim": True,
        },
    )
    assert second_user.status_code == 409

    # 9d. Same user (uid_alice_123) can re-verify idempotently
    same_user = client.post(
        "/api/tokens/verify",
        json={
            "token_code": token_data["token_code"],
            "service_slug": "sara",
            "app_user_id": "uid_alice_123",
            "app_user_email": "alice.sara@gmail.com",
            "claim": True,
        },
    )
    assert same_user.status_code == 200

    # 10. Public per-service legal documents (Privacy Policy & Account Deletion)
    legal = client.get("/api/public/services/sara/legal")
    assert legal.status_code == 200
    assert legal.json()["service"]["slug"] == "sara"
    assert len(legal.json()["privacy_sections"]) >= 3
    assert len(legal.json()["deletion_steps"]) >= 3
