from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """集中配置：全部来自环境变量，启动期校验（缺失必填项即快速失败）。"""

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    app_name: str = "mix-reader"
    app_version: str = "0.1.0"
    host: str = "0.0.0.0"
    port: int = 8100

    data_dir: str = "./data"
    database_url: str = "sqlite+aiosqlite:///./data/mix_reader.db"
    lancedb_dir: str = "./data/lancedb"

    log_level: str = "INFO"
    cors_origins: list[str] = []

    @property
    def data_dir_path(self) -> Path:
        return Path(self.data_dir)

    @property
    def lancedb_path(self) -> Path:
        return Path(self.lancedb_dir)


@lru_cache
def get_settings() -> Settings:
    return Settings()
