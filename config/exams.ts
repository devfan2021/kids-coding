/** 考试分类配置：只改这里即可增删主办方 / 科目 / 等级 */

import type { IconName } from "@/components/Icon";

export interface SubjectConfig {
  code: string;
  name: string;
  levels: number[];
  /** lucide 图标名，对应 components/Icon.tsx 的注册表 */
  icon: IconName;
  /** 科目主色（hex），用于 chip 选中态与图标底 */
  color: string;
}

export interface BoardConfig {
  code: string;
  name: string;
  short: string;
  subjects: SubjectConfig[];
}

export const BOARDS: BoardConfig[] = [
  {
    code: "cie",
    name: "中国电子学会",
    short: "电子学会",
    subjects: [
      { code: "scratch", name: "Scratch", levels: [1, 2, 3, 4], icon: "puzzle", color: "#f59e0b" },
      { code: "python", name: "Python", levels: [1, 2, 3, 4, 5, 6], icon: "terminal", color: "#0ea5e9" },
      { code: "cpp", name: "C/C++", levels: [1, 2, 3, 4, 5, 6, 7, 8], icon: "braces", color: "#6366f1" },
      { code: "robot", name: "机器人", levels: [1, 2, 3, 4, 5, 6], icon: "bot", color: "#10b981" },
    ],
  },
  {
    code: "ccf",
    name: "中国计算机学会",
    short: "CCF",
    subjects: [
      { code: "block", name: "图形化", levels: [1, 2, 3, 4, 5, 6, 7, 8], icon: "puzzle", color: "#f59e0b" },
      { code: "python", name: "Python", levels: [1, 2, 3, 4, 5, 6, 7, 8], icon: "terminal", color: "#0ea5e9" },
      { code: "cpp", name: "C/C++", levels: [1, 2, 3, 4, 5, 6, 7, 8], icon: "braces", color: "#6366f1" },
    ],
  },
];

export function findBoard(code?: string): BoardConfig {
  return BOARDS.find((b) => b.code === code) ?? BOARDS[0];
}

export function findSubject(board: BoardConfig, code?: string): SubjectConfig {
  return board.subjects.find((s) => s.code === code) ?? board.subjects[0];
}

export function subjectName(code: string): string {
  for (const b of BOARDS) {
    const s = b.subjects.find((x) => x.code === code);
    if (s) return s.name;
  }
  return code;
}
