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
export type HardwareDemoKind =
  | "led-blink"
  | "button-led"
  | "light-sensor"
  | "ultrasonic-buzzer"
  | "breathing-led";

/** 分步教学：一步一个动作，正文用口语，别写成文档 */
export interface HardwareLessonStep {
  title: string;
  text: string;
}

/** 复盘问题 + 给家长的参考答案（页面默认折叠） */
export interface HardwareAsk {
  q: string;
  a: string;
}

/** 作品引导图单步：孩子做什么、家长怎么问、这一步的产出 */
export interface HardwareGuideStep {
  title: string;
  child: string;
  parent: string;
  output: string;
}

/** 可选：给家长看的「一个作品怎么引导孩子完成」6 步图解 */
export interface HardwareWeekGuide {
  title: string;
  subtitle: string;
  intro: string;
  steps: HardwareGuideStep[];
}

export interface HardwareWeek {
  no: number;
  title: string;
  minutes: number;
  devices: string[];
  /** 生活问题开场：先问孩子一个熟悉的问题，再动手 */
  problem: string;
  /** 本周能做出什么：一个看得见的作品 / 现象 */
  output: string;
  /** 能力标签：对应编程与硬件概念，目录与详情都展示 */
  concepts: string[];
  wiring: string;
  /** 图形化积木步骤：按顺序拖出来即可，不写代码；有 demo 的周省略（以动画演示为准） */
  blocks?: string[];
  /** 可选：一句话教学目标（孩子视角），有详细教学的周使用 */
  goal?: string;
  /** 回家还能怎么改：不给新器材的家庭延伸任务 */
  home: string;
  /** 可选：分步详细教学，只有第 1、2 周试点 */
  lesson?: HardwareLessonStep[];
  /** 可选：复盘时问孩子的问题（含折叠答案） */
  ask?: HardwareAsk[];
  /** 可选：给家长的术语对照（GPIO / 单位等），正文用孩子的说法，术语收在这里 */
  parentNotes?: string[];
  /** 可选：作品引导图（家长视角的 6 步闭环） */
  guide?: HardwareWeekGuide;
  /** 可选：图解 + 动画演示；有 demo 的周不再重复渲染 blocks 列表 */
  demo?: HardwareDemoKind;
  verify: string;
  pitfall: string;
}

export interface HardwareStage {
  id: string;
  name: string;
  goal: string;
  /** 阶段成果：做完这个阶段孩子能完成什么 */
  outcome: string;
  /** 阶段能力标签 */
  concepts: string[];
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
  /** 给家长的陪伴方式 */
  parentTips: string[];
  /** 家长常见问题（页面折叠展示） */
  parentFaq: HardwareAsk[];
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

const DEMO_KINDS: HardwareDemoKind[] = [
  "led-blink",
  "button-led",
  "light-sensor",
  "ultrasonic-buzzer",
  "breathing-led",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function fail(message: string): never {
  throw new Error(`course.json 校验失败：${message}`);
}

/**
 * 读取后的运行时校验：字段缺失或类型错误直接抛错，
 * 避免页面把 undefined 渲染成空白且不报错。
 */
export function validateCourse(value: unknown): HardwareCourse {
  if (!isRecord(value)) fail("顶层应为对象");
  const course = value as unknown as HardwareCourse;

  if (!Array.isArray(course.stages) || course.stages.length === 0) {
    fail("stages 应为非空数组");
  }
  if (!isRecord(course.kit) || !Array.isArray(course.kit.owned) || !Array.isArray(course.kit.todo)) {
    fail("kit.owned / kit.todo 应为数组");
  }
  if (!Array.isArray(course.parentTips) || course.parentTips.some((tip) => typeof tip !== "string")) {
    fail("parentTips 应为字符串数组");
  }
  if (!Array.isArray(course.parentFaq)) {
    fail("parentFaq 应为数组");
  }
  course.parentFaq.forEach((item) => {
    if (!isRecord(item) || typeof item.q !== "string" || typeof item.a !== "string") {
      fail("parentFaq 每项都需要 q / a");
    }
  });

  course.stages.forEach((stage, si) => {
    if (!stage || typeof stage.id !== "string" || typeof stage.name !== "string") {
      fail(`第 ${si + 1} 个阶段缺 id / name`);
    }
    if (typeof stage.outcome !== "string" || !Array.isArray(stage.concepts)) {
      fail(`阶段「${stage.name}」缺 outcome / concepts`);
    }
    if (!Array.isArray(stage.weeks) || stage.weeks.length === 0) {
      fail(`阶段「${stage.name}」的 weeks 应为非空数组`);
    }

    stage.weeks.forEach((week, wi) => {
      const label = `阶段「${stage.name}」第 ${wi + 1} 周`;
      if (!week || typeof week.no !== "number" || typeof week.title !== "string") {
        fail(`${label} 缺 no / title`);
      }
      if (!Array.isArray(week.devices) || typeof week.wiring !== "string") {
        fail(`${label} 缺 devices / wiring`);
      }
      if (
        typeof week.problem !== "string" ||
        typeof week.output !== "string" ||
        typeof week.home !== "string"
      ) {
        fail(`${label} 缺 problem / output / home`);
      }
      if (!Array.isArray(week.concepts) || week.concepts.some((c) => typeof c !== "string")) {
        fail(`${label} 的 concepts 应为字符串数组`);
      }
      if (typeof week.verify !== "string" || typeof week.pitfall !== "string") {
        fail(`${label} 缺 verify / pitfall`);
      }
      if (week.demo !== undefined && !DEMO_KINDS.includes(week.demo)) {
        fail(`${label} 的 demo 值非法：${String(week.demo)}`);
      }
      if (!Array.isArray(week.blocks)) {
        fail(`${label} 缺 blocks`);
      }
      if (week.guide !== undefined) {
        const g = week.guide;
        if (
          !isRecord(g) ||
          typeof g.title !== "string" ||
          typeof g.subtitle !== "string" ||
          typeof g.intro !== "string" ||
          !Array.isArray(g.steps) ||
          g.steps.length === 0
        ) {
          fail(`${label} 的 guide 缺 title / subtitle / intro / steps`);
        }
        g.steps.forEach((step) => {
          if (
            !isRecord(step) ||
            typeof step.title !== "string" ||
            typeof step.child !== "string" ||
            typeof step.parent !== "string" ||
            typeof step.output !== "string"
          ) {
            fail(`${label} 的 guide.steps 每项都需要 title / child / parent / output`);
          }
        });
      }
      if (week.ask !== undefined) {
        if (!Array.isArray(week.ask)) fail(`${label} 的 ask 应为数组`);
        week.ask.forEach((item) => {
          if (!isRecord(item) || typeof item.q !== "string" || typeof item.a !== "string") {
            fail(`${label} 的 ask 每项都需要 q / a`);
          }
        });
      }
    });
  });

  return course;
}
