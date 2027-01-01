import type { ParentPlan } from "@/lib/domain/parent-plan";
import type { HardwareCourse } from "@/lib/domain/hardware-course";
import type { UserRole } from "@/lib/domain/user";
import type {
  CreateQuestionReportInput,
  QuestionReportRecord,
  QuestionReportStatus,
} from "@/lib/domain/question-report";
import type { ScratchSubmissionCheck } from "@/lib/domain/scratch-grading";
import type {
  AnswerRecord,
  AttemptRecord,
  AttemptSummary,
  AttemptTiming,
  Paper,
  PaperMeta,
  PaperProgress,
  StudyItem,
} from "@/lib/domain/types";

export interface PaperFilter {
  moduleCode?: string;
  paperKind?: string;
  boardCode?: string;
  subjectCode?: string;
  level?: number;
  year?: number;
  groupCode?: string;
  roundCode?: string;
}

/** 家长规划内容：首期读取 data/parent/plans/*.json，后续可替换为数据库实现 */
export interface PlanRepository {
  list(): Promise<ParentPlan[]>;
  get(slug: string): Promise<ParentPlan | null>;
}

/** 硬件自学课：读取 data/hardware/course.json，只读展示 */
export interface HardwareRepository {
  course(): Promise<HardwareCourse | null>;
}

export interface UserAccount {
  id: string;
  username: string;
  nickname: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
}

export interface AuthAccount extends UserAccount {
  passwordHash: string | null;
  authVersion: number;
}

export interface GuardianLinkRecord {
  id: string;
  guardianId: string;
  childId: string;
  guardianNickname: string;
  childNickname: string;
}

export interface UserRepository {
  findForAuthentication(username: string): Promise<AuthAccount | null>;
  findById(id: string): Promise<AuthAccount | null>;
  listAccounts(): Promise<UserAccount[]>;
  createAccount(input: {
    username: string;
    nickname: string;
    role: UserRole;
    passwordHash: string;
  }): Promise<UserAccount>;
  updateAccount(
    id: string,
    patch: { nickname?: string; role?: UserRole; isActive?: boolean; passwordHash?: string },
  ): Promise<UserAccount>;
  listChildren(guardianId: string): Promise<UserAccount[]>;
  listGuardianLinks(): Promise<GuardianLinkRecord[]>;
  isGuardianOf(guardianId: string, childId: string): Promise<boolean>;
  addGuardianLink(guardianId: string, childId: string): Promise<void>;
  removeGuardianLink(guardianId: string, childId: string): Promise<void>;
}

/** 数据层契约：页面只依赖接口，不关心底层是 JSON、Prisma 还是远端 API */
export interface PaperRepository {
  list(filter: PaperFilter): Promise<PaperMeta[]>;
  get(id: string): Promise<Paper | null>;
}

export interface UserDataStats {
  attempts: number;
  drafts: number;
  submissions: number;
}

export interface AttemptRepository {
  /** 设置页「清理做题记录」二次确认前的统计 */
  userDataStats(userId: string): Promise<UserDataStats>;
  /** 清空当前用户做题记录：Attempt/AttemptAnswer、Scratch/Python 草稿与提交及磁盘存档；保留收藏 */
  clearUserData(userId: string): Promise<UserDataStats>;
  start(userId: string, paperId: string, mode: "exam" | "practice"): Promise<AttemptRecord>;
  saveAnswer(
    userId: string,
    attemptId: string,
    questionId: string,
    answer: string[],
    isCorrect: boolean,
  ): Promise<void>;
  /** 保存进行中作答已用时长（秒），用于暂停/恢复计时 */
  saveElapsed(userId: string, attemptId: string, elapsedSec: number): Promise<number>;
  /** 读取服务端计时事实源，用于刷新/切后台后的倒计时校准 */
  getTiming(userId: string, attemptId: string): Promise<AttemptTiming | null>;
  getDraft(userId: string, attemptId: string): Promise<Record<string, string[]>>;
  /** 幂等交卷：已交卷直接返回原记录，并在首次交卷时统一回写逐题判分快照 */
  submit(userId: string, attemptId: string, elapsedSec?: number): Promise<AttemptRecord>;
  get(userId: string, attemptId: string): Promise<AttemptRecord | null>;
  /** 练习记录（/me）按开始时间倒序 */
  listForUser(userId: string): Promise<AttemptSummary[]>;
  /** /papers 卡片个人进度：进行中、最高分、最近得分 */
  paperProgress(userId: string, paperIds: string[]): Promise<Record<string, PaperProgress>>;
  answersOf(userId: string, attemptId: string): Promise<AnswerRecord[]>;
  /** 记录编程题人工评分，并重算该次作答总分；分数超出 0..该题分值则报错 */
  scoreCoding(
    userId: string,
    attemptId: string,
    questionId: string,
    score: number,
  ): Promise<AttemptRecord>;
}

/** 复盘数据：错题本与收藏 */
export interface StudyRepository {
  /** 只统计「已作答且答错」的客观题，题干重复出现时合并 */
  listWrong(userId: string): Promise<StudyItem[]>;
  listFavorites(userId: string): Promise<StudyItem[]>;
  favoriteIds(userId: string): Promise<string[]>;
  /** 幂等新增收藏 */
  addFavorite(userId: string, questionId: string): Promise<void>;
  /** 幂等移除收藏；即使原本不存在也不会反向新增 */
  removeFavorite(userId: string, questionId: string): Promise<void>;
  /** 返回切换后的状态：true 表示已收藏 */
  toggleFavorite(userId: string, questionId: string): Promise<boolean>;
}

export interface QuestionReportFilter {
  status?: QuestionReportStatus;
  paperId?: string;
  questionNo?: number;
  userId?: string;
  limit?: number;
}

/** 用户题目纠错反馈：结果页/答题页提交，维护者后台统一处理 */
export interface QuestionReportRepository {
  create(userId: string, input: CreateQuestionReportInput): Promise<QuestionReportRecord>;
  get(id: string): Promise<QuestionReportRecord | null>;
  list(filter?: QuestionReportFilter): Promise<QuestionReportRecord[]>;
  listForUserPaper(userId: string, paperId: string): Promise<QuestionReportRecord[]>;
  listByIds(ids: string[]): Promise<QuestionReportRecord[]>;
  pendingCountByPaper(): Promise<Record<string, number>>;
  pendingTotal(): Promise<number>;
  /** 更新反馈状态：pending / resolved / dismissed；回到 pending 时清空处理说明与时间 */
  setStatus(
    id: string,
    status: QuestionReportStatus,
    resolutionNote?: string,
  ): Promise<QuestionReportRecord>;
  /** 批量把仍处于 pending 的反馈标记为 resolved，返回更新条数 */
  resolveMany(ids: string[], resolutionNote?: string): Promise<number>;
}

export interface ScratchDraftMeta {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}

export interface ScratchDraftRecord {
  meta: ScratchDraftMeta;
  data: Uint8Array;
}

/** Scratch 编程题草稿：按「用户 + 题目」只保留一份最新 .sb3 */
export interface ScratchDraftRepository {
  getMeta(userId: string, questionId: string): Promise<ScratchDraftMeta | null>;
  read(userId: string, questionId: string): Promise<ScratchDraftRecord | null>;
  save(userId: string, questionId: string, data: Uint8Array): Promise<ScratchDraftMeta>;
}

export interface ScratchSubmissionMeta {
  id: string;
  attemptId: string;
  questionId: string;
  sizeBytes: number;
  sha256: string;
  autoScore: number;
  suggestedScore: number;
  maxScore: number;
  checks: ScratchSubmissionCheck[];
  createdAt: Date;
}

export interface ScratchSubmissionRecord {
  meta: ScratchSubmissionMeta;
  data: Uint8Array;
}

/** Scratch 编程题提交快照与自动检查建议分 */
export interface ScratchSubmissionRepository {
  submit(
    userId: string,
    attemptId: string,
    questionId: string,
    data: Uint8Array,
  ): Promise<ScratchSubmissionMeta>;
  getLatest(
    userId: string,
    attemptId: string,
    questionId: string,
  ): Promise<ScratchSubmissionMeta | null>;
  listForAttempt(userId: string, attemptId: string): Promise<ScratchSubmissionMeta[]>;
  readFile(userId: string, submissionId: string): Promise<ScratchSubmissionRecord | null>;
}

export interface PythonDraftMeta {
  questionId: string;
  sizeBytes: number;
  sha256: string;
  updatedAt: Date;
}

export interface PythonDraftRecord {
  meta: PythonDraftMeta;
  code: string;
  stdin: string;
}

/** Python 编程题草稿：按「用户 + 题目」只保留一份最新源码 */
export interface PythonDraftRepository {
  getMeta(userId: string, questionId: string): Promise<PythonDraftMeta | null>;
  read(userId: string, questionId: string): Promise<PythonDraftRecord | null>;
  save(
    userId: string,
    questionId: string,
    code: string,
    stdin: string,
  ): Promise<PythonDraftMeta>;
}

export interface PythonSubmissionMeta {
  id: string;
  attemptId: string;
  questionId: string;
  sizeBytes: number;
  sha256: string;
  stdin: string;
  stdout: string;
  stderr: string;
  maxScore: number;
  createdAt: Date;
}

export interface PythonSubmissionRecord {
  meta: PythonSubmissionMeta;
  code: string;
}

/** Python 编程题提交快照：每次提交保留一份不可变源码与运行输出 */
export interface PythonSubmissionRepository {
  submit(
    userId: string,
    attemptId: string,
    questionId: string,
    input: { code: string; stdin: string; stdout: string; stderr: string },
  ): Promise<PythonSubmissionMeta>;
  getLatest(
    userId: string,
    attemptId: string,
    questionId: string,
  ): Promise<PythonSubmissionMeta | null>;
  listForAttempt(userId: string, attemptId: string): Promise<PythonSubmissionMeta[]>;
  readFile(
    userId: string,
    submissionId: string,
  ): Promise<PythonSubmissionRecord | null>;
}
