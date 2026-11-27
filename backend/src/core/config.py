"""Application configuration powered by pydantic-settings."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_ROOT_ENV_PATH = Path(__file__).resolve().parents[3] / ".env"
_DEV_JWT_SECRET = "bravo-erp-dev-super-secret-jwt-key-change-in-prod-2026"
_DEV_POSTGRES_PASSWORD = "bravo_dev_secret"
_DEV_MINIO_PASSWORD = "minioadmin_secret"


class Settings(BaseSettings):
    """Typed environment settings for bravo-erp backend and workers."""

    model_config = SettingsConfigDict(
        env_file=(str(_ROOT_ENV_PATH), ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    environment: Literal["development", "test", "production"] = "development"
    app_name: str = "bravo-erp"
    app_version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    public_app_url: str = "http://localhost:3000"
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )

    # PostgreSQL 17 Async Database & Connection Pool
    postgres_user: str = "bravo"
    postgres_password: str = "bravo_dev_secret"
    postgres_db: str = "bravo_erp"
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    database_url: str = "postgresql+asyncpg://bravo:bravo_dev_secret@localhost:5432/bravo_erp"
    db_pool_size: int = 10
    db_max_overflow: int = 20
    db_pool_recycle_seconds: int = 1800
    db_pool_timeout_seconds: int = 30
    db_statement_timeout_ms: int = 15000

    # Redis 7 & Transactional Outbox
    redis_url: str = "redis://localhost:6379/0"
    outbox_processed_retention_days: int = 14

    # MinIO / S3 Object Storage
    minio_root_user: str = "minioadmin"
    minio_root_password: str = "minioadmin_secret"
    minio_bucket_name: str = "bravo-erp"
    s3_endpoint_url: str = "http://localhost:9000"
    s3_public_endpoint_url: str = "http://localhost:9000"
    s3_region: str = "us-east-1"

    # JWT & Auth Security
    jwt_secret_key: str = _DEV_JWT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 15
    jwt_refresh_token_expire_days: int = 7
    password_reset_token_expire_minutes: int = 30

    # Transactional Email (SMTP)
    smtp_host: str = ""
    smtp_port: int = 1025
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "noreply@bravo-erp.local"
    smtp_from_name: str = "Bravo ERP"
    smtp_use_tls: bool = False
    smtp_use_ssl: bool = False

    # Production Safety & Edge Hardening
    enable_demo_mode: bool | None = None
    enable_api_docs: bool | None = None
    enable_rate_limiting: bool = True
    cookie_secure: bool | None = None
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    trusted_proxies: list[str] = Field(
        default_factory=lambda: [
            "127.0.0.1/32",
            "::1/128",
            "10.0.0.0/8",
            "172.16.0.0/12",
            "192.168.0.0/16",
        ]
    )

    @property
    def demo_mode_enabled(self) -> bool:
        """Whether 1-Click Demo endpoints and cron reset are active."""
        if self.enable_demo_mode is not None:
            return self.enable_demo_mode
        return self.environment != "production"

    @property
    def api_docs_enabled(self) -> bool:
        """Whether OpenAPI/Swagger endpoints are exposed."""
        if self.enable_api_docs is not None:
            return self.enable_api_docs
        return self.environment != "production"

    @property
    def use_secure_cookies(self) -> bool:
        """Whether auth cookies should carry the Secure attribute."""
        if self.cookie_secure is not None:
            return self.cookie_secure
        return self.environment == "production"

    @property
    def smtp_configured(self) -> bool:
        """Whether an SMTP host is configured for transactional email delivery."""
        return bool(self.smtp_host.strip())

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        """Reject insecure development defaults when running in production."""
        if self.environment != "production":
            return self
        if self.jwt_secret_key == _DEV_JWT_SECRET or len(self.jwt_secret_key) < 32:
            raise ValueError(
                "JWT_SECRET_KEY must be overridden with a strong secret (>= 32 chars) "
                "in production."
            )
        if self.postgres_password == _DEV_POSTGRES_PASSWORD:
            raise ValueError("POSTGRES_PASSWORD must not use the dev default in production.")
        if self.minio_root_password == _DEV_MINIO_PASSWORD:
            raise ValueError("MINIO_ROOT_PASSWORD must not use the dev default in production.")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached singleton application settings."""
    return Settings()
