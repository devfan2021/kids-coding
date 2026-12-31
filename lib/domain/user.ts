export const USER_ROLES = ["learner", "parent", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && USER_ROLES.includes(value as UserRole);
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidUsername(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value);
}

export function isValidPassword(value: string): boolean {
  const bytes = Buffer.byteLength(value, "utf8");
  return bytes >= 10 && bytes <= 128;
}
