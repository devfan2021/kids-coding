/** Scratch 草稿相关的纯逻辑与常量，可被服务端与浏览器端共用 */
import { AppError, type AppErrorCode } from "./errors";

export const MAX_SB3_BYTES = 20 * 1024 * 1024;

/** userId / questionId 只允许安全字符，避免路径穿越与响应头注入 */
export const SCRATCH_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export function isSafeScratchId(value: string): boolean {
  return SCRATCH_ID_PATTERN.test(value);
}

/** .sb3 是 zip 包，至少要有 PK 魔数 */
export function isSb3Buffer(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

export type ScratchDraftErrorCode =
  | "INVALID_INPUT"
  | "INVALID_FORMAT"
  | "TOO_LARGE"
  | "NOT_FOUND"
  | "NOT_CODING";

function mapScratchErrorCode(code: ScratchDraftErrorCode): AppErrorCode {
  if (code === "NOT_FOUND") return "NOT_FOUND";
  return "VALIDATION";
}

export class ScratchDraftError extends AppError {
  readonly legacyCode: ScratchDraftErrorCode;

  constructor(code: ScratchDraftErrorCode, message: string) {
    super(mapScratchErrorCode(code), message, code === "TOO_LARGE" ? 413 : undefined);
    this.name = "ScratchDraftError";
    this.legacyCode = code;
  }
}
