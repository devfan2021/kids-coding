import { groupName, MODULES } from "@/config/modules";
import {
  findCurrentStage,
  type ParentPlan,
  type ParentPlanLink,
} from "@/lib/domain/parent-plan";

export interface ParentPlanCardView {
  slug: string;
  href: string;
  title: string;
  summary: string;
  moduleCode: string;
  moduleLabel: string;
  year: number;
  targetLabel: string;
  stageCount: number;
  currentStagePeriod: string | null;
  updatedAtLabel: string;
}

export interface ParentPlanStageView {
  no: number;
  id: string;
  period: string;
  title?: string;
  focus: string;
  current: boolean;
}

export type ParentPlanLinkView = ParentPlanLink;

export interface ParentPlanSectionView {
  id: string;
  title: string;
  items: string[];
}

export interface ParentPlanDetailView extends ParentPlanCardView {
  tags: string[];
  sourceLabel: string;
  currentStage: {
    period: string;
    focus: string;
  } | null;
  sections: ParentPlanSectionView[];
  stages: ParentPlanStageView[];
  practiceLinks: ParentPlanLinkView[];
}

function moduleLabel(code: string): string {
  return MODULES.find((m) => m.code === code)?.name ?? code;
}

function targetLabel(target: ParentPlan["target"]): string {
  const parts = [target.examName];
  if (target.year) parts.push(`${target.year}年`);
  if (target.groupCode) parts.push(groupName(target.groupCode));
  if (target.scope) parts.push(target.scope);
  return parts.join(" · ");
}

function sourceLabel(source: ParentPlan["source"]): string {
  if (source === "user") return "用户提供";
  if (source === "official") return "官方资料整理";
  return "编辑整理";
}

export function toParentPlanCard(
  plan: ParentPlan,
  now: Date = new Date(),
): ParentPlanCardView {
  const current = findCurrentStage(plan, now);
  return {
    slug: plan.slug,
    href: `/parent/plans/${plan.slug}`,
    title: plan.title,
    summary: plan.summary,
    moduleCode: plan.moduleCode,
    moduleLabel: moduleLabel(plan.moduleCode),
    year: plan.target.year,
    targetLabel: targetLabel(plan.target),
    stageCount: plan.stages.length,
    currentStagePeriod: current?.stage.period ?? null,
    updatedAtLabel: `更新于 ${plan.updatedAt}`,
  };
}

export function toParentPlanDetail(
  plan: ParentPlan,
  now: Date = new Date(),
): ParentPlanDetailView {
  const card = toParentPlanCard(plan, now);
  const current = findCurrentStage(plan, now);
  return {
    ...card,
    tags: plan.tags,
    sourceLabel: sourceLabel(plan.source),
    currentStage: current
      ? { period: current.stage.period, focus: current.stage.focus }
      : null,
    sections: (plan.sections ?? []).map((section) => ({
      id: section.id,
      title: section.title,
      items: section.items,
    })),
    stages: plan.stages.map((stage, index) => ({
      no: index + 1,
      id: stage.id,
      period: stage.period,
      title: stage.title,
      focus: stage.focus,
      current: current?.index === index,
    })),
    practiceLinks: plan.practiceLinks.map((link) => ({
      label: link.label,
      href: link.href,
      note: link.note,
    })),
  };
}
