from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    PORTAL_JWT_SECRET: str = "dev-only-change-in-production-prismatix4-secret"
    PORTAL_JWT_EXPIRE_MINUTES: int = 60 * 24
    DATABASE_URL: str = ""
    PORTAL_DB_PATH: str = "./prismatix4_portal.db"
    PORTAL_ALLOWED_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    OWNER_EMAIL: str = "owner@prismatix4.com"
    OWNER_NAME: str = "PRISMATIX4 Owner"
    OWNER_PASSWORD: str = "ChangeMeOwner!2026"

    DEFAULT_UPI_ID: str = "prismatix4@upi"
    DEFAULT_UPI_NAME: str = "PRISMATIX4"
    DEFAULT_UPI_MOBILE: str = ""

    FIREBASE_WEB_API_KEY: str = ""

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
