/**
 * 数据层唯一出口。页面只从这里取数，后续换实现（JSON / 远端 API / 多租户）
 * 不需要改页面代码。
 */
export { paperRepository } from "./paper-repository";
export { attemptRepository } from "./attempt-repository";
export { studyRepository } from "./study-repository";
export { questionReportRepository } from "./question-report-repository";
export {
  scratchDraftRepository,
  scratchSubmissionRepository,
} from "./scratch-repository";
export {
  pythonDraftRepository,
  pythonSubmissionRepository,
} from "./python-repository";
export { userRepository } from "./user-repository";
export { planRepository } from "./plan-repository";
export { hardwareRepository } from "./hardware-repository";
export type {
  PlanRepository,
  HardwareRepository,
  UserRepository,
  UserAccount,
  AuthAccount,
  GuardianLinkRecord,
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
