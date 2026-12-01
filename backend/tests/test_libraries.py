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
