#!/usr/bin/env python3
"""把少儿编程等级考试真题（MHTML 单文件 .doc）解析成结构化 JSON + 独立图片。

用法:
    python3 scripts/import_exam.py <真题文件> [--out data] [--no-media]

产物:
    data/papers/<slug>.json
    data/media/<slug>/q01-1.png ...

设计说明:
    1. 只依赖标准库，方便在 CI / 本地直接跑。
    2. 解析结果先落 JSON，再入库（幂等），Word 原文不参与版本管理。
    3. 解析失败或异常一律进 warnings / dropped，不静默丢弃。
"""

from __future__ import annotations

import argparse
import email
import hashlib
import json
import os
import re
import sys
from datetime import datetime
from email import policy
from html.parser import HTMLParser

VOID_TAGS = {"img", "br", "hr", "meta", "link", "input", "source"}
BLOCK_TAGS = {"p", "h1", "h2", "h3", "h4", "h5", "h6", "li"}

SECTION_TYPES = [
    ("单选", "single"),
    ("多选", "multiple"),
    ("判断", "judge"),
    ("问答", "coding"),
    ("编程", "coding"),
    ("操作", "coding"),
]

CN_NUM = "一二三四五六七八九十"

# 混入正文的题型小节标题，例如「三、 编程题(共2题，每题15分)」
SECTION_LEAK = re.compile(
    r"[" + CN_NUM + r"]+\s*[、.．]\s*(?:单选题|多选题|判断题|问答题|编程题|操作题)"
)
SECTION_HEAD = re.compile(
    r"^\s*[" + CN_NUM + r"]+\s*[、.．]\s*(.+?)\s*[（(]共\s*(\d+)\s*题[，,]\s*每题\s*(\d+)\s*分[）)]"
)
# 选项标号：202606/202609 用「A.」「A、」，202603 起改用「A：」全角冒号
OPTION_HEAD = re.compile(r"^\s*([A-H])\s*[.、．：:]\s*(.*)$")
ANSWER_ONLY = re.compile(r"[A-H](?:,[A-H])*")


# --------------------------------------------------------------------------
# 极简 DOM
# --------------------------------------------------------------------------
class Node:
    __slots__ = ("tag", "attrs", "children", "parent")

    def __init__(self, tag, attrs=None, parent=None):
        self.tag = tag
        self.attrs = dict(attrs or {})
        self.children = []
        self.parent = parent

    @property
    def classes(self):
        return (self.attrs.get("class") or "").split()

    def text(self):
        buf = []
        for c in self.children:
            if isinstance(c, str):
                buf.append(c)
            elif c.tag == "br":
                buf.append(" ")
            else:
                buf.append(c.text())
        return "".join(buf)


class TreeBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root")
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs, self.stack[-1])
        self.stack[-1].children.append(node)
        if tag not in VOID_TAGS:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, attrs, self.stack[-1]))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def walk(node):
    for c in node.children:
        if isinstance(c, Node):
            yield c
            yield from walk(c)


def clean_text(s: str) -> str:
    s = s.replace("\u00a0", " ").replace("\u3000", " ")
    s = re.sub(r"[ \t\r\n]+", " ", s)
    return s.strip()


def escape_html(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def pre_text(node) -> str:
    """代码块原文：保留换行。clean_text 会把换行压成空格，Python 代码一旦压平就不可读。"""
    raw = node.text().replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
    lines = [ln.rstrip() for ln in raw.split("\n")]
    while lines and not lines[0].strip():
        lines.pop(0)
    while lines and not lines[-1].strip():
        lines.pop()
    return "\n".join(lines)


def is_image_seg(seg) -> bool:
    return isinstance(seg, tuple) and seg[0] == "img"


def is_code_seg(seg) -> bool:
    return isinstance(seg, tuple) and seg[0] == "code"


# --------------------------------------------------------------------------
# 代码行还原：源文档会把多行代码压成一段，需按语句重新分行
# --------------------------------------------------------------------------
CJK_RE = re.compile(r"[\u4e00-\u9fff]")
# 赋值语句：a = 1 / a *= b / a //= b（排除 == 比较）
ASSIGN_STMT = re.compile(
    r"[A-Za-z_]\w*\s*(?:(?:\*\*|//|[+\-*/%])?=(?!=))"
)
# 代码尾段可能的起始标记
CODE_TAIL_START = re.compile(
    r"(?<![A-Za-z0-9_])(import\s+[A-Za-z_]\w*|print\s*\(|turtle\.|"
    + ASSIGN_STMT.pattern
    + r")"
)
KNOWN_MODULES = ("turtle", "math", "random", "time", "sys", "os")


def has_cjk_outside_literals(text: str) -> bool:
    """判断字符串字面量与注释之外是否出现中文（用于区分代码与说明文字）。"""
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        if c == "#":
            j = text.find("\n", i)
            if j < 0:
                return False
            i = j + 1
            continue
        if c in ("'", '"'):
            triple = text[i:i + 3]
            if triple in ('"""', "'''"):
                j = text.find(triple, i + 3)
                if j < 0:
                    return False
                i = j + 3
                continue
            j = i + 1
            while j < n:
                if text[j] == "\\":
                    j += 2
                    continue
                if text[j] == c:
                    break
                j += 1
            i = j + 1
            continue
        if CJK_RE.match(c):
            return True
        i += 1
    return False


def split_flat_code(text: str) -> list[str]:
    """把被压平的多行 Python 代码按语句还原成逐行文本。

    源文档丢失了换行与部分空格，这里只做格式还原，不改变任何字符内容：
    - import 模块后紧跟下一条语句（如 import turtleturtle.forward(50)）
    - 相邻语句：turtle.xxx()、print(...)、赋值语句、闭合括号后的函数调用
    - 三引号字符串后紧跟 def
    """
    s = text.strip()
    if not s:
        return []
    if "\n" in s:
        return [ln.strip() for ln in s.split("\n") if ln.strip()]

    s = re.sub(
        r"\b(import\s+(?:" + "|".join(KNOWN_MODULES) + r"))(?=[A-Za-z_])",
        r"\1\n",
        s,
    )
    s = re.sub(r"(?<=[0-9A-Za-z_) \t])(?=turtle\.)", "\n", s)
    s = re.sub(
        r"(?<=[0-9A-Za-z_\u4e00-\u9fff)])[ \t]*(?=print\s*\()", "\n", s
    )
    # 赋值语句只允许出现在数字、中文、引号或右括号之后；
    # 若允许字母/下划线，会把 name 里的每个字母都当成新语句切开
    s = re.sub(
        r"(?<=[0-9\u4e00-\u9fff\"')])(?=" + ASSIGN_STMT.pattern + r")",
        "\n",
        s,
    )
    s = re.sub(r"(?<=\))(?=[A-Za-z_]\w*\s*\()", "\n", s)
    s = re.sub(r"(?<=[\"'])(?=def\s)", "\n", s)
    return [ln.strip() for ln in s.split("\n") if ln.strip()]


def find_code_comment_boundary(text: str):
    """找选项里「代码 + 中文说明」的分界位置；括号/引号内不切。"""
    depth = 0
    i, n = 0, len(text)
    quote = None
    while i < n:
        c = text[i]
        if quote:
            if c == "\\":
                i += 2
                continue
            if text.startswith(quote, i):
                i += len(quote)
                quote = None
                continue
            i += 1
            continue
        if c in ("'", '"'):
            quote = text[i:i + 3] if text[i:i + 3] in ('"""', "'''") else c
            i += len(quote)
            continue
        if c in "([{":
            depth += 1
            i += 1
            continue
        if c in ")]}":
            depth = max(0, depth - 1)
            i += 1
            continue
        if depth == 0:
            if CJK_RE.match(c):
                return i
            if c == "→":
                return i
            if c.isdigit() and i > 0 and re.match(r"\d+\s*==", text[i:]):
                before = text[:i].rstrip()
                if not re.search(r"\b(?:and|or|not|if|else|elif|in|is)\s*$", before):
                    return i
        i += 1
    return None


def attach_code_comment(text: str) -> str:
    """把「代码 + 说明」改成 `代码  # 说明`，保持一行并像真实代码注释。"""
    if "\n" in text:
        return text
    idx = find_code_comment_boundary(text)
    if idx is None or idx <= 0:
        return text
    code, desc = text[:idx].strip(), text[idx:].strip()
    if not code or not desc:
        return text
    if not re.search(r"[=()]|print|turtle|import|def|for|while|if", code):
        return text
    return f"{code}  # {desc}"


def split_prose_code(text: str):
    """把「说明文字 + 压平代码」拆成 (说明, 逐行代码)。

    只接受代码尾段延伸到段落结尾、且代码中不含中文说明的情况，
    避免把「运行 print(...) 得到结果」这类句子误拆。
    """
    for m in CODE_TAIL_START.finditer(text):
        prefix = text[: m.start()].strip()
        tail = text[m.start():].strip()
        if not tail or has_cjk_outside_literals(tail):
            continue
        lines = split_flat_code(tail)
        if not lines:
            continue
        # 多行代码，或整段本身就是纯代码（如 temp = 22），才转为代码块
        if len(lines) >= 2 or not prefix:
            return prefix, "\n".join(lines)
    return text.strip(), None


def split_pre_segments(raw: str):
    """把 <pre> 里混入的说明文字拆出来；正常纯代码块原样返回。"""
    lines = raw.split("\n")
    parts = []  # [(is_code, [lines])]
    for ln in lines:
        is_prose = bool(CJK_RE.search(ln)) and not ln.lstrip().startswith("#") and has_cjk_outside_literals(ln)
        if parts and parts[-1][0] == (not is_prose):
            parts[-1][1].append(ln)
        else:
            parts.append((not is_prose, [ln]))
    if len(parts) <= 1:
        return [("code", raw)]
    return [("code" if is_code else "text", "\n".join(ls).strip()) for is_code, ls in parts]


# --------------------------------------------------------------------------
# 内容编排：段落 / 图片按文档顺序保留
# --------------------------------------------------------------------------
def collect_inline(node, segs):
    for c in node.children:
        if isinstance(c, str):
            segs.append(c)
        elif c.tag == "img":
            segs.append(("img", c.attrs.get("src") or ""))
        elif c.tag == "br":
            segs.append(" ")
        else:
            collect_inline(c, segs)


def collect_blocks(node, out):
    """把容器拆成有序段落，每段是文本与图片混排的片段列表。"""
    for child in node.children:
        if isinstance(child, str):
            t = clean_text(child)
            if t:
                out.append([t])
            continue
        if child.tag == "pre":
            code = pre_text(child)
            if code:
                for kind, chunk in split_pre_segments(code):
                    if not chunk:
                        continue
                    out.append([("code", chunk)] if kind == "code" else [chunk])
            continue
        if child.tag in BLOCK_TAGS:
            segs = []
            collect_inline(child, segs)
            if any(isinstance(s, tuple) or clean_text(s) for s in segs):
                out.append(segs)
        elif child.tag == "img":
            out.append([("img", child.attrs.get("src") or "")])
        elif child.tag == "br":
            continue
        else:
            collect_blocks(child, out)


def merge_segments(segs):
    """合并相邻文本片段，去掉空段。"""
    merged = []
    for s in segs:
        if isinstance(s, tuple):
            merged.append(s)
        else:
            t = clean_text(s)
            if not t:
                continue
            if merged and isinstance(merged[-1], str):
                merged[-1] = (merged[-1] + " " + t).strip()
            else:
                merged.append(t)
    return merged


def truncate_section_leak(blocks):
    """截掉段落中混入的题型小节标题及其后内容。"""
    out, hit = [], False
    for seg in blocks:
        for i, s in enumerate(seg):
            if isinstance(s, str):
                m = SECTION_LEAK.search(s)
                if m:
                    if m.start() > 0:
                        out.append(seg[:i] + [s[: m.start()]])
                    elif i > 0:
                        out.append(seg[:i])
                    return out, True
        out.append(seg)
    return out, hit


# --------------------------------------------------------------------------
# MHTML 解包
# --------------------------------------------------------------------------
class Source:
    def __init__(self, path):
        self.path = path
        self.html = ""
        self.images = {}  # basename -> (bytes, ext)
        self.sha256 = ""

    def load(self):
        with open(self.path, "rb") as f:
            raw = f.read()
        self.sha256 = hashlib.sha256(raw).hexdigest()
        head = raw[:512]
        if head[:2] == b"PK":
            raise SystemExit("这是 .docx（ZIP）文件，当前仅实现 MHTML 单文件 .doc 分支")
        if head[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
            raise SystemExit(
                "这是二进制 .doc（OLE）文件，请用 Word 另存为「单个文件网页(.mht)」或 .docx 后再解析"
            )
        if b"MIME-Version" not in head and b"multipart" not in head:
            raise SystemExit("无法识别的文件格式，既不是 MHTML 也不是 docx")

        with open(self.path, "rb") as f:
            msg = email.message_from_binary_file(f, policy=policy.default)

        for part in msg.walk():
            if part.get_content_maintype() == "multipart":
                continue
            ctype = part.get_content_type()
            payload = part.get_payload(decode=True) or b""
            if ctype == "text/html":
                self.html = payload.decode("utf-8", errors="replace")
            elif ctype.startswith("image/"):
                loc = str(part.get("Content-Location") or "")
                name = os.path.basename(loc) or f"img{len(self.images)}"
                # 文末存在重复附件，按 basename 去重
                if name not in self.images:
                    self.images[name] = (payload, ctype.split("/")[-1])
        if not self.html:
            raise SystemExit("MHTML 中未找到 text/html 部分")
        return self


# --------------------------------------------------------------------------
# 试卷解析
# --------------------------------------------------------------------------
class PaperParser:
    def __init__(self, html, slug, skip_orders=(), subject="scratch"):
        self.slug = slug
        self.subject = subject
        self.skip_orders = set(skip_orders)
        self.warnings = []
        self.dropped = []
        self.media_plan = {}  # 原始 basename -> 导出文件名
        self.seq = 0
        builder = TreeBuilder()
        builder.feed(html)
        self.body = next((n for n in walk(builder.root) if n.tag == "body"), builder.root)

    # -- 图片登记（题内统一序号，保证文件名唯一） -------------------------
    def register_image(self, src, qno):
        base = os.path.basename(src)
        if not base:
            return None
        if base not in self.media_plan:
            ext = base.rsplit(".", 1)[1].lower() if "." in base else "png"
            self.seq += 1
            self.media_plan[base] = f"q{qno:02d}-{self.seq}.{ext}"
        return self.media_plan[base]

    # -- 顶层节点 ---------------------------------------------------------
    def parse(self):
        paper = {
            "slug": self.slug,
            "boardCode": "cie",
            "subjectCode": self.subject,
            "level": 1,
            "source": "official",
            "status": "draft",
        }
        sections, questions = [], []
        section = None
        order = 0

        for node in self.body.children:
            if not isinstance(node, Node):
                continue
            if node.tag == "h2":
                paper["originalTitle"] = clean_text(node.text())
            elif node.tag == "p" and "考试时间" in node.text():
                for key, pat in (
                    ("durationMin", r"考试时间[：:]\s*(\d+)"),
                    ("totalScore", r"总分[：:]\s*(\d+)"),
                    ("passScore", r"及格分[：:]\s*(\d+)"),
                ):
                    m = re.search(pat, node.text())
                    if m:
                        paper[key] = int(m.group(1))
            elif node.tag == "h3":
                section = self.parse_section_header(node)
                if section:
                    sections.append(section)
            elif node.tag == "div":
                if not section:
                    self.warnings.append("题型小节之前出现题目容器，已忽略")
                    continue
                idx = order
                order += 1
                if idx in self.skip_orders:
                    continue
                q = self.parse_question(node, section, len(questions) + 1)
                if q:
                    q["_order"] = idx
                    questions.append(q)

        for s in sections:
            s["startNo"] = next(
                (q["no"] for q in questions if q["section"] == s["name"]), None
            )
            s["actualCount"] = sum(1 for q in questions if q["section"] == s["name"])

        paper["sections"] = sections
        paper["questionCount"] = len(questions)
        return paper, questions

    def parse_section_header(self, node):
        raw = clean_text(node.text())
        m = SECTION_HEAD.match(raw)
        if not m:
            self.warnings.append(f"无法解析题型小节标题: {raw[:40]}")
            return None
        name, count, per = m.group(1), int(m.group(2)), int(m.group(3))
        qtype = next((t for kw, t in SECTION_TYPES if kw in name), "single")
        return {"name": name, "type": qtype, "count": count, "scorePer": per}

    def render_rich_blocks(self, blocks, no):
        """渲染答案/解析等内容，并把其中的原附件改登记为本题图片。"""
        images, text_parts, html_parts = [], [], []
        for seg in blocks:
            buf = []
            for s in seg:
                if is_code_seg(s):
                    if buf:
                        html_parts.append("<p>" + "".join(buf) + "</p>")
                        buf = []
                    text_parts.append(s[1])
                    html_parts.append("<pre>" + escape_html(s[1]) + "</pre>")
                elif is_image_seg(s):
                    name = self.register_image(s[1], no)
                    if not name:
                        continue
                    images.append(name)
                    buf.append(f'<img src="{name}" />')
                else:
                    text = clean_text(s)
                    if not text:
                        continue
                    buf.append(escape_html(text))
                    text_parts.append(text)
            if buf:
                html_parts.append("<p>" + "".join(buf) + "</p>")
        return clean_text(" ".join(text_parts)), "".join(html_parts), images

    def expand_inline_code(self, blocks):
        """题干里把「说明文字 + 压平代码」拆开，并合并相邻纯代码块。"""
        expanded = []
        for seg in blocks:
            new_seg = []
            for s in seg:
                if isinstance(s, str):
                    prefix, code = split_prose_code(s)
                    if code is not None:
                        if prefix:
                            new_seg.append(prefix)
                        new_seg.append(("code", code))
                    else:
                        new_seg.append(s)
                else:
                    new_seg.append(s)
            if new_seg:
                expanded.append(new_seg)

        merged = []
        for seg in expanded:
            if (
                len(seg) == 1
                and is_code_seg(seg[0])
                and merged
                and len(merged[-1]) == 1
                and is_code_seg(merged[-1][0])
            ):
                merged[-1] = [("code", merged[-1][0][1] + "\n" + seg[0][1])]
            else:
                merged.append(seg)
        return merged

    def parse_question(self, container, section, no):
        self.seq = 0
        kids = [c for c in container.children if isinstance(c, Node) and c.tag == "div"]
        if not kids:
            self.warnings.append(f"第 {no} 题容器为空")
            return None

        answer_node = next((c for c in kids if "answer" in c.classes), None)
        analysis_node = next((c for c in kids if "analysis" in c.classes), None)
        content_nodes = [
            c
            for c in kids
            if c is not answer_node
            and c is not analysis_node
            and not clean_text(c.text()).startswith("【")
        ]
        stem_node = content_nodes[0] if content_nodes else None
        option_node = content_nodes[1] if len(content_nodes) > 1 else None

        # ---- 题干 ----
        stem_blocks = []
        if stem_node is not None:
            collect_blocks(stem_node, stem_blocks)
        stem_blocks = [merge_segments(b) for b in stem_blocks]
        stem_blocks = [b for b in stem_blocks if b]
        if stem_blocks and isinstance(stem_blocks[0][0], str):
            stem_blocks[0][0] = re.sub(r"^\s*\d+\s*[、.．]\s*", "", stem_blocks[0][0])
        stem_blocks = [
            [s for s in b if not (isinstance(s, str) and not s.strip())] for b in stem_blocks
        ]
        stem_blocks = [b for b in stem_blocks if b]
        stem_blocks = self.expand_inline_code(stem_blocks)

        stem_images, stem_text_parts, stem_html_parts = [], [], []
        for seg in stem_blocks:
            buf = []
            for s in seg:
                if is_code_seg(s):
                    # 代码块独立成 <pre>，不能塞进 <p>，否则换行在渲染端会被丢掉
                    if buf:
                        stem_html_parts.append("<p>" + "".join(buf) + "</p>")
                        buf = []
                    stem_text_parts.append(s[1])
                    stem_html_parts.append("<pre>" + escape_html(s[1]) + "</pre>")
                elif is_image_seg(s):
                    name = self.register_image(s[1], no)
                    if not name:
                        continue
                    stem_images.append(name)
                    buf.append(f'<img src="{name}" />')
                else:
                    buf.append(escape_html(s))
                    stem_text_parts.append(s)
            if buf:
                stem_html_parts.append("<p>" + "".join(buf) + "</p>")

        stem_text = clean_text(" ".join(stem_text_parts))
        stem_text = re.sub(r"试题类型[：:]\s*\S+$", "", stem_text).strip()

        # ---- 选项 ----
        options, opt_images = self.parse_options(option_node, no)

        # ---- 答案 ----
        qtype = section["type"]
        answer_raw = clean_text(answer_node.text()) if answer_node is not None else ""
        letters = []
        if qtype != "coding":
            norm = re.sub(r"\s+", "", answer_raw).replace("，", ",").replace("、", ",")
            if ANSWER_ONLY.fullmatch(norm):
                letters = norm.split(",")
            elif answer_raw:
                self.warnings.append(f"第 {no} 题答案格式无法识别: {answer_raw[:24]}")

        # ---- 解析与编程题参考答案（可能混入下一节标题或包含图片） ----
        answer_blocks, analysis_blocks = [], []
        if qtype == "coding" and answer_node is not None:
            # 新模板把「参考程序：」及程序截图放在 answer 区，应作为解析内容保留。
            collect_blocks(answer_node, answer_blocks)
        if analysis_node is not None:
            collect_blocks(analysis_node, analysis_blocks)
        if answer_blocks and analysis_blocks:
            answer_text = re.sub(
                r"\s+", "", " ".join(s for seg in answer_blocks for s in seg if isinstance(s, str))
            )
            analysis_text = re.sub(
                r"\s+", "", " ".join(s for seg in analysis_blocks for s in seg if isinstance(s, str))
            )
            if answer_text == analysis_text:
                # 旧模板在两区重复保存评分标准；保留 analysis，仅补 answer 独有图片。
                known_images = {
                    s[1] for seg in analysis_blocks for s in seg if is_image_seg(s)
                }
                for seg in answer_blocks:
                    extra = [
                        s for s in seg
                        if is_image_seg(s) and s[1] not in known_images
                    ]
                    if extra:
                        analysis_blocks.append(extra)
                        known_images.update(s[1] for s in extra)
            else:
                analysis_blocks = answer_blocks + analysis_blocks
        elif answer_blocks:
            analysis_blocks = answer_blocks
        analysis_blocks, leaked = truncate_section_leak(analysis_blocks)
        if leaked:
            self.warnings.append(f"第 {no} 题解析末尾混入题型标题，已截断")
        analysis_text, analysis_html, analysis_images = self.render_rich_blocks(
            analysis_blocks, no
        )

        for o in options:
            o["isCorrect"] = o["label"] in letters
        option_labels = [o["label"] for o in options]
        for lab in letters:
            if lab not in option_labels:
                self.warnings.append(f"第 {no} 题答案 {lab} 不在选项中")
        if qtype != "coding" and not letters:
            self.warnings.append(f"第 {no} 题未解析到正确答案")
        if not analysis_html:
            self.warnings.append(f"第 {no} 题缺少解析")

        return {
            "no": no,
            "section": section["name"],
            "type": qtype,
            "score": section["scorePer"],
            "difficulty": "medium",
            "kpCode": "",
            "stem": stem_text,
            "stemHtml": "".join(stem_html_parts),
            "images": stem_images + opt_images + analysis_images,
            "options": options,
            "answer": letters,
            "analysis": analysis_text,
            "analysisHtml": analysis_html,
            "status": "draft",
        }

    def parse_options(self, node, no):
        if node is None:
            return [], []
        blocks = []
        collect_blocks(node, blocks)
        options, images = [], []
        for seg in blocks:
            seg = merge_segments(seg)
            if not seg:
                continue
            head = seg[0] if isinstance(seg[0], str) else ""
            m = OPTION_HEAD.match(head)
            if m:
                label, rest = m.group(1), clean_text(m.group(2))
                options.append({"label": label, "content": rest, "image": "", "isCorrect": False})
                # rest 已写入 content；后续片段只保留图片或换段后的追加内容。
                seg = list(seg[1:])
            elif not options:
                self.warnings.append(f"第 {no} 题选项段无标号，已跳过: {head[:30]}")
                continue

            for s in seg:
                if is_code_seg(s):
                    cur = options[-1]["content"]
                    options[-1]["content"] = f"{cur}\n{s[1]}".strip() if cur else s[1]
                elif is_image_seg(s):
                    if options[-1]["image"]:
                        self.warnings.append(
                            f"第 {no} 题选项 {options[-1]['label']} 含多张图片，已取第一张"
                        )
                        continue
                    name = self.register_image(s[1], no)
                    if not name:
                        continue
                    images.append(name)
                    options[-1]["image"] = name
                elif s:
                    cur = options[-1]["content"]
                    options[-1]["content"] = f"{cur} {s}".strip()
        for o in options:
            lines = split_flat_code(o["content"])
            if len(lines) > 1:
                o["content"] = "\n".join(lines)
            else:
                o["content"] = attach_code_comment(o["content"])
        return options, images


# --------------------------------------------------------------------------
# 去重：文档中同一道编程题被重复导出两次
# --------------------------------------------------------------------------
def stem_signature(q):
    return re.sub(r"\s+", "", q["stem"])[:80]


def find_duplicate_orders(questions):
    groups = {}
    for q in questions:
        groups.setdefault(stem_signature(q), []).append(q)
    skip, dropped = set(), []
    for group in groups.values():
        if len(group) < 2:
            continue
        # 优先保留「编程题 + 无选项」的那份（另一份常套着判断题外壳）
        best = min(group, key=lambda q: (0 if q["type"] == "coding" else 1, len(q["options"])))
        for q in group:
            if q is best:
                continue
            skip.add(q["_order"])
            dropped.append(
                {
                    "order": q["_order"],
                    "no": q["no"],
                    "type": q["type"],
                    "stem": q["stem"][:40],
                    "reason": f"与第 {best['no']} 题内容重复，保留编程题版本",
                }
            )
    return skip, dropped


# --------------------------------------------------------------------------
# 校验
# --------------------------------------------------------------------------
def validate(paper, questions):
    errors, warns = [], []

    for s in paper["sections"]:
        if s["count"] != s["actualCount"]:
            warns.append(f"小节「{s['name']}」声明 {s['count']} 题，实际 {s['actualCount']} 题")

    total = sum(q["score"] for q in questions)
    if paper.get("totalScore") and total != paper["totalScore"]:
        warns.append(f"题目分值合计 {total}，与卷面总分 {paper['totalScore']} 不一致")

    for q in questions:
        n = q["no"]
        if q["type"] == "coding":
            if not q["analysis"] and not q["analysisHtml"]:
                errors.append(f"第 {n} 题（问答）缺少评分标准或参考程序")
            continue
        if not q["stem"] and not q["images"]:
            errors.append(f"第 {n} 题题干为空")
        if len(q["options"]) < 2:
            errors.append(f"第 {n} 题选项不足 2 个")
        correct = [o["label"] for o in q["options"] if o["isCorrect"]]
        if q["type"] in ("single", "judge") and len(correct) != 1:
            errors.append(f"第 {n} 题正确答案数量为 {len(correct)}，应为 1")
        if len({o["label"] for o in q["options"]}) != len(q["options"]):
            errors.append(f"第 {n} 题选项标号重复")
    return errors, warns


# --------------------------------------------------------------------------
# 元信息与输出
# --------------------------------------------------------------------------
SUBJECT_NAMES = {"scratch": "Scratch", "python": "Python", "cpp": "C/C++", "robot": "机器人"}

# 标题里出现的关键词决定科目；都不命中时按 Scratch 处理
SUBJECT_RULES = (
    ("python", ("python",)),
    ("cpp", ("c++", "cpp", "c语言")),
    ("robot", ("机器人",)),
)


def detect_subject(title):
    low = (title or "").lower()
    for code, keys in SUBJECT_RULES:
        if any(k in low for k in keys):
            return code
    return "scratch"


def slug_from(title, subject="scratch"):
    m = re.search(r"(\d{4})\s*年?\s*(\d{2})", title or "")
    ym = f"{m.group(1)}{m.group(2)}" if m else "000000"
    lv = re.search(r"([一二三四五六七八九十]|\d+)\s*级", title or "")
    v = lv.group(1) if lv else "1"
    v = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5}.get(v, v)
    return f"cie-{subject}-l{v}-{ym}"


def derive_meta(paper):
    title = paper.get("originalTitle", "")
    m = re.search(r"(\d{4})\s*年?\s*(\d{2})", title)
    if m:
        paper["year"], paper["month"] = int(m.group(1)), int(m.group(2))
    lv = re.search(r"([一二三四五六七八九十]|\d+)\s*级", title)
    if lv:
        v = lv.group(1)
        paper["level"] = int({"一": 1, "二": 2, "三": 3, "四": 4, "五": 5}.get(v, v))
    subject = SUBJECT_NAMES.get(paper.get("subjectCode"), paper.get("subjectCode", "Scratch"))
    paper["title"] = f"电子学会 {subject} {paper['level']}级 {paper['year']}年{paper['month']:02d}月真题"
    return paper


def assess_completeness(paper, questions):
    """以卷面声明为基准，判定题目是否齐全（只标记，不阻断入库）。"""
    sections = paper["sections"]
    expected = sum(s["count"] for s in sections)
    actual = len(questions)
    issues = []
    for s in sections:
        gap = s["count"] - s["actualCount"]
        if gap <= 0:
            continue
        first = s["actualCount"] + 1
        last = s["count"]
        issues.append(
            {
                "section": s["name"],
                "declared": s["count"],
                "actual": s["actualCount"],
                "missing": gap,
                "position": f"第 {first} 题" if gap == 1 else f"第 {first}–{last} 题",
                "suspectedCause": "该位置内容与其它题重复或导出错位，原文已无有效题目",
            }
        )
    return {
        "status": "complete" if expected == actual else "incomplete",
        "expectedQuestionCount": expected,
        "actualQuestionCount": actual,
        "missingQuestionCount": max(expected - actual, 0),
        "expectedTotalScore": sum(s["count"] * s["scorePer"] for s in sections),
        "actualTotalScore": sum(q["score"] for q in questions),
        "issues": issues,
        "checkedAt": datetime.now().isoformat(timespec="seconds"),
    }


def write_preview(doc, path, media_prefix):
    """生成人工校对用的静态页面（P1 校对页的轻量替代）。"""
    paper = doc["paper"]
    cards = []
    for q in doc["questions"]:
        opts = []
        for o in q["options"]:
            body = (
                f'<img src="{media_prefix}{o["image"]}" />'
                if o["image"]
                else f'<span>{escape_html(o["content"])}</span>'
            )
            opts.append(
                f'<li class="opt{" ok" if o["isCorrect"] else ""}">'
                f'<b>{o["label"]}</b>{body}</li>'
            )
        stem_html = re.sub(
            r'src="([^"]+)"', lambda m: f'src="{media_prefix}{m.group(1)}"', q["stemHtml"]
        )
        analysis_html = re.sub(
            r'src="([^"]+)"', lambda m: f'src="{media_prefix}{m.group(1)}"', q["analysisHtml"]
        )
        answer = "、".join(q["answer"]) or "按评分标准或参考程序给分"
        cards.append(
            f'<section class="q"><header><span class="no">{q["no"]}</span>'
            f'<span class="tag">{q["type"]}</span><span class="tag">{q["score"]} 分</span>'
            f'<span class="ans">答案 {answer}</span></header>'
            f'<div class="stem">{stem_html}</div>'
            f'<ul class="opts">{"".join(opts)}</ul>'
            f'<details><summary>解析</summary>'
            f'<div class="analysis">{analysis_html or escape_html(q["analysis"])}</div>'
            f"</details></section>"
        )

    comp = paper.get("completeness") or {}
    warn_html = ""
    if comp.get("status") == "incomplete":
        items = "".join(
            f"<li>{i['section']}：声明 {i['declared']} 题，实际 {i['actual']} 题，"
            f"缺 {i['missing']} 题（{i['position']}）</li>"
            for i in comp.get("issues", [])
        )
        dup = "".join(
            f"<li>已剔除重复块：{escape_html(d['stem'][:30])}…</li>"
            for d in paper.get("dropped", [])
        )
        warn_html = (
            f'<div class="warn"><b>题目不完整</b>：实际 {comp["actualQuestionCount"]} / '
            f'声明 {comp["expectedQuestionCount"]} 题，分值 {comp["actualTotalScore"]} / '
            f"{comp['expectedTotalScore']}。<ul>{items}{dup}</ul></div>"
        )

    html = f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{escape_html(paper['title'])} · 解析校对</title>
<style>
  body {{ margin: 0 auto; padding: 24px 16px 48px; max-width: 820px;
          font: 14px/1.7 "PingFang SC", system-ui, sans-serif; color: #171717; background: #f7f7f8; }}
  h1 {{ font-size: 18px; margin: 0 0 4px; }}
  .meta {{ color: #52525b; font-size: 13px; margin-bottom: 20px; }}
  .q {{ background: #fff; border: 1px solid rgba(23,23,23,.12); border-radius: 12px;
        padding: 16px; margin-bottom: 12px; }}
  header {{ display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 12px; color: #52525b; }}
  .no {{ background: #4b3fe3; color: #fff; border-radius: 999px; padding: 1px 9px; font-weight: 600; }}
  .tag {{ border: 1px solid rgba(23,23,23,.12); border-radius: 999px; padding: 1px 8px; }}
  .ans {{ margin-left: auto; color: #4b3fe3; font-weight: 600; }}
  .stem p, .analysis p {{ margin: 6px 0; }}
  .stem pre, .analysis pre {{ margin: 8px 0; padding: 10px 12px; border-radius: 8px;
        background: #0f172a; color: #e2e8f0; overflow-x: auto;
        font: 13px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; }}
  .stem img, .opt img, .analysis img {{ max-width: 100%; height: auto; display: block;
        border: 1px solid rgba(23,23,23,.08); border-radius: 8px; margin: 6px 0; }}
  .opts {{ list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 8px; }}
  .opt {{ display: flex; gap: 10px; align-items: flex-start; padding: 8px 10px;
          border: 1px solid rgba(23,23,23,.12); border-radius: 8px; }}
  .opt b {{ flex: 0 0 auto; width: 18px; height: 18px; border-radius: 50%;
            background: #efeef2; text-align: center; line-height: 18px; font-size: 12px; }}
  .opt.ok {{ border-color: #4b3fe3; background: #f2f7ff; }}
  .opt.ok b {{ background: #4b3fe3; color: #fff; }}
  details {{ margin-top: 10px; font-size: 13px; }}
  summary {{ cursor: pointer; color: #52525b; }}
  .analysis {{ color: #3f3f46; }}
  .warn {{ border: 1px solid #efaa17; background: #fffbeb; color: #422006;
           border-radius: 8px; padding: 10px 12px 10px 28px; font-size: 13px; margin-bottom: 16px; }}
  .warn b {{ color: #b45309; }}
  .warn ul {{ margin: 6px 0 0; padding-left: 16px; }}
</style></head><body>
<h1>{escape_html(paper['title'])}</h1>
<div class="meta">{paper['questionCount']} 题 · {paper['totalScore']} 分 · {paper.get('durationMin', '?')} 分钟
 · 来源 {escape_html(paper['sourceFile'])}</div>
{warn_html}
{"".join(cards)}
</body></html>"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)


def parse_tags_arg(raw):
    tags, seen = [], set()
    for part in re.split(r"[,，]", raw or ""):
        tag = part.strip()
        if not tag or tag in seen:
            continue
        seen.add(tag)
        tags.append(tag)
    return tags


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("source")
    ap.add_argument("--out", default="data")
    ap.add_argument("--no-media", action="store_true")
    ap.add_argument("--tags", default=None, help="可选试卷标签，逗号分隔，如 高频考点,含编程题")
    args = ap.parse_args()

    src = Source(args.source).load()
    probe = PaperParser(src.html, "probe")
    title = next((clean_text(n.text()) for n in walk(probe.body) if n.tag == "h2"), "")
    subject = detect_subject(title)
    slug = slug_from(title, subject)

    parser = PaperParser(src.html, slug, subject=subject)
    paper, questions = parser.parse()
    skip, dropped = find_duplicate_orders(questions)
    if skip:
        parser = PaperParser(src.html, slug, skip_orders=skip, subject=subject)
        paper, questions = parser.parse()

    paper = derive_meta(paper)
    if args.tags is not None:
        paper["tags"] = parse_tags_arg(args.tags)
    paper["sourceFile"] = os.path.basename(args.source)
    paper["parsedAt"] = datetime.now().isoformat(timespec="seconds")
    paper["dropped"] = dropped
    paper["completeness"] = assess_completeness(paper, questions)
    for q in questions:
        q["sourceOrder"] = q.pop("_order", None)

    errors, warns = validate(paper, questions)

    media_dir = os.path.join(args.out, "media", slug)
    exported, missing = 0, []
    if not args.no_media:
        os.makedirs(media_dir, exist_ok=True)
        for base, out_name in parser.media_plan.items():
            if base in src.images:
                data, _ = src.images[base]
                with open(os.path.join(media_dir, out_name), "wb") as f:
                    f.write(data)
                exported += 1
            else:
                missing.append(base)
    for base in missing:
        errors.append(f"图片附件缺失: {base}")

    paper["extraction"] = {
        "format": "mhtml",
        "parser": "scripts/import_exam.py",
        "parserVersion": "1.6",
        "sourceSha256": src.sha256,
        "attachmentCount": len(src.images),
        "referencedImageCount": len(parser.media_plan),
        "exportedImageCount": exported,
        "missingAttachments": missing,
        "warnings": parser.warnings + warns,
    }

    doc = {"paper": paper, "questions": questions}
    os.makedirs(os.path.join(args.out, "papers"), exist_ok=True)
    # 有阻断错误时只留调试产物，绝不生成 seed 会读取的正式 .json。
    out_json = os.path.join(
        args.out, "papers", f"{slug}.json" if not errors else f"{slug}.rejected"
    )
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)

    preview_path = os.path.join(args.out, "papers", f"{slug}.preview.html")
    write_preview(doc, preview_path, f"../media/{slug}/")

    print(f"试卷  {paper['title']}")
    print(f"文件  {paper['sourceFile']}")
    print(f"题量  {paper['questionCount']} 题  "
          + " / ".join(f"{s['name']}{s['actualCount']}" for s in paper["sections"]))
    print(f"分值  {paper['totalScore']} 分，限时 {paper.get('durationMin', '?')} 分钟")
    comp = paper["completeness"]
    gap = ""
    if comp["status"] != "complete":
        gap = "（缺 {} 题，分值 {}/{}）· 需人工确认".format(
            comp["missingQuestionCount"], comp["actualTotalScore"], comp["expectedTotalScore"]
        )
    print(f"完整  {comp['status']}：{comp['actualQuestionCount']}/{comp['expectedQuestionCount']} 题{gap}")
    print(f"图片  {exported} 张 -> {media_dir}")
    print(f"JSON  {out_json}")
    print(f"校对  {preview_path}")
    print(f"校验  {'通过' if not errors else f'{len(errors)} 项错误'}"
          + (f"，{len(warns)} 项提示" if warns else ""))
    for e in errors:
        print("  [错误] " + e)
    for w in warns:
        print("  [提示] " + w)
    for d in dropped:
        print(f"  [剔除] 原第 {d['no']} 题（{d['type']}）{d['reason']}: {d['stem']}")

    print("\n序号  题型    分值  选项  图片  答案  题干")
    for q in questions:
        print(f"{q['no']:>3}   {q['type']:<6} {q['score']:>3}  "
              f"{len(q['options']):>3}  {len(q['images']):>4}  "
              f"{','.join(q['answer']) or '-':<5} {q['stem'][:34]}")

    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
