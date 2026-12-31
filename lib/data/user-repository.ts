import { prisma } from "./shared";
import type { UserRepository } from "./repository";
import type { UserRole } from "@/lib/domain/user";
import { AppError } from "@/lib/domain/errors";

function isPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

function mapUserAccount(user: {
  id: string;
  username: string;
  nickname: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
}) {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    role: user.role as UserRole,
    isActive: user.isActive,
    createdAt: user.createdAt,
  };
}

export const userRepository: UserRepository = {
  async findForAuthentication(username) {
    const user = await prisma.user.findUnique({ where: { username } });
    return user
      ? {
          ...mapUserAccount(user),
          passwordHash: user.passwordHash,
          authVersion: user.authVersion,
        }
      : null;
  },

  async findById(id) {
    const user = await prisma.user.findUnique({ where: { id } });
    return user
      ? {
          ...mapUserAccount(user),
          passwordHash: user.passwordHash,
          authVersion: user.authVersion,
        }
      : null;
  },

  async listAccounts() {
    const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
    return users.map(mapUserAccount);
  },

  async createAccount(input) {
    try {
      const user = await prisma.user.create({
        data: {
          username: input.username,
          nickname: input.nickname,
          role: input.role,
          passwordHash: input.passwordHash,
        },
      });
      return mapUserAccount(user);
    } catch (error) {
      if (isPrismaErrorCode(error, "P2002")) {
        throw new AppError("CONFLICT", "账号已存在");
      }
      throw new AppError("INTERNAL", "创建账号失败");
    }
  },

  async updateAccount(id, patch) {
    // 只有角色、启停或密码变化才让旧会话失效；仅改昵称等资料不应把用户踢下线
    const invalidatesSessions =
      patch.role !== undefined || patch.isActive !== undefined || patch.passwordHash !== undefined;
    const user = await prisma.user.update({
      where: { id },
      data: {
        ...(patch.nickname !== undefined ? { nickname: patch.nickname } : {}),
        ...(patch.role !== undefined ? { role: patch.role } : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
        ...(patch.passwordHash !== undefined ? { passwordHash: patch.passwordHash } : {}),
        ...(invalidatesSessions ? { authVersion: { increment: 1 } } : {}),
      },
    });
    return mapUserAccount(user);
  },

  async listChildren(guardianId) {
    const links = await prisma.guardianLink.findMany({
      where: { guardianId },
      include: { child: true },
      orderBy: { createdAt: "asc" },
    });
    return links.map(({ child }) => mapUserAccount(child));
  },

  async listGuardianLinks() {
    const links = await prisma.guardianLink.findMany({
      include: { guardian: true, child: true },
      orderBy: [{ guardian: { nickname: "asc" } }, { child: { nickname: "asc" } }],
    });
    return links.map((link) => ({
      id: link.id,
      guardianId: link.guardianId,
      childId: link.childId,
      guardianNickname: link.guardian.nickname,
      childNickname: link.child.nickname,
    }));
  },

  async isGuardianOf(guardianId, childId) {
    const link = await prisma.guardianLink.findUnique({
      where: { guardianId_childId: { guardianId, childId } },
      select: { id: true },
    });
    return Boolean(link);
  },

  async addGuardianLink(guardianId, childId) {
    const [guardian, child] = await Promise.all([
      prisma.user.findUnique({ where: { id: guardianId }, select: { role: true } }),
      prisma.user.findUnique({ where: { id: childId }, select: { role: true } }),
    ]);
    if (guardian?.role !== "parent" || child?.role !== "learner") {
      throw new AppError("VALIDATION", "关联双方角色无效");
    }
    try {
      await prisma.guardianLink.create({ data: { guardianId, childId } });
    } catch (error) {
      if (isPrismaErrorCode(error, "P2002")) {
        throw new AppError("CONFLICT", "该学员已关联此家长");
      }
      throw new AppError("INTERNAL", "关联失败");
    }
  },

  async removeGuardianLink(guardianId, childId) {
    await prisma.guardianLink.deleteMany({ where: { guardianId, childId } });
  },
};
