import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select

from app.core.db import SessionLocal
from app.main import app
from app.models.copy import Copy
from app.models.file import File
from app.models.library import Library
from app.models.organization import Favorite


async def _make(session, tmp_path):
    (tmp_path / "book.txt").write_text("第一章 内容\n第二章 内容", encoding="utf-8")
    lib = Library(name="copies-test", root_uri=tmp_path.as_posix(), protocol="local")
    session.add(lib)
    await session.commit()
    await session.refresh(lib)
    f = File(library_id=lib.id, path="book.txt", name="book.txt", media_type="novel", size=20)
    session.add(f)
    await session.commit()
    await session.refresh(f)
    return lib, f


async def _cleanup(session, lib, f):
    copy_ids = (
        await session.execute(
            select(Copy.id).where((Copy.root_file_id == f.id) | (Copy.source_id == f.id))
        )
    ).scalars().all()
    if copy_ids:
        await session.execute(delete(Favorite).where(Favorite.target_type == "copy", Favorite.target_id.in_(copy_ids)))
    await session.execute(
        delete(Copy).where(
            (Copy.root_file_id == f.id) | (Copy.source_id == f.id)
        )
    )
    await session.execute(delete(File).where(File.library_id == lib.id))
    await session.execute(delete(Library).where(Library.id == lib.id))
    await session.commit()


async def test_copy_chain_merge_and_render(tmp_path):
    async with SessionLocal() as session:
        lib, f = await _make(session, tmp_path)
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as c:
                # 基于原件建选段副本
                r = await c.post("/api/copies", json={
                    "source_type": "file", "source_id": str(f.id),
                    "kind": "novel_excerpt", "title": "精彩片段",
                    "params": {
                        "text": "第一章 内容",
                        "start_offset": 0, "end_offset": 6,
                        "source_sha256": "abc",
                        "highlight": {"color": "yellow"},
                    },
                })
                assert r.status_code == 201, r.text
                c1 = r.json()
                assert c1["root_file_id"] == str(f.id)
                assert c1["resolved_params"]["text"] == "第一章 内容"
                assert len(c1["chain"]) == 1
                assert c1["root_file"]["name"] == "book.txt"
                c1_id = c1["id"]

                # 基于副本再建副本：只给差异参数，深合并后父参数保留、子覆盖
                r = await c.post("/api/copies", json={
                    "source_type": "copy", "source_id": c1_id,
                    "kind": "novel_excerpt", "title": "再选一次",
                    "params": {"text": "第二章 内容", "highlight": {"color": "green"}},
                })
                assert r.status_code == 201, r.text
                c2 = r.json()
                assert c2["root_file_id"] == str(f.id)
                assert len(c2["chain"]) == 2
                rp = c2["resolved_params"]
                assert rp["text"] == "第二章 内容"          # 子覆盖
                assert rp["start_offset"] == 0              # 父参数保留
                assert rp["highlight"] == {"color": "green"}  # 嵌套深合并
                c2_id = c2["id"]

                # 列表：按根文件列出全部后代，child_count 正确
                r = await c.get("/api/copies", params={"root_file_id": str(f.id)})
                assert r.json()["total"] == 2
                counts = {i["id"]: i["child_count"] for i in r.json()["items"]}
                assert counts[c1_id] == 1
                assert counts[c2_id] == 0

                # 文件下标：全部后代副本计数
                r = await c.get(f"/api/files/{f.id}")
                assert r.json()["copy_count"] == 2

                # PATCH 更新参数后重算合并
                r = await c.patch(f"/api/copies/{c1_id}", json={
                    "params": {"text": "改过的父片段", "start_offset": 5,
                               "end_offset": 9, "highlight": {"color": "yellow"}},
                    "favorite": True,
                })
                assert r.status_code == 200
                assert r.json()["favorite"] is True
                r = await c.get(f"/api/copies/{c2_id}/render")
                assert r.json()["resolved_params"]["start_offset"] == 5
                assert r.json()["resolved_params"]["text"] == "第二章 内容"

                # 删除中间副本：子副本 reparent 到原件，链仍可解析
                r = await c.delete(f"/api/copies/{c1_id}")
                assert r.status_code == 204
                r = await c.get(f"/api/copies/{c2_id}")
                assert r.status_code == 200
                assert len(r.json()["chain"]) == 1
                assert r.json()["root_file_id"] == str(f.id)
                assert r.json()["resolved_params"]["text"] == "第二章 内容"
        finally:
            await _cleanup(session, lib, f)


async def test_copy_validation_and_cycle(tmp_path):
    async with SessionLocal() as session:
        lib, f = await _make(session, tmp_path)
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as c:
                # 参数缺失 → 400
                r = await c.post("/api/copies", json={
                    "source_type": "file", "source_id": str(f.id),
                    "kind": "novel_excerpt", "title": "空",
                    "params": {},
                })
                assert r.status_code == 400
                assert r.json()["code"] == "bad_request"

                # 来源不存在 → 404
                r = await c.post("/api/copies", json={
                    "source_type": "file", "source_id": str(uuid.uuid4()),
                    "kind": "novel_excerpt", "title": "空",
                    "params": {"text": "x"},
                })
                assert r.status_code == 404

                # 非法 kind → 422
                r = await c.post("/api/copies", json={
                    "source_type": "file", "source_id": str(f.id),
                    "kind": "not_exist", "title": "空", "params": {},
                })
                assert r.status_code == 422

                # 人工构造环（脏数据）：A→B→A，render 应报 400 而非死循环
                a = Copy(source_type="file", source_id=f.id, root_file_id=f.id,
                         kind="novel_excerpt", title="A", params={"text": "a"})
                session.add(a)
                await session.commit()
                await session.refresh(a)
                b = Copy(source_type="copy", source_id=a.id, root_file_id=f.id,
                         kind="novel_excerpt", title="B", params={"text": "b"})
                session.add(b)
                await session.commit()
                await session.refresh(b)
                a.source_type = "copy"
                a.source_id = b.id
                await session.commit()

                r = await c.get(f"/api/copies/{a.id}/render")
                assert r.status_code == 400
                assert "Cyclic" in r.json()["message"]
        finally:
            await _cleanup(session, lib, f)
