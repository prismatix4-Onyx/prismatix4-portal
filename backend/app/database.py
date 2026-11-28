import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator, Sequence

from app.config import settings


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _is_postgres() -> bool:
    url = (settings.DATABASE_URL or "").strip().lower()
    return url.startswith("postgres://") or url.startswith("postgresql://")


class _PgCursorWrapper:
    def __init__(self, cursor: Any, lastrowid: Any = None):
        self._cursor = cursor
        self.lastrowid = lastrowid

    def fetchone(self) -> Any:
        return self._cursor.fetchone()

    def fetchall(self) -> list[Any]:
        return self._cursor.fetchall()


class _PgConnWrapper:
    def __init__(self, conn: Any):
        self._conn = conn

    def execute(self, sql: str, params: Sequence[Any] = ()) -> _PgCursorWrapper:
        pg_sql = sql.replace("?", "%s")
        stripped = pg_sql.strip().upper()
        needs_returning = (
            stripped.startswith("INSERT INTO ")
            and "PAYMENT_SETTINGS" not in stripped
            and "RETURNING" not in stripped
        )
        if needs_returning:
            pg_sql = f"{pg_sql.rstrip().rstrip(';')} RETURNING id"
        cur = self._conn.execute(pg_sql, tuple(params))
        lastrowid = None
        if needs_returning:
            row = cur.fetchone()
            if row is not None:
                lastrowid = row["id"]
        return _PgCursorWrapper(cur, lastrowid=lastrowid)

    def executescript(self, script: str) -> None:
        for stmt in script.split(";"):
            clean = stmt.strip()
            if clean:
                self._conn.execute(clean)


@contextmanager
def get_db() -> Iterator[Any]:
    if _is_postgres():
        import psycopg
        from psycopg.rows import dict_row

        conn = psycopg.connect(settings.DATABASE_URL.strip(), row_factory=dict_row)
        try:
            yield _PgConnWrapper(conn)
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
    else:
        conn = sqlite3.connect(settings.PORTAL_DB_PATH, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def init_db() -> None:
    from app.security import hash_password

    pk_type = "SERIAL PRIMARY KEY" if _is_postgres() else "INTEGER PRIMARY KEY AUTOINCREMENT"
    real_type = "DOUBLE PRECISION" if _is_postgres() else "REAL"

    with get_db() as conn:
        conn.executescript(
            f"""
            CREATE TABLE IF NOT EXISTS users (
                id {pk_type},
                email TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('owner', 'user')),
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS payment_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                upi_id TEXT NOT NULL,
                payee_name TEXT NOT NULL,
                receiver_mobile TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS services (
                id {pk_type},
                slug TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                category TEXT NOT NULL CHECK (category IN ('application', 'product', 'service')),
                tagline TEXT NOT NULL,
                description TEXT NOT NULL,
                verification_type TEXT NOT NULL DEFAULT 'email_password',
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS subscription_plans (
                id {pk_type},
                service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
                name TEXT NOT NULL,
                billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'annual')),
                price_inr {real_type} NOT NULL CHECK (price_inr > 0),
                duration_days INTEGER NOT NULL CHECK (duration_days > 0),
                features_json TEXT NOT NULL DEFAULT '[]',
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS service_verifications (
                id {pk_type},
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
                service_account_email TEXT NOT NULL,
                verified_at TEXT NOT NULL,
                expires_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS payment_orders (
                id {pk_type},
                order_ref TEXT NOT NULL UNIQUE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
                plan_id INTEGER NOT NULL REFERENCES subscription_plans(id) ON DELETE CASCADE,
                service_account_email TEXT NOT NULL,
                amount_inr {real_type} NOT NULL,
                upi_uri TEXT NOT NULL,
                receiver_upi_id TEXT NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('pending_payment', 'pending_verification', 'approved', 'rejected', 'expired')),
                utr_number TEXT,
                rejection_reason TEXT,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                verified_at TEXT
            );

            CREATE TABLE IF NOT EXISTS subscription_tokens (
                id {pk_type},
                token_code TEXT NOT NULL UNIQUE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
                plan_id INTEGER NOT NULL REFERENCES subscription_plans(id) ON DELETE CASCADE,
                order_id INTEGER NOT NULL REFERENCES payment_orders(id) ON DELETE CASCADE,
                service_account_email TEXT NOT NULL,
                billing_cycle TEXT NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'revoked')),
                valid_from TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                redeemed_by_uid TEXT,
                redeemed_at TEXT,
                created_at TEXT NOT NULL
            );
            """
        )

        # Safe migration for existing databases
        for col_def in ("redeemed_by_uid TEXT", "redeemed_at TEXT"):
            try:
                if _is_postgres():
                    conn.execute(f"ALTER TABLE subscription_tokens ADD COLUMN IF NOT EXISTS {col_def}")
                else:
                    conn.execute(f"ALTER TABLE subscription_tokens ADD COLUMN {col_def}")
            except Exception:
                pass

        # Seed default owner account if none exists
        owner_row = conn.execute("SELECT id FROM users WHERE role = 'owner' LIMIT 1").fetchone()
        if not owner_row:
            conn.execute(
                "INSERT INTO users (email, name, password_hash, role, created_at) VALUES (?, ?, ?, 'owner', ?)",
                (
                    settings.OWNER_EMAIL.strip().lower(),
                    settings.OWNER_NAME.strip(),
                    hash_password(settings.OWNER_PASSWORD),
                    utc_now_iso(),
                ),
            )

        # Seed receiver UPI settings
        pay_row = conn.execute("SELECT id FROM payment_settings WHERE id = 1").fetchone()
        if not pay_row:
            conn.execute(
                "INSERT INTO payment_settings (id, upi_id, payee_name, receiver_mobile, updated_at) VALUES (1, ?, ?, ?, ?)",
                (
                    settings.DEFAULT_UPI_ID.strip(),
                    settings.DEFAULT_UPI_NAME.strip(),
                    settings.DEFAULT_UPI_MOBILE.strip(),
                    utc_now_iso(),
                ),
            )

        # Seed initial PRISMATIX4 application (SARA) if services table is empty
        svc_count = conn.execute("SELECT COUNT(*) AS c FROM services").fetchone()["c"]
        if svc_count == 0:
            now = utc_now_iso()
            cur = conn.execute(
                """
                INSERT INTO services (slug, name, category, tagline, description, verification_type, is_active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    "sara",
                    "SARA AI Personal Assistant",
                    "application",
                    "Voice-first AI assistant for reminders, calendar, notes & scheduled calls",
                    "Manage your daily schedule, smart reminders, personal trackers, and AI voice call alerts seamlessly on Android.",
                    "firebase_or_app_account",
                    now,
                ),
            )
            sara_id = cur.lastrowid
            conn.execute(
                """
                INSERT INTO subscription_plans (service_id, name, billing_cycle, price_inr, duration_days, features_json, is_active, created_at)
                VALUES (?, ?, 'monthly', ?, 30, ?, 1, ?)
                """,
                (
                    sara_id,
                    "SARA Pro Monthly",
                    199.0,
                    json.dumps([
                        "30 AI Voice Call Reminders / month",
                        "Natural neural voice responses",
                        "Priority cloud sync & backup",
                        "Custom day-before & morning reminders",
                    ]),
                    now,
                ),
            )
            conn.execute(
                """
                INSERT INTO subscription_plans (service_id, name, billing_cycle, price_inr, duration_days, features_json, is_active, created_at)
                VALUES (?, ?, 'annual', ?, 365, ?, 1, ?)
                """,
                (
                    sara_id,
                    "SARA Pro Annual",
                    1499.0,
                    json.dumps([
                        "Unlimited AI Voice Call Reminders",
                        "Natural neural voice responses",
                        "Priority cloud sync & offline queue",
                        "Save 37% compared to monthly billing",
                    ]),
                    now,
                ),
            )
