/** 顶层模块与信息素养维度配置：只改这里即可增删模块 / 栏目 / 组别 / 赛程 */

import type { IconName } from "@/components/Icon";

export type ModuleCode = "exam" | "contest" | "hardware";

export interface ModuleMenuItem {
  code: string;
  name: string;
  description: string;
  path: string;
  kind: "practice" | "content";
  icon: IconName;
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
  /** lucide 图标名，对应 components/Icon.tsx 的注册表 */
  icon: IconName;
  /** 模块主色（hex），用于入口卡图标底与进入文案 */
  color: string;
}

export const MODULES: ModuleConfig[] = [
  {
    code: "contest",
    name: "信息素养大赛",
    short: "信息素养",
    tagline: "算法应用主题赛",
    description: "真题、专项刷题与模拟题，附赛事说明、规则解读视频和官方文件。",
    entryPath: "/contest",
    filters: ["group", "year", "round"],
    icon: "lightbulb",
    color: "#14b8a6",
    menu: [
      {
        code: "papers",
        name: "真题练习",
        description: "按组别 / 年度 / 赛程进入真题列表",
        path: "/contest/papers",
        kind: "practice",
        icon: "file-text",
      },
      {
        code: "drill",
        name: "刷题",
        description: "专项与杂项练习集，即时判分看解析",
        path: "/contest/drill",
        kind: "practice",
        icon: "zap",
      },
      {
        code: "mock",
        name: "模拟题",
        description: "整卷计时模拟，按组别与年度筛选",
        path: "/contest/mock",
        kind: "practice",
        icon: "timer",
      },
      {
        code: "intro",
        name: "赛事说明",
        description: "赛制、分组、平行场景、大纲范围与评分规则",
        path: "/contest/intro",
        kind: "content",
        icon: "book-open",
      },
      {
        code: "videos",
        name: "规则解读视频",
        description: "按年份与场景归档的规则解读视频",
        path: "/contest/videos",
        kind: "content",
        icon: "play-circle",
      },
      {
        code: "materials",
        name: "官方文件",
        description: "赛项说明、样题解读、历史样题等 PDF 原件",
        path: "/contest/materials",
        kind: "content",
        icon: "file-down",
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
    icon: "graduation-cap",
    color: "#4b3fe3",
    menu: [
      {
        code: "papers",
        name: "真题练习",
        description: "按主办方 / 科目 / 等级进入真题列表",
        path: "/exam",
        kind: "practice",
        icon: "file-text",
      },
    ],
  },
  {
    code: "hardware",
    name: "硬件自学",
    short: "硬件",
    tagline: "ESP32 · 拖积木",
    description: "用家里已有的 ESP32 起步，Mixly / Mind+ 里拖积木就能做，每周一次从点亮 LED 走到循迹避障，不写一行代码。",
    entryPath: "/hardware",
    filters: [],
    icon: "bot",
    color: "#f59e0b",
    menu: [
      {
        code: "course",
        name: "自学课程",
        description: "器材清单、家长参考与 12 周安排",
        path: "/hardware",
        kind: "content",
        icon: "book-open",
      },
    ],
  },
];

export const CONTEST_MODULE: ModuleConfig =
  MODULES.find((m) => m.code === "contest") ?? MODULES[0];

export const HARDWARE_MODULE: ModuleConfig =
  MODULES.find((m) => m.code === "hardware") ?? MODULES[0];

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

export const CONTEST_YEARS = [2026, 2025, 2024, 2023] as const;

export function findModule(code?: string): ModuleConfig {
  return MODULES.find((m) => m.code === code) ?? MODULES[0];
}

export function groupName(code: string): string {
  return CONTEST_GROUPS.find((g) => g.code === code)?.name ?? code;
}

export function roundName(code: string): string {
  return CONTEST_ROUNDS.find((r) => r.code === code)?.name ?? code;
}