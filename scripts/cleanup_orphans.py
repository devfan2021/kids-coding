#!/usr/bin/env python3
"""清理 .uploads/ 中未被 Prisma 元数据引用的孤立文件。

默认只列出（--dry-run）；显式传 --apply 才真正删除。
用法：
  python3 scripts/cleanup_orphans.py --db prisma/dev.db --uploads .uploads
  python3 scripts/cleanup_orphans.py --db prisma/dev.db --uploads .uploads --apply
"""

from __future__ import annotations

import argparse
import os
import sqlite3
import sys
from pathlib import Path

# (目录名, 表名)
CATEGORIES = [
    ("scratch", "ScratchDraft"),
    ("scratch-submissions", "ScratchSubmission"),
    ("python", "PythonDraft"),
    ("python-submissions", "PythonSubmission"),
]


def default_db_path() -> Path:
    url = os.environ.get("DATABASE_URL", "")
    if url.startswith("file:"):
        raw = url[len("file:"):]
        p = Path(raw)
        return p if p.is_absolute() else Path("prisma") / p
    return Path("prisma/dev.db")


def referenced_keys(conn: sqlite3.Connection, table: str) -> set[str]:
    try:
        rows = conn.execute(f'SELECT "storageKey" FROM "{table}"').fetchall()
    except sqlite3.DatabaseError:
        return set()
    return {str(r[0]).replace("\\", "/") for r in rows if r[0]}


def scan_files(root: Path) -> dict[str, Path]:
    found: dict[str, Path] = {}
    if not root.is_dir():
        return found
    for dirpath, _dirnames, filenames in os.walk(root):
        for name in filenames:
            full = Path(dirpath) / name
            key = full.relative_to(root).as_posix()
            found[key] = full
    return found


def main() -> int:
    parser = argparse.ArgumentParser(description="清理 .uploads/ 孤立文件")
    parser.add_argument("--db", default=str(default_db_path()), help="SQLite 数据库路径")
    parser.add_argument("--uploads", default=".uploads", help="上传文件根目录")
    parser.add_argument("--apply", action="store_true", help="真正删除孤立文件（默认仅列出）")
    args = parser.parse_args()

    db_path = Path(args.db)
    uploads = Path(args.uploads)
    if not db_path.is_file():
        print(f"数据库不存在：{db_path}", file=sys.stderr)
        return 1
    if not uploads.is_dir():
        print(f"上传目录不存在：{uploads}")
        return 0

    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=30.0)
    try:
        total_orphans = 0
        total_missing = 0
        for dirname, table in CATEGORIES:
            root = uploads / dirname
            refs = referenced_keys(conn, table)
            files = scan_files(root)
            orphans = sorted(set(files) - refs)
            missing = sorted(refs - set(files))
            total_orphans += len(orphans)
            total_missing += len(missing)
            for key in orphans:
                if args.apply:
                    try:
                        files[key].unlink()
                    except OSError as exc:
                        print(f"删除失败 {files[key]}：{exc}", file=sys.stderr)
                print(f"[孤立] {dirname}/{key}")
            for key in missing:
                print(f"[缺失] {dirname}/{key}（数据库有元数据但文件不存在）", file=sys.stderr)
    finally:
        conn.close()

    mode = "已删除" if args.apply else "仅预览（加 --apply 删除）"
    print(f"孤立文件 {total_orphans} 个，缺失文件 {total_missing} 个；{mode}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
