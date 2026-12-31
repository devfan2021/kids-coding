import { createHash, randomUUID } from "node:crypto";
import { prisma } from "./shared";
import { scratchFileStore } from "./scratch-file-store";
import { scratchSubmissionStore } from "./scratch-submission-store";
import { getScratchGradingRules } from "@/config/scratch-grading";
import { evaluateScratchProject } from "@/lib/domain/scratch-grading";
import { parseSb3Project } from "@/lib/domain/sb3";
import {
  isSafeScratchId,
  isSb3Buffer,
  MAX_SB3_BYTES,
  ScratchDraftError,
} from "@/lib/domain/scratch";
import type { ScratchSubmissionCheck } from "@/lib/domain/scratch-grading";
import type {
  ScratchDraftMeta,
  ScratchDraftRepository,
  ScratchDraftRecord,
  ScratchSubmissionMeta,
  ScratchSubmissionRecord,
  ScratchSubmissionRepository,
} from "./repository";

function mapScratchDraftMeta(row: {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}): ScratchDraftMeta {
  return {
    questionId: row.questionId,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    updatedAt: row.updatedAt,
  };
}

export const scratchDraftRepository: ScratchDraftRepository = {
  async getMeta(userId, questionId) {
    if (!isSafeScratchId(userId) || !isSafeScratchId(questionId)) return null;
    const row = await prisma.scratchDraft.findUnique({
      where: { userId_questionId: { userId, questionId } },
      select: { questionId: true, sizeBytes: true, sha256: true, updatedAt: true },
    });
    return row ? mapScratchDraftMeta(row) : null;
  },

  async read(userId, questionId): Promise<ScratchDraftRecord | null> {
    const meta = await this.getMeta(userId, questionId);
    if (!meta) return null;
    const data = await scratchFileStore.read(userId, questionId);
    if (!data) return null;
    return { meta, data };
  },

  async save(userId, questionId, data) {
    if (!isSafeScratchId(userId) || !isSafeScratchId(questionId)) {
      throw new ScratchDraftError("INVALID_INPUT", "非法的草稿标识");
    }
    if (data.byteLength === 0) {
      throw new ScratchDraftError("INVALID_FORMAT", "草稿内容为空");
    }
    if (data.byteLength > MAX_SB3_BYTES) {
      throw new ScratchDraftError("TOO_LARGE", "作品超过 20MB 上限");
    }
    if (!isSb3Buffer(data)) {
      throw new ScratchDraftError("INVALID_FORMAT", "草稿文件不是有效的 .sb3");
    }

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { type: true },
    });
    if (!question) throw new ScratchDraftError("NOT_FOUND", "题目不存在");
    if (question.type !== "coding") {
      throw new ScratchDraftError("NOT_CODING", "仅编程题支持保存草稿");
    }

    const sha256 = createHash("sha256").update(data).digest("hex");
    const storageKey = `${userId}/${questionId}.sb3`;
    await scratchFileStore.write(userId, questionId, data);

    try {
      const row = await prisma.scratchDraft.upsert({
        where: { userId_questionId: { userId, questionId } },
        update: { storageKey, sizeBytes: data.byteLength, sha256 },
        create: { userId, questionId, storageKey, sizeBytes: data.byteLength, sha256 },
        select: { questionId: true, sizeBytes: true, sha256: true, updatedAt: true },
      });
      return mapScratchDraftMeta(row);
    } catch (err) {
      await scratchFileStore.remove(userId, questionId).catch(() => {});
      throw err;
    }
  },
};

function parseChecks(raw: string): ScratchSubmissionCheck[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ScratchSubmissionCheck[]) : [];
  } catch {
    return [];
  }
}

type SubmissionRow = {
  id: string;
  attemptId: string;
  questionId: string;
  storageKey: string;
  sizeBytes: number;
  sha256: string;
  autoScore: number;
  suggestedScore: number;
  maxScore: number;
  checksJson: string;
  createdAt: Date;
};

function mapSubmissionMeta(row: SubmissionRow): ScratchSubmissionMeta {
  return {
    id: row.id,
    attemptId: row.attemptId,
    questionId: row.questionId,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    autoScore: row.autoScore,
    suggestedScore: row.suggestedScore,
    maxScore: row.maxScore,
    checks: parseChecks(row.checksJson),
    createdAt: row.createdAt,
  };
}

export const scratchSubmissionRepository: ScratchSubmissionRepository = {
  async submit(userId, attemptId, questionId, data) {
    if (
      !isSafeScratchId(userId) ||
      !isSafeScratchId(attemptId) ||
      !isSafeScratchId(questionId)
    ) {
      throw new ScratchDraftError("INVALID_INPUT", "非法的提交标识");
    }
    if (data.byteLength === 0) {
      throw new ScratchDraftError("INVALID_FORMAT", "提交内容为空");
    }
    if (data.byteLength > MAX_SB3_BYTES) {
      throw new ScratchDraftError("TOO_LARGE", "作品超过 20MB 上限");
    }
    if (!isSb3Buffer(data)) {
      throw new ScratchDraftError("INVALID_FORMAT", "提交文件不是有效的 .sb3");
    }

    const attempt = await prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      include: {
        paper: {
          include: {
            questions: {
              where: { questionId },
              include: { question: { select: { type: true } } },
            },
          },
        },
      },
    });
    const link = attempt?.paper.questions[0];
    if (!attempt || !link) {
      throw new ScratchDraftError("NOT_FOUND", "作答记录或题目不存在");
    }
    if (link.question.type !== "coding") {
      throw new ScratchDraftError("NOT_CODING", "仅编程题支持提交评分");
    }

    let project: unknown;
    try {
      project = parseSb3Project(data);
    } catch (err) {
      throw new ScratchDraftError(
        "INVALID_FORMAT",
        err instanceof Error ? err.message : "无法解析 .sb3 文件",
      );
    }

    const rules = getScratchGradingRules(questionId, link.score);
    const evaluation = evaluateScratchProject(project, rules, link.score);
    const id = randomUUID();
    const storageKey = await scratchSubmissionStore.write(
      userId,
      attemptId,
      questionId,
      id,
      data,
    );
    const sha256 = createHash("sha256").update(data).digest("hex");
    try {
      const row = await prisma.scratchSubmission.create({
        data: {
          id,
          userId,
          attemptId,
          questionId,
          storageKey,
          sizeBytes: data.byteLength,
          sha256,
          autoScore: evaluation.autoScore,
          suggestedScore: evaluation.suggestedScore,
          maxScore: evaluation.maxScore,
          checksJson: JSON.stringify(evaluation.checks),
        },
        select: {
          id: true,
          attemptId: true,
          questionId: true,
          storageKey: true,
          sizeBytes: true,
          sha256: true,
          autoScore: true,
          suggestedScore: true,
          maxScore: true,
          checksJson: true,
          createdAt: true,
        },
      });
      return mapSubmissionMeta(row);
    } catch (err) {
      await scratchSubmissionStore.remove(userId, storageKey).catch(() => {});
      throw err;
    }
  },

  async getLatest(userId, attemptId, questionId) {
    if (
      !isSafeScratchId(userId) ||
      !isSafeScratchId(attemptId) ||
      !isSafeScratchId(questionId)
    ) {
      return null;
    }
    const row = await prisma.scratchSubmission.findFirst({
      where: { userId, attemptId, questionId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        attemptId: true,
        questionId: true,
        storageKey: true,
        sizeBytes: true,
        sha256: true,
        autoScore: true,
        suggestedScore: true,
        maxScore: true,
        checksJson: true,
        createdAt: true,
      },
    });
    return row ? mapSubmissionMeta(row) : null;
  },

  async listForAttempt(userId, attemptId) {
    if (!isSafeScratchId(userId) || !isSafeScratchId(attemptId)) return [];
    const rows = await prisma.scratchSubmission.findMany({
      where: { userId, attemptId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        attemptId: true,
        questionId: true,
        storageKey: true,
        sizeBytes: true,
        sha256: true,
        autoScore: true,
        suggestedScore: true,
        maxScore: true,
        checksJson: true,
        createdAt: true,
      },
    });
    return rows.map(mapSubmissionMeta);
  },

  async readFile(userId, submissionId): Promise<ScratchSubmissionRecord | null> {
    if (!isSafeScratchId(userId) || !isSafeScratchId(submissionId)) return null;
    const row = await prisma.scratchSubmission.findFirst({
      where: { id: submissionId, userId },
      select: {
        id: true,
        attemptId: true,
        questionId: true,
        storageKey: true,
        sizeBytes: true,
        sha256: true,
        autoScore: true,
        suggestedScore: true,
        maxScore: true,
        checksJson: true,
        createdAt: true,
      },
    });
    if (!row) return null;
    const data = await scratchSubmissionStore.read(userId, row.storageKey);
    if (!data) return null;
    return { meta: mapSubmissionMeta(row), data };
  },
};
