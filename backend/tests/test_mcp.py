"""M8：MCP Server 工具集集成测试。

使用 mcp SDK 的进程内 Client（官方推荐测试方式），验证：
- 工具枚举（11 个，只读 + 仅新建副本/写元数据 分类）
- 只读工具：search_novels / get_file / task_status（空库/无效 id 安全）
- 写工具：describe_file（写文件元数据）、create_excerpt_copy（新建副本）、
  tag_copy（打标签）
"""
import json

import pytest

from app.main import _MCP  # 模块级 MCPServer（若 mcp 未装则为 None）


@pytest.mark.asyncio
async def test_tool_list_includes_core():
    if _MCP is None:
        pytest.skip("mcp SDK 未安装")
    from mcp import Client

    async with Client(_MCP) as client:
        r = await client.list_tools()
        tools = getattr(r, "tools", r)
        names = [t.name for t in tools]
        assert "search_novels" in names
        assert "find_by_tag" in names
        assert "get_file" in names
        assert "list_copies" in names
        assert "search_vector" in names
        assert "task_status" in names
        assert "create_excerpt_copy" in names
        assert "create_edit_copy" in names
        assert "create_convert_copy" in names
        assert "describe_file" in names
        assert "tag_copy" in names
        # 明确不提供越权工具
        assert "delete_file" not in names
        assert "delete_copy" not in names
        assert "rename" not in names


async def _mk_file(tmp_path, tag_prefix=""):
    """建一个隔离的临时库+文件。返回 (lib_id, file_id, cleanup_fn)。"""
    from app.core.db import SessionLocal
    from app.models.copy import Copy
    from app.models.file import File
    from app.models.library import Library
    from app.models.organization import Tag, Tagging

    (tmp_path / "a.txt").write_text("测试内容", encoding="utf-8")
    lib_id = None
    async with SessionLocal() as session:
        lib = Library(
            name=f"mcp-lib-{tag_prefix or 'x'}",
            root_uri=tmp_path.as_posix(), protocol="local",
        )
        session.add(lib)
        await session.commit()
        await session.refresh(lib)
        lib_id = str(lib.id)
        f = File(library_id=lib.id, path="a.txt", name="a.txt", media_type="novel")
        session.add(f)
        await session.commit()
        await session.refresh(f)

    async def cleanup():
        from sqlalchemy import delete

        async with SessionLocal() as session:
            await session.execute(
                delete(Copy).where(Copy.root_file_id == f.id)
            )
            await session.execute(delete(File).where(File.library_id == lib.id))
            await session.execute(delete(Tagging).where(Tagging.target_id == f.id))
            await session.execute(delete(Library).where(Library.id == lib.id))
            await session.execute(delete(Tag).where(Tag.name == tag_prefix))
            await session.commit()

    return lib_id, str(f.id), cleanup


@pytest.mark.asyncio
async def test_write_tools_and_read(tmp_path):
    if _MCP is None:
        pytest.skip("mcp SDK 未安装")
    from mcp import Client

    tag = "mcp-tag-test"
    _, fid, cleanup = await _mk_file(tmp_path, tag)
    try:
        async with Client(_MCP) as client:
            # 写描述
            res = await client.call_tool("describe_file", {"file_id": fid, "description": "大纲B"})
            payload = json.loads(res.structured_content["result"])
            assert payload["description"] == "大纲B"

            # 新建选段副本
            res = await client.call_tool(
                "create_excerpt_copy", {"file_id": fid, "text": "第一章", "title": "选段"}
            )
            copy = json.loads(res.structured_content["result"])
            assert copy["kind"] == "novel_excerpt"
            assert copy["root_file_id"] == fid

            # 打标签
            res = await client.call_tool(
                "tag_copy", {"target_type": "file", "target_id": fid, "tag_name": tag}
            )
            tagres = json.loads(res.structured_content["result"])
            assert tagres["tagged"] is True

            # 只读：按标签检索该文件
            res = await client.call_tool("search_novels", {"tag": tag})
            search = json.loads(res.structured_content["result"])
            assert any(f2["id"] == fid for f2 in search.get("items", []))

            # 只读：get_file
            res = await client.call_tool("get_file", {"file_id": fid})
            info = json.loads(res.structured_content["result"])
            assert info["name"] == "a.txt"
            assert info["description"] == "大纲B"
    finally:
        await cleanup()


@pytest.mark.asyncio
async def test_invalid_inputs_do_not_crash():
    if _MCP is None:
        pytest.skip("mcp SDK 未安装")
    import uuid

    from mcp import Client

    async with Client(_MCP) as client:
        # 不存在的 file id → 返回 json error，不抛网络层异常
        missing = str(uuid.uuid4())
        res = await client.call_tool("get_file", {"file_id": missing})
        out = json.loads(res.structured_content["result"])
        assert "error" in out

        # task_status 无效 id
        res = await client.call_tool("task_status", {"task_id": str(uuid.uuid4())})
        out = json.loads(res.structured_content["result"])
        assert "error" in out

        # 非法 target_type → 拒绝
        res = await client.call_tool(
            "tag_copy", {"target_type": "delete", "target_id": missing, "tag_name": "x"}
        )
        out = json.loads(res.structured_content["result"])
        assert "error" in out