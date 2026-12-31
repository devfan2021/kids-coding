import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { BASE_PATH } from "@/lib/base-path";
import { userRepository } from "@/lib/data";
import type { UserRole } from "@/lib/domain/user";

const SESSION_COOKIE = "kids-coding-session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface CurrentUser {
  id: string;
  username: string;
  nickname: string;
  role: UserRole;
}

interface SessionPayload {
  sub: string;
  exp: number;
  ver: number;
}

export class AuthError extends Error {
  constructor(
    public readonly code: "UNAUTHENTICATED" | "FORBIDDEN",
    message = "无权执行此操作",
  ) {
    super(message);
    this.name = "AuthError";
  }
}

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("AUTH_SECRET must contain at least 32 bytes");
  }
  return secret;
}

function sign(value: string): Buffer {
  return createHmac("sha256", authSecret()).update(value).digest();
}

function encodeSession(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded).toString("base64url")}`;
}

function decodeSession(value: string | undefined): SessionPayload | null {
  if (!value || value.length > 1024) return null;
  const [encoded, rawSignature, extra] = value.split(".");
  if (!encoded || !rawSignature || extra) return null;
  const expected = sign(encoded);
  try {
    const signature = Buffer.from(rawSignature, "base64url");
    if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
      return null;
    }
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as Partial<SessionPayload>;
    if (
      typeof payload.sub !== "string" ||
      typeof payload.exp !== "number" ||
      typeof payload.ver !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return payload as SessionPayload;
  } catch {
    return null;
  }
}

/**
 * 会话 cookie 的 Secure 标志必须跟随实际访问协议：
 * 线上目前是纯 HTTP（nginx 80 + IP），production 下强行 Secure 会被浏览器直接丢弃，
 * 表现为登录成功后立刻又回到登录页；升级 HTTPS 后自动带上 Secure。
 */
async function isHttpsRequest(): Promise<boolean> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin) {
    try {
      return new URL(origin).protocol === "https:";
    } catch {
      return false;
    }
  }
  return h.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
}

export async function setUserSession(userId: string, authVersion: number): Promise<void> {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const value = encodeSession({ sub: userId, exp: expiresAt, ver: authVersion });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, value, {
    httpOnly: true,
    secure: await isHttpsRequest(),
    sameSite: "lax",
    path: BASE_PATH || "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearUserSession(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: await isHttpsRequest(),
    sameSite: "lax",
    path: BASE_PATH || "/",
    maxAge: 0,
  });
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const jar = await cookies();
  const session = decodeSession(jar.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const user = await userRepository.findById(session.sub);
  if (!user || !user.isActive || user.authVersion !== session.ver) return null;
  if (user.role !== "learner" && user.role !== "parent" && user.role !== "admin") {
    return null;
  }
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    role: user.role,
  };
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("UNAUTHENTICATED", "请先登录");
  return user;
}

export async function requireLearner(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "learner") throw new AuthError("FORBIDDEN");
  return user;
}

export async function requireParent(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "parent") throw new AuthError("FORBIDDEN");
  return user;
}

export async function requireMaintainer(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") throw new AuthError("FORBIDDEN");
  return user;
}

export async function requireParentOf(childId: string): Promise<CurrentUser> {
  const parent = await requireParent();
  if (!(await userRepository.isGuardianOf(parent.id, childId))) {
    throw new AuthError("FORBIDDEN");
  }
  return parent;
}

export async function requirePageRole(
  roles: UserRole[],
  returnTo: string,
): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  if (!roles.includes(user.role)) redirect("/");
  return user;
}
