import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { isSafeScratchId, ScratchDraftError } from "@/lib/domain/scratch";

const ROOT = join(process.cwd(), ".uploads", "scratch");

function resolveDraftPath(userId: string, questionId: string): string {
  if (!isSafeScratchId(userId) || !isSafeScratchId(questionId)) {
    throw new ScratchDraftError("INVALID_INPUT", "非法的草稿标识");
  }
  const userDir = join(ROOT, userId);
  const file = join(userDir, `${questionId}.sb3`);
  if (!userDir.startsWith(ROOT + sep) || !file.startsWith(userDir + sep)) {
    throw new ScratchDraftError("INVALID_INPUT", "非法的草稿路径");
  }
  return file;
}

/** 草稿文件只落在 .uploads/scratch 下，不入库、不暴露到 public */
export const scratchFileStore = {
  async write(userId: string, questionId: string, data: Uint8Array): Promise<void> {
    const file = resolveDraftPath(userId, questionId);
    await mkdir(dirname(file), { recursive: true });
    const tmp = join(dirname(file), `.${questionId}.${process.pid}.${randomUUID()}.tmp`);
    try {
      await writeFile(tmp, data);
      await rename(tmp, file);
    } catch (err) {
      await unlink(tmp).catch(() => {});
      throw err;
    }
  },

  async read(userId: string, questionId: string): Promise<Uint8Array | null> {
    const file = resolveDraftPath(userId, questionId);
    try {
      const buf = await readFile(file);
      return new Uint8Array(buf);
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
