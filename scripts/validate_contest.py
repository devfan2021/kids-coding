#!/usr/bin/env python3
"""信息素养大赛题库独立校验器（占位）。

当前 data/contest/papers 为空时直接通过；有 JSON 时只做基础结构校验。
完整契约见 docs/contest-import-spec.md。
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from validate_common import SLUG_RE, unexpected_tags


def main() -> int:
    parser = argparse.ArgumentParser(description="信息素养大赛题库独立校验器（占位）")
    parser.add_argument("--data", default="data/contest/papers", help="信息素养题库 JSON 目录")
    args = parser.parse_args()
    root = Path(args.data)
    if not root.exists():
        print(f"目录不存在：{root}", file=sys.stderr)
        return 2
    files = sorted(root.glob("*.json"))
    if not files:
        print(f"{root} 暂无信息素养题库 JSON，跳过校验。")
        return 0

    errors: list[str] = []
    for path in files:
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{path}: JSON 解析失败：{exc}")
            continue
        paper = doc.get("paper") or {}
        slug = paper.get("slug", "")
        if not SLUG_RE.match(slug):
            errors.append(f"{path}: paper.slug 非法：{slug!r}")
        if paper.get("moduleCode", "contest") != "contest":
            errors.append(f"{path}: paper.moduleCode 必须为 contest")
        if not paper.get("groupCode"):
            errors.append(f"{path}: 缺少 paper.groupCode")
        if not paper.get("roundCode"):
            errors.append(f"{path}: 缺少 paper.roundCode")
        questions = doc.get("questions") or []
        if not questions:
            errors.append(f"{path}: questions 为空")
        for q in questions:
            for field in ("stemHtml", "analysisHtml"):
                bad = unexpected_tags(q.get(field, ""))
                if bad:
                    errors.append(f"{path}: 第 {q.get('no')} 题 {field} 含未支持标签 {bad}")

    if errors:
        print(f"信息素养校验失败，共 {len(errors)} 项：", file=sys.stderr)
        for err in errors:
            print(f"- {err}", file=sys.stderr)
        return 1
    print(f"信息素养校验通过：{len(files)} 套")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
