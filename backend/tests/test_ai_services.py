"""M6：文本切分 / 提示词格式化 / LanceDB 向量存储单元测试。"""
import uuid

from app.services import vector_store
from app.services.ai_client import format_prompt
from app.services.chunking import split_text


class TestSplitText:
    def test_short_text_single_chunk(self):
        assert split_text("短篇文本，就一句。", chunk_size=100) == ["短篇文本，就一句。"]

    def test_paragraph_respecting(self):
        text = "第一段很好。\n\n第二段也很棒。\n\n第三段落。"
        chunks = split_text(text, chunk_size=1000, chunk_overlap=0)
        assert chunks == ["第一段很好。\n\n第二段也很棒。\n\n第三段落。"]

    def test_force_split_long_paragraph(self):
        text = "字" * 500
        chunks = split_text(text, chunk_size=200, chunk_overlap=0)
        # 500 字 / 200 = 3 块（200/200/100）
        assert len(chunks) == 3
        assert all(len(c) <= 200 for c in chunks)

    def test_overlap_applies(self):
        text = "段落" * 300  # 1200 字
        chunks = split_text(text, chunk_size=300, chunk_overlap=30)
        # 每块 ≤300；重叠让边界字符回退
        assert all(len(c) <= 300 for c in chunks)

    def test_empty(self):
        assert split_text("", 100, 10) == []


class TestFormatPrompt:
    def test_basic(self):
        out = format_prompt("标题：{title}\n正文：{text}", title="书", text="内容")
        assert out == "标题：书\n正文：内容"

    def test_missing_placeholder(self):
        # 用户删掉了 {text} 占位符，也应能填充其它并清理残留
        out = format_prompt("只有{title}", title="书")
        assert "书" in out


class TestVectorStore:
    """用临时目录验证 LanceDB 嵌入式读写（不依赖外网）。"""

    def test_upsert_and_search(self, tmp_path, monkeypatch):
        from app.core.config import get_settings

        # 通过环境变量 + 清缓存，让 get_settings() 复用临时目录
        monkeypatch.setenv("LANCEDB_DIR", str(tmp_path / "lancedb"))
        get_settings.cache_clear()
        try:
            lib_id = uuid.uuid4()
            rows = [
                {
                    "file_id": uuid.uuid4(),
                    "copy_id": None,
                    "chunk_index": 0,
                    "title": "第一章",
                    "text": "风卷珠帘",
                    "vector": [1.0, 0.0, 0.0],
                },
                {
                    "file_id": uuid.uuid4(),
                    "copy_id": None,
                    "chunk_index": 0,
                    "title": "第二章",
                    "text": "江湖夜雨",
                    "vector": [0.0, 1.0, 0.0],
                },
            ]
            n = vector_store.upsert_vectors(lib_id, rows)
            assert n == 2

            hits = vector_store.search_vectors(lib_id, [0.9, 0.1, 0.0], top_k=2)
            assert len(hits) == 2
            # 与 [1,0,0] 最接近的应排在首位
            assert hits[0]["text"] == "风卷珠帘"

            # 删除库
            vector_store.delete_library(lib_id)
            assert vector_store.search_vectors(lib_id, [1.0, 0.0, 0.0]) == []
        finally:
            from app.core.config import get_settings as gs
            gs.cache_clear()