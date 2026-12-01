"""M7：格式转换服务单测。

媒体转换需真实 ffmpeg（CI/本机未必有），故聚焦不依赖 ffmpeg 的确定性逻辑：
- 预设定义 / 建议 / 校验
- 转换计划构建（novel 不经 ffmpeg、media 匹配、非法目标 400）
- 产物路径命名（新增不覆盖）
- 小说转换端到端（txt / md，产物落库 + format_convert 副本 + artifact 读取）
"""
import uuid

import pytest

from app.core.errors import BadRequestError
from app.services import convert as convert_svc
from app.services import ffmpeg

# ---------------- 预设 ----------------

class TestPresets:
    def test_list_all_and_filter(self):
        all_items = ffmpeg.list_presets()
        ids = {i["id"] for i in all_items}
        assert {"h264", "h265", "jpg", "png", "txt", "md"} <= ids
        video = ffmpeg.list_presets("video")
        assert {i["id"] for i in video} == {"h264", "h265"}
        assert all(i["media"] == "video" for i in video)

    def test_suggest_preset(self):
        assert ffmpeg.suggest_preset("video", "mov") == "h265"
        assert ffmpeg.suggest_preset("image", "png") == "png"
        assert ffmpeg.suggest_preset("image", "jpg") == "jpg"
        assert ffmpeg.suggest_preset("novel", "txt") == "txt"

    def test_get_preset_mismatch_rejected(self):
        with pytest.raises(BadRequestError):
            ffmpeg.get_preset("h264", "image")  # h264 不适用于 image


class TestConvertPlan:
    def test_video_plan_via_ffmpeg(self):
        plan = ffmpeg.build_convert_plan("video", "mov", preset="h265")
        assert plan["via_ffmpeg"] is True
        assert plan["preset"] == "h265"
        assert plan["target_ext"] == "mp4"
        assert len(plan["args"]) > 0

    def test_novel_plan_no_ffmpeg(self):
        plan = ffmpeg.build_convert_plan("novel", "txt", preset="md")
        assert plan["via_ffmpeg"] is False
        assert plan["target_ext"] == "md"

    def test_invalid_target_rejected(self):
        with pytest.raises(BadRequestError):
            ffmpeg.build_convert_plan("novel", "txt", preset="txt", to_ext="exe")


class TestOutputNaming:
    def _mk_lib(self, root, name="书名"):
        from app.models.library import Library

        return Library(name=name, root_uri=root.as_posix(), protocol="local")

    def _mk_file(self, lib, path):
        from app.models.file import File

        return File(
            library_id=lib.id, path=path, name=path.rsplit("/", 1)[-1],
            media_type="video", size=0,
        )

    def test_first_output_no_collision(self, tmp_path):
        lib = self._mk_lib(tmp_path)
        f = self._mk_file(lib, "movie.mp4")
        rel = convert_svc.plan_output_relpath(lib, f, preset="h265", target_ext="mp4")
        assert rel == "movie.h265.mp4"

    def test_collision_appends_index(self, tmp_path):
        (tmp_path / "movie.h265.mp4").write_bytes(b"existing")
        lib = self._mk_lib(tmp_path)
        f = self._mk_file(lib, "movie.mp4")
        rel = convert_svc.plan_output_relpath(lib, f, preset="h265", target_ext="mp4")
        assert rel == "movie.h265.1.mp4"



async def test_novel_convert_txt(tmp_path):
    """txt 源 → md/txt 转换：产物落库 + format_convert 副本 + artifact 可读。"""
    from sqlalchemy import delete

    from app.core.db import SessionLocal
    from app.models.copy import Copy
    from app.models.file import File
    from app.models.library import Library

    (tmp_path / "源文件.txt").write_text("第一段。\n\n第二段。\n", encoding="utf-8")

    async with SessionLocal() as session:
        lib = Library(name="convert-lib", root_uri=tmp_path.as_posix(), protocol="local")
        session.add(lib)
        await session.commit()
        await session.refresh(lib)
        f = File(
            library_id=lib.id, path="源文件.txt", name="源文件.txt",
            media_type="novel", size=0,
        )
        session.add(f)
        await session.commit()
        await session.refresh(f)

        try:
            # 转 md
            result = await convert_svc.convert_file(
                session, f.id, preset="md", progress_cb=None
            )
            assert result["target_ext"] == "md"
            assert result["copy_id"]
            artifact = result["artifact_path"]
            assert artifact.endswith(".md"), artifact
            # 产物确实落盘且内容正确
            md_path = tmp_path / artifact
            assert md_path.exists()
            md_text = md_path.read_text(encoding="utf-8")
            assert "第一段" in md_text and "第二段" in md_text

            # 副本已建、kind & artifact_path 正确
            copy = await session.get(Copy, uuid.UUID(result["copy_id"]))
            assert copy is not None
            assert copy.kind == "format_convert"
            assert copy.artifact_path == artifact

            # artifact 读取正确
            abs_path, mime, display = await convert_svc.read_artifact(
                session, copy.id
            )
            assert abs_path.endswith(artifact)
            assert "markdown" in mime or "text" in mime
            assert display.endswith(".md")

            # 再次转换（已存在同名产物）→ 自动加序号
            result2 = await convert_svc.convert_file(
                session, f.id, preset="md", progress_cb=None, to_ext="md"
            )
            assert result2["artifact_path"].endswith(".1.md"), result2["artifact_path"]
        finally:
            await session.execute(delete(Copy).where(Copy.root_file_id == f.id))
            await session.execute(delete(File).where(File.id == f.id))
            await session.execute(delete(Library).where(Library.id == lib.id))
            await session.commit()



async def test_novel_convert_txt_source(tmp_path):
    """txt 源 → txt（同名格式不同：源是 .txt 目标是 md 已测；此测纯 txt→txt 序号）。"""
    from sqlalchemy import delete

    from app.core.db import SessionLocal
    from app.models.copy import Copy
    from app.models.file import File
    from app.models.library import Library

    (tmp_path / "笔记.md").write_text("标题\n\n正文内容。\n", encoding="utf-8")

    async with SessionLocal() as session:
        lib = Library(name="convert-lib2", root_uri=tmp_path.as_posix(), protocol="local")
        session.add(lib)
        await session.commit()
        await session.refresh(lib)
        f = File(
            library_id=lib.id, path="笔记.md", name="笔记.md",
            media_type="novel", size=0,
        )
        session.add(f)
        await session.commit()
        await session.refresh(f)
        try:
            result = await convert_svc.convert_file(session, f.id, preset="txt")
            assert result["target_ext"] == "txt"
            out = tmp_path / result["artifact_path"]
            assert out.exists()
            assert "正文内容" in out.read_text(encoding="utf-8")
        finally:
            await session.execute(delete(Copy).where(Copy.root_file_id == f.id))
            await session.execute(delete(File).where(File.id == f.id))
            await session.execute(delete(Library).where(Library.id == lib.id))
            await session.commit()

# ---------------- M8: Skill zip 包 ----------------

class TestSkillBundle:
    def test_zip_structure_and_dynamic_url(self):
        import io
        import zipfile

        from app.services.skill_bundle import build_skill_zip

        data = build_skill_zip("http://example.com:8100")
        z = zipfile.ZipFile(io.BytesIO(data))
        names = set(z.namelist())
        assert {"SKILL.md", "mcp-config.json", "README.md"} <= names

        import json

        cfg = json.loads(z.read("mcp-config.json"))
        assert cfg["mcpServers"]["mix-reader"]["url"] == "http://example.com:8100/api/mcp"

        sk = z.read("SKILL.md").decode()
        assert "search_novels" in sk
        assert "create_excerpt_copy" in sk
        assert "禁止删除" in sk or "删除" in sk

    def test_zip_endpoint(self, tmp_path):
        from httpx import ASGITransport, AsyncClient

        from app.main import app

        async def go():
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
                r = await c.get("/api/skill/zip")
                assert r.status_code == 200
                assert "application/zip" in r.headers.get("content-type", "")
                assert len(r.content) > 100

        import asyncio

        asyncio.run(go())
