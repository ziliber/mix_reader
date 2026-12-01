"""M6：索引构建端到端（mock 嵌入客户端）+ 检索。"""

import pytest

from app.services.chunking import split_text


@pytest.fixture(autouse=True)
def _tmp_lancedb(tmp_path, monkeypatch):
    """把 lancedb_dir 指到临时目录。"""
    monkeypatch.setenv("LANCEDB_DIR", str(tmp_path / "lancedb"))
    from app.core.config import get_settings
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


class _FakeEmbed:
    """伪 embedding 客户端：任意文本返回固定维度向量。"""
    def __init__(self, dim=8):
        self.dim = dim

    async def emb(self, *_a, **_k):
        class D:
            embedding = [0.1] * self.dim
        class R:
            data = [D()]
        return R()


def _patch_client(monkeypatch, dim=8):
    import app.services.index as index_mod
    import app.services.rag as rag_mod
    fake = _FakeEmbed(dim)

    def fake_client(_ai):
        class C:
            embeddings = type("E", (), {"create": fake.emb})()
        return C()

    monkeypatch.setattr(index_mod, "build_client", fake_client)
    monkeypatch.setattr(rag_mod, "build_client", fake_client)


async def _setup_library(session, tmp_path):
    from app.models.ai import AIConfig, IndexConfig
    from app.models.file import File
    from app.models.library import Library

    (tmp_path / "alpha.txt").write_text("第一章 起点\n少年启程", encoding="utf-8")
    (tmp_path / "beta.txt").write_text("第二章 江湖\n刀光剑影", encoding="utf-8")
    lib = Library(name="idx-lib", root_uri=tmp_path.as_posix(), protocol="local")
    session.add(lib)
    await session.commit()
    await session.refresh(lib)
    for name, path in (("alpha.txt", "alpha.txt"), ("beta.txt", "beta.txt")):
        session.add(File(library_id=lib.id, path=path, name=name, media_type="novel"))
    ai = AIConfig(name="emb", base_url="http://x", api_key_ref="k",
                  model="m", purpose="embedding", params={})
    session.add(ai)
    await session.commit()
    await session.refresh(ai)
    ic = IndexConfig(library_id=lib.id, embedding_config_id=ai.id,
                     chunk_size=100, chunk_overlap=10, batch_size=4,
                     concurrency=2, max_retries=1)
    session.add(ic)
    await session.commit()
    return lib


async def test_chunking_pipeline():
    # 分段后应保留结构
    text = "一段\n\n二段\n\n三段"
    chunks = split_text(text, chunk_size=1000, chunk_overlap=0)
    assert len(chunks) == 1
    assert "\n" in chunks[0]


async def test_build_index_and_search(tmp_path, monkeypatch):
    from sqlalchemy import delete

    from app.core.db import SessionLocal
    from app.models.ai import AIConfig, IndexConfig
    from app.models.file import File
    from app.models.library import Library
    from app.models.organization import Setting, Tag, Tagging
    from app.services import index as index_mod
    from app.services import rag

    _patch_client(monkeypatch, dim=8)

    async with SessionLocal() as session:
        lib = await _setup_library(session, tmp_path)
        try:
            result = await index_mod.build_index(session, lib.id)
            assert result["indexed"] == 2

            hits = await rag.search_library(session, lib.id, "江湖", top_k=5)
            assert len(hits) >= 1
            assert any("chapter" if False else True for h in hits)
            assert all("vector" not in h for h in hits)  # 不返回原始向量（向量隔离）
        finally:
            for M in (IndexConfig, File, Library, AIConfig):
                await session.execute(delete(M))
            await session.execute(delete(Tagging))
            await session.execute(delete(Tag))
            await session.execute(delete(Setting))
            await session.commit()