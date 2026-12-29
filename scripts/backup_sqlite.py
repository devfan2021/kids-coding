#!/usr/bin/env python3
"""SQLite 在线一致性热备份。

使用 SQLite 在线 Backup API（分步拷贝）替代 cp：
- 备份期间不长时间持有写锁，不阻塞正在进行的答题/交卷；
- 先写临时文件，完整性校验通过后再原子替换目标文件；
- 输出为标准 SQLite 数据库文件，可直接作为新库恢复。

用法：
  python3 scripts/backup_sqlite.py --source prisma/dev.db --dest backups/dev-20260101-030000.db
"""

from __future__ import annotations

import argparse
import os
import sqlite3
import sys
from pathlib import Path


def backup_database(source: Path, dest: Path, pages: int, sleep_sec: float) -> None:
    if not source.is_file():
        raise FileNotFoundError(f"源数据库不存在：{source}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(f".{dest.name}.tmp-{os.getpid()}")
    if tmp.exists():
        tmp.unlink()

    try:
        # 只读连接源库；busy_timeout 避免应用写入时立即失败
        src = sqlite3.connect(f"file:{source}?mode=ro", uri=True, timeout=30.0)
        try:
            src.execute("PRAGMA busy_timeout = 30000")
            dst = sqlite3.connect(str(tmp))
            try:
                # 分步拷贝：每步 256 页，步间短暂让出，减少对在线写入的阻塞
                src.backup(dst, pages=pages, sleep=sleep_sec)
                dst.commit()
                result = dst.execute("PRAGMA integrity_check").fetchone()
                if not result or result[0] != "ok":
                    raise RuntimeError(f"备份完整性校验失败：{result}")
            finally:
                dst.close()
        finally:
            src.close()
        os.replace(tmp, dest)
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


def main() -> int:
    parser = argparse.ArgumentParser(description="SQLite 在线一致性热备份")
    parser.add_argument("--source", required=True, help="源 SQLite 数据库路径")
    parser.add_argument("--dest", required=True, help="备份输出路径")
    parser.add_argument("--pages", type=int, default=256, help="每步拷贝页数（默认 256）")
    parser.add_argument("--sleep", type=float, default=0.02, help="每步之间让出秒数（默认 0.02）")
    args = parser.parse_args()

    try:
        backup_database(Path(args.source), Path(args.dest), max(args.pages, 1), max(args.sleep, 0.0))
    except Exception as exc:  # noqa: BLE001
        print(f"数据库备份失败：{exc}", file=sys.stderr)
        return 1
    print(f"数据库已在线备份：{args.dest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
