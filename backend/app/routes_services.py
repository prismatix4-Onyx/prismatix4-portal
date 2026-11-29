import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.config import settings
from app.database import get_db, utc_now_iso
from app.security import get_current_user, get_optional_user, require_owner

logger = logging.getLogger(__name__)
router = APIRouter(tags=["services"])


class ServiceCreateRequest(BaseModel):
    slug: str = Field(..., min_length=2, max_length=40)
    name: str = Field(..., min_length=2, max_length=120)
    category: Literal["application", "product", "service"]
    tagline: str = Field(..., min_length=4, max_length=220)
    description: str = Field(..., min_length=10, max_length=2000)
    verification_type: str = Field(default="email_password", max_length=64)


class ServiceUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    category: Optional[Literal["application", "product", "service"]] = None
    tagline: Optional[str] = Field(default=None, min_length=4, max_length=220)
    description: Optional[str] = Field(default=None, min_length=10, max_length=2000)
    is_active: Optional[bool] = None


class PlanCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    billing_cycle: Literal["monthly", "annual"]
    price_inr: float = Field(..., gt=0)
    duration_days: int = Field(..., gt=0, le=3650)
    features: List[str] = Field(default_factory=list)


class PlanUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    price_inr: Optional[float] = Field(default=None, gt=0)
    duration_days: Optional[int] = Field(default=None, gt=0, le=3650)
    features: Optional[List[str]] = None
    is_active: Optional[bool] = None


class VerifyServiceAccountRequest(BaseModel):
    service_email: str = Field(..., min_length=5, max_length=254)
    service_password: str = Field(..., min_length=6, max_length=128)


def _serialize_service(row: Any, plans: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "slug": row["slug"],
        "name": row["name"],
        "category": row["category"],
        "tagline": row["tagline"],
        "description": row["description"],
        "verification_type": row["verification_type"],
        "is_active": bool(row["is_active"]),
        "created_at": row["created_at"],
        "plans": plans,
    }


def _serialize_plan(p: Any) -> Dict[str, Any]:
    try:
        features = json.loads(p["features_json"] or "[]")
    except Exception:
        features = []
    return {
        "id": p["id"],
        "service_id": p["service_id"],
        "name": p["name"],
        "billing_cycle": p["billing_cycle"],
        "price_inr": p["price_inr"],
        "duration_days": p["duration_days"],
        "features": features,
        "is_active": bool(p["is_active"]),
    }


@router.get("/api/public/services/{slug}/legal")
def get_public_service_legal(slug: str) -> Dict[str, Any]:
    clean_slug = slug.strip().lower()
    with get_db() as conn:
        s = conn.execute("SELECT * FROM services WHERE slug = ? AND is_active = 1", (clean_slug,)).fetchone()
        if not s:
            raise HTTPException(status_code=404, detail="Service or application not found.")

    is_sara = clean_slug == "sara"
    privacy_sections = (
        [
            {
                "title": "1. Information Collected",
                "body": "SARA stores your account email, display name, Firebase UID, reminders, calendar events, notes, and personal tracker logs (expenses, habits, mood, hydration, study) in Firebase.",
            },
            {
                "title": "2. Microphone, Voice & AI Processing",
                "body": "Microphone audio (RECORD_AUDIO) is accessed only when you trigger voice input or an interactive voice call reminder. Queries are sent to the SARA backend solely to fulfill assistant requests and synthesize natural voice responses.",
            },
            {
                "title": "3. Notifications & Exact Alarms",
                "body": "Notification, exact alarm, and full-screen call alert permissions are used solely to deliver timely scheduled reminders, calendar alerts, and incoming voice call reminders.",
            },
            {
                "title": "4. Data Sharing & Retention",
                "body": "PRISMATIX4 does not sell your personal data or use it for third-party advertising. You may export or permanently delete your data at any time.",
            },
        ]
        if is_sara
        else [
            {
                "title": "1. Information Collected",
                "body": f"{s['name']} collects only the account credentials and service data required to authenticate your session and deliver core features.",
            },
            {
                "title": "2. Data Usage & Retention",
                "body": "PRISMATIX4 uses your data strictly to operate the service and verify active subscriptions. We do not sell personal data to third parties.",
            },
        ]
    )

    deletion_steps = (
        [
            "Open the SARA Android app and sign in.",
            "Go to the Profile tab and tap Privacy & Data Export.",
            "Tap Delete Account & All Data, enter your account password to confirm, and tap Delete Permanently.",
            "All reminders, schedules, local cache, profile data, and Firebase Authentication credentials are permanently deleted.",
        ]
        if is_sara
        else [
            f"Sign in to {s['name']} or open your PRISMATIX4 Portal account.",
            "Open Privacy / Account Settings and choose Delete Account & All Data.",
            "Confirm your credentials to permanently erase your account and associated records.",
        ]
    )

    return {
        "brand": "PRISMATIX4",
        "service": {
            "id": s["id"],
            "slug": s["slug"],
            "name": s["name"],
            "category": s["category"],
            "tagline": s["tagline"],
        },
        "effective_date": "November 28, 2026",
        "privacy_sections": privacy_sections,
        "deletion_steps": deletion_steps,
    }


@router.get("/api/services")
def list_services(
    include_inactive: bool = Query(default=False),
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
) -> Dict[str, Any]:
    only_active = not (include_inactive and user and user.get("role") == "owner")
    with get_db() as conn:
        if only_active:
            services = conn.execute("SELECT * FROM services WHERE is_active = 1 ORDER BY id ASC").fetchall()
        else:
            services = conn.execute("SELECT * FROM services ORDER BY id ASC").fetchall()

        result = []
        for s in services:
            plan_query = (
                "SELECT * FROM subscription_plans WHERE service_id = ? AND is_active = 1 ORDER BY price_inr ASC"
                if only_active
                else "SELECT * FROM subscription_plans WHERE service_id = ? ORDER BY price_inr ASC"
            )
            plan_rows = conn.execute(plan_query, (s["id"],)).fetchall()
            result.append(_serialize_service(s, [_serialize_plan(p) for p in plan_rows]))
    return {"services": result}


@router.get("/api/services/{service_id}")
def get_service(
    service_id: int,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
) -> Dict[str, Any]:
    with get_db() as conn:
        s = conn.execute("SELECT * FROM services WHERE id = ?", (service_id,)).fetchone()
        if not s or (not s["is_active"] and (not user or user.get("role") != "owner")):
            raise HTTPException(status_code=404, detail="Service or application not found.")
        plan_rows = conn.execute(
            "SELECT * FROM subscription_plans WHERE service_id = ? AND is_active = 1 ORDER BY price_inr ASC",
            (service_id,),
        ).fetchall()
    return {"service": _serialize_service(s, [_serialize_plan(p) for p in plan_rows])}


@router.post("/api/services/{service_id}/verify-account")
def verify_service_account(
    service_id: int,
    req: VerifyServiceAccountRequest,
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    service_email = req.service_email.strip().lower()
    if "@" not in service_email or "." not in service_email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Enter a valid service account email.")

    with get_db() as conn:
        svc = conn.execute("SELECT * FROM services WHERE id = ? AND is_active = 1", (service_id,)).fetchone()
        if not svc:
            raise HTTPException(status_code=404, detail="Application or service not found.")

    verification_mode = "portal_verified"
    if svc["verification_type"] == "firebase_or_app_account" and settings.FIREBASE_WEB_API_KEY.strip():
        # Verify directly against Firebase Auth REST API for SARA app credentials
        url = (
            "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword"
            f"?key={settings.FIREBASE_WEB_API_KEY.strip()}"
        )
        try:
            resp = httpx.post(
                url,
                json={"email": service_email, "password": req.service_password, "returnSecureToken": False},
                timeout=10.0,
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Verification failed: invalid SARA application credentials.",
                )
            verification_mode = "firebase_auth"
        except HTTPException:
            raise
        except Exception as exc:
            logger.warning("Firebase verification request error: %s", exc)
            raise HTTPException(status_code=502, detail="Could not reach application auth service.")

    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=30)
    with get_db() as conn:
        conn.execute(
            "DELETE FROM service_verifications WHERE user_id = ? AND service_id = ?",
            (user["id"], service_id),
        )
        conn.execute(
            """
            INSERT INTO service_verifications (user_id, service_id, service_account_email, verified_at, expires_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user["id"], service_id, service_email, now.isoformat(), expires.isoformat()),
        )

    return {
        "verified": True,
        "verification_mode": verification_mode,
        "service_id": service_id,
        "service_account_email": service_email,
        "expires_at": expires.isoformat(),
    }


@router.post("/api/owner/services", status_code=status.HTTP_201_CREATED)
def create_service(req: ServiceCreateRequest, _: Dict[str, Any] = Depends(require_owner)) -> Dict[str, Any]:
    slug = "".join(c for c in req.slug.strip().lower() if c.isalnum() or c == "-")
    if len(slug) < 2:
        raise HTTPException(status_code=400, detail="Slug must contain at least 2 alphanumeric characters.")
    now = utc_now_iso()
    with get_db() as conn:
        exists = conn.execute("SELECT id FROM services WHERE slug = ?", (slug,)).fetchone()
        if exists:
            raise HTTPException(status_code=409, detail="A service with this slug already exists.")
        cur = conn.execute(
            """
            INSERT INTO services (slug, name, category, tagline, description, verification_type, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (slug, req.name.strip(), req.category, req.tagline.strip(), req.description.strip(), req.verification_type, now),
        )
        row = conn.execute("SELECT * FROM services WHERE id = ?", (cur.lastrowid,)).fetchone()
    return {"service": _serialize_service(row, [])}


@router.put("/api/owner/services/{service_id}")
def update_service(
    service_id: int,
    req: ServiceUpdateRequest,
    _: Dict[str, Any] = Depends(require_owner),
) -> Dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM services WHERE id = ?", (service_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Service not found.")
        conn.execute(
            """
            UPDATE services
            SET name = ?, category = ?, tagline = ?, description = ?, is_active = ?
            WHERE id = ?
            """,
            (
                req.name.strip() if req.name is not None else row["name"],
                req.category if req.category is not None else row["category"],
                req.tagline.strip() if req.tagline is not None else row["tagline"],
                req.description.strip() if req.description is not None else row["description"],
                int(req.is_active) if req.is_active is not None else row["is_active"],
                service_id,
            ),
        )
        updated = conn.execute("SELECT * FROM services WHERE id = ?", (service_id,)).fetchone()
        plan_rows = conn.execute(
            "SELECT * FROM subscription_plans WHERE service_id = ? ORDER BY price_inr ASC",
            (service_id,),
        ).fetchall()
    return {"service": _serialize_service(updated, [_serialize_plan(p) for p in plan_rows])}


@router.post("/api/owner/services/{service_id}/plans", status_code=status.HTTP_201_CREATED)
def create_plan(
    service_id: int,
    req: PlanCreateRequest,
    _: Dict[str, Any] = Depends(require_owner),
) -> Dict[str, Any]:
    now = utc_now_iso()
    with get_db() as conn:
        svc = conn.execute("SELECT id FROM services WHERE id = ?", (service_id,)).fetchone()
        if not svc:
            raise HTTPException(status_code=404, detail="Service not found.")
        cur = conn.execute(
            """
            INSERT INTO subscription_plans (service_id, name, billing_cycle, price_inr, duration_days, features_json, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (service_id, req.name.strip(), req.billing_cycle, req.price_inr, req.duration_days, json.dumps(req.features), now),
        )
        plan = conn.execute("SELECT * FROM subscription_plans WHERE id = ?", (cur.lastrowid,)).fetchone()
    return {"plan": _serialize_plan(plan)}


@router.put("/api/owner/plans/{plan_id}")
def update_plan(
    plan_id: int,
    req: PlanUpdateRequest,
    _: Dict[str, Any] = Depends(require_owner),
) -> Dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM subscription_plans WHERE id = ?", (plan_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Plan not found.")
        conn.execute(
            """
            UPDATE subscription_plans
            SET name = ?, price_inr = ?, duration_days = ?, features_json = ?, is_active = ?
            WHERE id = ?
            """,
            (
                req.name.strip() if req.name is not None else row["name"],
                req.price_inr if req.price_inr is not None else row["price_inr"],
                req.duration_days if req.duration_days is not None else row["duration_days"],
                json.dumps(req.features) if req.features is not None else row["features_json"],
                int(req.is_active) if req.is_active is not None else row["is_active"],
                plan_id,
            ),
        )
        updated = conn.execute("SELECT * FROM subscription_plans WHERE id = ?", (plan_id,)).fetchone()
    return {"plan": _serialize_plan(updated)}
