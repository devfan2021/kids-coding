import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "@prisma/client";
import { normalizeUsername, isValidUsername, isValidPassword } from "../lib/domain/user";
import { hashPassword } from "../lib/password";

loadEnvConfig(process.cwd());

const username = normalizeUsername(process.env.BOOTSTRAP_ADMIN_USERNAME ?? "");
const nickname = (process.env.BOOTSTRAP_ADMIN_NICKNAME ?? "").trim();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "";

if (!isValidUsername(username)) {
  throw new Error("Set BOOTSTRAP_ADMIN_USERNAME (3-32 lowercase letters, digits, dot, underscore or hyphen).");
}
if (!nickname || nickname.length > 40) {
  throw new Error("Set BOOTSTRAP_ADMIN_NICKNAME (1-40 characters).");
}
if (!isValidPassword(password)) {
  throw new Error("Set BOOTSTRAP_ADMIN_PASSWORD (10-128 UTF-8 bytes).");
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const activeAdmins = await prisma.user.count({
      where: { role: "admin", isActive: true },
    });
    if (activeAdmins > 0) throw new Error("An active admin already exists; use settings to manage accounts.");

    const passwordHash = await hashPassword(password);
    await prisma.user.upsert({
      where: { id: "local" },
      update: {
        username,
        nickname,
        role: "admin",
        passwordHash,
        isActive: true,
        authVersion: { increment: 1 },
      },
      create: {
        id: "local",
        username,
        nickname,
        role: "admin",
        passwordHash,
      },
    });
    console.log(`Initial admin account provisioned: ${username}. Existing local data remains attached.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
