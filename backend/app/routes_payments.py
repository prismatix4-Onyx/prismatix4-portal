import base64
import io
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from urllib.parse import quote

import qrcode
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.database import get_db, utc_now_iso
from app.security import generate_subscription_token, get_current_user, require_owner

router = APIRouter(tags=["payments"])


class CreateUpiOrderRequest(BaseModel):
    service_id: int
    plan_id: int


class SubmitUtrRequest(BaseModel):
    utr_number: str = Field(..., min_length=8, max_length=32)


class RejectOrderRequest(BaseModel):
    reason: str = Field(default="Transaction could not be verified.", max_length=240)


class PaymentSettingsUpdateRequest(BaseModel):
    upi_id: str = Field(..., min_length=5, max_length=120)
    payee_name: str = Field(..., min_length=2, max_length=80)
    receiver_mobile: str = Field(default="", max_length=20)


class VerifyTokenRequest(BaseModel):
    token_code: str = Field(..., min_length=6, max_length=64)
    service_slug: Optional[str] = None
    app_user_id: Optional[str] = Field(default=None, max_length=128)
    app_user_email: Optional[str] = Field(default=None, max_length=254)
    claim: bool = True


def _qr_data_url(upi_uri: str) -> str:
    img = qrcode.make(upi_uri)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def _sync_expired_rows(conn: Any) -> None:
    now_iso = utc_now_iso()
    conn.execute(
        "UPDATE payment_orders SET status = 'expired' WHERE status = 'pending_payment' AND expires_at < ?",
        (now_iso,),
    )
    conn.execute(
        "UPDATE subscription_tokens SET status = 'expired' WHERE status = 'active' AND expires_at < ?",
        (now_iso,),
    )


@router.post("/api/orders/upi", status_code=status.HTTP_201_CREATED)
def create_upi_order(
    req: CreateUpiOrderRequest,
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=5)

    with get_db() as conn:
        _sync_expired_rows(conn)

        ver = conn.execute(
            """
            SELECT * FROM service_verifications
            WHERE user_id = ? AND service_id = ? AND expires_at > ?
            ORDER BY id DESC LIMIT 1
            """,
            (user["id"], req.service_id, now.isoformat()),
        ).fetchone()
        if not ver:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Please verify your application account credentials first.",
            )

        plan = conn.execute(
            """
            SELECT p.*, s.slug AS service_slug, s.name AS service_name
            FROM subscription_plans p
            JOIN services s ON s.id = p.service_id
            WHERE p.id = ? AND p.service_id = ? AND p.is_active = 1 AND s.is_active = 1
            """,
            (req.plan_id, req.service_id),
        ).fetchone()
        if not plan:
            raise HTTPException(status_code=404, detail="Selected subscription plan was not found.")

        pay_cfg = conn.execute("SELECT * FROM payment_settings WHERE id = 1").fetchone()
        upi_id = pay_cfg["upi_id"]
        payee_name = pay_cfg["payee_name"]

        order_ref = f"PX4ORD{secrets.token_hex(4).upper()}"
        amount_str = f"{plan['price_inr']:.2f}"
        note = f"{plan['service_slug'].upper()} {plan['billing_cycle']} {order_ref}"
        upi_uri = (
            f"upi://pay?pa={quote(upi_id, safe='@._-')}"
            f"&pn={quote(payee_name)}"
            f"&am={amount_str}"
            f"&cu=INR"
            f"&tr={quote(order_ref)}"
            f"&tn={quote(note)}"
        )

        conn.execute(
            """
            INSERT INTO payment_orders (
                order_ref, user_id, service_id, plan_id, service_account_email,
                amount_inr, upi_uri, receiver_upi_id, status, created_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', ?, ?)
            """,
            (
                order_ref,
                user["id"],
                req.service_id,
                req.plan_id,
                ver["service_account_email"],
                plan["price_inr"],
                upi_uri,
                upi_id,
                now.isoformat(),
                expires.isoformat(),
            ),
        )

    return {
        "order": {
            "order_ref": order_ref,
            "service_name": plan["service_name"],
            "plan_name": plan["name"],
            "billing_cycle": plan["billing_cycle"],
            "amount_inr": plan["price_inr"],
            "receiver_upi_id": upi_id,
            "payee_name": payee_name,
            "receiver_mobile": pay_cfg["receiver_mobile"],
            "service_account_email": ver["service_account_email"],
            "upi_uri": upi_uri,
            "qr_data_url": _qr_data_url(upi_uri),
            "status": "pending_payment",
            "created_at": now.isoformat(),
            "expires_at": expires.isoformat(),
            "ttl_seconds": 300,
        }
    }


@router.post("/api/orders/{order_ref}/submit-utr")
def submit_utr(
    order_ref: str,
    req: SubmitUtrRequest,
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    utr = re.sub(r"\s+", "", req.utr_number).upper()
    if not re.match(r"^[A-Z0-9]{8,32}$", utr):
        raise HTTPException(status_code=400, detail="Enter a valid 8-32 character UPI UTR / transaction reference.")

    now_iso = utc_now_iso()
    with get_db() as conn:
        _sync_expired_rows(conn)
        order = conn.execute(
            "SELECT * FROM payment_orders WHERE order_ref = ? AND user_id = ?",
            (order_ref, user["id"]),
        ).fetchone()
        if not order:
            raise HTTPException(status_code=404, detail="Payment order not found.")
        if order["status"] == "expired":
            raise HTTPException(status_code=400, detail="This 5-minute QR session has expired. Please generate a new QR.")
        if order["status"] != "pending_payment":
            raise HTTPException(status_code=400, detail=f"Order is already in '{order['status']}' state.")

        dup = conn.execute(
            "SELECT id FROM payment_orders WHERE utr_number = ? AND order_ref != ?",
            (utr, order_ref),
        ).fetchone()
        if dup:
            raise HTTPException(status_code=409, detail="This UTR / transaction reference has already been submitted.")

        conn.execute(
            "UPDATE payment_orders SET status = 'pending_verification', utr_number = ? WHERE id = ?",
            (utr, order["id"]),
        )

    return {
        "order_ref": order_ref,
        "utr_number": utr,
        "status": "pending_verification",
        "message": "UTR submitted. PRISMATIX4 owner verification will activate your subscription token shortly.",
        "submitted_at": now_iso,
    }


@router.get("/api/my/orders")
def my_orders(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    with get_db() as conn:
        _sync_expired_rows(conn)
        rows = conn.execute(
            """
            SELECT o.*, s.name AS service_name, p.name AS plan_name, p.billing_cycle
            FROM payment_orders o
            JOIN services s ON s.id = o.service_id
            JOIN subscription_plans p ON p.id = o.plan_id
            WHERE o.user_id = ?
            ORDER BY o.id DESC
            """,
            (user["id"],),
        ).fetchall()
    return {"orders": [dict(r) for r in rows]}


@router.get("/api/my/tokens")
def my_tokens(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    with get_db() as conn:
        _sync_expired_rows(conn)
        rows = conn.execute(
            """
            SELECT t.*, s.name AS service_name, s.slug AS service_slug, p.name AS plan_name
            FROM subscription_tokens t
            JOIN services s ON s.id = t.service_id
            JOIN subscription_plans p ON p.id = t.plan_id
            WHERE t.user_id = ?
            ORDER BY t.id DESC
            """,
            (user["id"],),
        ).fetchall()
    return {"tokens": [dict(r) for r in rows]}


@router.post("/api/tokens/verify")
def verify_subscription_token(req: VerifyTokenRequest) -> Dict[str, Any]:
    code = req.token_code.strip().upper()
    app_uid = req.app_user_id.strip() if req.app_user_id else None
    app_email = req.app_user_email.strip().lower() if req.app_user_email else None

    with get_db() as conn:
        _sync_expired_rows(conn)
        row = conn.execute(
            """
            SELECT t.*, s.slug AS service_slug, s.name AS service_name, p.name AS plan_name
            FROM subscription_tokens t
            JOIN services s ON s.id = t.service_id
            JOIN subscription_plans p ON p.id = t.plan_id
            WHERE t.token_code = ?
            """,
            (code,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Subscription token not found.")
        if req.service_slug and row["service_slug"] != req.service_slug.strip().lower():
            raise HTTPException(status_code=400, detail="Token does not belong to this application.")
        if row["status"] != "active":
            raise HTTPException(status_code=400, detail=f"Subscription token is {row['status']}.")

        bound_email = (row["service_account_email"] or "").strip().lower()
        if app_email and bound_email and app_email != bound_email:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This subscription token is bound to a different account email.",
            )

        existing_uid = row["redeemed_by_uid"]
        if existing_uid:
            if not app_uid or existing_uid != app_uid:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This subscription token has already been activated by another user.",
                )
        elif req.claim and app_uid:
            now_iso = utc_now_iso()
            conn.execute(
                "UPDATE subscription_tokens SET redeemed_by_uid = ?, redeemed_at = ? WHERE id = ? AND redeemed_by_uid IS NULL",
                (app_uid, now_iso, row["id"]),
            )
            refetched = conn.execute(
                "SELECT redeemed_by_uid FROM subscription_tokens WHERE id = ?",
                (row["id"],),
            ).fetchone()
            if not refetched or refetched["redeemed_by_uid"] != app_uid:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This subscription token has already been activated by another user.",
                )

    return {
        "valid": True,
        "status": row["status"],
        "token_code": row["token_code"],
        "service_slug": row["service_slug"],
        "service_name": row["service_name"],
        "plan_name": row["plan_name"],
        "billing_cycle": row["billing_cycle"],
        "service_account_email": row["service_account_email"],
        "valid_from": row["valid_from"],
        "expires_at": row["expires_at"],
    }


@router.get("/api/owner/payment-settings")
def get_payment_settings(_: Dict[str, Any] = Depends(require_owner)) -> Dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT upi_id, payee_name, receiver_mobile, updated_at FROM payment_settings WHERE id = 1").fetchone()
    return {"payment_settings": dict(row)}


@router.put("/api/owner/payment-settings")
def update_payment_settings(
    req: PaymentSettingsUpdateRequest,
    _: Dict[str, Any] = Depends(require_owner),
) -> Dict[str, Any]:
    upi_id = req.upi_id.strip()
    if "@" not in upi_id:
        raise HTTPException(status_code=400, detail="UPI ID must be a valid VPA (for example, 9876543210@ybl or prismatix4@okicici).")
    now = utc_now_iso()
    with get_db() as conn:
        conn.execute(
            "UPDATE payment_settings SET upi_id = ?, payee_name = ?, receiver_mobile = ?, updated_at = ? WHERE id = 1",
            (upi_id, req.payee_name.strip(), req.receiver_mobile.strip(), now),
        )
        row = conn.execute("SELECT upi_id, payee_name, receiver_mobile, updated_at FROM payment_settings WHERE id = 1").fetchone()
    return {"payment_settings": dict(row)}


@router.get("/api/owner/orders")
def owner_list_orders(
    status_filter: Optional[str] = Query(default=None),
    _: Dict[str, Any] = Depends(require_owner),
) -> Dict[str, Any]:
    with get_db() as conn:
        _sync_expired_rows(conn)
        base_sql = """
            SELECT o.*, u.email AS user_email, u.name AS user_name,
                   s.name AS service_name, s.slug AS service_slug,
                   p.name AS plan_name, p.billing_cycle, p.duration_days
            FROM payment_orders o
            JOIN users u ON u.id = o.user_id
            JOIN services s ON s.id = o.service_id
            JOIN subscription_plans p ON p.id = o.plan_id
        """
        if status_filter:
            rows = conn.execute(base_sql + " WHERE o.status = ? ORDER BY o.id DESC", (status_filter,)).fetchall()
        else:
            rows = conn.execute(base_sql + " ORDER BY o.id DESC").fetchall()
    return {"orders": [dict(r) for r in rows]}


@router.post("/api/owner/orders/{order_ref}/approve")
def owner_approve_order(
    order_ref: str,
    _: Dict[str, Any] = Depends(require_owner),
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc)
    with get_db() as conn:
        _sync_expired_rows(conn)
        order = conn.execute(
            """
            SELECT o.*, s.slug AS service_slug, p.billing_cycle, p.duration_days
            FROM payment_orders o
            JOIN services s ON s.id = o.service_id
            JOIN subscription_plans p ON p.id = o.plan_id
            WHERE o.order_ref = ?
            """,
            (order_ref,),
        ).fetchone()
        if not order:
            raise HTTPException(status_code=404, detail="Order not found.")
        if order["status"] == "approved":
            existing_token = conn.execute(
                "SELECT * FROM subscription_tokens WHERE order_id = ?",
                (order["id"],),
            ).fetchone()
            return {"status": "approved", "token": dict(existing_token) if existing_token else None}
        if order["status"] != "pending_verification" or not order["utr_number"]:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot approve order in '{order['status']}' state without a submitted UTR.",
            )

        token_code = generate_subscription_token(order["service_slug"])
        expires_at = now + timedelta(days=int(order["duration_days"]))
        conn.execute(
            "UPDATE payment_orders SET status = 'approved', verified_at = ? WHERE id = ?",
            (now.isoformat(), order["id"]),
        )
        cur = conn.execute(
            """
            INSERT INTO subscription_tokens (
                token_code, user_id, service_id, plan_id, order_id,
                service_account_email, billing_cycle, status, valid_from, expires_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
            """,
            (
                token_code,
                order["user_id"],
                order["service_id"],
                order["plan_id"],
                order["id"],
                order["service_account_email"],
                order["billing_cycle"],
                now.isoformat(),
                expires_at.isoformat(),
                now.isoformat(),
            ),
        )
        token_row = conn.execute("SELECT * FROM subscription_tokens WHERE id = ?", (cur.lastrowid,)).fetchone()
    return {"status": "approved", "token": dict(token_row)}


@router.post("/api/owner/orders/{order_ref}/reject")
def owner_reject_order(
    order_ref: str,
    req: RejectOrderRequest,
    _: Dict[str, Any] = Depends(require_owner),
) -> Dict[str, Any]:
    with get_db() as conn:
        order = conn.execute("SELECT * FROM payment_orders WHERE order_ref = ?", (order_ref,)).fetchone()
        if not order:
            raise HTTPException(status_code=404, detail="Order not found.")
        if order["status"] == "approved":
            raise HTTPException(status_code=400, detail="Approved orders cannot be rejected.")
        conn.execute(
            "UPDATE payment_orders SET status = 'rejected', rejection_reason = ?, verified_at = ? WHERE id = ?",
            (req.reason.strip(), utc_now_iso(), order["id"]),
        )
    return {"order_ref": order_ref, "status": "rejected", "reason": req.reason.strip()}


@router.get("/api/owner/tokens")
def owner_list_tokens(_: Dict[str, Any] = Depends(require_owner)) -> Dict[str, Any]:
    with get_db() as conn:
        _sync_expired_rows(conn)
        rows = conn.execute(
            """
            SELECT t.*, u.email AS user_email, s.name AS service_name, p.name AS plan_name
            FROM subscription_tokens t
            JOIN users u ON u.id = t.user_id
            JOIN services s ON s.id = t.service_id
            JOIN subscription_plans p ON p.id = t.plan_id
            ORDER BY t.id DESC
            """
        ).fetchall()
    return {"tokens": [dict(r) for r in rows]}


@router.post("/api/owner/tokens/{token_id}/revoke")
def owner_revoke_token(token_id: int, _: Dict[str, Any] = Depends(require_owner)) -> Dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM subscription_tokens WHERE id = ?", (token_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Token not found.")
        conn.execute("UPDATE subscription_tokens SET status = 'revoked' WHERE id = ?", (token_id,))
    return {"id": token_id, "status": "revoked"}
