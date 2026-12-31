/**
 * 数据层唯一出口。页面只从这里取数，后续换实现（JSON / 远端 API / 多租户）
 * 不需要改页面代码。
 */
export {
  paperRepository,
  attemptRepository,
  studyRepository,
  questionReportRepository,
  scratchDraftRepository,
  scratchSubmissionRepository,
  pythonDraftRepository,
  pythonSubmissionRepository,
} from "./prisma-repository";
export { planRepository } from "./plan-repository";
export type {
  PlanRepository,
  PaperFilter,
  PaperRepository,
  AttemptRepository,
  StudyRepository,
  QuestionReportFilter,
  QuestionReportRepository,
  UserDataStats,
  ScratchDraftMeta,
  ScratchDraftRecord,
  ScratchDraftRepository,
  ScratchSubmissionMeta,
  ScratchSubmissionRecord,
  ScratchSubmissionRepository,
  PythonDraftMeta,
  PythonDraftRecord,
  PythonDraftRepository,
  PythonSubmissionMeta,
  PythonSubmissionRecord,
  PythonSubmissionRepository,
} from "./repository";
