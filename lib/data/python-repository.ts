import { createHash, randomUUID } from "node:crypto";
import { prisma } from "./shared";
import { pythonDraftFileStore, pythonSubmissionFileStore } from "./python-file-store";
import {
  assertPythonTextLimits,
  isSafePythonId,
  MAX_PYTHON_CODE_BYTES,
  MAX_PYTHON_OUTPUT_BYTES,
  PythonCodeError,
  truncateUtf8,
} from "@/lib/domain/python";
import type {
  PythonDraftMeta,
  PythonDraftRecord,
  PythonDraftRepository,
  PythonSubmissionMeta,
  PythonSubmissionRecord,
  PythonSubmissionRepository,
} from "./repository";

function mapPythonDraftMeta(row: {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}): PythonDraftMeta {
  return {
    questionId: row.questionId,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    updatedAt: row.updatedAt,
  };
}

async function assertPythonCodingQuestion(questionId: string): Promise<void> {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    select: {
      type: true,
      papers: {
        select: { paper: { select: { subjectCode: true } } },
        take: 5,
      },
    },
  });
  if (!question) throw new PythonCodeError("NOT_FOUND", "题目不存在");
  const isPython = question.papers.some((link) => link.paper.subjectCode === "python");
  if (question.type !== "coding" || !isPython) {
    throw new PythonCodeError("NOT_CODING", "仅 Python 编程题支持保存草稿");
  }
}

function mapPythonSubmissionMeta(row: {
  id: string;
  attemptId: string;
  questionId: string;
  sizeBytes: number;
  sha256: string;
  stdin: string;
  stdout: string;
  stderr: string;
  maxScore: number;
  createdAt: Date;
}): PythonSubmissionMeta {
  return {
    id: row.id,
    attemptId: row.attemptId,
    questionId: row.questionId,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    stdin: row.stdin,
    stdout: row.stdout,
    stderr: row.stderr,
    maxScore: row.maxScore,
    createdAt: row.createdAt,
  };
}

const pythonSubmissionSelect = {
  id: true,
  attemptId: true,
  questionId: true,
  sizeBytes: true,
  sha256: true,
  stdin: true,
  stdout: true,
  stderr: true,
  maxScore: true,
  createdAt: true,
} as const;

export const pythonDraftRepository: PythonDraftRepository = {
  async getMeta(userId, questionId) {
    if (!isSafePythonId(userId) || !isSafePythonId(questionId)) return null;
    const row = await prisma.pythonDraft.findUnique({
      where: { userId_questionId: { userId, questionId } },
      select: { questionId: true, sizeBytes: true, sha256: true, updatedAt: true },
    });
    return row ? mapPythonDraftMeta(row) : null;
  },

  async read(userId, questionId): Promise<PythonDraftRecord | null> {
    if (!isSafePythonId(userId) || !isSafePythonId(questionId)) return null;
    const row = await prisma.pythonDraft.findUnique({
      where: { userId_questionId: { userId, questionId } },
      select: {
        questionId: true,
        sizeBytes: true,
        sha256: true,
        updatedAt: true,
        stdin: true,
      },
    });
    if (!row) return null;
    const data = await pythonDraftFileStore.read(userId, questionId);
    if (!data) return null;
    return {
      meta: mapPythonDraftMeta(row),
      code: new TextDecoder().decode(data),
      stdin: row.stdin,
    };
  },

  async save(userId, questionId, code, stdin) {
    if (!isSafePythonId(userId) || !isSafePythonId(questionId)) {
      throw new PythonCodeError("INVALID_INPUT", "非法的草稿标识");
    }
    if (typeof code !== "string" || typeof stdin !== "string") {
      throw new PythonCodeError("INVALID_FORMAT", "草稿内容格式错误");
    }
    assertPythonTextLimits(code, stdin);
    await assertPythonCodingQuestion(questionId);

    const data = new TextEncoder().encode(code);
    const sha256 = createHash("sha256").update(data).digest("hex");
    const storageKey = `${userId}/${questionId}.py`;
    await pythonDraftFileStore.write(userId, questionId, data);

    try {
      const row = await prisma.pythonDraft.upsert({
        where: { userId_questionId: { userId, questionId } },
        update: { storageKey, sizeBytes: data.byteLength, sha256, stdin },
        create: {
          userId,
          questionId,
          storageKey,
          sizeBytes: data.byteLength,
          sha256,
          stdin,
        },
        select: { questionId: true, sizeBytes: true, sha256: true, updatedAt: true },
      });
      return mapPythonDraftMeta(row);
    } catch (err) {
      await pythonDraftFileStore.remove(userId, questionId).catch(() => {});
      throw err;
    }
  },
};

export const pythonSubmissionRepository: PythonSubmissionRepository = {
  async submit(userId, attemptId, questionId, input) {
    if (
      !isSafePythonId(userId) ||
      !isSafePythonId(attemptId) ||
      !isSafePythonId(questionId)
    ) {
      throw new PythonCodeError("INVALID_INPUT", "非法的提交标识");
    }
    const code = input.code;
    const stdin = input.stdin ?? "";
    const stdout = input.stdout ?? "";
    const stderr = input.stderr ?? "";
    if (typeof code !== "string" || typeof stdin !== "string") {
      throw new PythonCodeError("INVALID_FORMAT", "提交内容格式错误");
    }
    if (!code.trim()) {
      throw new PythonCodeError("INVALID_FORMAT", "代码为空，无法提交");
    }
    assertPythonTextLimits(code, stdin);

    const attempt = await prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      include: {
        paper: {
          select: {
            id: true,
            subjectCode: true,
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
      throw new PythonCodeError("NOT_FOUND", "作答记录或题目不存在");
    }
    if (link.question.type !== "coding" || attempt.paper.subjectCode !== "python") {
      throw new PythonCodeError("NOT_CODING", "仅 Python 编程题支持提交评分");
    }

    const data = new TextEncoder().encode(code);
    if (data.byteLength > MAX_PYTHON_CODE_BYTES) {
      throw new PythonCodeError("TOO_LARGE", "代码超过 100KB 上限");
    }
    const id = randomUUID();
    const storageKey = await pythonSubmissionFileStore.write(
      userId,
      attemptId,
      questionId,
      id,
      data,
    );
    const sha256 = createHash("sha256").update(data).digest("hex");
    try {
      const row = await prisma.pythonSubmission.create({
        data: {
          id,
          userId,
          attemptId,
          questionId,
          storageKey,
          sizeBytes: data.byteLength,
          sha256,
          stdin,
          stdout: truncateUtf8(stdout, MAX_PYTHON_OUTPUT_BYTES),
          stderr: truncateUtf8(stderr, MAX_PYTHON_OUTPUT_BYTES),
          maxScore: link.score,
        },
        select: pythonSubmissionSelect,
      });
      return mapPythonSubmissionMeta(row);
    } catch (err) {
      await pythonSubmissionFileStore.remove(userId, storageKey).catch(() => {});
      throw err;
    }
  },

  async getLatest(userId, attemptId, questionId) {
    if (
      !isSafePythonId(userId) ||
      !isSafePythonId(attemptId) ||
      !isSafePythonId(questionId)
    ) {
      return null;
    }
    const row = await prisma.pythonSubmission.findFirst({
      where: { userId, attemptId, questionId },
      orderBy: { createdAt: "desc" },
      select: pythonSubmissionSelect,
    });
    return row ? mapPythonSubmissionMeta(row) : null;
  },

  async listForAttempt(userId, attemptId) {
    if (!isSafePythonId(userId) || !isSafePythonId(attemptId)) return [];
    const rows = await prisma.pythonSubmission.findMany({
      where: { userId, attemptId },
      orderBy: { createdAt: "desc" },
      select: pythonSubmissionSelect,
    });
    return rows.map(mapPythonSubmissionMeta);
  },

  async readFile(userId, submissionId): Promise<PythonSubmissionRecord | null> {
    if (!isSafePythonId(userId) || !isSafePythonId(submissionId)) return null;
    const row = await prisma.pythonSubmission.findFirst({
      where: { id: submissionId, userId },
      select: { ...pythonSubmissionSelect, storageKey: true },
    });
    if (!row) return null;
    const data = await pythonSubmissionFileStore.read(userId, row.storageKey);
    if (!data) return null;
    return {
      meta: mapPythonSubmissionMeta(row),
      code: new TextDecoder().decode(data),
    };
  },
};
