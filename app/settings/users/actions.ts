"use server";

import { redirect } from "next/navigation";
import { requireMaintainer } from "@/lib/auth";
import { userRepository } from "@/lib/data";
import { isUserRole, isValidPassword, isValidUsername, normalizeUsername } from "@/lib/domain/user";
import { hashPassword } from "@/lib/password";
import { AppError } from "@/lib/domain/errors";

function back(error?: string): never {
  redirect(error ? `/settings/users?error=${error}` : "/settings/users?updated=1");
}

export async function createAccountAction(formData: FormData): Promise<void> {
  await requireMaintainer();
  const username = normalizeUsername(String(formData.get("username") ?? ""));
  const nickname = String(formData.get("nickname") ?? "").trim();
  const role = String(formData.get("role") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!isValidUsername(username)) back("username");
  if (!nickname || nickname.length > 40) back("nickname");
  if (!isUserRole(role)) back("role");
  if (!isValidPassword(password)) back("password");
  try {
    await userRepository.createAccount({
      username,
      nickname,
      role,
      passwordHash: await hashPassword(password),
    });
  } catch (error) {
    if (error instanceof AppError && error.code === "CONFLICT") back("duplicate");
    throw error;
  }
  back();
}

export async function updateAccountAction(formData: FormData): Promise<void> {
  const admin = await requireMaintainer();
  const id = String(formData.get("id") ?? "");
  const role = String(formData.get("role") ?? "");
  const isActive = formData.get("isActive") === "on";
  if (!id || !isUserRole(role)) back("account");
  const account = await userRepository.findById(id);
  if (!account) back("account");

  if (id === admin.id && (role !== "admin" || !isActive)) back("self");
  const removesAdmin = account.role === "admin" && account.isActive && (role !== "admin" || !isActive);
  if (removesAdmin) {
    const activeAdmins = (await userRepository.listAccounts()).filter(
      (user) => user.role === "admin" && user.isActive,
    ).length;
    if (activeAdmins <= 1) back("last-admin");
  }

  if (role !== account.role) {
    const links = await userRepository.listGuardianLinks();
    if (links.some((link) => link.guardianId === id || link.childId === id)) {
      back("linked-role");
    }
  }
  // 只提交实际变更的字段：管理员保存自己那一行且未改动时，不应递增 authVersion 导致自己掉登录
  const patch: { role?: typeof account.role; isActive?: boolean } = {};
  if (role !== account.role) patch.role = role;
  if (isActive !== account.isActive) patch.isActive = isActive;
  if (patch.role !== undefined || patch.isActive !== undefined) {
    await userRepository.updateAccount(id, patch);
  }
  back();
}

export async function addGuardianLinkAction(formData: FormData): Promise<void> {
  await requireMaintainer();
  const guardianId = String(formData.get("guardianId") ?? "");
  const childId = String(formData.get("childId") ?? "");
  if (!guardianId || !childId || guardianId === childId) back("link");
  try {
    await userRepository.addGuardianLink(guardianId, childId);
  } catch (error) {
    if (error instanceof AppError && error.code === "CONFLICT") back("duplicate-link");
    throw error;
  }
  back();
}

export async function removeGuardianLinkAction(formData: FormData): Promise<void> {
  await requireMaintainer();
  const guardianId = String(formData.get("guardianId") ?? "");
  const childId = String(formData.get("childId") ?? "");
  if (!guardianId || !childId) back("link");
  await userRepository.removeGuardianLink(guardianId, childId);
  back();
}
