import { groupName } from "@/config/modules";

export interface PaperTagSource {
  moduleCode: string;
  paperKind: "real" | "drill" | "mock";
  year: number;
  month: number;
  groupCode: string;
  tags: string[];
}

/** 列表卡片标签可见规则：年份、月份、组别、模拟卷字样已由徽标/元信息表达，不重复展示；编辑器预览与 PaperCard 共用此逻辑 */
export function splitPaperTags(source: PaperTagSource): {
  visible: string[];
  hidden: string[];
} {
  const showYear = source.year > 0 && source.paperKind !== "drill";
  const showGroup = Boolean(source.groupCode) && source.paperKind !== "drill";
  const showMonth = source.moduleCode === "exam" && source.month > 0 && source.paperKind !== "drill";
  const hiddenSet = new Set<string>([
    ...(source.paperKind === "mock" ? ["模拟卷"] : []),
    ...(showGroup ? [groupName(source.groupCode)] : []),
    ...(showYear ? [`${source.year}年`] : []),
    ...(showMonth ? [`${source.month}月`] : []),
  ]);
  const visible: string[] = [];
  const hidden: string[] = [];
  for (const tag of source.tags) {
    if (hiddenSet.has(tag)) hidden.push(tag);
    else visible.push(tag);
  }
  return { visible, hidden };
}
