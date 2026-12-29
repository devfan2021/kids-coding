/**
 * 数据层唯一出口。页面只从这里取数，后续换实现（JSON / 远端 API / 多租户）
 * 不需要改页面代码。
 */
export {
  paperRepository,
  attemptRepository,
  studyRepository,
  scratchDraftRepository,
  scratchSubmissionRepository,
  pythonDraftRepository,
  pythonSubmissionRepository,
} from "./prisma-repository";
export type {
  PaperFilter,
  PaperRepository,
  AttemptRepository,
  StudyRepository,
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
