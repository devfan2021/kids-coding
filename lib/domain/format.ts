import type { CompletenessStatus, Difficulty, QuestionType } from "./types";

export const TYPE_LABEL: Record<QuestionType, string> = {
  single: "单选题",
  multiple: "多选题",
  judge: "判断题",
  coding: "编程题",
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: "简单",
  medium: "中等",
  hard: "较难",
};

export function formatYearMonth(year: number, month: number): string {
  return `${year}年${String(month).padStart(2, "0")}月`;
}

export function levelLabel(level: number): string {
  return `${level}级`;
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function completenessLabel(status: CompletenessStatus, missing: number): string {
  if (status === "complete") return "题目齐全";
  if (status === "incomplete") return `缺 ${missing} 题`;
  return "完整性未知";
}

/** 面向国内家庭使用，统一按北京时间显示练习记录时间 */
export function formatDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}
