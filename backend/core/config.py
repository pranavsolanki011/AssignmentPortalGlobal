from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Environment identifier: "local", "testing" (or "staging"), "production" (or "prod")
    ENVIRONMENT: str = "local"

    DATABASE_URL: str = ""
    DB_USER: str | None = None
    DB_PASS: str | None = None
    DB_NAME: str | None = None
    INSTANCE_CONNECTION_NAME: str | None = None
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # House Engine SSO configuration
    HOUSE_ENGINE_SECRET_KEY: str = ""
    HOUSE_ENGINE_ALGORITHM: str = "HS256"
    SSO_HANDOFF_EXPIRE_SECONDS: int = 60

    # Master switch for outbound email.
    # Note: When ENVIRONMENT is "local", emails are NEVER sent under any circumstances,
    # regardless of this setting. In testing and production, setting this to false
    # acts as an emergency kill-switch.
    EMAIL_SENDING_ENABLED: bool = True

    # Standard / Production SMTP configuration
    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USERNAME: str | None = None
    SMTP_PASSWORD: str | None = None
    SMTP_FROM_EMAIL: str | None = None
    SMTP_USE_TLS: bool = True

    # Optional Testing / Staging SMTP overrides (falls back to standard SMTP_* if omitted)
    TESTING_SMTP_HOST: str | None = None
    TESTING_SMTP_PORT: int | None = None
    TESTING_SMTP_USERNAME: str | None = None
    TESTING_SMTP_PASSWORD: str | None = None
    TESTING_SMTP_FROM_EMAIL: str | None = None
    TESTING_SMTP_USE_TLS: bool | None = None

    # Base URLs per environment
    ASSESSMENT_TEST_URL: str = "http://localhost:5174/"
    LOCAL_BASE_URL: str = "http://localhost:5174/"
    TESTING_BASE_URL: str | None = None
    PRODUCTION_BASE_URL: str | None = None

    GCS_BUCKET_NAME: str = ""
    GCS_PHOTOS_PREFIX: str = "photos"
    GCS_RESUMES_PREFIX: str = "resumes"
    GCS_VIDEOS_PREFIX: str = "test_videos"

    class Config:
        env_file = ".env"
        extra = "ignore"

    @property
    def environment_normalized(self) -> str:
        """Return canonical environment name: 'local', 'testing', or 'production'."""
        env = (self.ENVIRONMENT or "local").strip().strip(";'\"").strip().lower()
        if env in ("prod", "production"):
            return "production"
        if env in ("test", "testing", "stage", "staging"):
            return "testing"
        return "local"

    @property
    def is_local(self) -> bool:
        return self.environment_normalized == "local"

    @property
    def is_testing(self) -> bool:
        return self.environment_normalized == "testing"

    @property
    def is_production(self) -> bool:
        return self.environment_normalized == "production"

    def get_base_url(self) -> str:
        """Return the frontend base URL for the active environment with trailing slash."""
        if self.is_production:
            url = self.PRODUCTION_BASE_URL or self.ASSESSMENT_TEST_URL
        elif self.is_testing:
            url = self.TESTING_BASE_URL or self.ASSESSMENT_TEST_URL
        else:
            url = self.LOCAL_BASE_URL or self.ASSESSMENT_TEST_URL or "http://localhost:5174/"

        url = url.strip()
        if url and not url.endswith("/"):
            url += "/"
        return url

    @property
    def base_url(self) -> str:
        return self.get_base_url()


settings = Settings()
