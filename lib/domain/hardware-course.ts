/** 硬件自学课：课程结构由 data/hardware/course.json 提供，这里只做类型与纯逻辑 */

export interface HardwareKitItem {
  name: string;
  note: string;
}

export interface HardwareKitTodo extends HardwareKitItem {
  price: string;
  reason: string;
}

export interface HardwareWeek {
  no: number;
  title: string;
  minutes: number;
  devices: string[];
  wiring: string;
  /** 图形化积木步骤：按顺序拖出来即可，不写代码 */
  blocks: string[];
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

/** 待补器材总价下限估算（只解析“约 N 元”里的数字，用于给家长一个量级） */
export function estimateTodoBudget(course: HardwareCourse): number {
  return course.kit.todo.reduce((sum, item) => {
    const m = item.price.match(/(\d+(?:\.\d+)?)/);
    return sum + (m ? Number(m[1]) : 0);
  }, 0);
}
