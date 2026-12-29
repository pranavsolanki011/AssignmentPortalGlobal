from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from core.enums import SubscriptionStatusEnum, TenantStatusEnum


class PlanCreate(BaseModel):
    code: str
    name: str
    max_org_admins: int = 0
    max_quizzer_users: int = 0
    max_candidate_onboardings: Optional[int] = None


class PlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str
    max_org_admins: int
    max_quizzer_users: int
    max_candidate_onboardings: Optional[int] = None


class TenantCreate(BaseModel):
    slug: str
    name: str
    status: TenantStatusEnum = TenantStatusEnum.TRIAL
    plan_id: Optional[UUID] = None


class TenantUpdate(BaseModel):
    name: Optional[str] = None
    status: Optional[TenantStatusEnum] = None


class TenantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    slug: str
    name: str
    status: TenantStatusEnum


class SubscriptionAssign(BaseModel):
    plan_id: UUID
    status: SubscriptionStatusEnum = SubscriptionStatusEnum.ACTIVE
    expires_at: Optional[datetime] = None


class SubscriptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    tenant_id: UUID
    plan_id: UUID
    status: SubscriptionStatusEnum
    expires_at: Optional[datetime] = None


class PlatformAuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    actor_user_id: Optional[UUID] = None
    target_tenant_id: Optional[UUID] = None
    action: str
    created_at: datetime
