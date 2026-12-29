import { getCurrentUserId } from "@/lib/auth";
import { pythonSubmissionRepository } from "@/lib/data";
import {
  MAX_PYTHON_CODE_BYTES,
  MAX_PYTHON_OUTPUT_BYTES,
  MAX_PYTHON_STDIN_BYTES,
  PythonCodeError,
  type PythonCodeErrorCode,
} from "@/lib/domain/python";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_BODY_BYTES =
  MAX_PYTHON_CODE_BYTES + MAX_PYTHON_STDIN_BYTES + MAX_PYTHON_OUTPUT_BYTES * 2 + 4096;

function errorResponse(error: string, status: number) {
  return Response.json({ error }, { status, headers: NO_STORE });
}

function statusForError(code: PythonCodeErrorCode): number {
  switch (code) {
    case "NOT_FOUND":
      return 404;
    case "TOO_LARGE":
      return 413;
    case "NOT_CODING":
    case "INVALID_INPUT":
    case "INVALID_FORMAT":
      return 400;
  }
}

/** 提交代码快照与运行输出，返回存档元数据 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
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
      getCurrentUserId(),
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
    if (err instanceof PythonCodeError) {
      return errorResponse(err.message, statusForError(err.code));
    }
    console.error("[python-submission] 提交失败", err);
    return errorResponse("提交评分失败，请稍后重试", 500);
  }
}
