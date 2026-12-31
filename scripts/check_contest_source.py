#!/usr/bin/env python3
"""信息素养题库解析前来源核对。

用法：
    python3 scripts/check_contest_source.py "<原始文件>" \
      [--kind real|drill|mock] [--group ...] [--round ...] [--year ...] [--set ...] [--title ...]

退出码：0=通过；1=需人工核对；2=输入错误。
仅依赖 Python 标准库。核对项见 docs/contest-import-spec.md。
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from datetime import date
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_ROOT = ROOT / "data" / "contest"
KIND_DIRS = {"real": "papers", "drill": "drill", "mock": "mock"}
CN_NUM = {
    "一": 1,
    "二": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9,
    "十": 10,
}


def normalize_text(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text or "")
    text = html.unescape(text)
    text = re.sub(r"[^0-9A-Za-z\u4e00-\u9fff]+", "", text)
    return text.lower()


def cn_to_int(raw: str) -> str:
    raw = raw.strip()
    if raw.isdigit():
        return str(int(raw))
    if raw in CN_NUM:
        return str(CN_NUM[raw])
    if raw.startswith("十") and len(raw) == 2 and raw[1] in CN_NUM:
        return str(10 + CN_NUM[raw[1]])
    if raw.endswith("十") and len(raw) == 2 and raw[0] in CN_NUM:
        return str(CN_NUM[raw[0]] * 10)
    if len(raw) == 3 and raw[1] == "十" and raw[0] in CN_NUM and raw[2] in CN_NUM:
        return str(CN_NUM[raw[0]] * 10 + CN_NUM[raw[2]])
    return raw


def load_existing() -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for kind, dirname in KIND_DIRS.items():
        directory = DATA_ROOT / dirname
        if not directory.is_dir():
            continue
        for path in sorted(directory.glob("*.json")):
            try:
                doc = json.loads(path.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                continue
            paper = doc.get("paper")
            if not isinstance(paper, dict) or not isinstance(doc.get("questions"), list):
                continue
            questions = doc["questions"]
            stems = []
            for q in questions:
                if isinstance(q, dict):
                    stem = normalize_text(str(q.get("stem") or q.get("stemHtml") or ""))
                    if stem:
                        stems.append(stem)
            extraction = paper.get("extraction") if isinstance(paper.get("extraction"), dict) else {}
            records.append(
                {
                    "path": str(path),
                    "slug": str(paper.get("slug") or ""),
                    "title": str(paper.get("title") or ""),
                    "kind": str(paper.get("paperKind") or kind),
                    "year": paper.get("year"),
                    "group": str(paper.get("groupCode") or ""),
                    "round": str(paper.get("roundCode") or ""),
                    "set": str(paper.get("setCode") or "1"),
                    "sha256": str(extraction.get("sourceSha256") or paper.get("sourceSha256") or ""),
                    "source_file": str(paper.get("sourceFile") or extraction.get("sourceFile") or ""),
                    "stems": stems,
                }
            )
    return records


def extract_source_text(source: Path) -> tuple[str, str]:
    suffix = source.suffix.lower()
    if suffix == ".docx" or zipfile.is_zipfile(source):
        try:
            with zipfile.ZipFile(source) as zf:
                root = ET.fromstring(zf.read("word/document.xml"))
                media = [n for n in zf.namelist() if n.startswith("word/media/") and not n.endswith("/")]
        except Exception:  # noqa: BLE001
            return "", "docx"
        texts = [
            t.text or ""
            for t in root.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t")
        ]
        return " ".join(texts), f"docx(images={len(media)})"
    if suffix == ".json":
        try:
            doc = json.loads(source.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            return "", "json"
        questions = doc.get("questions") if isinstance(doc, dict) else None
        if not isinstance(questions, list):
            return "", "json"
        texts = []
        for q in questions:
            if isinstance(q, dict):
                texts.append(str(q.get("stem") or q.get("stemHtml") or ""))
        return " ".join(texts), "json"
    if suffix in {".mht", ".mhtml", ".html", ".htm"}:
        try:
            raw = source.read_bytes().decode("utf-8", "ignore")
        except Exception:  # noqa: BLE001
            return "", suffix.lstrip(".")
        raw = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.S | re.I)
        return html.unescape(re.sub(r"<[^>]+>", " ", raw)), suffix.lstrip(".")
    if suffix == ".pdf":
        try:
            from pypdf import PdfReader  # type: ignore

            reader = PdfReader(str(source))
            pages = [page.extract_text() or "" for page in reader.pages[:10]]
            return " ".join(pages), f"pdf(pages={len(reader.pages)})"
        except Exception:  # noqa: BLE001
            return "", "pdf"
    return "", suffix.lstrip(".") or "unknown"


def detect_filename_signals(name: str) -> dict[str, Any]:
    signals: dict[str, Any] = {}
    year_match = re.search(r"(?<!\d)(20\d{2})(?!\d)", name)
    if year_match:
        signals["year"] = int(year_match.group(1))
    else:
        short_year = re.search(r"(?<!\d)(\d{2})年", name)
        if short_year:
            signals["year"] = 2000 + int(short_year.group(1))

    if any(k in name for k in ("小低", "小学低", "1-3年级", "一至三年级")):
        signals["group"] = "primary-low"
    elif any(k in name for k in ("小高", "小学高", "4-6年级", "四至六年级")):
        signals["group"] = "primary-high"
    elif "初中" in name:
        signals["group"] = "junior"

    if "初赛" in name:
        signals["round"] = "preliminary"
    elif "复赛" in name:
        signals["round"] = "semifinal"
    elif "决赛" in name:
        signals["round"] = "final"

    set_match = re.search(r"第\s*([一二三四五六七八九十0-9]+)\s*套", name)
    if not set_match:
        set_match = re.search(r"(?:真题|模拟卷|模拟题|套题)\s*([0-9]+)", name)
    if set_match:
        signals["set"] = cn_to_int(set_match.group(1))

    if "集训" in name:
        signals["kind"] = "drill"
    elif "模拟" in name:
        signals["kind"] = "mock"
    elif "样题" in name:
        signals["kind"] = "mock"
    elif "真题" in name:
        signals["kind"] = "real"

    return signals


def check_source(
    source: Path,
    *,
    kind: str | None,
    group: str | None,
    round_code: str | None,
    year: int | None,
    set_code: str | None,
    title: str | None,
    existing: list[dict[str, Any]],
) -> dict[str, Any]:
    issues: list[dict[str, str]] = []
    data = source.read_bytes()
    sha256 = hashlib.sha256(data).hexdigest()
    text, fmt = extract_source_text(source)
    name = source.name
    filename_signals = detect_filename_signals(name)
    json_signals: dict[str, Any] = {}
    if source.suffix.lower() == ".json":
        try:
            doc = json.loads(source.read_text(encoding="utf-8"))
            paper = doc.get("paper") if isinstance(doc, dict) else None
            if isinstance(paper, dict):
                if paper.get("paperKind"):
                    json_signals["kind"] = str(paper["paperKind"])
                if paper.get("groupCode"):
                    json_signals["group"] = str(paper["groupCode"])
                if paper.get("roundCode"):
                    json_signals["round"] = str(paper["roundCode"])
                if isinstance(paper.get("year"), int) and paper.get("year") > 0:
                    json_signals["year"] = paper["year"]
                if paper.get("setCode"):
                    json_signals["set"] = str(paper["setCode"])
                if paper.get("title"):
                    json_signals["title"] = str(paper["title"])
        except Exception:  # noqa: BLE001
            pass
    source_signals = {**json_signals, **filename_signals}
    args_signals = {
        k: v
        for k, v in {
            "kind": kind,
            "group": group,
            "round": round_code,
            "year": year,
            "set": set_code,
            "title": title,
        }.items()
        if v not in (None, "")
    }
    effective = {**source_signals, **args_signals}
    effective_kind = str(effective.get("kind") or "real")

    # 1. 完全相同的源文件已入库
    same_sha = [r for r in existing if r["sha256"] and r["sha256"] == sha256]
    if same_sha:
        slugs = ", ".join(f"{r['slug']}（{r['title']}）" for r in same_sha[:3])
        more = f" 等 {len(same_sha)} 套" if len(same_sha) > 3 else ""
        issues.append(
            {
                "code": "重复来源",
                "message": f"该文件与已入库试卷源文件 SHA256 完全一致：{slugs}{more}，疑似重复上传或改名重传。",
            }
        )

    # 2. 文件名/参数元数据不一致
    for field, label in (("kind", "类型"), ("group", "组别"), ("round", "赛程"), ("year", "年份"), ("set", "套别")):
        from_name = source_signals.get(field)
        from_args = args_signals.get(field)
        if from_name is not None and from_args is not None and str(from_name) != str(from_args):
            issues.append(
                {
                    "code": "元数据不一致",
                    "message": f"{label}参数为 {from_args!r}，但文件名/JSON 显示为 {from_name!r}，请确认是否改名或填错。",
                }
            )

    # 3. 真题/模拟卷缺少关键元数据
    if effective_kind in {"real", "mock"}:
        required = [("year", "年份"), ("group", "组别")]
        if effective_kind == "real":
            required.append(("round", "赛程"))
        missing = [label for key, label in required if not effective.get(key)]
        if missing:
            issues.append(
                {
                    "code": "元数据缺失",
                    "message": f"无法从文件名或参数确认：{'、'.join(missing)}，需人工指定后再入库。",
                }
            )

    # 4. 类型与文件名信号存疑
    if effective_kind == "real" and any(k in name for k in ("集训", "模拟", "样题", "练习", "来源不详")):
        issues.append(
            {
                "code": "类型存疑",
                "message": "按真题解析，但文件名包含集训/模拟/样题/练习/来源不详等字样，请确认是否应归入刷题集或模拟卷。",
            }
        )

    # 5. 年份合理性
    year_value = effective.get("year")
    current_year = date.today().year
    if isinstance(year_value, int):
        if year_value > current_year:
            issues.append(
                {
                    "code": "年份存疑",
                    "message": f"年份 {year_value} 晚于当前年份 {current_year}，请确认是否提前标注或文件名写错。",
                }
            )
        elif year_value < 2020:
            issues.append(
                {
                    "code": "年份存疑",
                    "message": f"年份 {year_value} 较早，请确认是否为历史资料误作最新真题。",
                }
            )

    # 6. 同名/同槽位冲突
    normalized_title = normalize_text(str(effective.get("title") or ""))
    if normalized_title:
        same_title = [r for r in existing if normalize_text(r["title"]) == normalized_title]
        if same_title:
            issues.append(
                {
                    "code": "标题重复",
                    "message": f"已存在同标题试卷：{same_title[0]['slug']}，请确认是否为同一套或改标题。",
                }
            )

    if not same_sha and effective_kind in {"real", "mock"}:
        year_key = effective.get("year")
        group_key = effective.get("group")
        round_key = effective.get("round") or ""
        set_key = str(effective.get("set") or "1")
        if year_key and group_key and (effective_kind == "mock" or round_key):
            conflicts = [
                r
                for r in existing
                if r["kind"] == effective_kind
                and str(r["year"]) == str(year_key)
                and r["group"] == group_key
                and (effective_kind == "mock" or r["round"] == round_key)
                and r["set"] == set_key
            ]
            if conflicts:
                issues.append(
                    {
                        "code": "位置冲突",
                        "message": f"已存在同组别/年度/赛程/套别的试卷：{conflicts[0]['slug']}，请确认是否改名为最新年份或需要新套别。",
                    }
                )

    # 7. JSON 候选内容重复
    if source.suffix.lower() == ".json":
        try:
            doc = json.loads(source.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            doc = {}
        paper = doc.get("paper") if isinstance(doc, dict) else None
        candidate_slug = str(paper.get("slug") or "") if isinstance(paper, dict) else ""
        candidate_stems = []
        for q in doc.get("questions") or [] if isinstance(doc, dict) else []:
            if isinstance(q, dict):
                stem = normalize_text(str(q.get("stem") or q.get("stemHtml") or ""))
                if stem:
                    candidate_stems.append(stem)
        if len(candidate_stems) >= 3:
            for record in existing:
                if record["slug"] == candidate_slug or len(record["stems"]) < 3:
                    continue
                overlap = sum(1 for stem in candidate_stems[:8] if stem in record["stems"][:20])
                if overlap >= max(3, int(len(candidate_stems[:8]) * 0.8)):
                    issues.append(
                        {
                            "code": "内容重复",
                            "message": f"题目内容与已入库试卷 {record['slug']} 高度重合，疑似改名或换元数据重传。",
                        }
                    )
                    break

    # 8. 文档正文年份与声明年份不一致（仅文本型文件）
    if source.suffix.lower() not in {".json"} and effective.get("year") and text:
        head_text = text[:1500]
        text_years = {int(y) for y in re.findall(r"(?<!\d)(20\d{2})(?!\d)", head_text)}
        if text_years and int(effective["year"]) not in text_years and any(y != int(effective["year"]) for y in text_years):
            issues.append(
                {
                    "code": "正文年份不一致",
                    "message": f"声明年份为 {effective['year']}，但文档开头出现年份 {sorted(text_years)}，请确认是否改名冒充最新。",
                }
            )

    # 9. 来源文件名重复（去掉上传 uuid 前缀后同名）
    source_name = name.lower()
    for record in existing:
        old = Path(record["source_file"]).name.lower()
        if old and (old == source_name or old.endswith("_" + source_name)):
            issues.append(
                {
                    "code": "来源文件重复",
                    "message": f"已入库试卷 {record['slug']} 的来源文件名与本次相同。",
                }
            )
            break

    return {
        "path": str(source),
        "sha256": sha256,
        "format": fmt,
        "signals": effective,
        "issues": issues,
        "ok": not issues,
    }


def format_report(result: dict[str, Any]) -> str:
    signals = result.get("signals") or {}
    signal_text = "，".join(f"{k}={v}" for k, v in signals.items() if v not in (None, "")) or "无"
    lines = [
        f"核对对象：{result['path']}",
        f"SHA256：{result['sha256']}",
        f"文件格式：{result['format']}",
        f"识别信号：{signal_text}",
    ]
    if result["ok"]:
        lines.append("结论：通过（未发现重复/冲突/元数据异常）")
    else:
        lines.append(f"结论：需人工核对（{len(result['issues'])} 项）")
        for issue in result["issues"]:
            lines.append(f"- [{issue['code']}] {issue['message']}")
        lines.append("处理建议：先人工确认来源、年份、组别、赛程与是否重复；确认可入库后再加 --allow-review 继续解析。")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="信息素养题库解析前来源核对")
    parser.add_argument("sources", nargs="+", help="待解析的原始文件或结构化 JSON")
    parser.add_argument("--kind", choices=["real", "drill", "mock"])
    parser.add_argument("--group", choices=["primary-low", "primary-high", "junior"])
    parser.add_argument("--round", choices=["preliminary", "semifinal", "final"])
    parser.add_argument("--year", type=int)
    parser.add_argument("--set", dest="set_code")
    parser.add_argument("--title")
    parser.add_argument("--allow-review", action="store_true", help="人工确认后放行（仅影响退出码）")
    parser.add_argument("--json", action="store_true", help="输出 JSON 报告")
    args = parser.parse_args()

    existing = load_existing()
    results = []
    seen_shas: dict[str, str] = {}
    for raw in args.sources:
        source = Path(raw)
        if not source.is_file():
            print(f"文件不存在：{source}", file=sys.stderr)
            return 2
        result = check_source(
            source,
            kind=args.kind,
            group=args.group,
            round_code=args.round,
            year=args.year,
            set_code=args.set_code,
            title=args.title,
            existing=existing,
        )
        if result["sha256"] in seen_shas:
            result["issues"].append(
                {
                    "code": "批次重复",
                    "message": f"与本次核对中的 {seen_shas[result['sha256']]} 文件内容完全一致。",
                }
            )
            result["ok"] = False
        else:
            seen_shas[result["sha256"]] = source.name
        results.append(result)

    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
    else:
        for idx, result in enumerate(results):
            if idx:
                print()
            print(format_report(result))

    has_issues = any(not r["ok"] for r in results)
    if has_issues and not args.allow_review:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
