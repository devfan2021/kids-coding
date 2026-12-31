"use server";

import { revalidatePath } from "next/cache";
import { CURRENT_USER } from "@/lib/auth";
import { attemptRepository, type UserDataStats } from "@/lib/data";
import {
  deleteBackup,
  runBackup,
  type DeleteBackupResult,
  type RunBackupResult,
} from "@/lib/data/maintenance";
import {
  commitQuestionChange,
  QuestionBankError,
  reseedDatabase,
  restoreQuestionBackup,
  updateQuestion,
  validateBankPaper,
  type QuestionPatchInput,
} from "@/lib/data/question-bank";

export interface ClearDataResult {
  ok: boolean;
  deleted?: UserDataStats;
  error?: string;
}

export async function clearUserDataAction(): Promise<ClearDataResult> {
  try {
    const deleted = await attemptRepository.clearUserData(CURRENT_USER.id);
    for (const path of ["/", "/me", "/wrong", "/favorites", "/papers", "/exam", "/contest", "/lab", "/settings"]) {
      revalidatePath(path);
    }
    return { ok: true, deleted };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "清理失败" };
  }
}

export async function backupAction(): Promise<RunBackupResult> {
  const result = await runBackup();
  revalidatePath("/settings");
  return result;
}

export async function deleteBackupAction(name: string): Promise<DeleteBackupResult> {
  const result = await deleteBackup(name);
  if (result.ok) revalidatePath("/settings");
  return result;
}

export interface SaveQuestionResult {
  ok: boolean;
  stage?: "update" | "validate" | "seed";
  message: string;
  warning?: string;
}

export async function saveQuestionAction(
  slug: string,
  no: number,
  patch: QuestionPatchInput,
): Promise<SaveQuestionResult> {
  let backupPath = "";
  let relPath = "";
  try {
    const updated = await updateQuestion(slug, no, patch);
    backupPath = updated.backupPath;
    relPath = updated.relPath;

    const validated = await validateBankPaper(updated.meta);
    if (!validated.ok) {
      await restoreQuestionBackup(slug, backupPath);
      return {
        ok: false,
        stage: "validate",
        message: validated.output || "题库校验失败，已恢复修改前文件",
      };
    }

    const seeded = await reseedDatabase();
    if (!seeded.ok) {
      await restoreQuestionBackup(slug, backupPath);
      return {
        ok: false,
        stage: "seed",
        message: seeded.output || "入库失败，已恢复修改前 JSON",
      };
    }

    const committed = await commitQuestionChange(relPath, slug, no);
    revalidatePath("/settings/review", "layout");
    revalidatePath(`/practice/${slug}`);
    return {
      ok: true,
      message: "校验通过，已重新入库",
      warning: committed.ok ? undefined : `已入库但本地 git 提交失败：${committed.output}`,
    };
  } catch (err) {
    if (err instanceof QuestionBankError) {
      return { ok: false, stage: "update", message: err.message };
    }
    return {
      ok: false,
      stage: "update",
      message: err instanceof Error ? err.message : "保存失败",
    };
  }
}
