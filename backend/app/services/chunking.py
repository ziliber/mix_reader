"""文本切分：按段落优先、字符长度上限兜底。"""
from __future__ import annotations


def _paragraph_boundaries(text: str) -> list[tuple[int, int]]:
    """按换行切分为段落区间，且把分隔换行并入段尾，保证重建时保留结构。"""
    paras: list[tuple[int, int]] = []
    start = 0
    for i, ch in enumerate(text):
        if ch in "\n":
            # 并入当前段尾（含换行），形成连续区间
            paras.append((start, i + 1))
            start = i + 1
    if start < len(text):
        paras.append((start, len(text)))
    return paras


def split_text(text: str, chunk_size: int = 1000, chunk_overlap: int = 150) -> list[str]:
    """把长文本切分为块。

    策略：完整段落优先累加，达到 chunk_size 就收块；单段过长时按 chunk_size 硬切，
    相邻块保留 chunk_overlap 个字符的上下文重叠。
    """
    if not text:
        return []
    if chunk_size <= 0:
        return [text]

    paras = _paragraph_boundaries(text)
    chunks: list[str] = []
    current: list[str] = []
    current_len = 0

    def flush() -> None:
        nonlocal current, current_len
        if current:
            chunks.append("".join(current))
        # 重叠：保留 chunk_overlap 个字符（从上一个 chunk 末尾）
        tail = "".join(current)[-chunk_overlap:] if chunk_overlap > 0 else ""
        current = []
        current_len = 0
        if tail:
            current.append(tail)
            current_len = len(tail)

    for s, e in paras:
        para = text[s:e]
        if len(para) <= chunk_size:
            # 段落能放下就并入当前块
            if current and current_len + len(para) > chunk_size:
                flush()
            current.append(para)
            current_len += len(para)
            if current_len >= chunk_size:
                flush()
        else:
            # 超长段落硬切
            flush()
            start = 0
            while start < len(para):
                end = min(start + chunk_size, len(para))
                chunks.append(para[start:end])
                start = end - chunk_overlap if end - chunk_overlap > start else end

    flush()
    return [c for c in chunks if c.strip()]