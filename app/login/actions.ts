"use server";

import { redirect } from "next/navigation";
import { clearUserSession, setUserSession } from "@/lib/auth";
import { userRepository } from "@/lib/data";
import { normalizeUsername } from "@/lib/domain/user";
import { verifyPassword } from "@/lib/password";

const DUMMY_PASSWORD_HASH = `scrypt$32768$8$1$${Buffer.alloc(16).toString("base64url")}$${Buffer.alloc(64).toString("base64url")}`;

function safeNext(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return null;
  }
  return value;
}

export async function loginAction(formData: FormData): Promise<void> {
  const username = normalizeUsername(String(formData.get("username") ?? ""));
  const password = String(formData.get("password") ?? "");
  const account = username
    ? await userRepository.findForAuthentication(username)
    : null;
  const passwordValid = await verifyPassword(
    password,
    account?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );
  const valid = account?.isActive && account.passwordHash && passwordValid;

  if (!valid || !account) redirect("/login?error=1");
  await setUserSession(account.id, account.authVersion);

  const requested = safeNext(formData.get("next"));
  const defaultPath =
    account.role === "admin" ? "/settings" : account.role === "parent" ? "/parent" : "/";
  redirect(requested ?? defaultPath);
}

export async function logoutAction(): Promise<void> {
  await clearUserSession();
  redirect("/");
}
