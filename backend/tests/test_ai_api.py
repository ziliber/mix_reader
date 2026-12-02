"""M6：AI 配置 / 提示词 / 索引配置 API 集成测试。"""
import uuid

from httpx import ASGITransport, AsyncClient

from app.main import app


async def _lib(session, tmp_path):
    from app.models.library import Library

    (tmp_path / "a.txt").write_text("第一章 你好", encoding="utf-8")
    lib = Library(name="ai-lib", root_uri=tmp_path.as_posix(), protocol="local")
    session.add(lib)
    await session.commit()
    await session.refresh(lib)
    return lib


async def _cleanup(session, lib):
    from sqlalchemy import delete

    from app.models.ai import AIConfig, IndexConfig, PromptTemplate
    from app.models.file import File
    from app.models.library import Library

    await session.execute(delete(IndexConfig).where(IndexConfig.library_id == lib.id))
    await session.execute(delete(File).where(File.library_id == lib.id))
    await session.execute(delete(PromptTemplate))
    await session.execute(delete(AIConfig))
    await session.execute(delete(Library).where(Library.id == lib.id))
    await session.commit()


async def test_ai_config_crud(tmp_path):
    from app.core.db import SessionLocal

    async with SessionLocal() as session:
        lib = await _lib(session, tmp_path)
        try:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
                # 创建 embedding 配置
                r = await c.post("/api/ai/configs", json={
                    "name": "本地embedding", "base_url": "http://localhost:9999/v1",
                    "api_key": "sk-test", "model": "text-embedding-3-small", "purpose": "embedding",
                })
                assert r.status_code == 201, r.text
                emb = r.json()
                assert emb["has_api_key"] is True
                assert emb["purpose"] == "embedding"

                # 创建 chat 配置
                r = await c.post("/api/ai/configs", json={
                    "name": "本地chat", "base_url": "http://localhost:9999/v1",
                    "model": "qwen2.5", "purpose": "chat", "params": {"temperature": 0.3},
                })
                assert r.status_code == 201
                chat = r.json()

                # 列表
                r = await c.get("/api/ai/configs")
                assert len(r.json()) == 2

                # 更新
                r = await c.patch(f"/api/ai/configs/{emb['id']}", json={"name": "改名"})
                assert r.status_code == 200
                assert r.json()["name"] == "改名"

                # 删除
                assert (await c.delete(f"/api/ai/configs/{chat['id']}")).status_code == 204

                # 无效 purpose → 422
                assert (await c.post("/api/ai/configs", json={
                    "name": "x", "base_url": "http://x", "model": "m",
                    "purpose": "bad",
                })).status_code == 422
        finally:
            await _cleanup(session, lib)


async def test_prompt_crud(tmp_path):
    from app.core.db import SessionLocal
    from app.services.ai_client import seed_default_prompts

    async with SessionLocal() as session:
        lib = await _lib(session, tmp_path)
        # ASGITransport 不触发 lifespan，手动种子
        await seed_default_prompts(session)
        try:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
                r = await c.get("/api/ai/prompts")
                # 启动 seed 了 4 个默认提示词
                keys = [p["key"] for p in r.json()]
                assert "tag_file" in keys and "ask_novel" in keys

                r = await c.patch("/api/ai/prompts/tag_file", json={"content": "新提示词{title}"})
                assert r.status_code == 200
                assert r.json()["content"] == "新提示词{title}"

                r = await c.post("/api/ai/prompts", json={
                    "key": "custom", "content": "自定义{text}", "description": "d",
                })
                assert r.status_code == 201
                assert (await c.delete("/api/ai/prompts/custom")).status_code == 204
        finally:
            await _cleanup(session, lib)


async def test_index_config_and_build(tmp_path):

    from app.core.db import SessionLocal

    async with SessionLocal() as session:
        lib = await _lib(session, tmp_path)
        try:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
                # 建 embedding 配置
                r = await c.post("/api/ai/configs", json={
                    "name": "emb", "base_url": "http://localhost:9999/v1",
                    "api_key": "k", "model": "m", "purpose": "embedding",
                })
                emb_id = r.json()["id"]

                # 未配置索引时建索引 → 400
                r = await c.post(f"/api/index/build?library_id={lib.id}")
                assert r.status_code == 400

                # 创建索引配置
                r = await c.post("/api/index/config", json={
                    "library_id": str(lib.id), "embedding_config_id": emb_id,
                    "chunk_size": 500, "chunk_overlap": 50,
                })
                assert r.status_code == 201, r.text
                ic = r.json()
                assert ic["chunk_size"] == 500

                # 重复创建 → 409
                assert (await c.post("/api/index/config", json={
                    "library_id": str(lib.id), "embedding_config_id": emb_id,
                })).status_code == 409

                # 未配置索引的库建索引 → 400（get index_config 返回 None）
                r = await c.post("/api/index/build", params={"library_id": str(uuid.uuid4())})
                assert r.status_code == 400

                # 更新配置
                r = await c.patch(f"/api/index/config/{ic['id']}", json={"concurrency": 2})
                assert r.status_code == 200
                assert r.json()["concurrency"] == 2

                # 读取配置
                r = await c.get("/api/index/config", params={"library_id": str(lib.id)})
                assert r.json()["concurrency"] == 2
        finally:
            await _cleanup(session, lib)

# ---------- M6 增强：模型配置 name 可选 + 获取模型列表 ----------

class TestModelsEndpoint:
    def test_create_config_without_name_gets_default(self):
        """AIConfigIn.name 可选；创建时自动按 purpose 生成默认名。"""
        from httpx import ASGITransport, AsyncClient

        from app.main import app

        async def go():
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
                r = await c.post(
                    "/api/ai/configs",
                    json={
                        "base_url": "http://test/v1",
                        "model": "m",
                        "purpose": "chat",
                    },
                )
                assert r.status_code == 201
                body = r.json()
                assert body["name"]  # 自动生成非空
                assert body["purpose"] == "chat"
                # 清理
                await c.delete(f"/api/ai/configs/{body['id']}")

        import asyncio
        asyncio.run(go())

    def test_models_endpoint_invalid_url_400(self):
        from httpx import ASGITransport, AsyncClient

        from app.main import app

        async def go():
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
                # 空 base_url → 422 校验
                r = await c.post("/api/ai/models", json={"base_url": ""})
                assert r.status_code == 422
                # 不可达地址 → 400（连接失败，非 500）
                r2 = await c.post(
                    "/api/ai/models", json={"base_url": "http://127.0.0.1:1/v1", "api_key": "x"}
                )
                assert r2.status_code == 400

        import asyncio
        asyncio.run(go())
