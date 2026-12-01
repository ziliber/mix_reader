from sqlalchemy import delete, select

from app.core.db import SessionLocal
from app.models.file import File
from app.models.library import Library
from app.services.scanner import scan_library


async def _cleanup(session, library_id):
    await session.execute(delete(File).where(File.library_id == library_id))
    await session.execute(delete(Library).where(Library.id == library_id))
    await session.commit()


async def test_scan_inserts_and_marks_missing(tmp_path):
    (tmp_path / "a.txt").write_text("hello", encoding="utf-8")
    (tmp_path / "b.md").write_text("# md", encoding="utf-8")
    (tmp_path / "img.png").write_bytes(b"\x89PNG\r\n\x1a\n")
    (tmp_path / "movie.mp4").write_bytes(b"\x00" * 100)
    (tmp_path / "skip.exe").write_bytes(b"\x00")  # 不支持的类型应被排除

    async with SessionLocal() as session:
        lib = Library(name="扫描", root_uri=tmp_path.as_posix(), protocol="local")
        session.add(lib)
        await session.commit()
        await session.refresh(lib)

        result = await scan_library(session, lib)
        assert result["scanned"] == 4

        files = (
            await session.execute(select(File).where(File.library_id == lib.id))
        ).scalars().all()
        assert len(files) == 4
        media_types = {f.name: f.media_type for f in files}
        assert media_types["a.txt"] == "novel"
        assert media_types["b.md"] == "novel"
        assert media_types["img.png"] == "image"
        assert media_types["movie.mp4"] == "video"

        # 幂等：再次扫描不产生重复记录
        await scan_library(session, lib)
        files = (
            await session.execute(select(File).where(File.library_id == lib.id))
        ).scalars().all()
        assert len(files) == 4

        # 删除源文件后再扫描：标记 missing，不删除记录
        (tmp_path / "a.txt").unlink()
        await scan_library(session, lib)
        files = {
            f.name: f
            for f in (
                await session.execute(select(File).where(File.library_id == lib.id))
            ).scalars().all()
        }
        assert files["a.txt"].missing is True

        await _cleanup(session, lib.id)
