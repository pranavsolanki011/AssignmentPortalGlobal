from enum import Enum


class TenantStatusEnum(str, Enum):
    TRIAL = "TRIAL"
    ACTIVE = "ACTIVE"
    SUSPENDED = "SUSPENDED"


class SubscriptionStatusEnum(str, Enum):
    ACTIVE = "ACTIVE"
    PAST_DUE = "PAST_DUE"
    CANCELLED = "CANCELLED"


class PlatformRoleTypeEnum(str, Enum):
    NONE = "NONE"
    SUPER_ADMIN = "SUPER_ADMIN"
    PLATFORM_SUPPORT = "PLATFORM_SUPPORT"


class MembershipStatusEnum(str, Enum):
    INVITED = "INVITED"
    ACTIVE = "ACTIVE"
    SUSPENDED = "SUSPENDED"


class RoleCodeEnum(str, Enum):
    ORG_ADMIN = "ORG_ADMIN"
    TA_ADMIN = "TA_ADMIN"
    QA_ADMIN = "QA_ADMIN"
    MANAGER = "MANAGER"
    LEAD = "LEAD"
    TA = "TA"
    EVALUATOR = "EVALUATOR"


class ScopeTypeEnum(str, Enum):
    TENANT = "TENANT"
    DEPARTMENT = "DEPARTMENT"
    PROGRAMME = "PROGRAMME"
    PROJECT = "PROJECT"


class QuestionTypeEnum(str, Enum):
    OBJECTIVE = "OBJECTIVE"
    SUBJECTIVE = "SUBJECTIVE"
    CODING = "CODING"


class LifecycleStageEnum(str, Enum):
    INVITED = "INVITED"
    REGISTERED = "REGISTERED"
    TESTED = "TESTED"
    SELECTED = "SELECTED"
    ONBOARDING = "ONBOARDING"
    HIRED = "HIRED"


class OtpPurposeEnum(str, Enum):
    LOGIN = "LOGIN"
    CANDIDATE_REGISTRATION = "CANDIDATE_REGISTRATION"
    INVITE_VERIFICATION = "INVITE_VERIFICATION"
    PASSWORD_RESET = "PASSWORD_RESET"


class OtpStatusEnum(str, Enum):
    PENDING = "PENDING"
    VERIFIED = "VERIFIED"
    EXPIRED = "EXPIRED"
    LOCKED = "LOCKED"


class AssignmentStatusEnum(str, Enum):
    PENDING = "PENDING"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    EXPIRED = "EXPIRED"


class ProctoringReviewStatusEnum(str, Enum):
    CLEAN = "CLEAN"
    FLAGGED = "FLAGGED"
    CLEARED = "CLEARED"
    DISQUALIFIED = "DISQUALIFIED"


class ViolationTypeEnum(str, Enum):
    TAB_SWITCH = "TAB_SWITCH"
    FACE_MISMATCH = "FACE_MISMATCH"
    EXTENSION = "EXTENSION"
    COPY_PASTE = "COPY_PASTE"
    AUDIO_VIDEO = "AUDIO_VIDEO"


class ViolationSeverityEnum(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class OnboardingStatusEnum(str, Enum):
    OFFER_SENT = "OFFER_SENT"
    DOCS_PENDING = "DOCS_PENDING"
    VERIFIED = "VERIFIED"
    EMP_CODE_ISSUED = "EMP_CODE_ISSUED"


class InvitationEventTypeEnum(str, Enum):
    INVITE_SENT = "INVITE_SENT"
    RESENT = "RESENT"
    TRANSFERRED = "TRANSFERRED"
    DELETED = "DELETED"


class CandidateFileTypeEnum(str, Enum):
    PHOTO = "PHOTO"
    RESUME = "RESUME"
    ID_PROOF = "ID_PROOF"
    FACE_REFERENCE = "FACE_REFERENCE"
    ONBOARDING_DOCUMENT = "ONBOARDING_DOCUMENT"
    WEBCAM_RECORDING = "WEBCAM_RECORDING"
    VIOLATION_SNAPSHOT = "VIOLATION_SNAPSHOT"
    OTHER = "OTHER"


class FileUploadStatusEnum(str, Enum):
    PENDING = "PENDING"
    UPLOADED = "UPLOADED"
    DELETED = "DELETED"


class CodingVisibilityEnum(str, Enum):
    PRIVATE = "PRIVATE"
    PUBLIC = "PUBLIC"


class JudgeResultStatusEnum(str, Enum):
    QUEUED = "QUEUED"
    PROCESSING = "PROCESSING"
    ACCEPTED = "ACCEPTED"
    WRONG_ANSWER = "WRONG_ANSWER"
    TIME_LIMIT_EXCEEDED = "TIME_LIMIT_EXCEEDED"
    COMPILATION_ERROR = "COMPILATION_ERROR"
    RUNTIME_ERROR = "RUNTIME_ERROR"
    INTERNAL_ERROR = "INTERNAL_ERROR"


class JudgeJobStatusEnum(str, Enum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
