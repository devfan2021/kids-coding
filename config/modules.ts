/** 顶层模块与信息素养维度配置：只改这里即可增删模块 / 栏目 / 组别 / 赛程 */

export type ModuleCode = "exam" | "contest";

export interface ModuleMenuItem {
  code: string;
  name: string;
  description: string;
  path: string;
  kind: "practice" | "content";
}

export interface ModuleConfig {
  code: ModuleCode;
  name: string;
  short: string;
  tagline: string;
  description: string;
  entryPath: string;
  filters: string[];
  menu: ModuleMenuItem[];
}

export const MODULES: ModuleConfig[] = [
  {
    code: "contest",
    name: "信息素养大赛",
    short: "信息素养",
    tagline: "算法应用主题赛",
    description: "算法赋能文化，编程传承文明：赛事资料、规则解读视频与真题练习。",
    entryPath: "/contest",
    filters: ["group", "year", "round"],
    menu: [
      {
        code: "intro",
        name: "赛事介绍",
        description: "赛制、分组、平行场景与评分方式",
        path: "/contest/intro",
        kind: "content",
      },
      {
        code: "videos",
        name: "赛事视频",
        description: "2026 规则解读视频，按年份归档",
        path: "/contest/videos",
        kind: "content",
      },
      {
        code: "syllabus",
        name: "考试大纲",
        description: "参照标准、核心内容与考察范围",
        path: "/contest/syllabus",
        kind: "content",
      },
      {
        code: "materials",
        name: "官方资料",
        description: "赛项说明、样题、初赛说明等 PDF 查看入口",
        path: "/contest/materials",
        kind: "content",
      },
      {
        code: "papers",
        name: "真题练习",
        description: "按组别 / 年度 / 赛程进入真题列表",
        path: "/contest/papers",
        kind: "practice",
      },
      {
        code: "mock",
        name: "模拟题",
        description: "2026 样题查看与在线模拟练习（整理中）",
        path: "/contest/mock",
        kind: "practice",
      },
    ],
  },
  {
    code: "exam",
    name: "等级考试",
    short: "考级",
    tagline: "电子学会 · CCF",
    description: "按主办方、科目、等级选择考期真题，整卷模考与顺序练习。",
    entryPath: "/exam",
    filters: ["board", "subject", "level"],
    menu: [
      {
        code: "papers",
        name: "真题练习",
        description: "按主办方 / 科目 / 等级进入真题列表",
        path: "/exam",
        kind: "practice",
      },
    ],
  },

];

export const CONTEST_MODULE: ModuleConfig =
  MODULES.find((m) => m.code === "contest") ?? MODULES[0];

export const CONTEST_GROUPS = [
  { code: "primary-low", name: "小学组 1-3 年级", short: "小学低年级" },
  { code: "primary-high", name: "小学组 4-6 年级", short: "小学高年级" },
  { code: "junior", name: "初中组", short: "初中组" },
] as const;

export const CONTEST_ROUNDS = [
  { code: "preliminary", name: "初赛", short: "初赛" },
  { code: "semifinal", name: "复赛", short: "复赛" },
  { code: "final", name: "决赛", short: "决赛" },
] as const;

export const CONTEST_YEARS = [2026, 2025, 2024] as const;

export function findModule(code?: string): ModuleConfig {
  return MODULES.find((m) => m.code === code) ?? MODULES[0];
}

export function groupName(code: string): string {
  return CONTEST_GROUPS.find((g) => g.code === code)?.name ?? code;
}

export function roundName(code: string): string {
  return CONTEST_ROUNDS.find((r) => r.code === code)?.name ?? code;
}