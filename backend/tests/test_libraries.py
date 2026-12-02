from httpx import ASGITransport, AsyncClient

from app.main import app


async def test_library_crud(tmp_path):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        payload = {
            "name": "测试库",
            "root_uri": tmp_path.as_posix(),
            "protocol": "local",
        }
        r = await c.post("/api/libraries", json=payload)
        assert r.status_code == 201
        lib = r.json()
        assert lib["name"] == "测试库"
        lib_id = lib["id"]

        r = await c.get("/api/libraries")
        assert any(x["id"] == lib_id for x in r.json())

        r = await c.get(f"/api/libraries/{lib_id}")
        assert r.status_code == 200
        assert r.json()["id"] == lib_id

        r = await c.patch(f"/api/libraries/{lib_id}", json={"name": "改名库"})
        assert r.status_code == 200
        assert r.json()["name"] == "改名库"

        r = await c.post(f"/api/libraries/{lib_id}/sync")
        assert r.status_code == 202
        assert r.json()["task_id"]

        r = await c.delete(f"/api/libraries/{lib_id}")
        assert r.status_code == 204

        r = await c.get(f"/api/libraries/{lib_id}")
        assert r.status_code == 404
        assert r.json()["code"] == "not_found"


async def test_tree_and_ensure_file(tmp_path):
    """目录树实时读取文件系统 + 点开文件按需入库（不预扫描）。"""
    (tmp_path / "子目录").mkdir()
    (tmp_path / "a.txt").write_text("hello", encoding="utf-8")
    (tmp_path / "b.png").write_bytes(b"\x89PNG\r\n\x1a\n")  # 一个合法的 png 头
    (tmp_path / "子目录" / "c.md").write_text("# c", encoding="utf-8")

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        payload = {"name": "树库", "root_uri": tmp_path.as_posix(), "protocol": "local"}
        r = await c.post("/api/libraries", json=payload)
        assert r.status_code == 201
        lib_id = r.json()["id"]

        # 根目录 tree：应含 1 个目录、2 个文件，且文件尚无 file_id
        r = await c.get(f"/api/libraries/{lib_id}/tree")
        assert r.status_code == 200
        body = r.json()
        assert body["dirs"] == ["子目录"]
        file_names = {f["name"] for f in body["files"]}
        assert file_names == {"a.txt", "b.png"}
        assert all(f["file_id"] is None for f in body["files"])
        assert body["parent"] == ""

        # 进入子目录
        r = await c.get(f"/api/libraries/{lib_id}/tree", params={"path": "子目录"})
        assert r.status_code == 200
        assert r.json()["files"][0]["name"] == "c.md"
        assert r.json()["parent"] == ""

        # ensure-file 即时入库，返回稳定 file_id
        r = await c.post(
            f"/api/libraries/{lib_id}/ensure-file", json={"path": "a.txt"}
        )
        assert r.status_code == 200
        fid = r.json()["file_id"]
        assert r.json()["media_type"] in ("novel", "text", "other")

        # 再次 ensure 不重复建（created=False，file_id 一致）
        r = await c.post(
            f"/api/libraries/{lib_id}/ensure-file", json={"path": "a.txt"}
        )
        assert r.status_code == 200
        assert r.json()["created"] is False
        assert r.json()["file_id"] == fid

        # tree 现在 a.txt 带 file_id
        r = await c.get(f"/api/libraries/{lib_id}/tree")
        a = next(f for f in r.json()["files"] if f["name"] == "a.txt")
        assert a["file_id"] == fid

        # ensure 不存在的文件 → 404
        r = await c.post(
            f"/api/libraries/{lib_id}/ensure-file", json={"path": "不存在.txt"}
        )
        assert r.status_code == 404

        # 清理
        await c.delete(f"/api/libraries/{lib_id}")
