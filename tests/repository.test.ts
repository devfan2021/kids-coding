import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tempDir: string;
let prisma: typeof import("@/lib/data/prisma-client").prisma;
let attemptRepository: typeof import("@/lib/data/attempt-repository").attemptRepository;
let studyRepository: typeof import("@/lib/data/study-repository").studyRepository;
let userA: string;
let userB: string;
let paperId = "test-paper";

beforeAll(async () => {
  tempDir = mkdtempSync(join(tmpdir(), "kids-coding-test-"));
  const dbUrl = `file:${join(tempDir, "test.db")}`;
  process.env.DATABASE_URL = dbUrl;
  process.env.AUTH_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
  execFileSync(
    "npx",
    ["prisma", "db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"],
    { env: { ...process.env, DATABASE_URL: dbUrl }, stdio: "pipe" },
  );

  ({ prisma } = await import("@/lib/data/shared"));
  ({ attemptRepository } = await import("@/lib/data/attempt-repository"));
  ({ studyRepository } = await import("@/lib/data/study-repository"));

  const a = await prisma.user.create({
    data: { username: "learner-a", nickname: "A", role: "learner" },
  });
  const b = await prisma.user.create({
    data: { username: "learner-b", nickname: "B", role: "learner" },
  });
  userA = a.id;
  userB = b.id;

  await prisma.paper.create({
    data: {
      id: paperId,
      boardCode: "cie",
      subjectCode: "scratch",
      level: 1,
      year: 2026,
      month: 3,
      title: "测试卷",
      status: "published",
      totalScore: 7,
      contentHash: "hash-v1",
    },
  });
  await prisma.question.create({
    data: {
      id: "test-paper-q01",
      type: "single",
      stem: "1+1=?",
      analysis: "基础加法",
      options: {
        create: [
          { id: "test-paper-q01-A", label: "A", content: "1", isCorrect: false },
          { id: "test-paper-q01-B", label: "B", content: "2", isCorrect: true },
        ],
      },
    },
  });
  await prisma.question.create({
    data: {
      id: "test-paper-q02",
      type: "coding",
      stem: "输出 1",
      analysis: "评分标准 v1",
      options: { create: [] },
    },
  });
  await prisma.paperQuestion.createMany({
    data: [
      { paperId, questionId: "test-paper-q01", no: 1, score: 2 },
      { paperId, questionId: "test-paper-q02", no: 2, score: 5 },
    ],
  });
});

afterAll(async () => {
  await prisma?.$disconnect();
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
});

describe("attempt 归属校验", () => {
  it("跨用户读写与交卷均被拒绝", async () => {
    const attempt = await attemptRepository.start(userA, paperId, "exam");
    await attemptRepository.saveAnswer(userA, attempt.id, "test-paper-q01", ["B"], true);

    expect(await attemptRepository.get(userB, attempt.id)).toBeNull();
    await expect(attemptRepository.getDraft(userB, attempt.id)).rejects.toThrow();
    expect(await attemptRepository.answersOf(userB, attempt.id)).toEqual([]);
    await expect(
      attemptRepository.saveAnswer(userB, attempt.id, "test-paper-q01", ["A"], false),
    ).rejects.toThrow();
    await expect(attemptRepository.submit(userB, attempt.id)).rejects.toThrow();
    expect(await attemptRepository.getTiming(userB, attempt.id)).toBeNull();
  });
});

describe("交卷幂等与判分快照", () => {
  it("并发交卷只生效一次，结果一致", async () => {
    const attempt = await attemptRepository.start(userA, paperId, "exam");
    await attemptRepository.saveAnswer(userA, attempt.id, "test-paper-q01", ["B"], true);

    const [r1, r2] = await Promise.all([
      attemptRepository.submit(userA, attempt.id, 30),
      attemptRepository.submit(userA, attempt.id, 99),
    ]);
    expect(r1.status).toBe("submitted");
    expect(r2.status).toBe("submitted");
    expect(r1.score).toBe(2);
    expect(r2.score).toBe(2);
    expect(r1.elapsedSec).toBe(r2.elapsedSec);

    const row = await prisma.attempt.findUniqueOrThrow({ where: { id: attempt.id } });
    expect(row.snapshotJson).not.toBe("{}");
    expect(row.paperSnapshotKey).toBe("hash-v1");
    const snapshot = JSON.parse(row.snapshotJson);
    expect(snapshot["test-paper-q01"]).toMatchObject({
      type: "single",
      answer: ["B"],
      isCorrect: true,
      correctOptions: ["B"],
      analysis: "基础加法",
    });
    expect(snapshot["test-paper-q02"]).toMatchObject({
      type: "coding",
      manualScore: null,
    });

    // 题库更新后快照保留旧判定，不随当前题库漂移
    await prisma.question.update({
      where: { id: "test-paper-q01" },
      data: { analysis: "新解析" },
    });
    await prisma.questionOption.update({
      where: { id: "test-paper-q01-A" },
      data: { isCorrect: true },
    });
    await prisma.questionOption.update({
      where: { id: "test-paper-q01-B" },
      data: { isCorrect: false },
    });
    await prisma.paper.update({ where: { id: paperId }, data: { contentHash: "hash-v2" } });

    const record = await attemptRepository.get(userA, attempt.id);
    expect(record?.paperSnapshotKey).toBe("hash-v1");
    expect(record?.snapshot?.["test-paper-q01"]).toMatchObject({
      isCorrect: true,
      correctOptions: ["B"],
      analysis: "基础加法",
    });
  });

  it("交卷后人工评分更新总分与快照", async () => {
    const attempt = await attemptRepository.start(userA, paperId, "practice");
    await attemptRepository.saveAnswer(userA, attempt.id, "test-paper-q01", ["B"], true);
    await attemptRepository.submit(userA, attempt.id, 10);
    const updated = await attemptRepository.scoreCoding(
      userA,
      attempt.id,
      "test-paper-q02",
      4,
    );
    expect(updated.score).toBe(4);
    expect(updated.snapshot?.["test-paper-q02"]?.manualScore).toBe(4);
  });
});

describe("收藏", () => {
  it("重复收藏/取消幂等且跨用户隔离", async () => {
    await studyRepository.addFavorite(userA, "test-paper-q01");
    await studyRepository.addFavorite(userA, "test-paper-q01");
    expect(await studyRepository.favoriteIds(userA)).toContain("test-paper-q01");
    expect(await studyRepository.favoriteIds(userB)).not.toContain("test-paper-q01");
    expect(await studyRepository.toggleFavorite(userA, "test-paper-q01")).toBe(false);
    expect(await studyRepository.favoriteIds(userA)).not.toContain("test-paper-q01");
  });
});
