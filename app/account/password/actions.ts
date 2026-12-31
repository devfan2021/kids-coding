"use server";

import { redirect } from "next/navigation";
import { requireUser, setUserSession } from "@/lib/auth";
import { userRepository } from "@/lib/data";
import { isValidPassword } from "@/lib/domain/user";
import { hashPassword, verifyPassword } from "@/lib/password";

export async function changePasswordAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");
  const account = await userRepository.findById(user.id);
  if (!account?.passwordHash || !(await verifyPassword(currentPassword, account.passwordHash))) {
    redirect("/account/password?error=current");
  }
  if (!isValidPassword(newPassword)) redirect("/account/password?error=length");
  if (newPassword !== confirmation) redirect("/account/password?error=mismatch");

  await userRepository.updateAccount(user.id, { passwordHash: await hashPassword(newPassword) });
  const updated = await userRepository.findById(user.id);
  if (!updated) throw new Error("账号不存在");
  await setUserSession(user.id, updated.authVersion);
  redirect("/account/password?changed=1");
}
