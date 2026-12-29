from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from core.database import get_db
from core.enums import PlatformRoleTypeEnum
from core.responses import generic_json_body
from core.security import AuthContext, get_current_tenant_principal, require_platform_role
from modules.tenant_control.schemas.tenant import (
    PlanCreate,
    PlanOut,
    PlatformAuditLogOut,
    SubscriptionAssign,
    SubscriptionOut,
    TenantCreate,
    TenantOut,
    TenantUpdate,
)
from modules.tenant_control.services.entitlement_service import EntitlementService
from modules.tenant_control.services.tenant_service import TenantControlService

router = APIRouter(prefix="/platform", tags=["Platform Control"])


@router.get("/plans")
def list_plans(
    db: Session = Depends(get_db),
    _: AuthContext = Depends(require_platform_role(PlatformRoleTypeEnum.SUPER_ADMIN, PlatformRoleTypeEnum.PLATFORM_SUPPORT)),
):
    plans = [PlanOut.model_validate(p).model_dump() for p in TenantControlService(db).list_plans()]
    return generic_json_body(True, plans, 200, "Subscription plans fetched")


@router.post("/plans")
def create_plan(
    payload: PlanCreate,
    db: Session = Depends(get_db),
    principal: AuthContext = Depends(require_platform_role(PlatformRoleTypeEnum.SUPER_ADMIN)),
):
    plan = TenantControlService(db).create_plan(payload, principal.user_id)
    return generic_json_body(True, PlanOut.model_validate(plan).model_dump(), 201, "Subscription plan created")


@router.get("/tenants")
def list_tenants(
    db: Session = Depends(get_db),
    _: AuthContext = Depends(require_platform_role(PlatformRoleTypeEnum.SUPER_ADMIN, PlatformRoleTypeEnum.PLATFORM_SUPPORT)),
):
    tenants = [TenantOut.model_validate(t).model_dump() for t in TenantControlService(db).list_tenants()]
    return generic_json_body(True, tenants, 200, "Tenants fetched")


@router.post("/tenants")
def create_tenant(
    payload: TenantCreate,
    db: Session = Depends(get_db),
    principal: AuthContext = Depends(require_platform_role(PlatformRoleTypeEnum.SUPER_ADMIN)),
):
    tenant = TenantControlService(db).create_tenant(payload, principal.user_id)
    return generic_json_body(True, TenantOut.model_validate(tenant).model_dump(), 201, "Tenant created")


@router.patch("/tenants/{tenant_id}")
def update_tenant(
    tenant_id: UUID,
    payload: TenantUpdate,
    db: Session = Depends(get_db),
    principal: AuthContext = Depends(require_platform_role(PlatformRoleTypeEnum.SUPER_ADMIN)),
):
    tenant = TenantControlService(db).update_tenant(tenant_id, payload, principal.user_id)
    return generic_json_body(True, TenantOut.model_validate(tenant).model_dump(), 200, "Tenant updated")


@router.post("/tenants/{tenant_id}/subscription")
def assign_subscription(
    tenant_id: UUID,
    payload: SubscriptionAssign,
    db: Session = Depends(get_db),
    principal: AuthContext = Depends(require_platform_role(PlatformRoleTypeEnum.SUPER_ADMIN)),
):
    sub = TenantControlService(db).assign_subscription(tenant_id, payload, principal.user_id)
    return generic_json_body(True, SubscriptionOut.model_validate(sub).model_dump(), 200, "Subscription updated")


@router.get("/audit-logs")
def list_audit_logs(
    tenant_id: Optional[UUID] = None,
    db: Session = Depends(get_db),
    _: AuthContext = Depends(require_platform_role(PlatformRoleTypeEnum.SUPER_ADMIN, PlatformRoleTypeEnum.PLATFORM_SUPPORT)),
):
    logs = [PlatformAuditLogOut.model_validate(l).model_dump() for l in TenantControlService(db).list_audit_logs(tenant_id)]
    return generic_json_body(True, logs, 200, "Platform audit logs fetched")


@router.get("/entitlements/me")
def my_entitlements(
    db: Session = Depends(get_db),
    principal: AuthContext = Depends(get_current_tenant_principal),
):
    tenant, plan = EntitlementService(db).ensure_tenant_operational(principal.tenant_id)
    return generic_json_body(
        True,
        {
            "tenant": TenantOut.model_validate(tenant).model_dump(),
            "plan": PlanOut.model_validate(plan).model_dump() if plan else None,
        },
        200,
        "Tenant entitlements fetched",
    )
