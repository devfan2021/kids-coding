import { AppError, errorResponse as jsonError } from "@/lib/domain/errors";
import { apiLearner } from "@/lib/api-auth";
import { pythonDraftRepository } from "@/lib/data";
import { MAX_PYTHON_CODE_BYTES, MAX_PYTHON_STDIN_BYTES } from "@/lib/domain/python";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_BODY_BYTES = MAX_PYTHON_CODE_BYTES * 2 + MAX_PYTHON_STDIN_BYTES + 1024;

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


export async function GET(
  _request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
  const auth = await apiLearner();
  if (!auth.ok) return auth.response;
  try {
    const draft = await pythonDraftRepository.read(auth.user.id, questionId);
    if (!draft) {
      return errorResponse("草稿不存在", 404);
    }
    return Response.json(
      {
        questionId: draft.meta.questionId,
        code: draft.code,
        stdin: draft.stdin,
        sizeBytes: draft.meta.sizeBytes,
        sha256: draft.meta.sha256,
        updatedAt: draft.meta.updatedAt.toISOString(),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    console.error("[python-draft] 读取失败", err);
    return jsonError(err, { headers: NO_STORE, fallbackMessage: "读取失败，请稍后重试" });
  }
}

export async function PUT(
  request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
  const auth = await apiLearner();
  if (!auth.ok) return auth.response;
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return errorResponse("代码或输入内容过长", 413);
  }

  let body: { code?: unknown; stdin?: unknown };
  try {
    body = (await request.json()) as { code?: unknown; stdin?: unknown };
  } catch {
    return errorResponse("请求格式错误", 400);
  }
  if (typeof body?.code !== "string") {
    return errorResponse("缺少代码内容", 400);
  }
  const stdin = body.stdin === undefined ? "" : body.stdin;
  if (typeof stdin !== "string") {
    return errorResponse("输入内容格式错误", 400);
  }

  try {
    const meta = await pythonDraftRepository.save(
      auth.user.id,
      questionId,
      body.code,
      stdin,
    );
    return Response.json(
      {
        questionId: meta.questionId,
        sizeBytes: meta.sizeBytes,
        sha256: meta.sha256,
        updatedAt: meta.updatedAt.toISOString(),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    console.error("[python-draft] 保存失败", err);
    return jsonError(err, { headers: NO_STORE, fallbackMessage: "保存失败，请稍后重试" });
  }
}
