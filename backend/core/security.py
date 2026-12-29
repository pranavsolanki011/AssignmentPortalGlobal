from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional
from uuid import UUID

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from fastapi.security.utils import get_authorization_scheme_param
from jose import JWTError, jwt
from passlib.context import CryptContext

from core.config import settings
from core.enums import PlatformRoleTypeEnum, RoleCodeEnum


class CustomOAuth2PasswordBearer(OAuth2PasswordBearer):
    async def __call__(self, request: Request) -> str | None:
        authorization = request.headers.get("x-app-authorization") or request.headers.get("Authorization")
        scheme, param = get_authorization_scheme_param(authorization)
        if not authorization or scheme.lower() != "bearer":
            if self.auto_error:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Not authenticated",
                    headers={"WWW-Authenticate": "Bearer"},
                )
            return None
        return param


oauth2_scheme = CustomOAuth2PasswordBearer(tokenUrl="/auth/login")
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


@dataclass(frozen=True)
class RoleScopeClaim:
    role_code: str
    scope_type: str
    department_id: UUID | None = None
    programme_id: UUID | None = None
    project_id: UUID | None = None


@dataclass(frozen=True)
class AuthContext:
    """Server-derived identity, tenant, and RBAC context for an authenticated staff/platform user."""

    user_id: UUID
    email: str
    full_name: str
    platform_role: PlatformRoleTypeEnum = PlatformRoleTypeEnum.NONE
    tenant_id: UUID | None = None
    membership_id: UUID | None = None
    employee_id: UUID | None = None
    is_org_admin: bool = False
    roles: list[str] = field(default_factory=list)
    permissions: set[str] = field(default_factory=set)
    role_scopes: list[RoleScopeClaim] = field(default_factory=list)

    @property
    def is_platform_admin(self) -> bool:
        return self.platform_role in (
            PlatformRoleTypeEnum.SUPER_ADMIN,
            PlatformRoleTypeEnum.PLATFORM_SUPPORT,
        )

    def has_permission(self, permission_code: str) -> bool:
        if self.is_platform_admin or self.is_org_admin or RoleCodeEnum.ORG_ADMIN.value in self.roles:
            return True
        return permission_code in self.permissions


@dataclass(frozen=True)
class CandidateAuthContext:
    """Server-derived context for a candidate authenticated via invite token or candidate JWT."""

    candidate_id: UUID
    tenant_id: UUID
    email: str
    assignment_id: UUID | None = None


async def create_access_token(
    data: dict,
    expires_delta: Optional[timedelta] = None,
) -> str:
    to_encode = data.copy()
    expire = (
        datetime.now(timezone.utc) + expires_delta
        if expires_delta
        else datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode["exp"] = expire
    return str(jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM))


def decode_access_token(token: str) -> dict:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        if not payload.get("sub") and not payload.get("user_id") and not payload.get("candidate_id"):
            raise credentials_exception
        return payload
    except JWTError:
        raise credentials_exception


def _parse_uuid(value: str | UUID | None) -> UUID | None:
    if value is None:
        return None
    if isinstance(value, UUID):
        return value
    try:
        return UUID(str(value))
    except ValueError:
        return None


async def verify_token(token: str = Depends(oauth2_scheme)) -> dict:
    """Decode and validate bearer JWT payload."""
    return decode_access_token(token)


async def get_current_principal(payload: dict = Depends(verify_token)) -> AuthContext:
    """Build AuthContext from validated JWT claims (rejects candidate-only tokens)."""
    if payload.get("token_type") == "candidate":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff or platform authentication required",
        )
    user_id = _parse_uuid(payload.get("user_id") or payload.get("sub"))
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user identity in token",
        )

    raw_scopes = payload.get("role_scopes") or []
    role_scopes = [
        RoleScopeClaim(
            role_code=item["role_code"],
            scope_type=item["scope_type"],
            department_id=_parse_uuid(item.get("department_id")),
            programme_id=_parse_uuid(item.get("programme_id")),
            project_id=_parse_uuid(item.get("project_id")),
        )
        for item in raw_scopes
        if isinstance(item, dict) and "role_code" in item and "scope_type" in item
    ]

    platform_role_raw = payload.get("platform_role") or PlatformRoleTypeEnum.NONE.value
    try:
        platform_role = PlatformRoleTypeEnum(platform_role_raw)
    except ValueError:
        platform_role = PlatformRoleTypeEnum.NONE

    return AuthContext(
        user_id=user_id,
        email=payload.get("email", ""),
        full_name=payload.get("full_name", ""),
        platform_role=platform_role,
        tenant_id=_parse_uuid(payload.get("tenant_id")),
        membership_id=_parse_uuid(payload.get("membership_id")),
        employee_id=_parse_uuid(payload.get("employee_id")),
        is_org_admin=bool(payload.get("is_org_admin", False)),
        roles=list(payload.get("roles") or []),
        permissions=set(payload.get("permissions") or []),
        role_scopes=role_scopes,
    )


async def get_current_tenant_principal(
    principal: AuthContext = Depends(get_current_principal),
) -> AuthContext:
    """Require an active tenant context on the authenticated principal."""
    if principal.tenant_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tenant membership is required for this resource",
        )
    return principal


def require_platform_role(*allowed_roles: PlatformRoleTypeEnum) -> Callable:
    async def _dependency(principal: AuthContext = Depends(get_current_principal)) -> AuthContext:
        if principal.platform_role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Platform administrator privileges required",
            )
        return principal

    return _dependency


def require_permission(permission_code: str) -> Callable:
    async def _dependency(principal: AuthContext = Depends(get_current_tenant_principal)) -> AuthContext:
        if not principal.has_permission(permission_code):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required permission: {permission_code}",
            )
        return principal

    return _dependency


async def get_candidate_principal(payload: dict = Depends(verify_token)) -> CandidateAuthContext:
    """Build CandidateAuthContext from candidate JWT."""
    if payload.get("token_type") != "candidate":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Candidate authentication required",
        )
    candidate_id = _parse_uuid(payload.get("candidate_id") or payload.get("sub"))
    tenant_id = _parse_uuid(payload.get("tenant_id"))
    if candidate_id is None or tenant_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid candidate token claims",
        )
    return CandidateAuthContext(
        candidate_id=candidate_id,
        tenant_id=tenant_id,
        email=payload.get("email", ""),
        assignment_id=_parse_uuid(payload.get("assignment_id")),
    )


async def is_admin(principal: AuthContext = Depends(get_current_tenant_principal)) -> AuthContext:
    """Require ORG_ADMIN or platform admin privileges."""
    if not (principal.is_org_admin or principal.is_platform_admin or RoleCodeEnum.ORG_ADMIN.value in principal.roles):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The user doesn't have enough privileges",
        )
    return principal
