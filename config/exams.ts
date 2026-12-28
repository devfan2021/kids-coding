/** 考试分类配置：只改这里即可增删主办方 / 科目 / 等级 */

export interface SubjectConfig {
  code: string;
  name: string;
  levels: number[];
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
      { code: "scratch", name: "Scratch", levels: [1, 2, 3, 4] },
      { code: "python", name: "Python", levels: [1, 2, 3, 4, 5, 6] },
      { code: "cpp", name: "C/C++", levels: [1, 2, 3, 4, 5, 6, 7, 8] },
      { code: "robot", name: "机器人", levels: [1, 2, 3, 4, 5, 6] },
    ],
  },
  {
    code: "ccf",
    name: "中国计算机学会",
    short: "CCF",
    subjects: [
      { code: "block", name: "图形化", levels: [1, 2, 3, 4, 5, 6, 7, 8] },
      { code: "python", name: "Python", levels: [1, 2, 3, 4, 5, 6, 7, 8] },
      { code: "cpp", name: "C/C++", levels: [1, 2, 3, 4, 5, 6, 7, 8] },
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
