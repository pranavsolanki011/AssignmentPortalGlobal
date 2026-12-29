from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from core.enums import TenantStatusEnum
from modules.tenant_control.models import SubscriptionPlan, Tenant
from modules.tenant_control.repositories.tenant_repository import TenantRepository


class EntitlementService:
    """Centralized tenant operational status and subscription quota enforcement."""

    def __init__(self, db: Session) -> None:
        self.repo = TenantRepository(db)

    def ensure_tenant_operational(self, tenant_id: UUID) -> tuple[Tenant, SubscriptionPlan | None]:
        tenant = self.repo.get_tenant(tenant_id)
        if not tenant:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
        if tenant.status == TenantStatusEnum.SUSPENDED:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tenant is suspended")
        sub = self.repo.get_active_subscription(tenant_id)
        plan = self.repo.get_plan(sub.plan_id) if sub else None
        return tenant, plan

    def check_can_add_member(self, tenant_id: UUID, is_org_admin: bool) -> None:
        _, plan = self.ensure_tenant_operational(tenant_id)
        if not plan:
            return
        if is_org_admin:
            current = self.repo.count_active_org_admins(tenant_id)
            if current >= plan.max_org_admins:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Plan '{plan.code}' org admin limit ({plan.max_org_admins}) reached",
                )
        else:
            current = self.repo.count_active_quizzer_users(tenant_id)
            if current >= plan.max_quizzer_users:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Plan '{plan.code}' staff user limit ({plan.max_quizzer_users}) reached",
                )

    def check_can_onboard_candidate(self, tenant_id: UUID) -> None:
        _, plan = self.ensure_tenant_operational(tenant_id)
        if not plan or plan.max_candidate_onboardings is None:
            return
        current = self.repo.count_candidate_onboardings(tenant_id)
        if current >= plan.max_candidate_onboardings:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Plan '{plan.code}' candidate onboarding limit ({plan.max_candidate_onboardings}) reached",
            )
