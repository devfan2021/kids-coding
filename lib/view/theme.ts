import type { CSSProperties } from "react";
import { findBoard, findSubject } from "@/config/exams";
import { CONTEST_MODULE } from "@/config/modules";

/** 状态色（与 docs/ui-design.md §3 对齐） */
export const SEMANTIC = {
  brand: "#4b3fe3",
  good: "#16a34a",
  warn: "#d97706",
  bad: "#f43f5e",
} as const;

/**
 * 在子树内覆盖 --color-brand / --color-brand-soft，
 * 让 bg-brand / text-brand / border-brand / bg-brand-soft 等既有工具类
 * 自动切换为模块色或科目色（无需在页面里重复写内联色值）。
 */
export function accentTheme(color: string): CSSProperties {
  return {
    "--color-brand": color,
    "--color-brand-soft": `${color}14`,
  } as CSSProperties;
}

/** 题目卡片/结果页等按试卷所属模块或科目取主题色 */
export function paperAccent(
  moduleCode: string,
  boardCode: string,
  subjectCode: string,
): string {
  if (moduleCode === "contest") return CONTEST_MODULE.color;
  const board = findBoard(boardCode);
  return findSubject(board, subjectCode).color;
}
