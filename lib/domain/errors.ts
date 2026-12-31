/** 统一领域错误：页面/接口只看到稳定 code 与面向用户的 message，不暴露 Prisma/FS 原始异常 */
export type AppErrorCode =
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "CONFLICT"
  | "VALIDATION"
  | "INTERNAL";

export class AppError extends Error {
  constructor(
    public readonly code: AppErrorCode,
    message: string,
    /** 需要保留 413/401 等更细 HTTP 语义时使用 */
    public readonly httpStatus?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function toAppError(error: unknown, fallbackMessage = "操作失败，请稍后重试"): AppError {
  if (error instanceof AppError) return error;
  console.error("[app-error]", error);
  return new AppError("INTERNAL", fallbackMessage);
}

export function statusForErrorCode(code: AppErrorCode): number {
  switch (code) {
    case "NOT_FOUND":
      return 404;
    case "FORBIDDEN":
      return 403;
    case "CONFLICT":
      return 409;
    case "VALIDATION":
      return 400;
    case "INTERNAL":
      return 500;
  }
}

export interface ErrorPayload {
  code: AppErrorCode;
  message: string;
}

export interface ActionFailure {
  ok: false;
  error: ErrorPayload;
}

export type ActionSuccess<T> = { ok: true; data: T };
export type ActionResult<T> = ActionSuccess<T> | ActionFailure;

export function errorPayload(error: unknown, fallbackMessage?: string): ErrorPayload {
  const appError = toAppError(error, fallbackMessage);
  return { code: appError.code, message: appError.message };
}

export function actionFailure(error: unknown, fallbackMessage?: string): ActionFailure {
  return { ok: false, error: errorPayload(error, fallbackMessage) };
}

export function errorResponse(
  error: unknown,
  options: { headers?: HeadersInit; fallbackMessage?: string } = {},
): Response {
  const appError = toAppError(error, options.fallbackMessage);
  const status = appError.httpStatus ?? statusForErrorCode(appError.code);
  return Response.json(
    { error: { code: appError.code, message: appError.message } },
    { status, headers: options.headers },
  );
}

/** 浏览器端读取 API 错误：兼容旧的字符串 error 与新的 { code, message } 结构 */
export function readApiErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const error = (body as { error?: unknown }).error;
  if (typeof error === "string" && error) return error;
  if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return fallback;
}
