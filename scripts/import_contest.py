#!/usr/bin/env python3
"""信息素养大赛题库导入器（候选产物生成）。

用法：
    python3 scripts/import_contest.py <原始文件或 JSON> --kind mock \
      --group primary-high --year 2026 --tags "模拟卷,算法初步" \
      --out .import/contest

流程：
1. 解析/归一化：写入 <out>/<papers|drill|mock>/<slug>.json 与 <out>/media/<slug>/
2. 独立校验：自动调用 validate_contest，校验不通过时保留候选产物供排查
3. 人工校对后，再把 JSON 与 media 复制到 data/contest/<dir>/ 与 data/media/
4. 执行 `npm run db:seed`

当前支持：
- JSON：已按 docs/contest-import-spec.md 整理好的候选题目
- MHTML（.mht/.html）：复用 scripts/import_exam.py 解析后转为信息素养契约
- docx / PDF / 二进制 doc：等拿到样本后扩展解析分支
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from check_contest_source import check_source, format_report, load_existing
from validate_contest import validate_doc

DIR_NAME = {"real": "papers", "drill": "drill", "mock": "mock"}
GROUP_NAMES = {
    "primary-low": "小学低年级组",
    "primary-high": "小学高年级组",
    "junior": "初中组",
}
ROUND_NAMES = {
    "preliminary": "初赛",
    "semifinal": "复赛",
    "final": "决赛",
}


def split_tags(raw_values: list[str] | None) -> list[str]:
    tags: list[str] = []
    for raw in raw_values or []:
        for part in re.split(r"[,，、]", raw):
            tag = part.strip()
            if tag:
                tags.append(tag)
    return tags


def unique_tags(tags: list[str]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for tag in tags:
        tag = str(tag).strip()
        if tag and tag not in seen:
            seen.add(tag)
            out.append(tag)
    return out


def slugify_ascii(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s


def derive_slug(kind: str, paper: dict, source_stem: str) -> str:
    group = str(paper.get("groupCode") or "").strip()
    round_code = str(paper.get("roundCode") or "").strip()
    year = paper.get("year")
    set_code = str(paper.get("setCode") or "").strip()
    suffix = f"-{set_code}" if set_code and set_code != "1" else ""
    if kind == "real":
        if group and round_code and year:
            return f"contest-algo-{group}-{round_code}-{year}{suffix}"
    elif kind == "mock":
        if group and year:
            return f"contest-mock-{group}-{year}{suffix}"
    elif kind == "drill":
        base = slugify_ascii(source_stem)
        if base:
            if not base.startswith("contest-"):
                base = f"contest-drill-{base}"
            return base[:80].rstrip("-")
    # 无法从元信息推导时用源文件名兜底，要求用户显式给 --slug 更稳
    fallback = slugify_ascii(source_stem)
    if fallback:
        return f"contest-{kind}-{fallback}"[:80].rstrip("-")
    raise SystemExit(
        "无法自动生成 slug，请提供 --slug（只能使用小写字母、数字和连字符）"
    )


def infer_media_dir(source: Path, old_slug: str) -> Path | None:
    for base in [source.parent, *source.parent.parents]:
        candidate = base / "media" / old_slug
        if candidate.is_dir():
            return candidate
    return None


def normalize_doc(
    doc: dict,
    *,
    kind: str,
    args: argparse.Namespace,
    source: Path,
) -> tuple[dict, str | None]:
    paper = doc.setdefault("paper", {})
    if not isinstance(paper, dict):
        raise SystemExit("JSON 的 paper 字段必须是对象")
    old_slug = str(paper.get("slug") or "").strip()
    paper["moduleCode"] = "contest"
    paper["paperKind"] = kind

    if args.group:
        paper["groupCode"] = args.group
    if args.round:
        paper["roundCode"] = args.round
    if args.set_code is not None:
        paper["setCode"] = args.set_code
    if args.year is not None:
        paper["year"] = args.year
    if args.title:
        paper["title"] = args.title

    paper.setdefault("boardCode", "cie")
    paper.setdefault("subjectCode", "scratch")
    paper.setdefault("level", 0)
    paper.setdefault("month", 0)
    if kind == "drill" and not paper.get("year"):
        paper["year"] = 0
    paper.setdefault("source", "official" if kind == "real" else "original")
    paper.setdefault("status", "draft")

    if args.slug:
        slug = args.slug.strip()
    elif old_slug and (
        kind != "drill" or old_slug.startswith("contest-drill-")
    ):
        slug = old_slug
    else:
        slug = derive_slug(kind, paper, source.stem)
    paper["slug"] = slug

    tags = list(paper.get("tags") or [])
    if kind == "mock":
        defaults = ["模拟卷"]
        group = str(paper.get("groupCode") or "")
        if group:
            defaults.append(GROUP_NAMES.get(group, group))
        year = paper.get("year")
        if year:
            defaults.append(f"{year}年")
        tags = defaults + tags
    tags += split_tags(args.tags)
    paper["tags"] = unique_tags(tags)
    if kind in {"drill", "mock"} and not paper["tags"]:
        raise SystemExit(
            f"{kind} 类型必须提供 --tags（整体标签），方便后续按标签细分"
        )

    if kind == "real" and paper.get("month") is None:
        paper["month"] = 0
    return doc, old_slug if old_slug else None


def parse_mhtml(source: Path, out_root: Path, args: argparse.Namespace) -> tuple[dict, Path]:
    """复用考级 MHTML 解析器生成原始 JSON，再转成信息素养契约。"""
    script = Path(__file__).with_name("import_exam.py")
    tmp_parent = out_root / "_tmp"
    tmp_parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=tmp_parent) as tmp:
        tmp_path = Path(tmp)
        proc = subprocess.run(
            [sys.executable, str(script), str(source), "--out", str(tmp_path)],
            capture_output=True,
            text=True,
        )
        if proc.returncode != 0:
            sys.stderr.write(proc.stdout)
            sys.stderr.write(proc.stderr)
            raise SystemExit("import_exam.py 解析失败，未生成候选题库")
        candidates = sorted((tmp_path / "papers").glob("*.json"))
        if len(candidates) != 1:
            raise SystemExit(f"import_exam.py 未产出预期的 JSON：{candidates}")
        doc = json.loads(candidates[0].read_text(encoding="utf-8"))
        old_slug = str(doc.get("paper", {}).get("slug") or "")
        doc["paper"]["slug"] = ""
        media_dir = tmp_path / "media" / old_slug
        doc, _ = normalize_doc(doc, kind=args.kind, args=args, source=source)
        paper = doc["paper"]
        slug = paper["slug"]
        dest_media = out_root / "media" / slug
        if dest_media.exists():
            shutil.rmtree(dest_media)
        if media_dir.is_dir():
            shutil.copytree(media_dir, dest_media)
        paper.setdefault("extraction", {})
        paper["extraction"]["parser"] = "scripts/import_contest.py"
        paper["extraction"]["via"] = "scripts/import_exam.py"
        return doc, dest_media


def main() -> int:
    parser = argparse.ArgumentParser(description="信息素养大赛题库导入器（候选产物）")
    parser.add_argument("source", help="待解析的原始文件或结构化 JSON")
    parser.add_argument("--kind", choices=["real", "drill", "mock"], default="real")
    parser.add_argument("--out", default=".import/contest", help="候选输出根目录")
    parser.add_argument("--media", help="可选：题图目录（JSON 输入时指定源 media/<slug>）")
    parser.add_argument("--slug", help="覆盖 slug（小写字母/数字/连字符）")
    parser.add_argument("--group", choices=sorted(GROUP_NAMES))
    parser.add_argument("--round", choices=sorted(ROUND_NAMES))
    parser.add_argument("--year", type=int)
    parser.add_argument("--set", dest="set_code", help="同组同年度多套时的套别，如 1 / 2")
    parser.add_argument("--title")
    parser.add_argument(
        "--tags",
        action="append",
        help="整体标签，可重复传或逗号分隔，例如 --tags 图形化,算法初步",
    )
    parser.add_argument(
        "--allow-review",
        action="store_true",
        help="人工确认来源核对告警后继续解析",
    )
    args = parser.parse_args()

    source = Path(args.source)
    if not source.is_file():
        print(f"文件不存在：{source}", file=sys.stderr)
        return 2

    # 解析前强制核对：重复来源、改名/年份冲突、元数据缺失等需人工确认
    preflight = check_source(
        source,
        kind=args.kind,
        group=args.group,
        round_code=args.round,
        year=args.year,
        set_code=args.set_code,
        title=args.title,
        existing=load_existing(),
    )
    if not preflight["ok"]:
        print(format_report(preflight), file=sys.stderr)
        if not args.allow_review:
            print(
                "解析前核对未通过：请人工确认后再决定是否入库；确认无误可加 --allow-review 继续解析。",
                file=sys.stderr,
            )
            return 1
        print("已按 --allow-review 放行，继续解析。", file=sys.stderr)

    out_root = Path(args.out)
    out_dir = out_root / DIR_NAME[args.kind]
    out_dir.mkdir(parents=True, exist_ok=True)

    head = source.read_bytes()[:512]
    if source.suffix.lower() == ".json":
        try:
            doc = json.loads(source.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            print(f"JSON 解析失败：{exc}", file=sys.stderr)
            return 2
        old_slug = str((doc.get("paper") or {}).get("slug") or "")
        doc, old_slug = normalize_doc(doc, kind=args.kind, args=args, source=source)
        slug = doc["paper"]["slug"]
        dest_media = out_root / "media" / slug
        media_src = Path(args.media) if args.media else infer_media_dir(source, old_slug)
        if media_src and media_src.is_dir():
            if dest_media.exists():
                shutil.rmtree(dest_media)
            shutil.copytree(media_src, dest_media)
    elif head[:2] == b"PK" or head[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        print(
            "这是 docx / 二进制 doc，当前导入器尚未实现该分支；"
            "请提供实际样本后扩展 scripts/import_contest.py，或先在 Word 导出 MHTML 再导入。",
            file=sys.stderr,
        )
        return 2
    elif (
        source.suffix.lower() in {".mht", ".mhtml", ".html", ".htm"}
        or b"MIME-Version" in head
        or b"multipart" in head
    ):
        doc, _ = parse_mhtml(source, out_root, args)
        slug = doc["paper"]["slug"]
    else:
        print("无法识别的文件格式：当前支持结构化 JSON 与 MHTML(.mht/.html)", file=sys.stderr)
        return 2

    out_path = out_dir / f"{slug}.json"
    out_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    errors: list[str] = []
    validate_doc(doc, out_path, out_root, args.kind, errors)
    print(f"候选 JSON：{out_path}")
    print(f"题图目录：{out_root / 'media' / slug}")
    if errors:
        print(f"校验失败（{len(errors)} 项）：", file=sys.stderr)
        for err in errors:
            print(f"- {err}", file=sys.stderr)
        return 1
    print("信息素养候选校验通过；人工校对后再提升到 data/contest/ 与 data/media/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
