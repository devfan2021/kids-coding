-- CreateTable
CREATE TABLE "GuardianLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guardianId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GuardianLink_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GuardianLink_childId_fkey" FOREIGN KEY ("childId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL DEFAULT 'local',
    "email" TEXT,
    "nickname" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'learner',
    "passwordHash" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "authVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_User" ("createdAt", "email", "id", "nickname", "role") SELECT "createdAt", "email", "id", "nickname", "role" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE TABLE "new_Paper" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "moduleCode" TEXT NOT NULL DEFAULT 'exam',
    "paperKind" TEXT NOT NULL DEFAULT 'real',
    "tags" TEXT NOT NULL DEFAULT '[]',
    "boardCode" TEXT NOT NULL,
    "subjectCode" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "groupCode" TEXT NOT NULL DEFAULT '',
    "roundCode" TEXT NOT NULL DEFAULT '',
    "setCode" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL,
    "durationMin" INTEGER NOT NULL DEFAULT 60,
    "totalScore" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'official',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "expectedCount" INTEGER NOT NULL DEFAULT 0,
    "completeness" TEXT NOT NULL DEFAULT 'unknown',
    "completenessNote" TEXT NOT NULL DEFAULT '',
    "contentHash" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Paper" ("boardCode", "completeness", "completenessNote", "createdAt", "durationMin", "expectedCount", "groupCode", "id", "level", "moduleCode", "month", "paperKind", "roundCode", "setCode", "source", "status", "subjectCode", "tags", "title", "totalScore", "year") SELECT "boardCode", "completeness", "completenessNote", "createdAt", "durationMin", "expectedCount", "groupCode", "id", "level", "moduleCode", "month", "paperKind", "roundCode", "setCode", "source", "status", "subjectCode", "tags", "title", "totalScore", "year" FROM "Paper";
DROP TABLE "Paper";
ALTER TABLE "new_Paper" RENAME TO "Paper";
CREATE INDEX "Paper_moduleCode_paperKind_idx" ON "Paper"("moduleCode", "paperKind");
CREATE INDEX "Paper_moduleCode_boardCode_subjectCode_level_idx" ON "Paper"("moduleCode", "boardCode", "subjectCode", "level");
CREATE TABLE "new_Attempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'exam',
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" DATETIME,
    "elapsedSec" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "snapshotJson" TEXT NOT NULL DEFAULT '{}',
    "paperSnapshotKey" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "Attempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Attempt_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Attempt" ("correctCount", "elapsedSec", "id", "mode", "paperId", "score", "startedAt", "status", "submittedAt", "userId") SELECT "correctCount", "elapsedSec", "id", "mode", "paperId", "score", "startedAt", "status", "submittedAt", "userId" FROM "Attempt";
DROP TABLE "Attempt";
ALTER TABLE "new_Attempt" RENAME TO "Attempt";
CREATE INDEX "Attempt_userId_paperId_idx" ON "Attempt"("userId", "paperId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "GuardianLink_childId_idx" ON "GuardianLink"("childId");

-- CreateIndex
CREATE UNIQUE INDEX "GuardianLink_guardianId_childId_key" ON "GuardianLink"("guardianId", "childId");

