#!/usr/bin/env python3
"""信息素养大赛题库独立校验器。

用法：
    python3 scripts/validate_contest.py --data data/contest
    python3 scripts/validate_contest.py --data data/contest/papers
    python3 scripts/validate_contest.py --data .import/run --kind mock

退出码：0=通过；1=校验失败；2=输入目录错误。
仅依赖 Python 标准库。契约见 docs/contest-import-spec.md。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from validate_common import (
    SAFE_FILE_RE,
    SLUG_RE,
    image_refs,
    unexpected_tags,
)

KINDS = {"real", "drill", "mock"}
DIR_KINDS = {"papers": "real", "drill": "drill", "mock": "mock"}
GROUPS = {"primary-low", "primary-high", "junior"}
ROUNDS = {"preliminary", "semifinal", "final"}
QUESTION_TYPES = {"single", "multiple", "judge", "coding"}
IMG_SRC_RE = re.compile(r'<img[^>]*src="([^"]+)"', re.I)


def collect_targets(root: Path, forced_kind: str | None) -> list[tuple[Path, str | None]]:
    """返回 (文件路径, 目录默认 paperKind) 列表。"""
    if root.name in DIR_KINDS:
        return [(p, forced_kind or DIR_KINDS[root.name]) for p in sorted(root.glob("*.json"))]
    subdirs = [root / name for name in ("papers", "drill", "mock") if (root / name).is_dir()]
    if subdirs:
        targets: list[tuple[Path, str | None]] = []
        for sub in subdirs:
            kind = forced_kind or DIR_KINDS[sub.name]
            targets.extend((p, kind) for p in sorted(sub.glob("*.json")))
        return targets
    return [(p, forced_kind) for p in sorted(root.glob("*.json"))]


def find_media_dir(file_path: Path, root: Path, slug: str) -> Path | None:
    """从题库文件所在目录向上查找 data/media/<slug>。"""
    for base in [root, *root.parents, file_path.parent, *file_path.parent.parents]:
        candidate = base / "media" / slug
        if candidate.is_dir():
            return candidate
    return None


def validate_tags(paper: dict, kind: str, path: Path, errors: list[str]) -> None:
    raw = paper.get("tags", [])
    if not isinstance(raw, list):
        errors.append(f"{path}: paper.tags 必须是字符串数组")
        return
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in raw:
        if not isinstance(item, str):
            errors.append(f"{path}: paper.tags 只能包含字符串：{item!r}")
            continue
        tag = item.strip()
        if not tag:
            errors.append(f"{path}: paper.tags 不能包含空标签")
            continue
        if tag in seen:
            errors.append(f"{path}: paper.tags 存在重复标签：{tag!r}")
            continue
        seen.add(tag)
        cleaned.append(tag)
    if kind in {"drill", "mock"} and not cleaned:
        errors.append(f"{path}: {kind} 类型必须提供非空 paper.tags")


def referenced_images(questions: list[dict]) -> set[str]:
    refs: set[str] = set()
    for q in questions:
        if not isinstance(q, dict):
            continue
        for img in q.get("images") or []:
            if isinstance(img, str) and img:
                refs.add(img)
        for opt in q.get("options") or []:
            if isinstance(opt, dict) and opt.get("image"):
                refs.add(str(opt["image"]))
        for field in ("stemHtml", "analysisHtml"):
            refs.update(image_refs(str(q.get(field) or "")))
    return refs


def validate_doc(doc: dict, path: Path, root: Path, default_kind: str | None, errors: list[str]) -> None:
    paper = doc.get("paper")
    if not isinstance(paper, dict):
        errors.append(f"{path}: 缺少 paper 对象")
        return
    questions = doc.get("questions")
    if not isinstance(questions, list):
        errors.append(f"{path}: 缺少 questions 数组")
        questions = []

    slug = paper.get("slug", "")
    if not isinstance(slug, str) or not SLUG_RE.match(slug):
        errors.append(f"{path}: paper.slug 非法：{slug!r}")
    if paper.get("moduleCode", "contest") != "contest":
        errors.append(f"{path}: paper.moduleCode 必须为 contest")

    kind_raw = paper.get("paperKind", default_kind or "real")
    kind = str(kind_raw)
    if kind not in KINDS:
        errors.append(f"{path}: paper.paperKind 非法：{kind_raw!r}，仅支持 real / drill / mock")
        kind = "real"
    elif default_kind and default_kind != kind:
        errors.append(f"{path}: paper.paperKind={kind!r} 与所在目录类型 {default_kind!r} 不一致")

    validate_tags(paper, kind, path, errors)

    group = paper.get("groupCode", "")
    if kind == "real":
        if not group:
            errors.append(f"{path}: 真题缺少 paper.groupCode")
        elif group not in GROUPS:
            errors.append(f"{path}: paper.groupCode 非法：{group!r}")
        round_code = paper.get("roundCode", "")
        if not round_code:
            errors.append(f"{path}: 真题缺少 paper.roundCode")
        elif round_code not in ROUNDS:
            errors.append(f"{path}: paper.roundCode 非法：{round_code!r}")
    elif kind == "mock":
        if not group:
            errors.append(f"{path}: 模拟题缺少 paper.groupCode")
        elif group not in GROUPS:
            errors.append(f"{path}: paper.groupCode 非法：{group!r}")
        round_code = paper.get("roundCode", "")
        if round_code and round_code not in ROUNDS:
            errors.append(f"{path}: paper.roundCode 非法：{round_code!r}")
    elif group and group not in GROUPS:
        errors.append(f"{path}: paper.groupCode 非法：{group!r}")
    if kind == "drill" and paper.get("roundCode"):
        # 刷题集不要求赛程，但若填写也应合法，避免脏数据进入筛选
        if paper["roundCode"] not in ROUNDS:
            errors.append(f"{path}: paper.roundCode 非法：{paper['roundCode']!r}")

    year = paper.get("year")
    if not isinstance(year, int) or isinstance(year, bool):
        if kind == "drill" and (year is None or year == 0):
            pass
        else:
            errors.append(f"{path}: paper.year 必须是整数：{year!r}")
    elif year < 0:
        errors.append(f"{path}: paper.year 不能为负数")
    elif kind in {"real", "mock"} and year <= 0:
        errors.append(f"{path}: {kind} 类型 paper.year 必须为正整数")

    if not isinstance(paper.get("title"), str) or not paper.get("title", "").strip():
        errors.append(f"{path}: 缺少 paper.title")
    duration = paper.get("durationMin", 60)
    if not isinstance(duration, int) or duration <= 0:
        errors.append(f"{path}: paper.durationMin 必须是正整数")
    total = paper.get("totalScore")
    if total is not None and (not isinstance(total, int) or total < 0):
        errors.append(f"{path}: paper.totalScore 必须是非负整数")

    if not questions:
        errors.append(f"{path}: questions 为空")
    seen_nos: set[int] = set()
    for idx, q in enumerate(questions, 1):
        if not isinstance(q, dict):
            errors.append(f"{path}: 第 {idx} 个题目不是对象")
            continue
        no = q.get("no")
        if not isinstance(no, int) or isinstance(no, bool) or no <= 0:
            errors.append(f"{path}: 第 {idx} 题 no 非法：{no!r}")
            label = f"#{idx}"
        else:
            label = f"第 {no} 题"
            if no in seen_nos:
                errors.append(f"{path}: 题号重复：{no}")
            seen_nos.add(no)
        if q.get("type") not in QUESTION_TYPES:
            errors.append(f"{path}: {label} type 非法：{q.get('type')!r}")
        score = q.get("score")
        if not isinstance(score, int) or isinstance(score, bool) or score < 0:
            errors.append(f"{path}: {label} score 必须是非负整数：{score!r}")
        for field in ("stemHtml", "analysisHtml"):
            bad = unexpected_tags(str(q.get(field) or ""))
            if bad:
                errors.append(f"{path}: {label} {field} 含未支持标签 {bad}")
        for field in ("stem", "analysis"):
            if field in q and not isinstance(q[field], str):
                errors.append(f"{path}: {label} {field} 必须是字符串")
        options = q.get("options", [])
        if options is not None and not isinstance(options, list):
            errors.append(f"{path}: {label} options 必须是数组")

    # 题图引用检查：能找到 media/<slug> 时必须存在，找不到但引用了图片也报错
    refs = referenced_images(questions)
    for img in sorted(refs):
        if not SAFE_FILE_RE.match(img):
            errors.append(f"{path}: 非法图片文件名：{img!r}")
    if refs:
        media_dir = find_media_dir(path, root, slug) if slug else None
        if media_dir is None:
            errors.append(
                f"{path}: 引用了 {len(refs)} 张图片，但找不到 media/{slug}/ 目录"
            )
        else:
            for img in sorted(refs):
                if SAFE_FILE_RE.match(img) and not (media_dir / img).is_file():
                    errors.append(f"{path}: 缺少题图 {slug}/{img}")


def main() -> int:
    parser = argparse.ArgumentParser(description="信息素养大赛题库独立校验器")
    parser.add_argument(
        "--data",
        default="data/contest",
        help="信息素养题库根目录（含 papers/drill/mock）或单个类型目录",
    )
    parser.add_argument(
        "--kind",
        choices=sorted(KINDS),
        help="覆盖目录默认 paperKind（用于临时候选目录）",
    )
    args = parser.parse_args()
    root = Path(args.data)
    if not root.exists():
        print(f"目录不存在：{root}", file=sys.stderr)
        return 2
    targets = collect_targets(root, args.kind)
    if not targets:
        print(f"{root} 暂无信息素养题库 JSON，跳过校验。")
        return 0

    errors: list[str] = []
    count = 0
    for path, default_kind in targets:
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{path}: JSON 解析失败：{exc}")
            continue
        if not isinstance(doc, dict):
            errors.append(f"{path}: JSON 顶层必须是对象")
            continue
        count += 1
        validate_doc(doc, path, root, default_kind, errors)

    if errors:
        print(f"信息素养校验失败，共 {len(errors)} 项：", file=sys.stderr)
        for err in errors:
            print(f"- {err}", file=sys.stderr)
        return 1
    print(f"信息素养校验通过：{count} 套")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
