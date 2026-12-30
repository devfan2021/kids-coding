/** 家长规划领域模型：纯类型与日期判断，不依赖 React / 文件系统 / Prisma */

export type ParentPlanModuleCode = "contest" | "exam";
export type ParentPlanSource = "user" | "editorial" | "official";

export interface ParentPlanTarget {
  examName: string;
  year: number;
  groupCode?: string;
  scope?: string;
  boardCode?: string;
  subjectCode?: string;
  level?: number;
}

export interface ParentPlanStage {
  id: string;
  period: string;
  focus: string;
  title?: string;
  /** yyyy-mm-dd，仅用于高亮当前阶段，不代表官方赛程日期 */
  startDate?: string;
  endDate?: string;
}

export interface ParentPlanLink {
  label: string;
  href: string;
  note?: string;
}

/** 跨阶段通用的执行建议（每周节奏、重叠安排、家长陪练原则等） */
export interface ParentPlanSection {
  id: string;
  title: string;
  items: string[];
}

export interface ParentPlan {
  slug: string;
  moduleCode: ParentPlanModuleCode;
  title: string;
  summary: string;
  target: ParentPlanTarget;
  tags: string[];
  source: ParentPlanSource;
  updatedAt: string;
  sections?: ParentPlanSection[];
  stages: ParentPlanStage[];
  practiceLinks: ParentPlanLink[];
}

export interface CurrentParentPlanStage {
  index: number;
  stage: ParentPlanStage;
}

function shanghaiDateString(now: Date): string {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** 按北京时间返回落在 startDate~endDate 内的阶段；无日期或无匹配返回 null */
export function findCurrentStage(
  plan: ParentPlan,
  now: Date = new Date(),
): CurrentParentPlanStage | null {
  const today = shanghaiDateString(now);
  for (let index = 0; index < plan.stages.length; index += 1) {
    const stage = plan.stages[index];
    if (!stage.startDate || !stage.endDate) continue;
    if (stage.startDate <= today && today <= stage.endDate) {
      return { index, stage };
    }
  }
  return null;
}
