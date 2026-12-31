import { AppError, errorResponse as jsonError } from "@/lib/domain/errors";
import { apiLearner } from "@/lib/api-auth";
import { pythonSubmissionRepository } from "@/lib/data";
import { MAX_PYTHON_CODE_BYTES, MAX_PYTHON_OUTPUT_BYTES, MAX_PYTHON_STDIN_BYTES } from "@/lib/domain/python";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_BODY_BYTES =
  MAX_PYTHON_CODE_BYTES + MAX_PYTHON_STDIN_BYTES + MAX_PYTHON_OUTPUT_BYTES * 2 + 4096;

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


/** 提交代码快照与运行输出，返回存档元数据 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
  const auth = await apiLearner();
  if (!auth.ok) return auth.response;
  const attemptId = new URL(request.url).searchParams.get("attemptId") ?? "";
  if (!attemptId) {
    return errorResponse("缺少作答记录标识", 400);
  }
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return errorResponse("提交内容过长", 413);
  }

  let body: {
    code?: unknown;
    stdin?: unknown;
    stdout?: unknown;
    stderr?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return errorResponse("请求格式错误", 400);
  }
  if (typeof body?.code !== "string") {
    return errorResponse("缺少代码内容", 400);
  }
  const stdin = body.stdin === undefined ? "" : body.stdin;
  const stdout = body.stdout === undefined ? "" : body.stdout;
  const stderr = body.stderr === undefined ? "" : body.stderr;
  if (
    typeof stdin !== "string" ||
    typeof stdout !== "string" ||
    typeof stderr !== "string"
  ) {
    return errorResponse("提交内容格式错误", 400);
  }

  try {
    const meta = await pythonSubmissionRepository.submit(
      auth.user.id,
      attemptId,
      questionId,
      { code: body.code, stdin, stdout, stderr },
    );
    return Response.json(
      {
        id: meta.id,
        attemptId: meta.attemptId,
        questionId: meta.questionId,
        sizeBytes: meta.sizeBytes,
        sha256: meta.sha256,
        stdin: meta.stdin,
        stdout: meta.stdout,
        stderr: meta.stderr,
        maxScore: meta.maxScore,
        createdAt: meta.createdAt.toISOString(),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    console.error("[python-submission] 提交失败", err);
    return jsonError(err, { headers: NO_STORE, fallbackMessage: "提交评分失败，请稍后重试" });
  }
}
