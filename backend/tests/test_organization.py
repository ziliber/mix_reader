import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete

from app.core.db import SessionLocal
from app.main import app
from app.models.file import File
from app.models.library import Library
from app.models.organization import Collection, CollectionItem, History, Setting, Tag, Tagging


async def _make(session, tmp_path):
    (tmp_path / "a.txt").write_text("a", encoding="utf-8")
    lib = Library(name="org-test", root_uri=tmp_path.as_posix(), protocol="local")
    session.add(lib)
    await session.commit()
    await session.refresh(lib)
    f = File(library_id=lib.id, path="a.txt", name="a.txt", media_type="novel")
    session.add(f)
    await session.commit()
    await session.refresh(f)
    return lib, f


async def _cleanup(session, lib, f):
    await session.execute(delete(Tagging).where(Tagging.target_id == f.id))
    await session.execute(delete(CollectionItem).where(CollectionItem.target_id == f.id))
    await session.execute(delete(History).where(History.target_id == f.id))
    await session.execute(delete(Collection))
    await session.execute(delete(Tag))
    await session.execute(delete(Setting))
    await session.execute(delete(File).where(File.library_id == lib.id))
    await session.execute(delete(Library).where(Library.id == lib.id))
    await session.commit()


async def test_tags_attach_and_filter(tmp_path):
    async with SessionLocal() as session:
        lib, f = await _make(session, tmp_path)
        try:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
                r = await c.post("/api/tags", json={"name": "悬疑", "color": "#f00"})
                assert r.status_code == 201, r.text
                tag = r.json()
                tid = tag["id"]

                # 重复名称 → 409
                assert (await c.post("/api/tags", json={"name": "悬疑"})).status_code == 409

                # 打标 → 重复打标 409 → 按 tag 检索文件
                r = await c.post(f"/api/tags/{tid}/attach", json={
                    "target_type": "file", "target_id": str(f.id),
                })
                assert r.status_code == 201
                assert (await c.post(f"/api/tags/{tid}/attach", json={
                    "target_type": "file", "target_id": str(f.id),
                })).status_code == 409

                r = await c.get("/api/files", params={"tag": "悬疑"})
                assert [i["id"] for i in r.json()["items"]] == [str(f.id)]

                r = await c.get("/api/tags")
                assert r.json()["total"] == 1
                assert r.json()["items"][0]["usage_count"] == 1

                r = await c.get(f"/api/tags/{tid}/targets")
                assert r.json()[0]["title"] == "a.txt"

                # 解标 → tag 检索为空
                assert (await c.request("DELETE", f"/api/tags/{tid}/attach", json={
                    "target_type": "file", "target_id": str(f.id),
                })).status_code == 204
                assert (await c.get("/api/files", params={"tag": "悬疑"})).json()["total"] == 0

                assert (await c.delete(f"/api/tags/{tid}")).status_code == 204
        finally:
            await _cleanup(session, lib, f)


async def test_collections_favorites_history_config(tmp_path):
    async with SessionLocal() as session:
        lib, f = await _make(session, tmp_path)
        try:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
                # 收藏
                await c.patch(f"/api/files/{f.id}", json={"favorite": True})
                r = await c.get("/api/favorites")
                assert any(x["target_id"] == str(f.id) for x in r.json())

                # 集合
                r = await c.post("/api/collections", json={"name": "在读", "description": "d"})
                assert r.status_code == 201, r.text
                cid = r.json()["id"]
                r = await c.post(f"/api/collections/{cid}/items", json={
                    "target_type": "file", "target_id": str(f.id), "position": 2,
                })
                assert r.status_code == 201
                assert r.json()["title"] == "a.txt"
                assert (await c.post(f"/api/collections/{cid}/items", json={
                    "target_type": "file", "target_id": str(f.id),
                })).status_code == 409
                r = await c.get(f"/api/collections/{cid}/items")
                assert len(r.json()) == 1
                r = await c.get("/api/collections")
                assert r.json()[0]["item_count"] == 1
                assert (await c.request("DELETE", f"/api/collections/{cid}/items", json={
                    "target_type": "file", "target_id": str(f.id),
                })).status_code == 204
                assert (await c.get(f"/api/collections/{cid}/items")).json() == []
                assert (await c.delete(f"/api/collections/{cid}")).status_code == 204

                # 历史：同 target 覆盖 + 上限裁剪
                await c.put("/api/config", json={"history_limit": 2})
                for i in range(3):
                    await c.post("/api/history", json={
                        "target_type": "file", "target_id": str(f.id),
                        "position": {"p": i},
                    })
                r = await c.get("/api/history")
                assert len(r.json()) == 1  # 同 target 只保留最新
                assert r.json()[0]["position"] == {"p": 2}
                assert r.json()[0]["title"] == "a.txt"
                assert (await c.delete("/api/history")).status_code == 204
                assert (await c.get("/api/history")).json() == []

                # config
                r = await c.put("/api/config", json={"history_limit": 33, "auto_simplify": True})
                assert r.status_code == 200
                assert r.json()["history_limit"] == 33
                assert r.json()["auto_simplify"] is True
                assert (await c.get("/api/config")).json()["history_limit"] == 33

                # 无效 target → 404
                assert (await c.post("/api/history", json={
                    "target_type": "file", "target_id": str(uuid.uuid4()),
                    "position": {},
                })).status_code == 404
        finally:
            await _cleanup(session, lib, f)
