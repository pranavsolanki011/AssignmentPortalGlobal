from typing import Optional
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from core.enums import MembershipStatusEnum, SubscriptionStatusEnum
from modules.candidate_lifecycle.models import CandidateOnboarding
from modules.identity_access.models import TenantMembership
from modules.tenant_control.models import (
    PlatformAuditLog,
    SubscriptionPlan,
    Tenant,
    TenantSubscription,
)


class TenantRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_plans(self) -> list[SubscriptionPlan]:
        return self.db.query(SubscriptionPlan).order_by(SubscriptionPlan.max_quizzer_users.asc()).all()

    def get_plan(self, plan_id: UUID) -> Optional[SubscriptionPlan]:
        return self.db.query(SubscriptionPlan).filter(SubscriptionPlan.id == plan_id).first()

    def get_plan_by_code(self, code: str) -> Optional[SubscriptionPlan]:
        return self.db.query(SubscriptionPlan).filter(SubscriptionPlan.code == code).first()

    def create_plan(self, plan: SubscriptionPlan) -> SubscriptionPlan:
        self.db.add(plan)
        self.db.flush()
        return plan

    def list_tenants(self) -> list[Tenant]:
        return self.db.query(Tenant).order_by(Tenant.name.asc()).all()

    def get_tenant(self, tenant_id: UUID) -> Optional[Tenant]:
        return self.db.query(Tenant).filter(Tenant.id == tenant_id).first()

    def get_tenant_by_slug(self, slug: str) -> Optional[Tenant]:
        return self.db.query(Tenant).filter(Tenant.slug == slug).first()

    def create_tenant(self, tenant: Tenant) -> Tenant:
        self.db.add(tenant)
        self.db.flush()
        return tenant

    def get_active_subscription(self, tenant_id: UUID) -> Optional[TenantSubscription]:
        return (
            self.db.query(TenantSubscription)
            .filter(
                TenantSubscription.tenant_id == tenant_id,
                TenantSubscription.status == SubscriptionStatusEnum.ACTIVE,
            )
            .order_by(TenantSubscription.expires_at.desc().nullslast())
            .first()
        )

    def create_subscription(self, sub: TenantSubscription) -> TenantSubscription:
        self.db.add(sub)
        self.db.flush()
        return sub

    def count_active_org_admins(self, tenant_id: UUID) -> int:
        return (
            self.db.query(func.count(TenantMembership.id))
            .filter(
                TenantMembership.tenant_id == tenant_id,
                TenantMembership.is_org_admin.is_(True),
                TenantMembership.status != MembershipStatusEnum.SUSPENDED,
            )
            .scalar()
            or 0
        )

    def count_active_quizzer_users(self, tenant_id: UUID) -> int:
        return (
            self.db.query(func.count(TenantMembership.id))
            .filter(
                TenantMembership.tenant_id == tenant_id,
                TenantMembership.is_org_admin.is_(False),
                TenantMembership.status != MembershipStatusEnum.SUSPENDED,
            )
            .scalar()
            or 0
        )

    def count_candidate_onboardings(self, tenant_id: UUID) -> int:
        from modules.candidate_lifecycle.models import Candidate

        return (
            self.db.query(func.count(CandidateOnboarding.id))
            .join(Candidate, Candidate.id == CandidateOnboarding.candidate_id)
            .filter(Candidate.tenant_id == tenant_id)
            .scalar()
            or 0
        )

    def add_audit_log(
        self,
        actor_user_id: Optional[UUID],
        target_tenant_id: Optional[UUID],
        action: str,
    ) -> PlatformAuditLog:
        log = PlatformAuditLog(
            actor_user_id=actor_user_id,
            target_tenant_id=target_tenant_id,
            action=action,
        )
        self.db.add(log)
        self.db.flush()
        return log

    def list_audit_logs(self, tenant_id: Optional[UUID] = None, limit: int = 100) -> list[PlatformAuditLog]:
        q = self.db.query(PlatformAuditLog)
        if tenant_id is not None:
            q = q.filter(PlatformAuditLog.target_tenant_id == tenant_id)
        return q.order_by(PlatformAuditLog.created_at.desc()).limit(limit).all()
