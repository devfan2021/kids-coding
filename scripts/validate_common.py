#!/usr/bin/env python3
"""考级 / 信息素养校验器共用的校验原语（标准库实现）。

当前先提供基础常量与 HTML 白名单检查，供后续 validate_contest.py 使用；
validate_exam.py 暂保持原样，待信息素养导入契约稳定后再逐步收敛。
"""

from __future__ import annotations

import re

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
SAFE_FILE_RE = re.compile(r"^[A-Za-z0-9._-]+\.(?:png|jpe?g|gif|webp|svg)$", re.I)
ALLOWED_TAGS = {"p", "pre", "img", "br"}
TAG_RE = re.compile(r"</?([a-zA-Z0-9]+)(?:\s[^>]*)?>")
IMG_SRC_RE = re.compile(r'<img[^>]*src="([^"]+)"', re.I)


def html_tags(html: str) -> set[str]:
    return {m.group(1).lower() for m in TAG_RE.finditer(html or "")}


def unexpected_tags(html: str) -> list[str]:
    return sorted(t for t in html_tags(html) if t not in ALLOWED_TAGS)


def image_refs(html: str) -> list[str]:
    return IMG_SRC_RE.findall(html or "")
