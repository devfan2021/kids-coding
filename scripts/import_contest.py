#!/usr/bin/env python3
"""信息素养大赛题库导入器（占位）。

信息素养真题原文格式与导入契约尚未确定，当前不解析任何文档。
正式接入时请先完善 docs/contest-import-spec.md，再按「候选解析 -> 独立校验 -> 人工校对 -> 提升 data/contest/papers -> seed」流程实现。
"""

from __future__ import annotations

import argparse
import sys


def main() -> int:
    parser = argparse.ArgumentParser(description="信息素养大赛题库导入器（占位）")
    parser.add_argument("source", nargs="?", help="待解析的真题原文")
    parser.add_argument("--out", default=".import/contest", help="候选输出目录")
    args = parser.parse_args()
    if not args.source:
        parser.print_help()
        return 2
    print(
        "信息素养导入链路尚未实现：原文格式与契约待确认。\n"
        "请先阅读 docs/contest-import-spec.md，并参考 docs/exam-import-spec.md 的验收流程。",
        file=sys.stderr,
    )
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
