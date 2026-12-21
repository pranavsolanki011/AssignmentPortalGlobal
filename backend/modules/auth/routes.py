from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks, Request
from typing import Optional
from sqlalchemy.orm import Session
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.security.utils import get_authorization_scheme_param
import csv
from io import StringIO

from core.database import get_db
from jose import jwt
from fastapi.security import OAuth2PasswordRequestForm
from jose import JWTError
from modules.auth.schemas import EmployeeCreate, ResetPasswordPayload, ForgotPasswordPayload, SSOExchangePayload
from modules.auth.services import create_employee, login_employee as login_employee_service, login_candidate as login_candidate_service, get_employees as get_employees_service, reset_employee_password, forgot_employee_password, verify_house_engine_token, verify_sso_employee, exchange_sso_token

from shared.global_variables import generic_json_body
from shared.constants import ApiResponseConstants
from core.security import oauth2_scheme, is_admin, verify_token
from shared.enums import Department as DepartmentEnum, RoleEnum

router = APIRouter(
    prefix="/auth",
    tags=["Auth"]
)


@router.post("/login")
async def login_employee(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    try:
        if not form_data:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)
        result = await login_employee_service(db, form_data)
        if isinstance(result, dict) and result.get("error"):
            if result["error"] == "wrong_password":
                return generic_json_body(False, None, 401, ApiResponseConstants.PASSWORD_INCORRECT, ApiResponseConstants.PASSWORD_INCORRECT)
            return generic_json_body(False, None, 404, ApiResponseConstants.EMPLOYEE_DOES_NOT_EXIST, ApiResponseConstants.EMPLOYEE_DOES_NOT_EXIST)
        if not result:
            return generic_json_body(False, None, 404, ApiResponseConstants.EMPLOYEE_DOES_NOT_EXIST, ApiResponseConstants.EMPLOYEE_DOES_NOT_EXIST)

        return result

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


def _sso_response(status: str, code: int, message: str, data: Optional[dict] = None) -> JSONResponse:
    return JSONResponse(
        content={
            "status": status,
            "code": code,
            "message": message,
            "data": data,
        },
        status_code=code,
    )


def _handle_sso_verify_token(token: str, db: Session) -> JSONResponse:
    """Shared handler to validate House Engine token and return SSO verify response."""
    try:
        claims = verify_house_engine_token(token)
        email = claims.get("highspring_email_id") or claims.get("email")
        result = verify_sso_employee(db, email)

        if result.get("error") == "employee_not_found":
            return _sso_response("error", 404, "Employee does not exist we have checked the db")

        return _sso_response(
            "success",
            200,
            "Authentication successful",
            data=result["data"],
        )
    except HTTPException as exc:
        return _sso_response("error", exc.status_code, str(exc.detail))
    except Exception as error:
        return _sso_response("error", 500, f"{ApiResponseConstants.INTERNAL_SERVER_ERROR}: {str(error)}")


@router.post("/sso/verify/{token}")
@router.post("/sso/authenticate/{token}")
async def sso_verify_with_path_token(token: str, db: Session = Depends(get_db)):
    """Verify House Engine Universal Token passed in URL path and return redirect_url."""
    return _handle_sso_verify_token(token, db)


@router.post("/sso/verify")
@router.post("/sso/authenticate")
async def sso_verify(request: Request, db: Session = Depends(get_db)):
    """Verify House Engine Universal Token passed in Authorization header."""
    authorization = request.headers.get("Authorization")
    scheme, token = get_authorization_scheme_param(authorization)
    if not authorization or scheme.lower() != "bearer" or not token:
        return _sso_response("error", 401, "Missing or invalid Authorization header")
    return _handle_sso_verify_token(token, db)


@router.post("/sso/exchange")
async def sso_exchange(payload: SSOExchangePayload, db: Session = Depends(get_db)):
    """Decode House Engine token from redirect URL and issue a standard HAT JWT."""
    try:
        if not payload.token or not payload.token.strip():
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, None)
        return await exchange_sso_token(db, payload.token.strip())
    except HTTPException as exc:
        return generic_json_body(False, None, exc.status_code, str(exc.detail), None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/employees")
async def get_employees(skip: int = 0, limit: int = 10, search: Optional[str] = None, role_id: Optional[int] = None, programme_id: Optional[int] = None, project_id: Optional[int] = None, db: Session = Depends(get_db), current_user: dict = Depends(verify_token)):
    """Api to get employees visible to the current user based on role and department/project"""
    try:
        data = await get_employees_service(db, current_user, skip=skip, limit=limit, search=search, role_id=role_id, programme_id=programme_id, project_id=project_id)
        return generic_json_body(
            True,
            {
                "employees": data["items"],
                "items": data["items"],
                "total": data["total"],
                "skip": data["skip"],
                "limit": data["limit"],
                "total_pages": data["total_pages"],
            },
            200,
            "Employees fetched successfully",
            None,
        )
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/employees/export-csv")
async def export_employees_csv(search: Optional[str] = None, role_id: Optional[int] = None, programme_id: Optional[int] = None, project_id: Optional[int] = None, db: Session = Depends(get_db), current_user: dict = Depends(verify_token)):
    """Export visible employees as CSV according to user permissions"""
    try:
        employees_data = await get_employees_service(db, current_user, skip=0, limit=10000, search=search, role_id=role_id, programme_id=programme_id, project_id=project_id)
        employees = employees_data["items"]

        user_department = (current_user.get("department") or "").lower()
        is_qa = user_department == "qa"
        is_ta = user_department == "ta"

        # Build header and field list based on department
        headers = ["id", "first_name", "last_name", "email", "username", "department_name", "role_name"]
        fields = ["id", "first_name", "last_name", "email", "username", "department_name", "role_name"]

        if not is_ta:
            headers += ["programme_name", "project_name"]
            fields += ["programme_name", "project_name"]

        if not is_qa:
            headers.append("parent_name")
            fields.append("parent_name")

        headers.append("created_at")
        fields.append("created_at")

        si = StringIO()
        writer = csv.writer(si)
        writer.writerow(headers)

        for e in employees:
            writer.writerow([e.get(f) for f in fields])

        si.seek(0)
        return StreamingResponse(si, media_type="text/csv", headers={"Content-Disposition": "attachment; filename=employees_export.csv"})
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/candidate/login")
async def login_candidate(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    try:
        if not form_data:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)
        
        result = await login_candidate_service(db, form_data)

        if not result:
            return generic_json_body(False, None, 404, ApiResponseConstants.CANDIDATE_NOT_FOUND, ApiResponseConstants.CANDIDATE_NOT_FOUND)

        return result

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/register")
async def register_employee(payload: EmployeeCreate, background_tasks: BackgroundTasks, db: Session = Depends(get_db), current_user: dict = Depends(verify_token)):
    try:
        if not payload:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)
        
        result = await create_employee(db, payload, current_user, background_tasks)
        if not result["success"]:
            return generic_json_body(False, None, 400, result["message"], None)
            
        return generic_json_body(True, None, 200, ApiResponseConstants.EMPLOYEE_REGISTERED_SUCCESSFULLY, None)
        
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/reset-password")
async def reset_password(payload: ResetPasswordPayload, db: Session = Depends(get_db)):
    try:
        if not payload:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)

        result = await reset_employee_password(db, payload)
        if not result["success"]:
            return generic_json_body(False, None, 400, result["message"], None)

        return generic_json_body(True, None, 200, "Password updated successfully", None)

    except Exception as error:
        if hasattr(error, 'status_code'):
            return generic_json_body(False, None, error.status_code, str(error.detail), None)
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/forgot-password")
async def forgot_password(payload: ForgotPasswordPayload, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    try:
        if not payload:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)

        result = await forgot_employee_password(db, payload.email, background_tasks)
        if not result["success"]:
            return generic_json_body(False, None, 400, result["message"], None)

        return generic_json_body(True, None, 200, result["message"], None)

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/department-details")
async def get_department_details(current_user: dict = Depends(verify_token), db: Session = Depends(get_db)):
    '''Api to get department specific dropdown options for admin and ta'''
    try:
        from modules.auth.models import Department as DBDepartment, Role, Programme, Project, Employee
        from shared.enums import Department as DepartmentEnum, RoleEnum
        department_details_data = {}
        
        emp = db.query(Employee).filter(Employee.id == current_user.get("id")).first()
        if not emp or not emp.department:
            return generic_json_body(False, None, 404, "Department not found", None)
            
        dept = emp.department
        department_details_data["departments"] = [{"id": dept.id, "name": dept.name}]
        
        roles = db.query(Role).all()
        current_role_name = emp.role.name if emp.role else ""
        
        allowed_roles = []
        
        if dept.name == DepartmentEnum.QA:
            if current_role_name == RoleEnum.ADMIN:
                allowed_roles = [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.LEAD]
            elif current_role_name == RoleEnum.MANAGER:
                allowed_roles = [RoleEnum.MANAGER, RoleEnum.LEAD]
            elif current_role_name == RoleEnum.LEAD:
                allowed_roles = [RoleEnum.LEAD]

        elif dept.name == DepartmentEnum.TA:
            if current_role_name == RoleEnum.ADMIN:
                allowed_roles = [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.TA]
            elif current_role_name == RoleEnum.MANAGER:
                allowed_roles = [RoleEnum.MANAGER, RoleEnum.TA]
            elif current_role_name == RoleEnum.TA:
                allowed_roles = [RoleEnum.TA]

        department_details_data["roles"] = [{"id": r.id, "name": r.name} for r in roles if r.name in allowed_roles]
        
        if dept.name == DepartmentEnum.QA:
            prog_query = db.query(Programme).filter(Programme.department_id == dept.id)
            if current_role_name in [RoleEnum.MANAGER, RoleEnum.LEAD] and emp.programme_id:
                prog_query = prog_query.filter(Programme.id == emp.programme_id)
            programmes = prog_query.all()
            
            programmes_list = []
            for p in programmes:
                proj_query = db.query(Project).filter(Project.programme_id == p.id)
                if current_role_name == "lead" and emp.project_id:
                    proj_query = proj_query.filter(Project.id == emp.project_id)
                projects = [{"id": proj.id, "name": proj.name} for proj in proj_query.all()]
                programmes_list.append({
                    "id": p.id,
                    "name": p.name,
                    "projects": projects
                })
            
            department_details_data["programmes"] = programmes_list
        else:
            department_details_data["programmes"] = []
            if dept.name == DepartmentEnum.TA:
                manager_role = db.query(Role).filter(Role.name == RoleEnum.MANAGER).first()
                if manager_role:
                    managers = db.query(Employee).filter(
                        Employee.department_id == dept.id,
                        Employee.role_id == manager_role.id
                    ).all()
                    department_details_data["managers"] = [
                        {"id": m.id, "name": f"{m.first_name} {m.last_name or ''}".strip()}
                        for m in managers
                    ]
                else:
                    department_details_data["managers"] = []

        return generic_json_body(True, department_details_data, 200, ApiResponseConstants.DEPARTMENT_DETAILS_FETCHED_SUCCESSFULLY, None)
    
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))



# will delete this api later
@router.post("/register-initial-admin")
async def register_initial_admin(
    db: Session = Depends(get_db)
):
    """
    Public API to auto-seed one admin per department (qa, ta).
    No authentication or request body required.
    """
    from modules.auth.models import Employee, Department as DBDepartment, Role
    from core.security import get_password_hash

    try:
        departments = db.query(DBDepartment).all()
        if not departments:
            return generic_json_body(
                False, None, 400,
                "No departments found. Please start the server first to seed departments.",
                None
            )

        created = []
        skipped = []

        for dept in departments:
            admin_username = f"{dept.name}_admin"
            admin_email = f"{dept.name}_admin@highspring.com"

            existing = db.query(Employee).filter(
                (Employee.username == admin_username) | (Employee.email == admin_email)
            ).first()

            if existing:
                skipped.append(dept.name)
                continue

            admin_role = db.query(Role).filter(Role.name == RoleEnum.ADMIN).first()
            if not admin_role:
                return generic_json_body(False, None, 500, "Admin role not found", None)

            hashed_password = get_password_hash("Admin@123")
            employee = Employee(
                first_name=dept.name.upper(),
                last_name="Admin",
                email=admin_email,
                username=admin_username,
                password=hashed_password,
                role_id=admin_role.id,
                department_id=dept.id,
            )
            db.add(employee)
            created.append(dept.name)

        db.commit()

        return generic_json_body(
            True,
            {"created": created, "skipped_existing": skipped},
            200,
            f"Initial admins processed. Created: {created}, Already existed: {skipped}",
            None
        )

    except Exception as error:
        return generic_json_body(
            False, None, 500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error)
        )