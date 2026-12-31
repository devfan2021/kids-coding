import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { isSafePythonId, PythonCodeError } from "@/lib/domain/python";

const DRAFT_ROOT = join(process.cwd(), ".uploads", "python");
const SUBMISSION_ROOT = join(process.cwd(), ".uploads", "python-submissions");

function resolveDraftPath(userId: string, questionId: string): string {
  if (!isSafePythonId(userId) || !isSafePythonId(questionId)) {
    throw new PythonCodeError("INVALID_INPUT", "非法的草稿标识");
  }
  const userDir = join(DRAFT_ROOT, userId);
  const file = join(userDir, `${questionId}.py`);
  if (!userDir.startsWith(DRAFT_ROOT + sep) || !file.startsWith(userDir + sep)) {
    throw new PythonCodeError("INVALID_INPUT", "非法的草稿路径");
  }
  return file;
}

function resolveSubmissionPath(userId: string, storageKey: string): string {
  if (!isSafePythonId(userId)) {
    throw new PythonCodeError("INVALID_INPUT", "非法的用户标识");
  }
  const parts = storageKey.split("/");
  if (parts.length !== 3 || parts[0] !== userId || !isSafePythonId(parts[1])) {
    throw new PythonCodeError("INVALID_INPUT", "非法的提交路径");
  }
  const fileName = /^([A-Za-z0-9_-]{1,100})\.py$/.exec(parts[2]);
  if (!fileName || !isSafePythonId(parts[2].slice(0, -3))) {
    throw new PythonCodeError("INVALID_INPUT", "非法的提交路径");
  }
  const userDir = join(SUBMISSION_ROOT, userId);
  const file = join(userDir, parts[1], parts[2]);
  if (!userDir.startsWith(SUBMISSION_ROOT + sep) || !file.startsWith(userDir + sep)) {
    throw new PythonCodeError("INVALID_INPUT", "非法的提交路径");
  }
  return file;
}

async function atomicWrite(file: string, data: Uint8Array | string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = join(dirname(file), `.${randomUUID()}.tmp`);
  try {
    await writeFile(tmp, data);
    await rename(tmp, file);
  } catch (err) {
    await unlink(tmp).catch(() => {});
    throw err;
  }
}

/** 草稿文件只落在 .uploads/python 下，不入库、不暴露到 public */
export const pythonDraftFileStore = {
  async write(userId: string, questionId: string, data: Uint8Array): Promise<void> {
    await atomicWrite(resolveDraftPath(userId, questionId), data);
  },

  async read(userId: string, questionId: string): Promise<Uint8Array | null> {
    const file = resolveDraftPath(userId, questionId);
    try {
      return new Uint8Array(await readFile(file));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  },

  async remove(userId: string, questionId: string): Promise<void> {
    const file = resolveDraftPath(userId, questionId);
    await unlink(file).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "ENOENT") throw err;
    });
  },

  async removeAllForUser(userId: string): Promise<void> {
    if (!isSafePythonId(userId)) {
      throw new PythonCodeError("INVALID_INPUT", "非法的用户标识");
    }
    const userDir = join(DRAFT_ROOT, userId);
    if (!userDir.startsWith(DRAFT_ROOT + sep)) {
      throw new PythonCodeError("INVALID_INPUT", "非法的用户目录");
    }
    await rm(userDir, { recursive: true, force: true });
  },
};

/** 提交快照只落在 .uploads/python-submissions 下，不对外公开 */
export const pythonSubmissionFileStore = {
  async write(
    userId: string,
    attemptId: string,
    questionId: string,
    submissionId: string,
    data: Uint8Array,
  ): Promise<string> {
    if (!isSafePythonId(attemptId) || !isSafePythonId(questionId) || !isSafePythonId(submissionId)) {
      throw new PythonCodeError("INVALID_INPUT", "非法的提交标识");
    }
    const storageKey = `${userId}/${attemptId}/${questionId}-${submissionId}.py`;
    await atomicWrite(resolveSubmissionPath(userId, storageKey), data);
    return storageKey;
  },

  async read(userId: string, storageKey: string): Promise<Uint8Array | null> {
    const file = resolveSubmissionPath(userId, storageKey);
    try {
      return new Uint8Array(await readFile(file));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  },

  async remove(userId: string, storageKey: string): Promise<void> {
    const file = resolveSubmissionPath(userId, storageKey);
    await unlink(file).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "ENOENT") throw err;
    });
  },

  async removeAllForUser(userId: string): Promise<void> {
    if (!isSafePythonId(userId)) {
      throw new PythonCodeError("INVALID_INPUT", "非法的用户标识");
    }
    const userDir = join(SUBMISSION_ROOT, userId);
    if (!userDir.startsWith(SUBMISSION_ROOT + sep)) {
      throw new PythonCodeError("INVALID_INPUT", "非法的用户目录");
    }
    await rm(userDir, { recursive: true, force: true });
  },
};
