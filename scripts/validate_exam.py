#!/usr/bin/env python3
"""独立校验题库 JSON、图片和回归基线；不调用解析器，也不修改题库。

用法：
    python3 scripts/validate_exam.py --data data
    python3 scripts/validate_exam.py --data .import/run \
      --expect tests/fixtures/cie-scratch-l1-202609.expected.json
    python3 scripts/validate_exam.py --data .import/run --compare data

退出码：0=无阻断错误；1=校验失败；2=参数或输入文件错误。
仅依赖 Python 标准库。详细契约见 docs/exam-import-spec.md。
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import re
import sys
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
SAFE_IMAGE_RE = re.compile(r"^[A-Za-z0-9._-]+\.(?:png|jpe?g|gif|webp|svg)$", re.I)
QUESTION_TYPES = {"single", "multiple", "judge", "coding"}
DIFFICULTIES = {"easy", "medium", "hard"}


class Reporter:
    def __init__(self):
        self.errors = []
        self.warnings = []

    def error(self, code, path, message):
        self.errors.append({"code": code, "path": path, "message": message})

    def warn(self, code, path, message):
        self.warnings.append({"code": code, "path": path, "message": message})


def is_str(value):
    return isinstance(value, str)


def is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def expect_dict(value, path, report):
    if not isinstance(value, dict):
        report.error("type.object", path, "必须是对象")
        return None
    return value


def expect_list(value, path, report):
    if not isinstance(value, list):
        report.error("type.array", path, "必须是数组")
        return None
    return value


def required(obj, key, path, report):
    if key not in obj:
        report.error("field.required", f"{path}.{key}", "缺少必填字段")
        return None
    return obj[key]


class SafeHtml(HTMLParser):
    """题库 HTML 只允许 p/img/br，不允许脚本、链接、base64 或外部资源。"""

    def __init__(self, path, report):
        super().__init__(convert_charrefs=True)
        self.path = path
        self.report = report
        self.images = []

    def handle_starttag(self, tag, attrs):
        if tag not in {"p", "img", "br", "pre"}:
            self.report.error("html.tag", self.path, f"不允许的标签 <{tag}>")
            return
        attrs = dict(attrs)
        if tag != "img":
            if attrs:
                self.report.error("html.attribute", self.path, f"<{tag}> 不允许带属性")
            return
        if set(attrs) - {"src", "alt"}:
            self.report.error("html.attribute", self.path, "img 只允许 src/alt 属性")
        src = attrs.get("src", "")
        if not valid_image_name(src):
            self.report.error("html.image", self.path, f"非法图片引用：{src[:100]}")
        else:
            self.images.append(src)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if tag not in {"p", "img", "br", "pre"}:
            self.report.error("html.tag", self.path, f"不允许的闭合标签 </{tag}>")


def valid_image_name(name):
    return is_str(name) and bool(SAFE_IMAGE_RE.fullmatch(name)) and ".." not in name


def html_images(value, path, report):
    if not is_str(value):
        report.error("type.string", path, "必须是字符串")
        return []
    parser = SafeHtml(path, report)
    try:
        parser.feed(value)
        parser.close()
    except Exception as exc:  # HTMLParser 对极端输入也可能抛错，转为校验错误
        report.error("html.parse", path, f"HTML 无法解析：{exc}")
    return parser.images


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def media_hashes(media_dir):
    if not media_dir.is_dir():
        return {}
    return {
        p.name: sha256_file(p)
        for p in sorted(media_dir.iterdir())
        if p.is_file() and not p.name.startswith(".")
    }


def validate_paper(doc, data_dir, json_path, report):
    root = expect_dict(doc, "$", report)
    if root is None:
        return None
    paper = expect_dict(required(root, "paper", "$", report), "$.paper", report)
    questions = expect_list(required(root, "questions", "$", report), "$.questions", report)
    if paper is None or questions is None:
        return None

    slug = required(paper, "slug", "$.paper", report)
    if not is_str(slug) or not SLUG_RE.fullmatch(slug or ""):
        report.error("paper.slug", "$.paper.slug", "必须是小写字母/数字/连字符组成的 slug")
        return None
    if json_path.stem != slug:
        report.error("paper.filename", "$.paper.slug", "文件名必须与 slug 一致")

    string_fields = [
        "boardCode", "subjectCode", "title", "source", "status",
        "sourceFile", "originalTitle", "parsedAt",
    ]
    for key in string_fields:
        if not is_str(required(paper, key, "$.paper", report)):
            report.error("type.string", f"$.paper.{key}", "必须是字符串")
    for key in ("level", "year", "month", "durationMin", "totalScore", "questionCount"):
        value = required(paper, key, "$.paper", report)
        if not is_int(value) or value <= 0:
            report.error("type.positiveInteger", f"$.paper.{key}", "必须是正整数")
    if is_int(paper.get("month")) and not 1 <= paper["month"] <= 12:
        report.error("paper.month", "$.paper.month", "月份必须在 1..12")
    if paper.get("questionCount") != len(questions):
        report.error("paper.questionCount", "$.paper.questionCount", "必须等于 questions 数组长度")
    if "tags" in paper:
        tags = paper["tags"]
        if not isinstance(tags, list):
            report.error("paper.tags.type", "$.paper.tags", "必须是字符串数组")
        else:
            seen_tags = set()
            for idx, raw_tag in enumerate(tags):
                tag_path = f"$.paper.tags[{idx}]"
                if not isinstance(raw_tag, str):
                    report.error("paper.tags.item", tag_path, "标签必须是字符串")
                    continue
                tag = raw_tag.strip()
                if not tag:
                    report.error("paper.tags.empty", tag_path, "标签不能为空")
                elif tag in seen_tags:
                    report.error("paper.tags.duplicate", tag_path, f"标签重复：{tag}")
                else:
                    seen_tags.add(tag)

    extraction = expect_dict(required(paper, "extraction", "$.paper", report), "$.paper.extraction", report)
    if extraction is not None:
        for key in ("format", "parser", "parserVersion"):
            if not is_str(required(extraction, key, "$.paper.extraction", report)):
                report.error("type.string", f"$.paper.extraction.{key}", "必须是字符串")
        source_hash = required(extraction, "sourceSha256", "$.paper.extraction", report)
        if not is_str(source_hash) or not SHA256_RE.fullmatch(source_hash or ""):
            report.error("source.sha256", "$.paper.extraction.sourceSha256", "必须记录原始文件 SHA-256")
        for key in ("attachmentCount", "referencedImageCount", "exportedImageCount"):
            value = required(extraction, key, "$.paper.extraction", report)
            if not is_int(value) or value < 0:
                report.error("type.nonNegativeInteger", f"$.paper.extraction.{key}", "必须是非负整数")
        extraction_warnings = extraction.get("warnings")
        if not isinstance(extraction_warnings, list):
            report.error("type.array", "$.paper.extraction.warnings", "必须是数组")
        else:
            for message in extraction_warnings:
                report.warn("extraction.warning", "$.paper.extraction.warnings", str(message))
        missing_attachments = extraction.get("missingAttachments")
        if not isinstance(missing_attachments, list):
            report.error("type.array", "$.paper.extraction.missingAttachments", "必须是数组")
        elif missing_attachments:
            report.error(
                "media.attachment", "$.paper.extraction.missingAttachments",
                "存在引用了但 MHTML 中不存在的图片附件",
            )

    sections = expect_list(required(paper, "sections", "$.paper", report), "$.paper.sections", report) or []
    section_by_name = {}
    for i, section in enumerate(sections):
        path = f"$.paper.sections[{i}]"
        section = expect_dict(section, path, report)
        if section is None:
            continue
        name = required(section, "name", path, report)
        qtype = required(section, "type", path, report)
        if not is_str(name) or not name:
            report.error("section.name", f"{path}.name", "必须是非空字符串")
            continue
        if name in section_by_name:
            report.error("section.duplicate", f"{path}.name", f"小节重复：{name}")
        if qtype not in QUESTION_TYPES:
            report.error("section.type", f"{path}.type", f"未知题型：{qtype}")
        for key in ("count", "actualCount", "scorePer"):
            value = required(section, key, path, report)
            if not is_int(value) or value < 0 or (key != "actualCount" and value <= 0):
                report.error("section.number", f"{path}.{key}", "数值不合法")
        section_by_name[name] = section

    referenced = set()
    seen_source_orders = set()
    actual_by_section = {name: 0 for name in section_by_name}
    score_total = 0
    for i, raw_q in enumerate(questions):
        path = f"$.questions[{i}]"
        q = expect_dict(raw_q, path, report)
        if q is None:
            continue
        expected_no = i + 1
        if q.get("no") != expected_no:
            report.error("question.number", f"{path}.no", f"全局题号必须为 {expected_no}")
        source_order = required(q, "sourceOrder", path, report)
        if not is_int(source_order) or source_order < 0:
            report.error("question.sourceOrder", f"{path}.sourceOrder", "必须保留原文容器序号")
        elif source_order in seen_source_orders:
            report.error("question.sourceOrder", f"{path}.sourceOrder", "原文序号重复")
        else:
            seen_source_orders.add(source_order)
        section_name = required(q, "section", path, report)
        section = section_by_name.get(section_name)
        if section is None:
            report.error("question.section", f"{path}.section", f"小节不存在：{section_name}")
        else:
            actual_by_section[section_name] += 1
        qtype = required(q, "type", path, report)
        if qtype not in QUESTION_TYPES:
            report.error("question.type", f"{path}.type", f"未知题型：{qtype}")
            continue
        if section and qtype != section.get("type"):
            report.error("question.type", f"{path}.type", "题型必须与小节类型一致")
        score = required(q, "score", path, report)
        if not is_int(score) or score <= 0:
            report.error("question.score", f"{path}.score", "分值必须是正整数")
        else:
            score_total += score
        if section and score != section.get("scorePer"):
            report.error("question.score", f"{path}.score", "分值必须等于小节每题分值")
        if q.get("difficulty") not in DIFFICULTIES:
            report.error("question.difficulty", f"{path}.difficulty", "必须为 easy/medium/hard")
        for key in ("stem", "stemHtml", "analysis", "analysisHtml", "kpCode", "status"):
            if not is_str(required(q, key, path, report)):
                report.error("type.string", f"{path}.{key}", "必须是字符串")
        stem_refs = html_images(q.get("stemHtml", ""), f"{path}.stemHtml", report)
        analysis_refs = html_images(q.get("analysisHtml", ""), f"{path}.analysisHtml", report)
        if not q.get("stem") and not stem_refs:
            report.error("question.stem", f"{path}.stem", "题干文字和题干图片不能同时为空")

        images = expect_list(required(q, "images", path, report), f"{path}.images", report) or []
        for j, name in enumerate(images):
            if not valid_image_name(name):
                report.error("media.name", f"{path}.images[{j}]", f"非法图片名：{name}")
        options = expect_list(required(q, "options", path, report), f"{path}.options", report) or []
        answers = expect_list(required(q, "answer", path, report), f"{path}.answer", report) or []
        option_refs = []
        labels = []
        correct = []
        for j, raw_option in enumerate(options):
            opath = f"{path}.options[{j}]"
            option = expect_dict(raw_option, opath, report)
            if option is None:
                continue
            label = required(option, "label", opath, report)
            if not is_str(label) or not re.fullmatch(r"[A-H]", label or ""):
                report.error("option.label", f"{opath}.label", "选项标号必须是 A..H")
            else:
                labels.append(label)
            content = option.get("content")
            image = option.get("image")
            if not is_str(content) or not is_str(image):
                report.error("option.fields", opath, "content/image 必须是字符串")
            elif not content.strip() and not image:
                report.error("option.empty", opath, "文字与图片不能同时为空")
            if image:
                if not valid_image_name(image):
                    report.error("media.name", f"{opath}.image", f"非法图片名：{image}")
                else:
                    option_refs.append(image)
            if not isinstance(option.get("isCorrect"), bool):
                report.error("option.isCorrect", f"{opath}.isCorrect", "必须是布尔值")
            elif option["isCorrect"]:
                correct.append(label)
        expected_labels = [chr(ord("A") + n) for n in range(len(options))]
        if labels != expected_labels:
            report.error("option.sequence", f"{path}.options", "选项标号必须从 A 开始连续、无重复")
        if any(not is_str(a) or a not in labels for a in answers):
            report.error("answer.label", f"{path}.answer", "答案必须引用存在的选项标号")
        if len(set(answers)) != len(answers) or answers != correct:
            report.error("answer.consistency", f"{path}.answer", "answer 必须与 isCorrect 选项完全一致且顺序一致")

        if qtype == "coding":
            if options or answers:
                report.error("coding.options", path, "编程题不应有客观选项或字母答案")
            analysis_detail = re.sub(
                r"[【】]?(?:参考程序|评分标准|试题解析)[【】]?\s*[：:]?",
                "",
                q.get("analysis", ""),
            ).strip()
            if not analysis_detail and not analysis_refs:
                # 有原卷整卷缺参考答案的先例（如三级 202606），这类缺失属于原始导出缺陷，
                # 不补写、不阻断入库，但必须作为人工复核项保留。
                report.warn(
                    "coding.rubric", f"{path}.analysis",
                    "编程题缺少评分标准或参考程序（文字/图片），需人工确认原卷是否确实没有",
                )
        else:
            if len(options) < 2:
                report.error("question.options", f"{path}.options", "客观题至少需要 2 个选项")
            if qtype in {"single", "judge"} and len(answers) != 1:
                report.error("answer.count", f"{path}.answer", "单选/判断题必须且只能有 1 个答案")
            if qtype == "multiple" and len(answers) < 2:
                report.error("answer.count", f"{path}.answer", "多选题至少需要 2 个答案")
            if not q.get("analysis", "").strip():
                report.error("question.analysis", f"{path}.analysis", "客观题缺少解析，不能发布")

        all_refs = stem_refs + option_refs + analysis_refs
        referenced.update(all_refs)
        if set(images) != set(all_refs) or len(images) != len(all_refs):
            report.error(
                "media.manifest", f"{path}.images",
                "images 必须按出现顺序完整列出题干、选项、解析图片，且不能重复",
            )

    for i, section in enumerate(sections):
        name = section.get("name")
        if name in actual_by_section and section.get("actualCount") != actual_by_section[name]:
            report.error(
                "section.actualCount", f"$.paper.sections[{i}].actualCount",
                f"应为 {actual_by_section[name]}",
            )

    expected_count = sum(s.get("count", 0) for s in sections if is_int(s.get("count")))
    expected_score = sum(
        s.get("count", 0) * s.get("scorePer", 0)
        for s in sections if is_int(s.get("count")) and is_int(s.get("scorePer"))
    )
    completeness = expect_dict(
        required(paper, "completeness", "$.paper", report), "$.paper.completeness", report
    )
    if completeness is not None:
        expected_values = {
            "expectedQuestionCount": expected_count,
            "actualQuestionCount": len(questions),
            "missingQuestionCount": max(expected_count - len(questions), 0),
            "expectedTotalScore": expected_score,
            "actualTotalScore": score_total,
            "status": "complete" if expected_count == len(questions) else "incomplete",
        }
        for key, expected in expected_values.items():
            if completeness.get(key) != expected:
                report.error(
                    "completeness.value", f"$.paper.completeness.{key}",
                    f"应为 {expected!r}，实际 {completeness.get(key)!r}",
                )
        if completeness.get("status") == "incomplete":
            report.warn("paper.incomplete", "$.paper.completeness", "试卷缺题，必须人工确认后使用")
            issues = completeness.get("issues")
            if not isinstance(issues, list) or not issues:
                report.error("completeness.issues", "$.paper.completeness.issues", "缺题时必须记录 issues")
    if paper.get("totalScore") != score_total:
        report.warn(
            "paper.scoreMismatch", "$.paper.totalScore",
            f"卷面总分 {paper.get('totalScore')}，有效题分值合计 {score_total}",
        )

    media_dir = data_dir / "media" / slug
    files = media_hashes(media_dir)
    missing = sorted(referenced - set(files))
    orphan = sorted(set(files) - referenced)
    for name in missing:
        report.error("media.missing", f"data/media/{slug}/{name}", "JSON 引用的图片不存在")
    for name in orphan:
        report.error("media.orphan", f"data/media/{slug}/{name}", "图片文件未被任何题目引用")
    if referenced and not media_dir.is_dir():
        report.error("media.directory", str(media_dir), "图片目录不存在")
    if extraction is not None:
        if extraction.get("referencedImageCount") != len(referenced):
            report.error(
                "media.referencedCount", "$.paper.extraction.referencedImageCount",
                f"应为去重后的引用数 {len(referenced)}",
            )
        if extraction.get("exportedImageCount") != len(files):
            report.error(
                "media.exportedCount", "$.paper.extraction.exportedImageCount",
                f"应为实际导出文件数 {len(files)}",
            )

    dropped = required(paper, "dropped", "$.paper", report)
    if not isinstance(dropped, list):
        report.error("type.array", "$.paper.dropped", "必须是数组")
        dropped = []
    for i, item in enumerate(dropped):
        path = f"$.paper.dropped[{i}]"
        if not isinstance(item, dict):
            report.error("type.object", path, "必须是对象")
            continue
        for key in ("order", "no", "type", "stem", "reason"):
            if key not in item:
                report.error("field.required", f"{path}.{key}", "剔除块必须保留追溯信息")
    if dropped:
        report.warn("paper.dropped", "$.paper.dropped", "存在去重剔除块，必须人工核对")

    return {
        "slug": slug,
        "questionCount": len(questions),
        "sectionCounts": {s.get("name"): s.get("actualCount") for s in sections},
        "actualTotalScore": score_total,
        "expectedTotalScore": expected_score,
        "referencedImageCount": len(referenced),
        "mediaFileCount": len(files),
        "mediaHashes": files,
        "completeness": completeness.get("status") if completeness else None,
        "droppedCount": len(dropped),
        "sourceSha256": extraction.get("sourceSha256") if extraction else None,
        "document": doc,
    }


def check_expectations(summary, expected, report):
    def check(actual, wanted, path):
        if actual != wanted:
            report.error("baseline.mismatch", path, f"期望 {wanted!r}，实际 {actual!r}")

    check(summary["slug"], expected.get("slug"), "baseline.slug")
    if expected.get("sourceSha256"):
        check(summary["sourceSha256"], expected["sourceSha256"], "baseline.sourceSha256")
    for key in ("questionCount", "actualTotalScore", "expectedTotalScore", "droppedCount", "completeness"):
        if key in expected:
            check(summary[key], expected[key], f"baseline.{key}")
    if "sectionCounts" in expected:
        check(summary["sectionCounts"], expected["sectionCounts"], "baseline.sectionCounts")
    if "mediaFileCount" in expected:
        check(summary["mediaFileCount"], expected["mediaFileCount"], "baseline.mediaFileCount")
    for item in expected.get("questionChecks", []):
        no = item.get("no")
        questions = summary["document"].get("questions", [])
        if not is_int(no) or not 1 <= no <= len(questions):
            report.error("baseline.question", f"baseline.questionChecks.no={no}", "基线题号不存在")
            continue
        q = questions[no - 1]
        actual = {
            "type": q.get("type"),
            "answer": q.get("answer"),
            "optionCount": len(q.get("options", [])),
            "optionContents": [o.get("content") for o in q.get("options", [])],
            "imageCount": len(q.get("images", [])),
            "stemImageCount": q.get("stemHtml", "").count("<img"),
            "analysisImageCount": q.get("analysisHtml", "").count("<img"),
            "score": q.get("score"),
            "hasCodeBlock": "<pre" in q.get("stemHtml", ""),
        }
        for key, wanted in item.items():
            if key in {"no", "stemContains"}:
                continue
            check(actual.get(key), wanted, f"baseline.q{no}.{key}")
        if item.get("stemContains") and item["stemContains"] not in q.get("stem", ""):
            report.error("baseline.stem", f"baseline.q{no}.stemContains", "题干未包含基准文本")


def canonical_document(doc):
    """重复解析对比时忽略时间、文件名和实现名称，不忽略题目内容。"""
    result = copy.deepcopy(doc)
    paper = result.get("paper", {})
    for key in ("parsedAt", "sourceFile", "extraction"):
        paper.pop(key, None)
    if isinstance(paper.get("completeness"), dict):
        paper["completeness"].pop("checkedAt", None)
    return result


def compare_outputs(candidate, accepted, report):
    if candidate["slug"] != accepted["slug"]:
        report.error("compare.slug", "compare", "两次输出的 slug 不一致")
        return
    if candidate["sourceSha256"] != accepted["sourceSha256"]:
        report.error("compare.source", "compare", "两次输出对应的原始文件 SHA-256 不一致")
    left = canonical_document(candidate["document"])
    right = canonical_document(accepted["document"])
    if left != right:
        report.error(
            "compare.content", "compare",
            "结构化内容不一致；请对两份 JSON 做 diff，禁止只比较文件大小或题数",
        )
    if candidate["mediaHashes"] != accepted["mediaHashes"]:
        report.error("compare.media", "compare", "同名图片的二进制 SHA-256 不一致")


def load_json(path):
    try:
        with path.open("r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"无法读取 JSON {path}: {exc}") from exc


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data", default="data", help="包含 papers/ 与 media/ 的目录")
    ap.add_argument("--paper", action="append", default=[], help="只校验指定 slug，可重复传入")
    ap.add_argument("--expect", action="append", default=[], help="可选回归基线，可重复传入")
    ap.add_argument("--compare", help="与另一份已接受输出做语义及图片哈希对比")
    ap.add_argument("--report", help="将机器可读校验报告写入指定 JSON 文件")
    args = ap.parse_args()

    data_dir = Path(args.data)
    files = sorted((data_dir / "papers").glob("*.json"))
    if args.paper:
        selected = set(args.paper)
        files = [path for path in files if path.stem in selected]
        found = {path.stem for path in files}
        missing = sorted(selected - found)
        if missing:
            print(f"错误：未找到指定试卷 {', '.join(missing)}", file=sys.stderr)
            return 2
    if not files:
        print(f"错误：{data_dir / 'papers'} 下没有题库 JSON", file=sys.stderr)
        return 2
    try:
        docs = [(path, load_json(path)) for path in files]
        expectations = [load_json(Path(p)) for p in args.expect]
    except ValueError as exc:
        print(f"错误：{exc}", file=sys.stderr)
        return 2

    report = Reporter()
    summaries = {}
    for path, doc in docs:
        file_report = Reporter()
        summary = validate_paper(doc, data_dir, path, file_report)
        report.errors.extend(file_report.errors)
        report.warnings.extend(file_report.warnings)
        if summary:
            summaries[summary["slug"]] = summary
            for expected in expectations:
                if expected.get("slug") == summary["slug"]:
                    check_expectations(summary, expected, report)

    expected_slugs = {e.get("slug") for e in expectations}
    for slug in expected_slugs - set(summaries):
        report.error("baseline.missing", f"baseline.{slug}", "没有找到基线对应的试卷")

    if args.compare:
        accepted_dir = Path(args.compare)
        for slug, summary in summaries.items():
            accepted_path = accepted_dir / "papers" / f"{slug}.json"
            if not accepted_path.exists():
                report.error("compare.missing", str(accepted_path), "对比基准不存在")
                continue
            try:
                accepted_doc = load_json(accepted_path)
            except ValueError as exc:
                report.error("compare.input", str(accepted_path), str(exc))
                continue
            accepted_report = Reporter()
            accepted = validate_paper(accepted_doc, accepted_dir, accepted_path, accepted_report)
            if accepted:
                compare_outputs(summary, accepted, report)
            else:
                report.error("compare.baseline", str(accepted_path), "对比基准本身未通过结构校验")

    output = {
        "status": "passed" if not report.errors else "failed",
        "checkedAt": datetime.now().isoformat(timespec="seconds"),
        "dataDir": str(data_dir),
        "papers": [
            {k: v for k, v in s.items() if k not in {"document", "mediaHashes"}}
            for s in summaries.values()
        ],
        "errors": report.errors,
        "warnings": report.warnings,
        "releaseGate": {
            "machineValidationPassed": not report.errors,
            "manualReviewRequired": bool(report.warnings),
            "note": "机器通过不等于内容正确；缺题、去重和分值警告必须人工核对原文。",
        },
    }
    if args.report:
        report_path = Path(args.report)
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")

    for summary in summaries.values():
        print(
            f"{summary['slug']}：{summary['questionCount']} 题，"
            f"{summary['mediaFileCount']} 图，完整性 {summary['completeness']}"
        )
    for issue in report.errors:
        print(f"[错误] {issue['code']} {issue['path']}：{issue['message']}")
    for issue in report.warnings:
        print(f"[提示] {issue['code']} {issue['path']}：{issue['message']}")
    print(f"校验{'通过' if not report.errors else '失败'}：{len(report.errors)} 个错误，{len(report.warnings)} 个人工复核提示")
    if args.report:
        print(f"报告：{args.report}")
    return 1 if report.errors else 0


if __name__ == "__main__":
    sys.exit(main())
