/** Python 在线编程与代码存档相关的纯逻辑常量，可被服务端与浏览器端共用 */

import { AppError } from "./errors";

export const MAX_PYTHON_CODE_BYTES = 100 * 1024;
export const MAX_PYTHON_STDIN_BYTES = 10 * 1024;
export const MAX_PYTHON_OUTPUT_BYTES = 20 * 1024;
export const MAX_PYTHON_TURTLE_OPS = 20000;

/** userId / questionId / attemptId / submissionId 只允许安全字符，避免路径穿越与响应头注入 */
export const PYTHON_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export function isSafePythonId(value: string): boolean {
  return PYTHON_ID_PATTERN.test(value);
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

/** 按 UTF-8 字节数截断文本，追加提示标记；用于运行输出快照上限保护 */
export function truncateUtf8(value: string, maxBytes: number, notice = "\n…（内容过长已截断）"): string {
  if (utf8ByteLength(value) <= maxBytes) return value;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const noticeBytes = utf8ByteLength(notice);
  const budget = Math.max(0, maxBytes - noticeBytes);
  const bytes = encoder.encode(value);
  let end = Math.min(bytes.length, budget);
  // 避免截断在多字节 UTF-8 字符中间
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end -= 1;
  // 若回退后末字节仍是多字节首字节，继续回退
  const slice = bytes.slice(0, end);
  let text = decoder.decode(slice, { stream: true });
  if (!text && budget > 0) {
    // 极端情况下预算只够部分字符，丢弃尾部不完整字符
    text = decoder.decode(bytes.slice(0, 0));
  }
  return text + notice;
}

/** Worker 回传的 turtle 绘图指令；Canvas 按顺序回放 */
export type TurtleOp =
  | {
      op: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      width: number;
    }
  | { op: "dot"; x: number; y: number; size: number; color: string }
  | { op: "fill"; color: string; points: [number, number][] };

export interface PythonRunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  turtle: TurtleOp[];
  durationMs: number;
}

/** 答题页/结果页的编程题入口文案跟随科目 */
export function codingEditorName(subjectCode: string): string {
  if (subjectCode === "python") return "Python 编辑器";
  if (subjectCode === "scratch") return "Scratch 编辑器";
  return "在线编程编辑器";
}

export type PythonCodeErrorCode =
  | "INVALID_INPUT"
  | "INVALID_FORMAT"
  | "TOO_LARGE"
  | "NOT_FOUND"
  | "NOT_CODING";

export class PythonCodeError extends AppError {
  readonly legacyCode: PythonCodeErrorCode;

  constructor(code: PythonCodeErrorCode, message: string) {
    super(code === "NOT_FOUND" ? "NOT_FOUND" : "VALIDATION", message, code === "TOO_LARGE" ? 413 : undefined);
    this.name = "PythonCodeError";
    this.legacyCode = code;
  }
}

export function assertPythonTextLimits(code: string, stdin: string): void {
  if (utf8ByteLength(code) > MAX_PYTHON_CODE_BYTES) {
    throw new PythonCodeError("TOO_LARGE", "代码超过 100KB 上限");
  }
  if (utf8ByteLength(stdin) > MAX_PYTHON_STDIN_BYTES) {
    throw new PythonCodeError("TOO_LARGE", "运行输入超过 10KB 上限");
  }
}
