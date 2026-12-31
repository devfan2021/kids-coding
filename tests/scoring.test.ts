import { describe, expect, it } from "vitest";
import {
  correctLabels,
  gradeAnswer,
  gradePaper,
  isObjective,
  manualScoreTotal,
} from "@/lib/domain/scoring";
import type { Question } from "@/lib/domain/types";

function q(overrides: Partial<Question> & Pick<Question, "id" | "type">): Question {
  return {
    no: 1,
    score: 2,
    difficulty: "easy",
    stem: "stem",
    stemHtml: "",
    images: [],
    analysis: "",
    analysisHtml: "",
    kpCode: "",
    options: [],
    ...overrides,
  };
}

const single = q({
  id: "q1",
  type: "single",
  options: [
    { label: "A", content: "a", image: "", isCorrect: false },
    { label: "B", content: "b", image: "", isCorrect: true },
  ],
});
const multiple = q({
  id: "q2",
  type: "multiple",
  options: [
    { label: "A", content: "a", image: "", isCorrect: true },
    { label: "B", content: "b", image: "", isCorrect: false },
    { label: "C", content: "c", image: "", isCorrect: true },
  ],
});
const judgeNoAnswer = q({
  id: "q3",
  type: "judge",
  options: [
    { label: "T", content: "对", image: "", isCorrect: false },
    { label: "F", content: "错", image: "", isCorrect: false },
  ],
});
const coding = q({
  id: "q4",
  type: "coding",
  score: 15,
  analysis: "评分标准",
});

describe("scoring", () => {
  it("区分客观题与编程题", () => {
    expect(isObjective("single")).toBe(true);
    expect(isObjective("multiple")).toBe(true);
    expect(isObjective("judge")).toBe(true);
    expect(isObjective("coding")).toBe(false);
  });

  it("正确答案按 label 排序", () => {
    expect(correctLabels(multiple)).toEqual(["A", "C"]);
  });

  it("单选/判断完全匹配，多选需集合相等且全对才给分", () => {
    expect(gradeAnswer(single, ["B"])).toBe(true);
    expect(gradeAnswer(single, ["A"])).toBe(false);
    expect(gradeAnswer(single, ["A", "B"])).toBe(false);
    expect(gradeAnswer(multiple, ["C", "A"])).toBe(true);
    expect(gradeAnswer(multiple, ["A"])).toBe(false);
    expect(gradeAnswer(multiple, ["A", "B", "C"])).toBe(false);
  });

  it("未提供答案的客观题不计分也不判错", () => {
    const result = gradePaper([single, judgeNoAnswer], { q1: ["B"], q3: ["T"] });
    expect(result.score).toBe(2);
    expect(result.correctCount).toBe(1);
    expect(result.gradedCount).toBe(1);
    expect(result.answers.find((a) => a.questionId === "q3")?.isCorrect).toBe(false);
  });

  it("全卷判分与编程题人工分合计", () => {
    const result = gradePaper([single, multiple, coding], {
      q1: ["B"],
      q2: ["A", "C"],
      q4: ["print(1)"],
    });
    expect(result.score).toBe(4);
    expect(result.correctCount).toBe(2);
    expect(result.pendingCount).toBe(1);
    expect(manualScoreTotal([single, coding], { q1: 2, q4: 12 })).toBe(12);
    // 超出上限截断、负数按 0
    expect(manualScoreTotal([coding], { q4: 99 })).toBe(15);
    expect(manualScoreTotal([coding], { q4: -3 })).toBe(0);
    expect(manualScoreTotal([coding], { q4: null })).toBe(0);
  });
});
