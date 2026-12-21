from sqlalchemy.orm import Session
from sqlalchemy import func
from modules.auth.models import Employee
from modules.onboarding.models import Candidate
from modules.auth.schemas import EmployeeCreate, ResetPasswordPayload
from fastapi.security import OAuth2PasswordRequestForm
from core.security import get_password_hash, verify_password, create_access_token
from datetime import datetime, timezone, timedelta
from jose import jwt, JWTError
from fastapi import HTTPException, BackgroundTasks
from core.config import settings

from modules.auth.models import Department as DBDepartment, Role, Programme, Project
from shared.enums import Department as DepartmentEnum, RoleEnum

async def check_permissions(current_admin: dict, payload: EmployeeCreate, db: Session):
    current_emp = db.query(Employee).filter(Employee.id == current_admin.get("id")).first()
    if not current_emp or not current_emp.department:
        return {"success": False, "message": "Admin user not found"}
        
    dept_obj = db.query(DBDepartment).filter(DBDepartment.id == payload.department_id).first()
    role_obj = db.query(Role).filter(Role.id == payload.role_id).first()
    
    if not dept_obj or not role_obj:
        return {"success": False, "message": "Invalid department or role"}

    if dept_obj.id != current_emp.department_id:
        return {"success": False, "message": f"Cannot create employee in a different department"}

    current_role = current_emp.role.name if current_emp.role else ""
    requested_role = role_obj.name

    if current_role == RoleEnum.ADMIN:
        allowed_roles = [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.LEAD, RoleEnum.TA]
    elif current_role == RoleEnum.MANAGER:
        allowed_roles = [RoleEnum.MANAGER, RoleEnum.LEAD, RoleEnum.TA]
    elif current_role == RoleEnum.LEAD:
        allowed_roles = [RoleEnum.LEAD, RoleEnum.TA]
    else:
        allowed_roles = []

    if requested_role not in allowed_roles:
        return {"success": False, "message": f"Role '{requested_role}' is not allowed for your scope"}

    if dept_obj.name == DepartmentEnum.TA:
        payload.programme_id = None
        payload.project_id = None
        
        if requested_role not in [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.TA]:
            return {"success": False, "message": "Only Admin, Manager, and TA roles are allowed in the TA department"}
            
        if requested_role == RoleEnum.MANAGER:
            if not payload.parent_id:
                if current_role == RoleEnum.ADMIN:
                    payload.parent_id = current_emp.id
                else:
                    return {"success": False, "message": "A manager in the TA department must have an Admin parent"}
            else:
                parent_emp = db.query(Employee).filter(Employee.id == payload.parent_id).first()
                if not parent_emp or parent_emp.department_id != dept_obj.id or (parent_emp.role.name if parent_emp.role else "") != RoleEnum.ADMIN:
                    return {"success": False, "message": "Parent must be an Admin in the TA department"}
                    
        elif requested_role == RoleEnum.TA:
            if not payload.parent_id:
                if current_role == RoleEnum.MANAGER:
                    payload.parent_id = current_emp.id
                else:
                    return {"success": False, "message": "A TA must have a Manager parent"}
            else:
                parent_emp = db.query(Employee).filter(Employee.id == payload.parent_id).first()
                if not parent_emp or parent_emp.department_id != dept_obj.id or (parent_emp.role.name if parent_emp.role else "") != RoleEnum.MANAGER:
                    return {"success": False, "message": "Parent must be a Manager in the TA department"}
    else:
        if current_role in [RoleEnum.MANAGER, RoleEnum.LEAD]:
            if payload.programme_id != current_emp.programme_id:
                return {"success": False, "message": "Managers/Leads can only add employees to their own programme"}

        if current_role == RoleEnum.LEAD:
            if payload.project_id != current_emp.project_id:
                return {"success": False, "message": "Leads can only add employees to their own project"}

    return {"success": True, "message": "Permissions checked successfully"}


async def create_employee(db: Session, payload: EmployeeCreate, current_admin: dict, background_tasks: BackgroundTasks = None)->dict:
    normalized_email = payload.email.strip().lower()
    normalized_username = (payload.username or normalized_email).strip().lower()

    # Check if employee already exists by email or username
    existing_email = db.query(Employee).filter(
        func.lower(Employee.email) == normalized_email
    ).first()
    if existing_email:
        return {
            "success": False,
            "message": "An employee with this email already exists"
        }

    existing_username = db.query(Employee).filter(
        func.lower(Employee.username) == normalized_username
    ).first()
    if existing_username:
        return {
            "success": False,
            "message": "An employee with this username already exists"
        }

    permissions = await check_permissions(current_admin, payload, db)
    if not permissions["success"]:
        return permissions

    hashed_password = get_password_hash(payload.password)
    employee = Employee(
        first_name=payload.first_name,
        last_name=payload.last_name,
        email=normalized_email,
        username=normalized_username,
        password=hashed_password,
        department_id=payload.department_id,
        role_id=payload.role_id,
        programme_id=payload.programme_id,
        project_id=payload.project_id,
        parent_id=payload.parent_id,
    )

    db.add(employee)
    db.commit()
    db.refresh(employee)

    # Generate password reset/activation token
    token = generate_employee_reset_token(employee.id)
    if background_tasks:
        background_tasks.add_task(
            send_employee_registration_email_background,
            employee.id,
            token
        )
    else:
        try:
            from shared.utils import email_service
            email_service.send_employee_registration_email(employee, token)
        except Exception as e:
            print(f"Error sending email synchronously: {e}")

    return {
        "success": True,
        "message": "Employee created successfully"
    }


def generate_employee_reset_token(emp_id: int) -> str:
    """Generate JWT token for employee password reset (24-hour expiry)."""
    to_encode = {
        "emp_id": emp_id,
        "type": "employee_reset_password",
        "exp": datetime.now(timezone.utc) + timedelta(hours=24)
    }
    encoded_jwt = jwt.encode(
        to_encode,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )
    return str(encoded_jwt)


def verify_employee_reset_token(token: str) -> dict:
    """Verify employee password reset token and return payload."""
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
        emp_id = payload.get("emp_id")
        token_type = payload.get("type")

        if emp_id is None or token_type != "employee_reset_password":
            raise HTTPException(status_code=400, detail="Invalid token")

        return payload
    except JWTError:
        raise HTTPException(status_code=400, detail="Invalid or expired token")


def send_employee_registration_email_background(
    employee_id: int,
    token: str,
):
    """Send employee registration email in background."""
    from core.database import SessionLocal
    from modules.auth.models import Employee
    from shared.utils import email_service

    db = SessionLocal()
    try:
        employee = db.query(Employee).filter(Employee.id == employee_id).first()
        if not employee:
            print(f"Employee {employee_id} not found")
            return

        email_service.send_employee_registration_email(
            employee,
            token,
        )
    except Exception as e:
        print(f"Error sending employee registration link: {str(e)}")
    finally:
        db.close()


async def reset_employee_password(db: Session, payload: ResetPasswordPayload) -> dict:
    """Reset/update the employee's password in the database after token verification."""
    # Verify token
    token_data = verify_employee_reset_token(payload.token)

    if token_data.get("emp_id") != payload.emp_id:
        raise HTTPException(status_code=400, detail="Token mismatch")

    employee = db.query(Employee).filter(Employee.id == payload.emp_id).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")

    # Update password in DB
    hashed_password = get_password_hash(payload.password)
    employee.password = hashed_password
    db.commit()
    db.refresh(employee)

    return {"success": True, "message": "Password updated successfully"}

def send_employee_forgot_password_email_background(
    employee_id: int,
    token: str,
):
    """Send employee forgot password email in background."""
    from core.database import SessionLocal
    from modules.auth.models import Employee
    from shared.utils import email_service

    db = SessionLocal()
    try:
        employee = db.query(Employee).filter(Employee.id == employee_id).first()
        if not employee:
            print(f"Employee {employee_id} not found")
            return

        email_service.send_employee_forgot_password_email(
            employee,
            token,
        )
    except Exception as e:
        print(f"Error sending employee forgot password link: {str(e)}")
    finally:
        db.close()

async def forgot_employee_password(db: Session, email: str, background_tasks: BackgroundTasks) -> dict:
    """Handle forgot password request"""
    employee = db.query(Employee).filter(Employee.email == email).first()
    if not employee:
        # Return success even if employee not found for security reasons
        return {"success": True, "message": "If the email is registered, a password reset link will be sent."}
    
    # Generate token
    token = generate_employee_reset_token(employee.id)
    
    if background_tasks:
        background_tasks.add_task(
            send_employee_forgot_password_email_background,
            employee.id,
            token
        )
    else:
        try:
            from shared.utils import email_service
            email_service.send_employee_forgot_password_email(employee, token)
        except Exception as e:
            print(f"Error sending email synchronously: {e}")
            
    return {"success": True, "message": "If the email is registered, a password reset link will be sent."}


def build_employee_jwt_payload(employee: Employee) -> dict:
    """Build standard HAT JWT claims from an Employee record."""
    return {
        "username": employee.username,
        "id": employee.id,
        "role": employee.role.name if employee.role else None,
        "department": employee.department.name if employee.department else None,
        "email": employee.email,
    }


async def login_employee(db: Session, payload: OAuth2PasswordRequestForm):
    '''Function to log in an employee'''
    login_identifier = payload.username.strip().lower()
    employee = db.query(Employee).filter(
        (func.lower(Employee.username) == login_identifier)
        | (func.lower(Employee.email) == login_identifier)
    ).first()
    if not employee:
        return {"error": "employee_not_found"}
    if not verify_password(payload.password, employee.password):
        return {"error": "wrong_password"}

    access_token = await create_access_token(data=build_employee_jwt_payload(employee))
    return {
        "access_token": access_token,
        "token_type": "bearer",
    }


def verify_house_engine_token(token: str) -> dict:
    """Decode and validate a House Engine Universal Token."""
    if not settings.HOUSE_ENGINE_SECRET_KEY:
        raise HTTPException(status_code=500, detail="House Engine SSO is not configured")

    try:
        payload = jwt.decode(
            token,
            settings.HOUSE_ENGINE_SECRET_KEY,
            algorithms=[settings.HOUSE_ENGINE_ALGORITHM],
        )
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired SSO token")

    email = payload.get("highspring_email_id") or payload.get("email")
    if not email or not isinstance(email, str) or not email.strip():
        raise HTTPException(status_code=401, detail="Missing email claim in SSO token")

    return payload


def get_employee_by_email(db: Session, email: str) -> Employee | None:
    """Look up an employee by email (case-insensitive)."""
    normalized_email = email.strip().lower()
    return db.query(Employee).filter(func.lower(Employee.email) == normalized_email).first()


def verify_sso_employee(db: Session, highspring_email_id: str) -> dict:
    """Verify employee existence in HAT DB and return the SSO callback redirect URL."""
    employee = get_employee_by_email(db, highspring_email_id)
    if not employee:
        return {"error": "employee_not_found"}

    redirect_url = f"{settings.get_base_url()}sso-callback"
    return {
        "data": {
            "redirect_url": redirect_url,
        }
    }


async def exchange_sso_token(db: Session, house_engine_token: str) -> dict:
    """Decode House Engine token, verify employee in HAT DB, and issue a standard HAT JWT."""
    claims = verify_house_engine_token(house_engine_token)
    email = claims.get("highspring_email_id") or claims.get("email")
    employee = get_employee_by_email(db, email)

    if not employee:
        raise HTTPException(status_code=404, detail="Employee does not exist")

    access_token = await create_access_token(data=build_employee_jwt_payload(employee))
    return {
        "access_token": access_token,
        "token_type": "bearer",
    }


async def login_candidate(db: Session, payload: OAuth2PasswordRequestForm):
    '''Function to log in a candidate - now uses email-based access'''
    candidate = db.query(Candidate).filter(Candidate.candidate_email == payload.username).first()
    if not candidate:
        return None

    access_token = await create_access_token(data={
        "email": candidate.candidate_email,
        "id": candidate.cid,
        "cid": candidate.cid
    })
    return {
        "access_token": access_token,
        "token_type": "bearer",
    }

from sqlalchemy import or_

async def get_employees(db: Session, current_user: dict, skip: int = 0, limit: int = 10, search: str = None, role_id: int = None, programme_id: int = None, project_id: int = None):
    '''Function to get employees with permission-based filtering and pagination'''
    empty_response = {
        "items": [],
        "total": 0,
        "skip": skip,
        "limit": limit,
        "total_pages": 1,
    }
    current_user_id = current_user.get("id")
    user = db.query(Employee).filter(Employee.id == current_user_id).first()
    if not user:
        return empty_response

    dept_name = user.department.name if user.department else ""
    role_name = user.role.name if user.role else ""

    query = db.query(Employee)

    if dept_name == DepartmentEnum.TA:
        if role_name == RoleEnum.ADMIN:
            query = query.filter(Employee.department_id == user.department_id)
        elif role_name == RoleEnum.MANAGER:
            query = query.filter(Employee.parent_id == user.id)
        else:
            return empty_response
    else:
        # Admins see employees in their department
        if role_name == RoleEnum.ADMIN:
            query = query.filter(Employee.department_id == user.department_id)
        # Managers see employees in their programme; Leads see employees in their project
        elif role_name == RoleEnum.MANAGER:
            if not user.programme_id:
                return empty_response
            query = query.filter(Employee.programme_id == user.programme_id)
        elif role_name == RoleEnum.LEAD:
            if not user.project_id:
                return empty_response
            query = query.filter(Employee.project_id == user.project_id)
        else:
            return empty_response

    if search:
        search_term = f"%{search}%"
        query = query.filter(
            or_(
                Employee.first_name.ilike(search_term),
                Employee.last_name.ilike(search_term),
                Employee.email.ilike(search_term)
            )
        )
    
    if role_id:
        query = query.filter(Employee.role_id == role_id)
    if programme_id:
        query = query.filter(Employee.programme_id == programme_id)
    if project_id:
        query = query.filter(Employee.project_id == project_id)

    total = query.count()
    employees = query.order_by(Employee.created_at.desc()).offset(skip).limit(limit).all()

    # Convert to serializable dicts
    result = []
    for e in employees:
        result.append({
            "id": e.id,
            "first_name": e.first_name,
            "last_name": e.last_name,
            "email": e.email,
            "username": e.username,
            "department_id": e.department_id,
            "department_name": e.department.name if e.department else None,
            "programme_id": e.programme_id,
            "programme_name": e.programme.name if e.programme else None,
            "project_id": e.project_id,
            "project_name": e.project.name if e.project else None,
            "role_id": e.role_id,
            "role_name": e.role.name if e.role else None,
            "is_active": e.is_active,
            "created_at": str(e.created_at) if e.created_at else None,
            "parent_id": e.parent_id,
            "parent_name": f"{e.parent.first_name} {e.parent.last_name or ''}".strip() if e.parent else None,
        })

    total_pages = max(1, (total + limit - 1) // limit) if limit > 0 else 1
    return {
        "items": result,
        "total": total,
        "skip": skip,
        "limit": limit,
        "total_pages": total_pages,
    }


