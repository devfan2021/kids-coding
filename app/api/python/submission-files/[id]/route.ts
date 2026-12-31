import { AppError, errorResponse as jsonError } from "@/lib/domain/errors";
import { apiLearner } from "@/lib/api-auth";
import { pythonSubmissionRepository } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(error: string, status: number) {
  const code =
    status === 404
      ? "NOT_FOUND"
      : status === 403
        ? "FORBIDDEN"
        : status === 400 || status === 413
          ? "VALIDATION"
          : status === 401
            ? "FORBIDDEN"
            : "INTERNAL";
  return jsonError(new AppError(code, error, status), { headers: NO_STORE });
}

/** 下载自己某次提交的 .py 源码快照 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const auth = await apiLearner();
  if (!auth.ok) return auth.response;
  try {
    const record = await pythonSubmissionRepository.readFile(auth.user.id, id);
    if (!record) {
      return errorResponse("提交记录不存在", 404);
    }
    const bytes = new TextEncoder().encode(record.code);
    return new Response(bytes, {
      headers: {
        ...NO_STORE,
        "Content-Type": "text/x-python; charset=utf-8",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename="${record.meta.questionId}.py"`,
      },
    });
  } catch (err) {
    console.error("[python-submission] 读取失败", err);
    return jsonError(err, { headers: NO_STORE, fallbackMessage: "读取失败，请稍后重试" });
  }
}
