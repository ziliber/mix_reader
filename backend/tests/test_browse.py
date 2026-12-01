"""browse.py 目录浏览 API 测试（新建阅读库前选目录）。"""


import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_browse_local_lists_directory(tmp_path):
    # 构造临时目录树
    (tmp_path / "sub").mkdir()
    (tmp_path / "a.txt").write_text("hello", encoding="utf-8")
    (tmp_path / "sub" / "b.txt").write_text("b", encoding="utf-8")

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get(
            "/api/browse", params={"protocol": "local", "path": tmp_path.as_posix()}
        )
        assert r.status_code == 200
        d = r.json()
        names = {i["name"]: i["type"] for i in d["items"]}
        assert names.get("sub") == "directory"
        assert names.get("a.txt") == "file"
        # 当前目录与父目录
        assert d["current"] == tmp_path.as_posix().replace("\\", "/")
        assert d["parent"] is not None

        # 进入子目录
        r2 = await c.get(
            "/api/browse", params={"protocol": "local", "path": (tmp_path / "sub").as_posix()}
        )
        assert r2.status_code == 200
        names2 = {i["name"]: i["type"] for i in r2.json()["items"]}
        assert names2.get("b.txt") == "file"


@pytest.mark.asyncio
async def test_browse_local_missing_dir_404(tmp_path):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        missing = (tmp_path / "nonexistent").as_posix()
        r = await c.get("/api/browse", params={"protocol": "local", "path": missing})
        assert r.status_code == 404


@pytest.mark.asyncio
async def test_browse_unsupported_protocol_400(tmp_path):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        # ftp 不支持 → BadRequest
        r = await c.get(
            "/api/browse",
            params={"protocol": "ftp", "root_uri": "ftp://x", "path": "/"},
        )
        assert r.status_code == 400


@pytest.mark.asyncio
async def test_browse_smb_connection_error_400():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        # smb 无 host → get_filesystem_for 应报 400（无法连接）
        r = await c.get(
            "/api/browse",
            params={"protocol": "smb", "host": "198.51.100.1", "path": "/"},
        )
        # 连接失败可能抛连接错误 → 400；若无 `smb` 依赖则异常转 400
        assert r.status_code == 400