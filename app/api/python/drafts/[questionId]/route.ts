import { getCurrentUserId } from "@/lib/auth";
import { pythonDraftRepository } from "@/lib/data";
import {
  MAX_PYTHON_CODE_BYTES,
  MAX_PYTHON_STDIN_BYTES,
  PythonCodeError,
  type PythonCodeErrorCode,
} from "@/lib/domain/python";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_BODY_BYTES = MAX_PYTHON_CODE_BYTES * 2 + MAX_PYTHON_STDIN_BYTES + 1024;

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

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
  try {
    const draft = await pythonDraftRepository.read(getCurrentUserId(), questionId);
    if (!draft) {
      return Response.json({ error: "草稿不存在" }, { status: 404, headers: NO_STORE });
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
    if (err instanceof PythonCodeError) {
      return errorResponse(err.message, statusForError(err.code));
    }
    console.error("[python-draft] 读取失败", err);
    return errorResponse("读取失败，请稍后重试", 500);
  }
}

export async function PUT(
  request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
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
      getCurrentUserId(),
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
    if (err instanceof PythonCodeError) {
      return errorResponse(err.message, statusForError(err.code));
    }
    console.error("[python-draft] 保存失败", err);
    return errorResponse("保存失败，请稍后重试", 500);
  }
}
