"use server";

import { revalidatePath } from "next/cache";
import { CURRENT_USER } from "@/lib/auth";
import { attemptRepository, questionReportRepository, type UserDataStats } from "@/lib/data";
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
import { QUESTION_REPORT_NOTE_MAX } from "@/lib/domain/question-report";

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
  resolvedReports?: number;
}

export interface SaveQuestionOptions {
  /** 本次保存成功后要标记为「已修正」的待处理反馈 id 列表 */
  reportIds?: string[];
  /** 可选处理说明，记录到被处理的反馈中 */
  resolutionNote?: string;
}

export async function saveQuestionAction(
  slug: string,
  no: number,
  patch: QuestionPatchInput,
  options?: SaveQuestionOptions,
): Promise<SaveQuestionResult> {
  let backupPath = "";
  let relPath = "";
  try {
    const reportIds = Array.from(
      new Set(
        (options?.reportIds ?? []).filter(
          (id): id is string => typeof id === "string" && id.length > 0,
        ),
      ),
    );
    if (reportIds.length > 50) {
      return { ok: false, stage: "update", message: "一次最多处理 50 条反馈" };
    }
    const resolutionNote = String(options?.resolutionNote ?? "")
      .trim()
      .slice(0, QUESTION_REPORT_NOTE_MAX);
    if (reportIds.length > 0) {
      const reports = await questionReportRepository.listByIds(reportIds);
      const invalid = reportIds.some((id) => {
        const report = reports.find((r) => r.id === id);
        return !report || report.paperId !== slug || report.questionNo !== no || report.status !== "pending";
      });
      if (invalid) {
        return {
          ok: false,
          stage: "update",
          message: "反馈记录不存在或已处理，请刷新页面重试",
        };
      }
    }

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

    let resolvedReports = 0;
    let reportWarning = "";
    if (reportIds.length > 0) {
      try {
        resolvedReports = await questionReportRepository.resolveMany(reportIds, resolutionNote);
      } catch (err) {
        reportWarning = `题目已入库但更新反馈状态失败：${
          err instanceof Error ? err.message : "未知错误"
        }`;
      }
    }

    const committed = await commitQuestionChange(relPath, slug, no);
    revalidatePath("/settings/review", "layout");
    revalidatePath(`/practice/${slug}`);
    const baseMessage = "校验通过，已重新入库";
    return {
      ok: true,
      message:
        resolvedReports > 0
          ? `${baseMessage}，已处理 ${resolvedReports} 条反馈`
          : baseMessage,
      warning:
        [
          committed.ok ? "" : `已入库但本地 git 提交失败：${committed.output}`,
          reportWarning,
        ]
          .filter(Boolean)
          .join("；") || undefined,
      resolvedReports,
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

export interface QuestionReportActionResult {
  ok: boolean;
  message: string;
}

export async function dismissQuestionReportAction(
  reportId: string,
  note?: string,
): Promise<QuestionReportActionResult> {
  try {
    const report = await questionReportRepository.get(reportId);
    if (!report) return { ok: false, message: "反馈记录不存在" };
    if (report.status !== "pending") return { ok: false, message: "该反馈已处理" };
    await questionReportRepository.setStatus(
      reportId,
      "dismissed",
      String(note ?? "").slice(0, QUESTION_REPORT_NOTE_MAX),
    );
    revalidatePath("/settings/review", "layout");
    return { ok: true, message: "已标记为无需修改" };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "操作失败",
    };
  }
}

export async function reopenQuestionReportAction(
  reportId: string,
): Promise<QuestionReportActionResult> {
  try {
    const report = await questionReportRepository.get(reportId);
    if (!report) return { ok: false, message: "反馈记录不存在" };
    await questionReportRepository.setStatus(reportId, "pending");
    revalidatePath("/settings/review", "layout");
    return { ok: true, message: "已重新打开" };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "操作失败",
    };
  }
}
