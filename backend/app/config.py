# Miljøkonfigurasjon for API, migrering og worker. Verdiene caches per prosess.
# Hver database-URL har en egen rolle; runtime skal ikke bruke migreringsrettigheter.

from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    brief_provider: str = "local"
    brief_project: str = ""
    brief_model: str = ""
    brief_hourly_limit: int = 0
    automation_ai_enabled: bool = False
    openai_api_key: SecretStr = SecretStr("")
    anthropic_api_key: SecretStr = SecretStr("")
    app_env: str = "development"
    supabase_url: str = ""
    database_url: str = ""
    migration_database_url: str = ""
    worker_database_url: str = ""
    cors_origins: list[str] = ["http://localhost:8087", "http://127.0.0.1:8087"]


@lru_cache
def settings() -> Settings:
    return Settings()
