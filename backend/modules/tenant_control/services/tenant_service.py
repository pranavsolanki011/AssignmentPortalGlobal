from typing import Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from core.enums import SubscriptionStatusEnum
from modules.tenant_control.models import SubscriptionPlan, Tenant, TenantSubscription
from modules.tenant_control.repositories.tenant_repository import TenantRepository
from modules.tenant_control.schemas.tenant import PlanCreate, SubscriptionAssign, TenantCreate, TenantUpdate


class TenantControlService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = TenantRepository(db)

    def list_plans(self) -> list[SubscriptionPlan]:
        return self.repo.list_plans()

    def create_plan(self, payload: PlanCreate, actor_user_id: UUID) -> SubscriptionPlan:
        if self.repo.get_plan_by_code(payload.code):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Plan code already exists")
        plan = SubscriptionPlan(
            code=payload.code.upper(),
            name=payload.name,
            max_org_admins=payload.max_org_admins,
            max_quizzer_users=payload.max_quizzer_users,
            max_candidate_onboardings=payload.max_candidate_onboardings,
        )
        self.repo.create_plan(plan)
        self.repo.add_audit_log(actor_user_id, None, f"PLAN_CREATED:{plan.code}")
        self.db.commit()
        self.db.refresh(plan)
        return plan

    def list_tenants(self) -> list[Tenant]:
        return self.repo.list_tenants()

    def create_tenant(self, payload: TenantCreate, actor_user_id: UUID) -> Tenant:
        if self.repo.get_tenant_by_slug(payload.slug):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tenant slug already exists")
        tenant = Tenant(slug=payload.slug.lower(), name=payload.name, status=payload.status)
        self.repo.create_tenant(tenant)
        if payload.plan_id:
            plan = self.repo.get_plan(payload.plan_id)
            if not plan:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")
            self.repo.create_subscription(
                TenantSubscription(tenant_id=tenant.id, plan_id=plan.id, status=SubscriptionStatusEnum.ACTIVE)
            )
        self.repo.add_audit_log(actor_user_id, tenant.id, "TENANT_CREATED")
        self.db.commit()
        self.db.refresh(tenant)
        return tenant

    def update_tenant(self, tenant_id: UUID, payload: TenantUpdate, actor_user_id: UUID) -> Tenant:
        tenant = self.repo.get_tenant(tenant_id)
        if not tenant:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
        if payload.name is not None:
            tenant.name = payload.name
        if payload.status is not None:
            tenant.status = payload.status
        self.repo.add_audit_log(actor_user_id, tenant.id, "TENANT_UPDATED")
        self.db.commit()
        self.db.refresh(tenant)
        return tenant

    def assign_subscription(
        self, tenant_id: UUID, payload: SubscriptionAssign, actor_user_id: UUID
    ) -> TenantSubscription:
        tenant = self.repo.get_tenant(tenant_id)
        if not tenant:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
        plan = self.repo.get_plan(payload.plan_id)
        if not plan:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")

        existing = self.repo.get_active_subscription(tenant_id)
        if existing:
            existing.status = SubscriptionStatusEnum.CANCELLED
        sub = TenantSubscription(
            tenant_id=tenant_id,
            plan_id=payload.plan_id,
            status=payload.status,
            expires_at=payload.expires_at,
        )
        self.repo.create_subscription(sub)
        self.repo.add_audit_log(actor_user_id, tenant_id, f"PLAN_ASSIGNED:{plan.code}")
        self.db.commit()
        self.db.refresh(sub)
        return sub

    def list_audit_logs(self, tenant_id: Optional[UUID] = None) -> list:
        return self.repo.list_audit_logs(tenant_id=tenant_id)
