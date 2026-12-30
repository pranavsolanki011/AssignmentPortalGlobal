export type TenantStatus = 'TRIAL' | 'ACTIVE' | 'SUSPENDED';

export type SubscriptionStatus = 'ACTIVE' | 'PAST_DUE' | 'CANCELLED';

export type PlatformRoleType = 'NONE' | 'SUPER_ADMIN' | 'PLATFORM_SUPPORT';

export type MembershipStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED';

export type RoleCode =
  | 'ORG_ADMIN'
  | 'TA_ADMIN'
  | 'QA_ADMIN'
  | 'MANAGER'
  | 'LEAD'
  | 'TA'
  | 'EVALUATOR';

export type ScopeType = 'TENANT' | 'DEPARTMENT' | 'PROGRAMME' | 'PROJECT';

export type QuestionType = 'OBJECTIVE' | 'SUBJECTIVE' | 'CODING';

export type LifecycleStage =
  | 'INVITED'
  | 'REGISTERED'
  | 'TESTED'
  | 'SELECTED'
  | 'ONBOARDING'
  | 'HIRED';

export type OtpPurpose =
  | 'LOGIN'
  | 'CANDIDATE_REGISTRATION'
  | 'INVITE_VERIFICATION'
  | 'PASSWORD_RESET';

export type OtpStatus = 'PENDING' | 'VERIFIED' | 'EXPIRED' | 'LOCKED';

export type AssignmentStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED';

export type ProctoringReviewStatus = 'CLEAN' | 'FLAGGED' | 'CLEARED' | 'DISQUALIFIED';

export type ViolationType =
  | 'TAB_SWITCH'
  | 'FACE_MISMATCH'
  | 'EXTENSION'
  | 'COPY_PASTE'
  | 'AUDIO_VIDEO';

export type ViolationSeverity = 'LOW' | 'MEDIUM' | 'HIGH';

export type OnboardingStatus =
  | 'OFFER_SENT'
  | 'DOCS_PENDING'
  | 'VERIFIED'
  | 'EMP_CODE_ISSUED';

export type InvitationEventType = 'INVITE_SENT' | 'RESENT' | 'TRANSFERRED' | 'DELETED';

export type CandidateFileType =
  | 'PHOTO'
  | 'RESUME'
  | 'ID_PROOF'
  | 'FACE_REFERENCE'
  | 'ONBOARDING_DOCUMENT'
  | 'WEBCAM_RECORDING'
  | 'VIOLATION_SNAPSHOT'
  | 'OTHER';

export type FileUploadStatus = 'PENDING' | 'UPLOADED' | 'DELETED';

export type CodingVisibility = 'PRIVATE' | 'PUBLIC';

export type JudgeResultStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'ACCEPTED'
  | 'WRONG_ANSWER'
  | 'TIME_LIMIT_EXCEEDED'
  | 'COMPILATION_ERROR'
  | 'RUNTIME_ERROR'
  | 'INTERNAL_ERROR';

export type JudgeJobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export const LIFECYCLE_STAGES: LifecycleStage[] = [
  'INVITED',
  'REGISTERED',
  'TESTED',
  'SELECTED',
  'ONBOARDING',
  'HIRED',
];

export const PROCTORING_REVIEW_STATUSES: ProctoringReviewStatus[] = [
  'CLEAN',
  'FLAGGED',
  'CLEARED',
  'DISQUALIFIED',
];

export const ONBOARDING_STATUSES: OnboardingStatus[] = [
  'OFFER_SENT',
  'DOCS_PENDING',
  'VERIFIED',
  'EMP_CODE_ISSUED',
];

export const CANDIDATE_FILE_TYPES: CandidateFileType[] = [
  'PHOTO',
  'RESUME',
  'ID_PROOF',
  'FACE_REFERENCE',
  'ONBOARDING_DOCUMENT',
  'WEBCAM_RECORDING',
  'VIOLATION_SNAPSHOT',
  'OTHER',
];

export const ROLE_CODES: RoleCode[] = [
  'ORG_ADMIN',
  'TA_ADMIN',
  'QA_ADMIN',
  'MANAGER',
  'LEAD',
  'TA',
  'EVALUATOR',
];

export const SCOPE_TYPES: ScopeType[] = [
  'TENANT',
  'DEPARTMENT',
  'PROGRAMME',
  'PROJECT',
];
