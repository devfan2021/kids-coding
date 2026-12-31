import { mkdir, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { isSafeScratchId, ScratchDraftError } from "@/lib/domain/scratch";

const ROOT = join(process.cwd(), ".uploads", "scratch-submissions");

function resolveSubmissionPath(userId: string, storageKey: string): string {
  if (!isSafeScratchId(userId)) {
    throw new ScratchDraftError("INVALID_INPUT", "非法的用户标识");
  }
  const parts = storageKey.split("/");
  if (parts.length !== 3 || parts[0] !== userId || !isSafeScratchId(parts[1])) {
    throw new ScratchDraftError("INVALID_INPUT", "非法的提交路径");
  }
  const fileName = /^([A-Za-z0-9_-]{1,100})\.sb3$/.exec(parts[2]);
  if (!fileName || !isSafeScratchId(fileName[1])) {
    throw new ScratchDraftError("INVALID_INPUT", "非法的提交路径");
  }
  const userDir = join(ROOT, userId);
  const file = join(userDir, parts[1], parts[2]);
  if (!userDir.startsWith(ROOT + sep) || !file.startsWith(userDir + sep)) {
    throw new ScratchDraftError("INVALID_INPUT", "非法的提交路径");
  }
  return file;
}

/** 提交快照只落在 .uploads/scratch-submissions 下，不对外公开 */
export const scratchSubmissionStore = {
  async write(
    userId: string,
    attemptId: string,
    questionId: string,
    submissionId: string,
    data: Uint8Array,
  ): Promise<string> {
    const storageKey = `${userId}/${attemptId}/${questionId}-${submissionId}.sb3`;
    const file = resolveSubmissionPath(userId, storageKey);
    await mkdir(dirname(file), { recursive: true });
    const tmp = join(dirname(file), `.${submissionId}.tmp`);
    try {
      await writeFile(tmp, data);
      await rename(tmp, file);
    } catch (err) {
      await unlink(tmp).catch(() => {});
      throw err;
    }
    return storageKey;
  },

  async remove(userId: string, storageKey: string): Promise<void> {
    const file = resolveSubmissionPath(userId, storageKey);
    await unlink(file).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "ENOENT") throw err;
    });
  },

  async read(userId: string, storageKey: string): Promise<Uint8Array | null> {
    const file = resolveSubmissionPath(userId, storageKey);
    try {
      const buf = await readFile(file);
      return new Uint8Array(buf);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  },

  async removeAllForUser(userId: string): Promise<void> {
    if (!isSafeScratchId(userId)) {
      throw new ScratchDraftError("INVALID_INPUT", "非法的用户标识");
    }
    const userDir = join(ROOT, userId);
    if (!userDir.startsWith(ROOT + sep)) {
      throw new ScratchDraftError("INVALID_INPUT", "非法的用户目录");
    }
    await rm(userDir, { recursive: true, force: true });
  },
};
