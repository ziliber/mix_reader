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

    # 单用户 Basic Auth（个人使用，不支持用户管理/注册）。
    # 两者都设置则启用鉴权；任一为空则不启用（本地/反代场景可不开）。
    auth_username: str = ""
    auth_password: str = ""

    @property
    def auth_enabled(self) -> bool:
        return bool(self.auth_username and self.auth_password)

    @property
    def data_dir_path(self) -> Path:
        return Path(self.data_dir)

    @property
    def lancedb_path(self) -> Path:
        return Path(self.lancedb_dir)


@lru_cache
def get_settings() -> Settings:
    return Settings()
