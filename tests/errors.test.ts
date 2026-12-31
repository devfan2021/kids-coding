import { describe, expect, it } from "vitest";
import {
  AppError,
  actionFailure,
  errorResponse,
  readApiErrorMessage,
  statusForErrorCode,
  toAppError,
} from "@/lib/domain/errors";
import { ScratchDraftError } from "@/lib/domain/scratch";
import { PythonCodeError } from "@/lib/domain/python";

describe("统一错误结构", () => {
  it("AppError 映射 HTTP 状态码", () => {
    expect(statusForErrorCode("NOT_FOUND")).toBe(404);
    expect(statusForErrorCode("FORBIDDEN")).toBe(403);
    expect(statusForErrorCode("CONFLICT")).toBe(409);
    expect(statusForErrorCode("VALIDATION")).toBe(400);
    expect(statusForErrorCode("INTERNAL")).toBe(500);
  });

  it("未知异常归一为 INTERNAL 且不泄露原始信息", () => {
    const err = toAppError(new Error("SQLITE_BUSY: database is locked"));
    expect(err.code).toBe("INTERNAL");
    expect(err.message).toBe("操作失败，请稍后重试");
  });

  it("领域错误继承 AppError", () => {
    const scratch = new ScratchDraftError("NOT_FOUND", "题目不存在");
    expect(scratch).toBeInstanceOf(AppError);
    expect(scratch.code).toBe("NOT_FOUND");
    const tooLarge = new PythonCodeError("TOO_LARGE", "代码超过 100KB 上限");
    expect(tooLarge.code).toBe("VALIDATION");
    expect(tooLarge.httpStatus).toBe(413);
  });

  it("route 错误响应为 { error: { code, message } }", async () => {
    const res = errorResponse(new AppError("CONFLICT", "冲突"), {
      headers: { "Cache-Control": "no-store" },
    });
    expect(res.status).toBe(409);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      error: { code: "CONFLICT", message: "冲突" },
    });
  });

  it("server action 失败结果包含 code/message，客户端兼容读取", () => {
    const failure = actionFailure(new AppError("VALIDATION", "参数错误"));
    expect(failure).toEqual({
      ok: false,
      error: { code: "VALIDATION", message: "参数错误" },
    });
    expect(readApiErrorMessage({ error: failure.error }, "fallback")).toBe("参数错误");
    expect(readApiErrorMessage({ error: "旧格式" }, "fallback")).toBe("旧格式");
    expect(readApiErrorMessage({}, "fallback")).toBe("fallback");
  });
});
