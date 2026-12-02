from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select

from app.core.db import SessionLocal
from app.main import app
from app.models.copy import Copy
from app.models.file import File
from app.models.library import Library
from app.models.organization import Favorite, Tag, Tagging
from app.services.scanner import scan_library


async def _make_library(session, tmp_path):
    lib = Library(name="files-test", root_uri=tmp_path.as_posix(), protocol="local")
    session.add(lib)
    await session.commit()
    await session.refresh(lib)
    return lib


async def _cleanup(session, lib):
    file_ids = (
        await session.execute(select(File.id).where(File.library_id == lib.id))
    ).scalars().all()
    if file_ids:
        await session.execute(delete(Copy).where(Copy.source_id.in_(file_ids)))
        await session.execute(delete(Favorite).where(Favorite.target_id.in_(file_ids)))
    await session.execute(delete(File).where(File.library_id == lib.id))
    await session.execute(delete(Library).where(Library.id == lib.id))
    await session.commit()


async def test_file_list_detail_and_filters(tmp_path):
    (tmp_path / "alpha.txt").write_text("hello", encoding="utf-8")
    (tmp_path / "beta.md").write_text("# md", encoding="utf-8")
    (tmp_path / "pic.png").write_bytes(b"\x89PNG\r\n\x1a\n")
    (tmp_path / "clip.mp4").write_bytes(b"\x00" * 100)
    (tmp_path / "skip.exe").write_bytes(b"\x00")

    async with SessionLocal() as session:
        lib = await _make_library(session, tmp_path)
        await scan_library(session, lib)
        lib_id = str(lib.id)

        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as c:
                r = await c.get("/api/files", params={"library_id": lib_id})
                assert r.status_code == 200
                body = r.json()
                assert body["total"] == 4
                assert {i["name"] for i in body["items"]} == {
                    "alpha.txt", "beta.md", "pic.png", "clip.mp4"
                }

                r = await c.get(
                    "/api/files", params={"library_id": lib_id, "media_type": "novel"}
                )
                assert {i["name"] for i in r.json()["items"]} == {"alpha.txt", "beta.md"}

                r = await c.get(
                    "/api/files", params={"library_id": lib_id, "keyword": "beta"}
                )
                assert [i["name"] for i in r.json()["items"]] == ["beta.md"]

                # 打 tag 后按 tag 检索
                f = (
                    await session.execute(
                        select(File).where(File.name == "alpha.txt")
                    )
                ).scalar_one()
                tag = Tag(name="favorite-plot")
                session.add(tag)
                await session.commit()
                await session.refresh(tag)
                session.add(
                    Tagging(tag_id=tag.id, target_type="file", target_id=f.id)
                )
                await session.commit()

                r = await c.get(
                    "/api/files", params={"library_id": lib_id, "tag": "favorite-plot"}
                )
                assert [i["name"] for i in r.json()["items"]] == ["alpha.txt"]

                # 详情 + 副本计数
                r = await c.get(f"/api/files/{f.id}")
                assert r.status_code == 200
                assert r.json()["copy_count"] == 0
                session.add(
                    Copy(
                        source_type="file", source_id=f.id,
                        kind="novel_excerpt", title="节选", params={"text": "hi"},
                    )
                )
                await session.commit()
                r = await c.get(f"/api/files/{f.id}")
                assert r.json()["copy_count"] == 1

                r = await c.get("/api/files/00000000-0000-0000-0000-000000000000")
                assert r.status_code == 404
                assert r.json()["code"] == "not_found"

                await session.execute(delete(Tagging).where(Tagging.tag_id == tag.id))
                await session.execute(delete(Tag).where(Tag.id == tag.id))
                await session.commit()
        finally:
            await _cleanup(session, lib)


async def test_file_content_range_and_text(tmp_path):
    (tmp_path / "story.txt").write_text("第一章 繁體測試\n第二段內容", encoding="utf-8")
    (tmp_path / "gbk.txt").write_bytes("简体中文".encode("gb18030"))
    (tmp_path / "clip.mp4").write_bytes(bytes(range(100)))

    async with SessionLocal() as session:
        lib = await _make_library(session, tmp_path)
        await scan_library(session, lib)
        try:
            files = {
                f.name: f
                for f in (
                    await session.execute(
                        select(File).where(File.library_id == lib.id)
                    )
                ).scalars().all()
            }
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as c:
                # 200 全量 + HEAD
                mp4 = files["clip.mp4"]
                r = await c.get(f"/api/files/{mp4.id}/content")
                assert r.status_code == 200
                assert r.content == bytes(range(100))
                assert r.headers["accept-ranges"] == "bytes"
                assert "video/mp4" in r.headers["content-type"]

                rh = await c.head(f"/api/files/{mp4.id}/content")
                assert rh.status_code == 200
                assert rh.headers["content-length"] == "100"

                # Range 206
                rr = await c.get(
                    f"/api/files/{mp4.id}/content", headers={"Range": "bytes=10-19"}
                )
                assert rr.status_code == 206
                assert rr.headers["content-range"] == "bytes 10-19/100"
                assert rr.content == bytes(range(10, 20))

                # 后缀 Range
                rs = await c.get(
                    f"/api/files/{mp4.id}/content", headers={"Range": "bytes=-5"}
                )
                assert rs.status_code == 206
                assert rs.content == bytes(range(95, 100))

                # 非法 Range → 400
                rb = await c.get(
                    f"/api/files/{mp4.id}/content", headers={"Range": "bytes=abc"}
                )
                assert rb.status_code == 400

                # 文本 + 段落
                st = files["story.txt"]
                r = await c.get(f"/api/files/{st.id}/text")
                assert r.status_code == 200
                assert r.json()["encoding"] == "utf-8"
                assert r.json()["total_paragraphs"] == 2
                assert r.json()["paragraphs"][0] == "第一章 繁體測試"
                assert r.json()["simplify"] is False

                # 繁转简（查询覆盖）
                r = await c.get(f"/api/files/{st.id}/text", params={"simplify": "true"})
                assert r.json()["simplify"] is True
                assert "繁体测试" in r.json()["paragraphs"][0]

                # 编码自动检测
                gb = files["gbk.txt"]
                r = await c.get(f"/api/files/{gb.id}/text")
                assert r.json()["encoding"] == "gb18030"
                assert "简体中文" in r.json()["paragraphs"][0]

                # 非小说类型拒绝
                r = await c.get(f"/api/files/{mp4.id}/text")
                assert r.status_code == 400
        finally:
            await _cleanup(session, lib)


async def test_file_update_move_delete(tmp_path):
    (tmp_path / "a.txt").write_text("A", encoding="utf-8")
    (tmp_path / "b.txt").write_text("B", encoding="utf-8")

    async with SessionLocal() as session:
        lib = await _make_library(session, tmp_path)
        await scan_library(session, lib)
        try:
            a = (
                await session.execute(select(File).where(File.name == "a.txt"))
            ).scalar_one()
            b = (
                await session.execute(select(File).where(File.name == "b.txt"))
            ).scalar_one()
            session.add(
                Copy(
                    source_type="file", source_id=a.id,
                    kind="novel_excerpt", title="节选", params={},
                )
            )
            await session.commit()
            copy_id = (
                await session.execute(select(Copy.id).where(Copy.source_id == a.id))
            ).scalar_one()

            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as c:
                # 改名（展示名）/描述/favorite/simplify 不动物理文件
                r = await c.patch(
                    f"/api/files/{a.id}",
                    json={"name": "展示名", "description": "简介", "favorite": True,
                          "simplify": True},
                )
                assert r.status_code == 200
                assert r.json()["name"] == "展示名"
                assert r.json()["favorite"] is True
                assert r.json()["simplify"] is True
                assert (tmp_path / "a.txt").exists()

                # 移动物理文件 + 更新 path
                r = await c.patch(
                    f"/api/files/{a.id}", json={"path": "sub/a.txt"}
                )
                assert r.status_code == 200
                assert r.json()["path"] == "sub/a.txt"

                # 软删除：移出索引，副本标记 orphaned，磁盘保留
                r = await c.delete(f"/api/files/{a.id}")
                assert r.status_code == 200
                assert r.json()["deleted"] is True
                assert r.json()["physical"] is False
                assert r.json()["orphaned_copies"] == 1
                r = await c.get(f"/api/files/{a.id}")
                assert r.status_code == 404

                cp = (
                    await session.execute(select(Copy).where(Copy.id == copy_id))
                ).scalar_one()
                assert cp.orphaned is True

                # 物理删除
                r = await c.delete(f"/api/files/{b.id}", params={"physical": "true"})
                assert r.json()["physical"] is True
                assert not (tmp_path / "b.txt").exists()
        finally:
            # 清理移动后的临时文件与遗留副本
            moved = tmp_path / "sub" / "a.txt"
            if moved.exists():
                moved.unlink()
            sub = tmp_path / "sub"
            if sub.exists():
                sub.rmdir()
            await _cleanup(session, lib)
