/** 硬件自学课：课程结构由 data/hardware/course.json 提供，这里只做类型与纯逻辑 */

export interface HardwareKitItem {
  name: string;
  note: string;
}

export interface HardwareKitTodo extends HardwareKitItem {
  price: string;
  reason: string;
}

/** 演示类型：接线示意图与积木运行动画的 key，图与交互在 components/hardware 下实现 */
export type HardwareDemoKind = "led-blink" | "button-led";

/** 分步教学：一步一个动作，正文用口语，别写成文档 */
export interface HardwareLessonStep {
  title: string;
  text: string;
}

export interface HardwareWeek {
  no: number;
  title: string;
  minutes: number;
  devices: string[];
  wiring: string;
  /** 图形化积木步骤：按顺序拖出来即可，不写代码 */
  blocks: string[];
  /** 可选：一句话教学目标（孩子视角），有详细教学的周使用 */
  goal?: string;
  /** 可选：分步详细教学，只有第 1、2 周试点 */
  lesson?: HardwareLessonStep[];
  /** 可选：复盘时问孩子的问题 */
  ask?: string[];
  /** 可选：图解 + 动画演示；有 demo 的周不再重复渲染 blocks 列表 */
  demo?: HardwareDemoKind;
  verify: string;
  pitfall: string;
}

export interface HardwareStage {
  id: string;
  name: string;
  goal: string;
  weeks: HardwareWeek[];
}

export interface HardwareCourse {
  version: number;
  title: string;
  summary: string;
  board: string;
  environment: string[];
  kit: {
    owned: HardwareKitItem[];
    todo: HardwareKitTodo[];
  };
  rules: string[];
  stages: HardwareStage[];
}

/** 总周数：页面顶部用来显示“共 N 周” */
export function weekCount(course: HardwareCourse): number {
  return course.stages.reduce((sum, stage) => sum + stage.weeks.length, 0);
}

/** 周次 + 所属阶段：详情页导航与列表跳转都要用 */
export interface HardwareWeekRef {
  week: HardwareWeek;
  stage: HardwareStage;
}

/** 把 stages[].weeks[] 摊平成按周次排列的顺序表，页面不再自己写查找逻辑 */
export function allWeeks(course: HardwareCourse): HardwareWeekRef[] {
  return course.stages.flatMap((stage) => stage.weeks.map((week) => ({ week, stage })));
}

export function findWeek(course: HardwareCourse, no: number): HardwareWeekRef | null {
  return allWeeks(course).find((ref) => ref.week.no === no) ?? null;
}

/** 待补器材总价下限估算（只解析“约 N 元”里的数字，用于给家长一个量级） */
export function estimateTodoBudget(course: HardwareCourse): number {
  return course.kit.todo.reduce((sum, item) => {
    const m = item.price.match(/(\d+(?:\.\d+)?)/);
    return sum + (m ? Number(m[1]) : 0);
  }, 0);
}
