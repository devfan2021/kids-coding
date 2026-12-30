#!/usr/bin/env python3
"""家长规划内容校验器。

用法：
    python3 scripts/validate_parent_plans.py --data data/parent
    python3 scripts/validate_parent_plans.py --data data/parent/plans

退出码：0=通过；1=校验失败；2=输入目录错误。
仅依赖 Python 标准库。契约见 docs/parent-module-design.md。
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path

from validate_common import SLUG_RE

MODULES = {"contest", "exam"}
SOURCES = {"user", "editorial", "official"}
CONTEST_GROUPS = {"primary-low", "primary-high", "junior"}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def is_nonempty_str(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def parse_date(value: object, path: Path, field: str, errors: list[str]) -> dt.date | None:
    if not isinstance(value, str) or not DATE_RE.match(value):
        errors.append(f"{path}: {field} 必须是 yyyy-mm-dd 格式")
        return None
    try:
        return dt.date.fromisoformat(value)
    except ValueError:
        errors.append(f"{path}: {field} 不是合法日期：{value!r}")
        return None


def validate_target(paper_module: str, target: object, path: Path, errors: list[str]) -> None:
    if not isinstance(target, dict):
        errors.append(f"{path}: missing or invalid target object")
        return
    if not is_nonempty_str(target.get("examName")):
        errors.append(f"{path}: target.examName 不能为空")
    year = target.get("year")
    if not isinstance(year, int) or isinstance(year, bool) or year <= 0:
        errors.append(f"{path}: target.year 必须是正整数：{year!r}")
    group = target.get("groupCode", "")
    if group not in (None, "") and not isinstance(group, str):
        errors.append(f"{path}: target.groupCode 必须是字符串")
    elif isinstance(group, str) and group:
        if paper_module == "contest" and group not in CONTEST_GROUPS:
            errors.append(f"{path}: target.groupCode 非法：{group!r}")
    for field in ("scope", "boardCode", "subjectCode"):
        value = target.get(field)
        if value is not None and not isinstance(value, str):
            errors.append(f"{path}: target.{field} 必须是字符串")
    level = target.get("level")
    if level is not None and (
        not isinstance(level, int) or isinstance(level, bool) or level <= 0
    ):
        errors.append(f"{path}: target.level 必须是正整数：{level!r}")


def validate_tags(tags: object, path: Path, errors: list[str]) -> None:
    if not isinstance(tags, list):
        errors.append(f"{path}: tags 必须是字符串数组")
        return
    seen: set[str] = set()
    for item in tags:
        if not isinstance(item, str) or not item.strip():
            errors.append(f"{path}: tags 不能包含空值或非字符串：{item!r}")
            continue
        tag = item.strip()
        if tag in seen:
            errors.append(f"{path}: tags 存在重复标签：{tag!r}")
        seen.add(tag)


def validate_links(links: object, path: Path, errors: list[str]) -> None:
    if not isinstance(links, list):
        errors.append(f"{path}: practiceLinks 必须是数组")
        return
    for idx, link in enumerate(links, 1):
        if not isinstance(link, dict):
            errors.append(f"{path}: 第 {idx} 个 practiceLinks 不是对象")
            continue
        if not is_nonempty_str(link.get("label")):
            errors.append(f"{path}: practiceLinks[{idx}].label 不能为空")
        href = link.get("href")
        if not isinstance(href, str) or not href.startswith("/") or href.startswith("//"):
            errors.append(f"{path}: practiceLinks[{idx}].href 必须是以 / 开头的站内路径：{href!r}")
        elif re.search(r"\s", href):
            errors.append(f"{path}: practiceLinks[{idx}].href 不能包含空白：{href!r}")
        note = link.get("note")
        if note is not None and not isinstance(note, str):
            errors.append(f"{path}: practiceLinks[{idx}].note 必须是字符串")


def validate_sections(sections: object, path: Path, errors: list[str]) -> None:
    if sections is None:
        return
    if not isinstance(sections, list):
        errors.append(f"{path}: sections 必须是数组")
        return
    seen_ids: set[str] = set()
    for idx, section in enumerate(sections, 1):
        if not isinstance(section, dict):
            errors.append(f"{path}: 第 {idx} 个 section 不是对象")
            continue
        section_id = section.get("id")
        if not isinstance(section_id, str) or not SLUG_RE.match(section_id):
            errors.append(f"{path}: 第 {idx} 个 section id 非法：{section_id!r}")
        elif section_id in seen_ids:
            errors.append(f"{path}: section id 重复：{section_id}")
        else:
            seen_ids.add(section_id)
        if not is_nonempty_str(section.get("title")):
            errors.append(f"{path}: 第 {idx} 个 section title 不能为空")
        items = section.get("items")
        if not isinstance(items, list) or not items:
            errors.append(f"{path}: 第 {idx} 个 section items 必须是非空数组")
            continue
        for item_idx, item in enumerate(items, 1):
            if not is_nonempty_str(item):
                errors.append(
                    f"{path}: 第 {idx} 个 section 第 {item_idx} 条 items 必须是非空字符串"
                )


def validate_stages(stages: object, path: Path, errors: list[str]) -> None:
    if not isinstance(stages, list) or not stages:
        errors.append(f"{path}: stages 必须是非空数组")
        return
    seen_ids: set[str] = set()
    ranges: list[tuple[dt.date, dt.date, str]] = []
    for idx, stage in enumerate(stages, 1):
        if not isinstance(stage, dict):
            errors.append(f"{path}: 第 {idx} 个阶段不是对象")
            continue
        stage_id = stage.get("id")
        if not isinstance(stage_id, str) or not SLUG_RE.match(stage_id):
            errors.append(f"{path}: 第 {idx} 个阶段 id 非法：{stage_id!r}")
        elif stage_id in seen_ids:
            errors.append(f"{path}: 阶段 id 重复：{stage_id}")
        else:
            seen_ids.add(stage_id)
        if not is_nonempty_str(stage.get("period")):
            errors.append(f"{path}: 第 {idx} 个阶段 period 不能为空")
        if not is_nonempty_str(stage.get("focus")):
            errors.append(f"{path}: 第 {idx} 个阶段 focus 不能为空")
        title = stage.get("title")
        if title is not None and not is_nonempty_str(title):
            errors.append(f"{path}: 第 {idx} 个阶段 title 必须是非空字符串")

        start_raw = stage.get("startDate")
        end_raw = stage.get("endDate")
        if bool(start_raw) != bool(end_raw):
            errors.append(f"{path}: 第 {idx} 个阶段 startDate 与 endDate 必须同时填写或同时省略")
            continue
        if start_raw and end_raw:
            start = parse_date(start_raw, path, f"第 {idx} 个阶段 startDate", errors)
            end = parse_date(end_raw, path, f"第 {idx} 个阶段 endDate", errors)
            if start and end:
                if start > end:
                    errors.append(f"{path}: 第 {idx} 个阶段 startDate 晚于 endDate")
                else:
                    ranges.append((start, end, str(stage_id or f"#{idx}")))

    ranges.sort(key=lambda item: (item[0], item[1]))
    for prev, cur in zip(ranges, ranges[1:]):
        if cur[0] <= prev[1]:
            errors.append(
                f"{path}: 阶段日期重叠：{prev[2]}（{prev[0]}~{prev[1]}）与 {cur[2]}（{cur[0]}~{cur[1]}）"
            )


def validate_doc(doc: object, path: Path, errors: list[str]) -> str | None:
    if not isinstance(doc, dict):
        errors.append(f"{path}: JSON 顶层必须是对象")
        return None

    slug = doc.get("slug")
    if not isinstance(slug, str) or not SLUG_RE.match(slug):
        errors.append(f"{path}: slug 非法：{slug!r}")
        slug = None
    elif path.stem != slug:
        errors.append(f"{path}: 文件名 {path.stem!r} 与 slug {slug!r} 不一致")

    module = doc.get("moduleCode")
    if module not in MODULES:
        errors.append(f"{path}: moduleCode 非法：{module!r}")
        module = None

    if not is_nonempty_str(doc.get("title")):
        errors.append(f"{path}: title 不能为空")
    if not is_nonempty_str(doc.get("summary")):
        errors.append(f"{path}: summary 不能为空")

    validate_target(str(module or ""), doc.get("target"), path, errors)
    validate_tags(doc.get("tags"), path, errors)

    source = doc.get("source")
    if source not in SOURCES:
        errors.append(f"{path}: source 非法：{source!r}")

    updated_at = doc.get("updatedAt")
    if not isinstance(updated_at, str) or not DATE_RE.match(updated_at):
        errors.append(f"{path}: updatedAt 必须是 yyyy-mm-dd 格式：{updated_at!r}")
    else:
        try:
            dt.date.fromisoformat(updated_at)
        except ValueError:
            errors.append(f"{path}: updatedAt 不是合法日期：{updated_at!r}")

    validate_sections(doc.get("sections"), path, errors)
    validate_stages(doc.get("stages"), path, errors)
    validate_links(doc.get("practiceLinks"), path, errors)
    return slug if isinstance(slug, str) else None


def resolve_plan_dir(root: Path) -> Path:
    if (root / "plans").is_dir():
        return root / "plans"
    return root


def main() -> int:
    parser = argparse.ArgumentParser(description="家长规划内容校验器")
    parser.add_argument(
        "--data",
        default="data/parent",
        help="家长规划根目录（含 plans/）或直接指向 plans 目录",
    )
    args = parser.parse_args()
    root = Path(args.data)
    if not root.is_dir():
        print(f"目录不存在：{root}", file=sys.stderr)
        return 2
    plan_dir = resolve_plan_dir(root)
    files = sorted(plan_dir.glob("*.json"))
    if not files:
        print(f"{plan_dir} 暂无家长规划 JSON，跳过校验。")
        return 0

    errors: list[str] = []
    seen_slugs: dict[str, Path] = {}
    for path in files:
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{path}: JSON 解析失败：{exc}")
            continue
        slug = validate_doc(doc, path, errors)
        if slug:
            if slug in seen_slugs:
                errors.append(
                    f"{path}: slug {slug!r} 与 {seen_slugs[slug]} 重复"
                )
            else:
                seen_slugs[slug] = path

    if errors:
        print(f"家长规划校验失败，共 {len(errors)} 项：", file=sys.stderr)
        for err in errors:
            print(f"- {err}", file=sys.stderr)
        return 1
    print(f"家长规划校验通过：{len(files)} 份")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
