from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import init_db
from app.routes_auth import router as auth_router
from app.routes_payments import router as payments_router
from app.routes_services import router as services_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="PRISMATIX4 Portal API",
    description="Unified services, subscriptions, 5-minute UPI QR checkout, and token management for PRISMATIX4.",
    version="1.0.0",
    lifespan=lifespan,
)

origins = [o.strip() for o in settings.PORTAL_ALLOWED_ORIGINS.split(",") if o.strip()]
if not origins:
    origins = ["*"]
allow_creds = origins != ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=allow_creds,
    allow_methods=["GET", "POST", "PUT", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(auth_router)
app.include_router(services_router)
app.include_router(payments_router)


@app.get("/")
def root():
    return {
        "brand": "PRISMATIX4",
        "service": "PRISMATIX4 Portal API",
        "status": "online",
    }
