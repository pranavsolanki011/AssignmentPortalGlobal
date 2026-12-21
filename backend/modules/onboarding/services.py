from datetime import datetime, timedelta, timezone
import os
import uuid
import base64
import secrets

from fastapi import BackgroundTasks, HTTPException
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_, and_, case, func
from sqlalchemy.exc import IntegrityError

from core.database import SessionLocal
from core.config import settings
import core.gcs as gcs
from modules.auth.models import Employee, Programme, Project, Department
from modules.onboarding.models import Candidate, CandidateTestAssignment, InvitationAuditLog
from modules.hat.models import (
    QuestionAssignedToCandidate,
    TestAssignedToCandidate,
    TestViolation,
)
from modules.onboarding.schemas import CandidateBulkCreate, CandidateCreate, CandidateSelfRegister, CandidateTaRegister
from shared.enums import RoleEnum, Department as DepartmentEnum
from shared.utils import email_service


def generate_candidate_token() -> str:
    """Generate secure unique token for candidate registration link."""
    return secrets.token_urlsafe(48)


def add_assignment_with_fresh_token(
    db: Session,
    assignment_kwargs: dict | None = None,
    **extra_kwargs,
) -> CandidateTestAssignment:
    """Insert a CandidateTestAssignment ensuring a globally unique test_token.

    Retries up to 3 times on token collisions using a SAVEPOINT (begin_nested)
    so failures do not roll back surrounding transactional work.
    """
    kwargs = dict(assignment_kwargs or {})
    kwargs.update(extra_kwargs)
    kwargs.pop("test_token", None)

    last_error = None
    for _ in range(3):
        assignment = CandidateTestAssignment(
            test_token=str(uuid.uuid4()),
            **kwargs,
        )
        try:
            with db.begin_nested():
                db.add(assignment)
                db.flush()
            return assignment
        except IntegrityError as exc:
            if assignment in db:
                db.expunge(assignment)
            last_error = exc
            orig_msg = str(getattr(exc, "orig", exc))
            # retry only for token collisions; re-raise other violations
            if "ix_candidate_test_assignment_test_token" not in orig_msg:
                raise
    if last_error:
        raise last_error
    raise RuntimeError("Failed to generate a unique test token after retries")


def send_candidate_registration_link_background(
    candidate_id: int,
    token: str,
):
    """Send candidate registration link via email in background."""
    db = SessionLocal()

    try:
        candidate = db.query(Candidate).filter(Candidate.cid == candidate_id).first()
        if not candidate:
            print(f"Candidate {candidate_id} not found")
            return

        sent = email_service.send_candidate_registration_link(
            candidate,
            token,
        )
        candidate.registration_mail_sent_status = sent
        
        # Update latest audit log
        audit_log = (
            db.query(InvitationAuditLog)
            .filter(
                InvitationAuditLog.candidate_id == candidate_id,
                InvitationAuditLog.invitation_type == "REGISTRATION_AND_TEST",
            )
            .order_by(InvitationAuditLog.id.desc())
            .first()
        )
        if audit_log:
            audit_log.status = "SENT" if sent else "FAILED"

        db.commit()
    except Exception as e:
        print(f"Error sending registration link: {str(e)}")
        candidate = db.query(Candidate).filter(Candidate.cid == candidate_id).first()
        if candidate:
            candidate.registration_mail_sent_status = False
            db.commit()
    finally:
        db.close()


def send_candidate_test_link_background(
    candidate_id: int,
    token: str,
    assignment_id: int | None = None,
):
    """Send candidate test link via email in background."""
    db = SessionLocal()

    try:
        candidate = db.query(Candidate).filter(Candidate.cid == candidate_id).first()
        if not candidate:
            print(f"Candidate {candidate_id} not found")
            return

        sent = email_service.send_candidate_test_link(
            candidate,
            token,
        )
        if assignment_id:
            assignment = db.query(CandidateTestAssignment).filter(CandidateTestAssignment.id == assignment_id).first()
            if assignment:
                assignment.test_mail_sent_status = sent
                if sent:
                    assignment.test_link_sent_at = datetime.now(timezone.utc)

        db.commit()
    except Exception as e:
        print(f"Error sending test link: {str(e)}")
        if assignment_id:
            assignment = db.query(CandidateTestAssignment).filter(CandidateTestAssignment.id == assignment_id).first()
            if assignment:
                assignment.test_mail_sent_status = False
                db.commit()
    finally:
        db.close()


def send_candidate_direct_test_link_background(
    candidate_id: int,
    assignment_id: int,
    token: str,
):
    """Send direct test link to already-registered candidate via email in background."""
    db = SessionLocal()

    try:
        candidate = db.query(Candidate).filter(Candidate.cid == candidate_id).first()
        assignment = db.query(CandidateTestAssignment).filter(CandidateTestAssignment.id == assignment_id).first()
        if not candidate or not assignment:
            print(f"Candidate {candidate_id} or assignment {assignment_id} not found")
            return

        project_name = assignment.project.name if assignment.project else None
        programme_name = assignment.programme.name if assignment.programme else None

        sent = email_service.send_candidate_direct_test_link(
            candidate,
            token,
            project_name=project_name,
            programme_name=programme_name,
        )
        assignment.test_mail_sent_status = sent
        if sent:
            assignment.test_link_sent_at = datetime.now(timezone.utc)

        # Update audit log
        audit_log = (
            db.query(InvitationAuditLog)
            .filter(
                InvitationAuditLog.assignment_id == assignment_id,
                InvitationAuditLog.invitation_type == "DIRECT_TEST_ACCESS",
            )
            .order_by(InvitationAuditLog.id.desc())
            .first()
        )
        if audit_log:
            audit_log.status = "SENT" if sent else "FAILED"

        db.commit()
    except Exception as e:
        print(f"Error sending direct test link: {str(e)}")
        assignment = db.query(CandidateTestAssignment).filter(CandidateTestAssignment.id == assignment_id).first()
        if assignment:
            assignment.test_mail_sent_status = False
            db.commit()
    finally:
        db.close()


def normalize_candidate_email(email: str) -> str:
    return email.strip().lower()


def create_candidate_record(
    db: Session,
    employee_id: int | None,
    candidate_email: str,
    programme_id: int | None,
    project_id: int,
) -> tuple[Candidate, CandidateTestAssignment]:
    if employee_id is None:
        raise ValueError("employee_id is required")
    if not project_id:
        raise ValueError("project_id is required")

    reg_token = generate_candidate_token()

    candidate = Candidate(
        employee_id=employee_id,
        candidate_email=candidate_email,
        first_name=None,
        last_name=None,
        contact_number=None,
        registration_token=reg_token,
        registration_token_expires_at=datetime.now(timezone.utc) + timedelta(days=7),
        registration_status="PENDING",
        registration_mail_sent_status=False,
    )

    db.add(candidate)
    db.flush()

    assignment = add_assignment_with_fresh_token(
        db,
        candidate_id=candidate.cid,
        project_id=project_id,
        employee_id=employee_id,
        invitation_type="REGISTRATION_AND_TEST",
        status="INVITED",
        test_mail_sent_status=False,
    )

    audit = InvitationAuditLog(
        candidate_id=candidate.cid,
        assignment_id=assignment.id,
        employee_id=employee_id,
        candidate_email=candidate_email,
        invitation_type="REGISTRATION_AND_TEST",
        status="QUEUED",
    )
    db.add(audit)

    db.commit()
    db.refresh(candidate)
    db.refresh(assignment)
    return candidate, assignment


def queue_candidate_registration_email(
    candidate: Candidate,
    background_tasks: BackgroundTasks,
) -> None:
    background_tasks.add_task(
        send_candidate_registration_link_background,
        candidate.cid,
        candidate.registration_token,
    )


def serialize_employee(employee: Employee) -> dict:
    return {
        "id": employee.id,
        "name": " ".join(part for part in [employee.first_name, employee.last_name] if part) or employee.username,
        "email": employee.email,
        "username": employee.username,
        "role": employee.role.name if employee.role else None,
    }


def get_candidate_log_scope(db: Session, employee_id: int) -> tuple[Employee | None, list[int], list[Employee]]:
    current_employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if not current_employee or not current_employee.role:
        return current_employee, [], []

    role_name = current_employee.role.name
    department_id = current_employee.department_id

    employee_query = db.query(Employee).filter(Employee.department_id == department_id)

    if role_name == RoleEnum.ADMIN:
        scoped_employees = employee_query.all()
    elif role_name == RoleEnum.MANAGER:
        if current_employee.department and current_employee.department.name == DepartmentEnum.TA:
            scoped_query = employee_query.filter(
                or_(
                    Employee.id == current_employee.id,
                    (Employee.role.has(name=RoleEnum.TA) & (Employee.parent_id == current_employee.id))
                )
            )
        else:
            ta_condition = Employee.role.has(name=RoleEnum.TA)
            if current_employee.programme_id:
                ta_condition = ta_condition & (Employee.programme_id == current_employee.programme_id)
            if current_employee.project_id:
                ta_condition = ta_condition & (Employee.project_id == current_employee.project_id)
                
            scoped_query = employee_query.filter(
                or_(
                    Employee.id == current_employee.id,
                    ta_condition
                )
            )

        scoped_employees = scoped_query.all()
    else:
        scoped_employees = [current_employee]

    scoped_ids = [employee.id for employee in scoped_employees]
    return current_employee, scoped_ids, scoped_employees


def get_visible_programmes_and_projects(
    db: Session,
    current_employee: Employee | None,
    scoped_employees: list[Employee],
) -> tuple[list[Programme], list[Project]]:
    if not current_employee:
        return [], []

    # Get QA Department ID
    qa_dept = db.query(Department).filter(Department.name == DepartmentEnum.QA).first()
    if not qa_dept:
        return [], []

    programme_query = db.query(Programme).filter(Programme.department_id == qa_dept.id)
    programmes = programme_query.order_by(Programme.name.asc()).all()
    
    programme_ids = [p.id for p in programmes]
    if programme_ids:
        project_query = db.query(Project).filter(Project.programme_id.in_(programme_ids))
        projects = project_query.order_by(Project.name.asc()).all()
    else:
        projects = []

    return programmes, projects


def serialize_filter_options(
    db: Session,
    current_employee: Employee | None,
    scoped_employees: list[Employee],
) -> dict:
    programmes, projects = get_visible_programmes_and_projects(db, current_employee, scoped_employees)
    programmes_list = []
    for prog in programmes:
        prog_projects = [{"id": proj.id, "name": proj.name} for proj in projects if proj.programme_id == prog.id]
        programmes_list.append({
            "id": prog.id,
            "name": prog.name,
            "projects": prog_projects
        })

    return {
        "employees": [serialize_employee(employee) for employee in scoped_employees],
        "programmes": programmes_list,
    }


def serialize_candidate_log(
    candidate: Candidate,
    employee: Employee | None = None,
    test: TestAssignedToCandidate | None = None,
    assignment: CandidateTestAssignment | None = None,
) -> dict:
    programme_id = assignment.programme_id if assignment else None
    programme_name = assignment.programme.name if assignment and assignment.programme else None
    project_id = assignment.project_id if assignment else None
    project_name = assignment.project.name if assignment and assignment.project else None

    test_token = assignment.test_token if assignment else None
    test_link_sent_at = assignment.test_link_sent_at if assignment else None
    test_completion_at = assignment.test_completion_at if assignment else None
    test_mail_sent_status = assignment.test_mail_sent_status if assignment else False
    invitation_type = assignment.invitation_type if assignment else "REGISTRATION_AND_TEST"
    created_at = assignment.created_at if assignment else candidate.created_at
    assignment_status = assignment.status if assignment else None

    return {
        "cid": candidate.cid,
        "assignment_id": assignment.id if assignment else None,
        "employee_id": employee.id if employee else candidate.employee_id,
        "employee_name": (
            " ".join(part for part in [employee.first_name, employee.last_name] if part)
            if employee
            else None
        ) or (employee.username if employee else None),
        "employee_email": employee.email if employee else None,
        "candidate_email": candidate.candidate_email,
        "first_name": candidate.first_name,
        "last_name": candidate.last_name,
        "contact_number": candidate.contact_number,
        "candidate_photo": candidate.candidate_photo,
        "dob": candidate.dob.isoformat() if candidate.dob else None,
        "fathers_name": candidate.fathers_name,
        "address": candidate.address,
        "city": candidate.city,
        "pincode": candidate.pincode,
        "county": candidate.county,
        "right_to_work": candidate.right_to_work,
        "source": candidate.source,
        "resume": candidate.resume,
        "registration_status": getattr(candidate, "registration_status", "PENDING"),
        "programme_id": programme_id,
        "programme": programme_name,
        "project_id": project_id,
        "project": project_name,
        "invitation_type": invitation_type,
        "registration_mail_sent_status": candidate.registration_mail_sent_status,
        "registration_completed": bool(candidate.first_name) or getattr(candidate, "registration_status", None) == "REGISTERED",
        "test_token": test_token,
        "test_link_sent_at": test_link_sent_at.isoformat() if test_link_sent_at else None,
        "test_completion_at": test_completion_at.isoformat() if test_completion_at else None,
        "test_mail_sent_status": test_mail_sent_status,
        "created_at": created_at,
        "test_status": test.status if test else assignment_status,
        "test_total_marks": test.total_marks if test else None,
        "test_total_questions": test.total_questions if test else None,
        "test_is_flagged": test.is_flagged if test else None,
        "test_auto_submitted": test.auto_submitted if test else None,
    }


async def get_candidate_logs(
    db: Session,
    employee_id: int,
    skip: int,
    limit: int,
    search_query: str | None = None,
    programme_id: int | None = None,
    project_id: int | None = None,
    scoped_employee_id: int | None = None,
    registration_completed: bool | None = None,
    registration_mail_sent_status: bool | None = None,
) -> dict:
    current_employee, scoped_employee_ids, scoped_employees = get_candidate_log_scope(db, employee_id)
    filter_options = serialize_filter_options(db, current_employee, scoped_employees)

    if not scoped_employee_ids:
        return {
            "items": [],
            "total": 0,
            "total_unique_candidates": 0,
            "skip": skip,
            "limit": limit,
            "filter_options": filter_options,
        }

    query = (
        db.query(CandidateTestAssignment, Candidate, Employee, TestAssignedToCandidate)
        .join(Candidate, CandidateTestAssignment.candidate_id == Candidate.cid)
        .join(Employee, CandidateTestAssignment.employee_id == Employee.id)
        .join(Project, CandidateTestAssignment.project_id == Project.id)
        .outerjoin(TestAssignedToCandidate, TestAssignedToCandidate.assignment_id == CandidateTestAssignment.id)
        .filter(CandidateTestAssignment.employee_id.in_(scoped_employee_ids))
    )

    if scoped_employee_id:
        query = query.filter(CandidateTestAssignment.employee_id == scoped_employee_id)

    if search_query:
        search_term = f"%{search_query.strip().lower()}%"
        query = query.filter(
            or_(
                Candidate.candidate_email.ilike(search_term),
                Candidate.first_name.ilike(search_term),
                Candidate.last_name.ilike(search_term),
                Candidate.contact_number.ilike(search_term),
            )
        )

    if programme_id:
        query = query.filter(Project.programme_id == programme_id)

    if project_id:
        query = query.filter(CandidateTestAssignment.project_id == project_id)

    if registration_mail_sent_status is not None:
        query = query.filter(Candidate.registration_mail_sent_status == registration_mail_sent_status)

    if registration_completed is not None:
        if registration_completed:
            query = query.filter(
                or_(
                    Candidate.first_name.isnot(None),
                    Candidate.registration_status == "REGISTERED",
                )
            )
        else:
            query = query.filter(
                Candidate.first_name.is_(None),
                Candidate.registration_status != "REGISTERED",
            )

    total = query.count()
    total_unique_candidates = query.with_entities(
        func.count(func.distinct(func.lower(Candidate.candidate_email)))
    ).scalar() or 0
    rows = (
        query
        .options(
            joinedload(CandidateTestAssignment.project).joinedload(Project.programme),
        )
        .order_by(CandidateTestAssignment.created_at.desc(), CandidateTestAssignment.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )

    items = [
        serialize_candidate_log(candidate, employee, test, assignment)
        for assignment, candidate, employee, test in rows
    ]

    total_pages = max(1, (total + limit - 1) // limit) if limit > 0 else 1
    return {
        "items": items,
        "total": total,
        "total_unique_candidates": total_unique_candidates,
        "skip": skip,
        "limit": limit,
        "total_pages": total_pages,
        "filter_options": filter_options,
    }


async def get_ta_overview_stats(db: Session, employee_id: int) -> dict:
    """Compute TA overview funnel stats and recent activity directly in SQL."""
    _, scoped_employee_ids, _ = get_candidate_log_scope(db, employee_id)
    empty_stats = {
        "total": 0,
        "registered": 0,
        "pendingReg": 0,
        "regLinkSent": 0,
        "done": 0,
        "pendingTest": 0,
        "queued": 0,
    }
    if not scoped_employee_ids:
        return {
            "stats": empty_stats,
            "recent_completed": [],
            "recent_sent": [],
        }

    reg_completed_expr = or_(
        Candidate.first_name.isnot(None),
        Candidate.registration_status == "REGISTERED",
    )
    reg_mail_sent_expr = or_(
        Candidate.registration_mail_sent_status.is_(True),
        reg_completed_expr,
    )
    not_reg_completed_expr = and_(
        Candidate.first_name.is_(None),
        or_(Candidate.registration_status.is_(None), Candidate.registration_status != "REGISTERED"),
    )
    not_test_completed_expr = or_(
        TestAssignedToCandidate.status.is_(None),
        TestAssignedToCandidate.status != "COMPLETED",
    )

    completion_expr = or_(
        TestAssignedToCandidate.status == "COMPLETED",
        CandidateTestAssignment.test_completion_at.isnot(None),
    )
    link_sent_expr = CandidateTestAssignment.test_link_sent_at.isnot(None)
    pending_test_expr = and_(
        or_(link_sent_expr, CandidateTestAssignment.test_token.isnot(None)),
        CandidateTestAssignment.test_completion_at.is_(None),
        not_test_completed_expr,
    )
    queued_expr = or_(
        and_(
            or_(Candidate.registration_mail_sent_status.is_(False), Candidate.registration_mail_sent_status.is_(None)),
            not_reg_completed_expr,
        ),
        and_(
            or_(CandidateTestAssignment.test_mail_sent_status.is_(False), CandidateTestAssignment.test_mail_sent_status.is_(None)),
            not_test_completed_expr,
        ),
    )
    base_query = (
        db.query(CandidateTestAssignment)
        .join(Candidate, CandidateTestAssignment.candidate_id == Candidate.cid)
        .outerjoin(TestAssignedToCandidate, TestAssignedToCandidate.assignment_id == CandidateTestAssignment.id)
        .filter(CandidateTestAssignment.employee_id.in_(scoped_employee_ids))
    )
    order_cols = (CandidateTestAssignment.created_at.desc(), CandidateTestAssignment.id.desc())
    completion_col = CandidateTestAssignment.test_completion_at
    sent_col = CandidateTestAssignment.test_link_sent_at

    per_email = (
        base_query.with_entities(
            func.lower(Candidate.candidate_email).label("email"),
            func.max(case((reg_completed_expr, 1), else_=0)).label("is_registered"),
            func.max(case((reg_mail_sent_expr, 1), else_=0)).label("is_reg_link_sent"),
            func.max(case((completion_expr, 1), else_=0)).label("is_done"),
            func.max(case((pending_test_expr, 1), else_=0)).label("is_pending_test"),
            func.max(case((queued_expr, 1), else_=0)).label("is_queued"),
        )
        .group_by(func.lower(Candidate.candidate_email))
        .subquery()
    )

    agg = db.query(
        func.count().label("total"),
        func.coalesce(func.sum(per_email.c.is_registered), 0).label("registered"),
        func.coalesce(func.sum(per_email.c.is_reg_link_sent), 0).label("reg_link_sent"),
        func.coalesce(func.sum(per_email.c.is_done), 0).label("done"),
        func.coalesce(func.sum(per_email.c.is_pending_test), 0).label("pending_test"),
        func.coalesce(func.sum(per_email.c.is_queued), 0).label("queued"),
    ).one()

    total = int(agg.total or 0)
    registered = int(agg.registered or 0)

    recent_completed_rows = (
        base_query.filter(completion_expr)
        .with_entities(
            Candidate.candidate_email,
            Candidate.first_name,
            Candidate.last_name,
            completion_col.label("test_completion_at"),
            TestAssignedToCandidate.status.label("test_status"),
        )
        .order_by(*order_cols)
        .limit(2)
        .all()
    )

    recent_sent_rows = (
        base_query.filter(link_sent_expr)
        .with_entities(
            Candidate.candidate_email,
            sent_col.label("test_link_sent_at"),
        )
        .order_by(*order_cols)
        .limit(2)
        .all()
    )

    return {
        "stats": {
            "total": total,
            "registered": registered,
            "pendingReg": max(0, total - registered),
            "regLinkSent": int(agg.reg_link_sent or 0),
            "done": int(agg.done or 0),
            "pendingTest": int(agg.pending_test or 0),
            "queued": int(agg.queued or 0),
        },
        "recent_completed": [
            {
                "candidate_email": row.candidate_email,
                "first_name": row.first_name,
                "last_name": row.last_name,
                "test_completion_at": row.test_completion_at.isoformat() if row.test_completion_at else None,
                "test_status": row.test_status,
            }
            for row in recent_completed_rows
        ],
        "recent_sent": [
            {
                "candidate_email": row.candidate_email,
                "test_link_sent_at": row.test_link_sent_at.isoformat() if row.test_link_sent_at else None,
            }
            for row in recent_sent_rows
        ],
    }


async def create_candidate(
    db: Session,
    payload: CandidateCreate,
    background_tasks: BackgroundTasks,
):
    """Create a candidate invitation with branching for registration vs direct test access."""
    candidate_email = normalize_candidate_email(payload.candidate_email)
    project_id = payload.project_id
    if not project_id:
        raise HTTPException(status_code=400, detail="project_id is required")

    try:
        existing_candidate = db.query(Candidate).filter(
            func.lower(Candidate.candidate_email) == candidate_email
        ).first()

        if existing_candidate:
            is_registered = bool(existing_candidate.first_name) or (
                getattr(existing_candidate, "registration_status", None) == "REGISTERED"
            )

            # Check if an assignment already exists for this exact project
            existing_assignment = db.query(CandidateTestAssignment).filter(
                CandidateTestAssignment.candidate_id == existing_candidate.cid,
                CandidateTestAssignment.project_id == project_id,
            ).first()

            if is_registered:
                if existing_assignment:
                    if existing_assignment.status == "COMPLETED":
                        raise HTTPException(
                            status_code=400,
                            detail="Candidate has already completed the assessment for this project",
                        )

                    # Resend direct test access link (idempotent retry)
                    background_tasks.add_task(
                        send_candidate_direct_test_link_background,
                        existing_candidate.cid,
                        existing_assignment.id,
                        existing_assignment.test_token,
                    )
                    return {
                        "cid": existing_candidate.cid,
                        "assignment_id": existing_assignment.id,
                        "candidate_email": existing_candidate.candidate_email,
                        "is_direct_test_access": True,
                        "already_existed": True,
                        "is_new_candidate": False,
                        "new_candidates_count": 0,
                        "message": "Candidate is already registered. Direct test access link resent.",
                    }

                # Candidate is registered, but new project -> Send Direct Test Access Link!
                assignment = add_assignment_with_fresh_token(
                    db,
                    candidate_id=existing_candidate.cid,
                    project_id=project_id,
                    employee_id=payload.employee_id,
                    invitation_type="DIRECT_TEST_ACCESS",
                    status="INVITED",
                    test_mail_sent_status=False,
                )

                audit = InvitationAuditLog(
                    candidate_id=existing_candidate.cid,
                    assignment_id=assignment.id,
                    employee_id=payload.employee_id,
                    candidate_email=candidate_email,
                    invitation_type="DIRECT_TEST_ACCESS",
                    status="QUEUED",
                )
                db.add(audit)

                db.commit()
                db.refresh(assignment)

                background_tasks.add_task(
                    send_candidate_direct_test_link_background,
                    existing_candidate.cid,
                    assignment.id,
                    assignment.test_token,
                )

                return {
                    "cid": existing_candidate.cid,
                    "assignment_id": assignment.id,
                    "candidate_email": existing_candidate.candidate_email,
                    "is_direct_test_access": True,
                    "already_existed": False,
                    "is_new_candidate": False,
                    "new_candidates_count": 0,
                    "message": "Candidate is already registered. Direct test access link sent.",
                }
            else:
                # Candidate exists but registration is still pending
                if not existing_assignment:
                    assignment = add_assignment_with_fresh_token(
                        db,
                        candidate_id=existing_candidate.cid,
                        project_id=project_id,
                        employee_id=payload.employee_id,
                        invitation_type="REGISTRATION_AND_TEST",
                        status="INVITED",
                        test_mail_sent_status=False,
                    )
                    db.commit()

                # Resend registration email
                queue_candidate_registration_email(existing_candidate, background_tasks)
                return {
                    "cid": existing_candidate.cid,
                    "candidate_email": existing_candidate.candidate_email,
                    "is_direct_test_access": False,
                    "already_existed": True,
                    "is_new_candidate": False,
                    "new_candidates_count": 0,
                    "message": "Registration link resent to candidate.",
                }

        # Brand new candidate -> Register first, then test access
        candidate, assignment = create_candidate_record(
            db=db,
            employee_id=payload.employee_id,
            candidate_email=candidate_email,
            programme_id=payload.programme_id,
            project_id=project_id,
        )

        queue_candidate_registration_email(candidate, background_tasks)
        return {
            "cid": candidate.cid,
            "assignment_id": assignment.id,
            "candidate_email": candidate.candidate_email,
            "is_direct_test_access": False,
            "already_existed": False,
            "is_new_candidate": True,
            "new_candidates_count": 1,
            "message": "Registration link sent to candidate email.",
        }
    except IntegrityError:
        db.rollback()
        # Handle concurrent race: re-check if existing
        existing_candidate = db.query(Candidate).filter(
            func.lower(Candidate.candidate_email) == candidate_email
        ).first()
        if existing_candidate:
            existing_assignment = db.query(CandidateTestAssignment).filter(
                CandidateTestAssignment.candidate_id == existing_candidate.cid,
                CandidateTestAssignment.project_id == project_id,
            ).first()
            if existing_assignment:
                is_registered = bool(existing_candidate.first_name) or (
                    getattr(existing_candidate, "registration_status", None) == "REGISTERED"
                )
                if is_registered:
                    return {
                        "cid": existing_candidate.cid,
                        "assignment_id": existing_assignment.id,
                        "candidate_email": existing_candidate.candidate_email,
                        "is_direct_test_access": True,
                        "already_existed": True,
                        "is_new_candidate": False,
                        "new_candidates_count": 0,
                        "message": "Candidate is already registered. Direct test access link resent.",
                    }
                else:
                    queue_candidate_registration_email(existing_candidate, background_tasks)
                    return {
                        "cid": existing_candidate.cid,
                        "candidate_email": existing_candidate.candidate_email,
                        "is_direct_test_access": False,
                        "already_existed": True,
                        "is_new_candidate": False,
                        "new_candidates_count": 0,
                        "message": "Registration link resent to candidate.",
                    }
        raise


async def create_candidates_bulk(
    db: Session,
    payload: CandidateBulkCreate,
    employee_id: int,
    background_tasks: BackgroundTasks,
) -> dict:
    """Create candidates in bulk with intelligent branching per candidate.

    New candidates are counted only when a candidate email does not already exist
    in the database. Existing candidates (including new project assignments for
    the same email) are not counted as new.
    """
    created = []
    skipped_existing = []
    skipped_duplicate = []
    failed = []
    seen_emails = set()
    direct_test_count = 0
    registration_count = 0
    new_candidates = []
    new_candidate_emails = set()

    project_id = payload.project_id
    if not project_id:
        raise HTTPException(status_code=400, detail="project_id is required")

    for raw_email in payload.candidate_emails:
        candidate_email = normalize_candidate_email(raw_email)

        if not candidate_email:
            continue

        if candidate_email in seen_emails:
            skipped_duplicate.append(candidate_email)
            continue

        seen_emails.add(candidate_email)

        try:
            existing_candidate = db.query(Candidate).filter(
                func.lower(Candidate.candidate_email) == candidate_email
            ).first()

            if existing_candidate:
                is_registered = bool(existing_candidate.first_name) or (
                    getattr(existing_candidate, "registration_status", None) == "REGISTERED"
                )

                existing_assignment = db.query(CandidateTestAssignment).filter(
                    CandidateTestAssignment.candidate_id == existing_candidate.cid,
                    CandidateTestAssignment.project_id == project_id,
                ).first()

                if is_registered:
                    if existing_assignment:
                        # Already assigned or completed
                        skipped_existing.append(candidate_email)
                        continue

                    # Registered candidate, new project -> Direct test access
                    assignment = add_assignment_with_fresh_token(
                        db,
                        candidate_id=existing_candidate.cid,
                        project_id=project_id,
                        employee_id=employee_id,
                        invitation_type="DIRECT_TEST_ACCESS",
                        status="INVITED",
                        test_mail_sent_status=False,
                    )

                    audit = InvitationAuditLog(
                        candidate_id=existing_candidate.cid,
                        assignment_id=assignment.id,
                        employee_id=employee_id,
                        candidate_email=candidate_email,
                        invitation_type="DIRECT_TEST_ACCESS",
                        status="QUEUED",
                    )
                    db.add(audit)
                    db.commit()
                    db.refresh(assignment)

                    background_tasks.add_task(
                        send_candidate_direct_test_link_background,
                        existing_candidate.cid,
                        assignment.id,
                        assignment.test_token,
                    )
                    direct_test_count += 1
                    created.append({
                        "cid": existing_candidate.cid,
                        "assignment_id": assignment.id,
                        "candidate_email": existing_candidate.candidate_email,
                        "invitation_type": "DIRECT_TEST_ACCESS",
                        "is_new_candidate": False,
                    })
                    continue
                else:
                    # Pending candidate
                    if existing_assignment:
                        skipped_existing.append(candidate_email)
                        continue

                    assignment = add_assignment_with_fresh_token(
                        db,
                        candidate_id=existing_candidate.cid,
                        project_id=project_id,
                        employee_id=employee_id,
                        invitation_type="REGISTRATION_AND_TEST",
                        status="INVITED",
                        test_mail_sent_status=False,
                    )
                    db.commit()

                    queue_candidate_registration_email(existing_candidate, background_tasks)
                    registration_count += 1
                    created.append({
                        "cid": existing_candidate.cid,
                        "assignment_id": assignment.id,
                        "candidate_email": existing_candidate.candidate_email,
                        "invitation_type": "REGISTRATION_AND_TEST",
                        "is_new_candidate": False,
                    })
                    continue

            # New candidate entirely (email did not exist in database)
            candidate, assignment = create_candidate_record(
                db=db,
                employee_id=employee_id,
                candidate_email=candidate_email,
                programme_id=payload.programme_id,
                project_id=project_id,
            )
            queue_candidate_registration_email(candidate, background_tasks)
            registration_count += 1
            created.append({
                "cid": candidate.cid,
                "assignment_id": assignment.id,
                "candidate_email": candidate.candidate_email,
                "invitation_type": "REGISTRATION_AND_TEST",
                "is_new_candidate": True,
            })
            if candidate_email not in new_candidate_emails:
                new_candidate_emails.add(candidate_email)
                new_candidates.append({
                    "cid": candidate.cid,
                    "candidate_email": candidate.candidate_email,
                })
        except IntegrityError:
            db.rollback()
            failed.append(candidate_email)
            continue

    return {
        "created_count": len(created),
        "new_candidates_count": len(new_candidate_emails),
        "new_candidates": new_candidates,
        "direct_test_count": direct_test_count,
        "registration_count": registration_count,
        "created": created,
        "skipped_existing": skipped_existing,
        "skipped_duplicate": skipped_duplicate,
        "failed": failed,
        "failed_count": len(failed),
    }


async def register_candidate_by_ta(
    db: Session,
    payload: CandidateTaRegister,
    employee_id: int,
) -> Candidate | None:
    """Create a candidate with registration details filled by TA."""
    candidate_email = normalize_candidate_email(payload.candidate_email)
    existing_candidate = db.query(Candidate).filter(
        func.lower(Candidate.candidate_email) == candidate_email
    ).first()

    if existing_candidate:
        print("Candidate already exists")
        return None

    candidate = Candidate(
        employee_id=employee_id,
        candidate_email=candidate_email,
        first_name=payload.first_name.strip(),
        last_name=payload.last_name.strip() if payload.last_name else None,
        contact_number=payload.contact_number.strip(),
        candidate_photo=None,
        registration_status="REGISTERED",
        registration_mail_sent_status=False,
    )

    db.add(candidate)
    db.flush()

    assignment = add_assignment_with_fresh_token(
        db,
        candidate_id=candidate.cid,
        project_id=payload.project_id,
        employee_id=employee_id,
        invitation_type="DIRECT_TEST_ACCESS",
        status="INVITED",
        test_mail_sent_status=False,
    )

    db.commit()
    db.refresh(candidate)
    return candidate


async def resend_candidate_registration_links(
    db: Session,
    cids: list[int],
    current_employee_id: int,
    background_tasks: BackgroundTasks,
) -> dict:
    """Re-send the registration link email for pending-registration candidates."""
    _, scoped_employee_ids, _ = get_candidate_log_scope(db, current_employee_id)

    queued = []
    skipped_registered = []
    out_of_scope = []
    not_found = []

    for cid in cids:
        candidate = db.query(Candidate).filter(Candidate.cid == cid).first()
        if not candidate:
            not_found.append(cid)
            continue

        if candidate.employee_id not in scoped_employee_ids:
            out_of_scope.append(cid)
            continue

        if candidate.first_name or getattr(candidate, "registration_status", None) == "REGISTERED":
            skipped_registered.append(cid)
            continue

        if not candidate.registration_token:
            candidate.registration_token = generate_candidate_token()
        candidate.registration_token_expires_at = datetime.now(timezone.utc) + timedelta(days=7)
        db.commit()

        background_tasks.add_task(
            send_candidate_registration_link_background,
            candidate.cid,
            candidate.registration_token,
        )
        queued.append(cid)

    return {
        "queued_count": len(queued),
        "queued": queued,
        "skipped_registered": skipped_registered,
        "out_of_scope": out_of_scope,
        "not_found": not_found,
    }


def save_media_file(prefix: str, filename: str, data: bytes, content_type: str) -> str:
    """Persist a file to GCS (preferred) or the local uploads directory.

    Returns the `/uploads/...` path stored in the database.
    """
    object_key = f"{prefix}/{filename}"
    if gcs.upload_bytes(object_key, data, content_type):
        return f"/uploads/{object_key}"

    filepath = os.path.join(gcs.local_media_dir(), prefix, filename)
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    with open(filepath, "wb") as f:
        f.write(data)
    return f"/uploads/{object_key}"


async def complete_candidate_registration(
    db: Session,
    cid: int,
    payload: CandidateSelfRegister,
    token: str,
    background_tasks: BackgroundTasks | None = None,
):
    """Complete candidate registration by filling in personal details."""
    candidate = db.query(Candidate).filter(
        Candidate.cid == cid,
        Candidate.registration_token == token,
    ).first()

    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")

    if candidate.registration_token_expires_at:
        exp = candidate.registration_token_expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc):
            raise HTTPException(status_code=400, detail="Registration link has expired. Please request a new link.")

    if candidate.first_name and getattr(candidate, "registration_status", None) == "REGISTERED":
        raise HTTPException(status_code=400, detail="Registration already completed")

    submitted_email = normalize_candidate_email(str(payload.candidate_email))
    invited_email = normalize_candidate_email(candidate.candidate_email)
    if submitted_email != invited_email:
        raise HTTPException(
            status_code=403,
            detail="Email address does not match the candidate invitation",
        )

    if payload.candidate_photo and payload.candidate_photo.startswith('data:image'):
        try:
            format_info, imgstr = payload.candidate_photo.split(';base64,')
            ext = format_info.split('/')[-1]
            filename = f"{uuid.uuid4()}.{ext}"
            data = base64.b64decode(imgstr)
            candidate.candidate_photo = save_media_file(
                settings.GCS_PHOTOS_PREFIX, filename, data, format_info.split(':', 1)[1]
            )
        except Exception as e:
            print(f"Error saving photo: {e}")
            candidate.candidate_photo = payload.candidate_photo
    else:
        candidate.candidate_photo = payload.candidate_photo

    candidate.first_name = payload.first_name
    candidate.last_name = payload.last_name
    candidate.contact_number = payload.contact_number
    candidate.dob = payload.dob
    candidate.fathers_name = payload.fathers_name
    candidate.address = payload.address
    candidate.city = payload.city
    candidate.pincode = payload.pincode
    candidate.county = payload.county
    candidate.right_to_work = payload.right_to_work
    candidate.source = payload.source
    candidate.registration_status = "REGISTERED"

    # Save resume PDF
    if payload.resume and payload.resume.startswith('data:application/pdf'):
        try:
            format_info, pdfstr = payload.resume.split(';base64,')
            filename = f"{uuid.uuid4()}.pdf"
            data = base64.b64decode(pdfstr)
            candidate.resume = save_media_file(
                settings.GCS_RESUMES_PREFIX, filename, data, 'application/pdf'
            )
        except Exception as e:
            print(f"Error saving resume: {e}")
            candidate.resume = payload.resume
    else:
        candidate.resume = payload.resume

    # Find pending assignments for this candidate
    pending_assignments = db.query(CandidateTestAssignment).filter(
        CandidateTestAssignment.candidate_id == candidate.cid,
        CandidateTestAssignment.status == "INVITED",
    ).all()

    for assign in pending_assignments:
        if not assign.test_token:
            assign.test_token = str(uuid.uuid4())

    db.commit()
    db.refresh(candidate)

    # Queue sending the test link emails
    for assign in pending_assignments:
        try:
            if background_tasks is not None:
                background_tasks.add_task(
                    send_candidate_test_link_background,
                    candidate.cid,
                    assign.test_token,
                    assign.id,
                )
            else:
                send_candidate_test_link_background(candidate.cid, assign.test_token, assign.id)
        except Exception as e:
            print(f"Error queuing test link after registration: {e}")

    return candidate


async def create_candidate_test_link(
    db: Session,
    cid: int,
    token: str,
    background_tasks: BackgroundTasks,
):
    """Create and send candidate test link for the latest pending assignment."""
    candidate = db.query(Candidate).filter(Candidate.cid == cid).first()
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")

    assignment = (
        db.query(CandidateTestAssignment)
        .filter(CandidateTestAssignment.candidate_id == cid)
        .order_by(CandidateTestAssignment.id.desc())
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Candidate assignment not found")

    if assignment.test_link_sent_at:
        raise HTTPException(status_code=400, detail="Test link already sent")

    test_link_token = assignment.test_token or str(uuid.uuid4())
    assignment.test_token = test_link_token
    assignment.test_link_sent_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(candidate)

    # Queue sending test link in background
    background_tasks.add_task(
        send_candidate_test_link_background,
        candidate.cid,
        test_link_token,
        assignment.id,
    )

    return candidate


async def get_candidate_registration_status(db: Session, cid: int, token: str):
    """Retrieve candidate registration status if the token matches."""
    candidate = db.query(Candidate).filter(
        Candidate.cid == cid,
        Candidate.registration_token == token,
    ).first()
    if not candidate:
        return None
    return {
        "registered": bool(candidate.first_name) or getattr(candidate, "registration_status", None) == "REGISTERED",
    }


def _delete_media_path(media_path: str | None) -> bool:
    """Best-effort delete of an uploaded photo/resume from GCS or local disk."""
    if not media_path or not media_path.startswith("/uploads/"):
        return True
    return gcs.delete_bytes(media_path[len("/uploads/"):])


def _delete_media_prefix(media_path: str | None) -> bool:
    """Best-effort delete of all objects under a media prefix (e.g. test videos)."""
    if not media_path:
        return True
    return gcs.delete_prefix(media_path)


async def delete_candidate(db: Session, cid: int, employee_id: int) -> Candidate | None:
    """Permanently remove a candidate and every record referencing them."""
    candidate = db.query(Candidate).filter(Candidate.cid == cid).first()
    if not candidate:
        return None

    _, scoped_employee_ids, _ = get_candidate_log_scope(db, employee_id)
    if candidate.employee_id not in scoped_employee_ids:
        raise HTTPException(status_code=403, detail="Not authorized to delete this candidate")

    tests = (
        db.query(TestAssignedToCandidate)
        .join(CandidateTestAssignment, CandidateTestAssignment.id == TestAssignedToCandidate.assignment_id)
        .filter(CandidateTestAssignment.candidate_id == cid)
        .all()
    )
    for test in tests:
        _delete_media_prefix(test.video_path)

    # Delete media
    _delete_media_path(candidate.candidate_photo)
    _delete_media_path(candidate.resume)

    # Delete candidate (ON DELETE CASCADE removes assignments, tests, questions, violations, audit logs)
    db.delete(candidate)
    db.commit()
    return candidate


def _delete_candidate_scope(
    db: Session,
    cid: int,
    employee_id: int,
    programme_id: int,
    project_id: int | None,
) -> dict[str, int | bool] | None:
    candidate = db.query(Candidate).filter(Candidate.cid == cid).first()
    if not candidate:
        return None

    programme = db.query(Programme).filter(Programme.id == programme_id).first()
    if not programme:
        raise HTTPException(status_code=404, detail="Programme not found")

    project_ids = [
        row[0]
        for row in db.query(Project.id).filter(Project.programme_id == programme_id).all()
    ]
    if project_id is not None:
        project = (
            db.query(Project)
            .filter(Project.id == project_id, Project.programme_id == programme_id)
            .first()
        )
        if not project:
            raise HTTPException(status_code=404, detail="Project not found in this programme")

    assignment_query = (
        db.query(CandidateTestAssignment)
        .join(Project, Project.id == CandidateTestAssignment.project_id)
        .filter(
            CandidateTestAssignment.candidate_id == cid,
            Project.programme_id == programme_id,
        )
    )
    if project_id is not None:
        assignment_query = assignment_query.filter(
            CandidateTestAssignment.project_id == project_id
        )
    assignments = assignment_query.all()
    if not assignments:
        raise HTTPException(status_code=404, detail="Candidate is not assigned to this scope")

    scoped_employee_ids = {assignment.employee_id for assignment in assignments}
    _, accessible_employee_ids, _ = get_candidate_log_scope(db, employee_id)
    authorized_owners = scoped_employee_ids or {candidate.employee_id}
    if not authorized_owners.intersection(accessible_employee_ids):
        raise HTTPException(status_code=403, detail="Not authorized to delete this candidate scope")

    assignment_ids = [assignment.id for assignment in assignments]
    attempts = (
        db.query(TestAssignedToCandidate)
        .filter(TestAssignedToCandidate.assignment_id.in_(assignment_ids))
        .all()
    )
    test_ids = {attempt.test_id for attempt in attempts}

    for attempt in attempts:
        if not _delete_media_prefix(attempt.video_path):
            raise HTTPException(
                status_code=500,
                detail=f"Could not delete video files for test {attempt.test_id}",
            )

    remaining_assignments = (
        db.query(CandidateTestAssignment)
        .filter(
            CandidateTestAssignment.candidate_id == cid,
            CandidateTestAssignment.id.notin_(assignment_ids),
        )
        .all()
    )
    should_delete_candidate = project_id is None and not remaining_assignments

    try:
        # ON DELETE CASCADE removes TestAssignedToCandidate, QuestionAssignedToCandidate,
        # TestViolation, and InvitationAuditLog for these assignments.
        db.query(CandidateTestAssignment).filter(
            CandidateTestAssignment.id.in_(assignment_ids)
        ).delete(synchronize_session=False)

        if should_delete_candidate:
            if not _delete_media_path(candidate.candidate_photo):
                raise HTTPException(status_code=500, detail="Could not delete candidate photo")
            if not _delete_media_path(candidate.resume):
                raise HTTPException(status_code=500, detail="Could not delete candidate resume")
            db.delete(candidate)

        db.commit()
    except Exception:
        db.rollback()
        raise

    return {
        "deleted_assignments": len(assignment_ids),
        "deleted_tests": len(test_ids),
        "candidate_deleted": should_delete_candidate,
    }


def delete_candidate_from_project(
    db: Session,
    cid: int,
    programme_id: int,
    project_id: int,
    employee_id: int,
) -> dict[str, int | bool] | None:
    return _delete_candidate_scope(db, cid, employee_id, programme_id, project_id)


def delete_candidate_from_programme(
    db: Session,
    cid: int,
    programme_id: int,
    employee_id: int,
) -> dict[str, int | bool] | None:
    return _delete_candidate_scope(db, cid, employee_id, programme_id, None)


async def get_invitation_audit_logs_service(
    db: Session,
    employee_id: int,
    skip: int = 0,
    limit: int = 50,
    search_query: str | None = None,
    invitation_type: str | None = None,
) -> dict:
    """Retrieve paginated audit logs of sent candidate invitations."""
    _, scoped_employee_ids, _ = get_candidate_log_scope(db, employee_id)
    if not scoped_employee_ids:
        return {"items": [], "total": 0, "skip": skip, "limit": limit}

    query = (
        db.query(InvitationAuditLog, Employee, Candidate)
        .join(Employee, InvitationAuditLog.employee_id == Employee.id)
        .join(Candidate, InvitationAuditLog.candidate_id == Candidate.cid)
        .filter(InvitationAuditLog.employee_id.in_(scoped_employee_ids))
    )

    if invitation_type:
        query = query.filter(InvitationAuditLog.invitation_type == invitation_type)

    if search_query:
        search_term = f"%{search_query.strip().lower()}%"
        query = query.filter(
            or_(
                InvitationAuditLog.candidate_email.ilike(search_term),
                Candidate.first_name.ilike(search_term),
                Candidate.last_name.ilike(search_term),
            )
        )

    total = query.count()
    rows = (
        query
        .order_by(InvitationAuditLog.created_at.desc(), InvitationAuditLog.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )

    items = []
    for log, employee, candidate in rows:
        items.append({
            "id": log.id,
            "candidate_id": log.candidate_id,
            "candidate_name": " ".join(filter(None, [candidate.first_name, candidate.last_name])) or None,
            "candidate_email": log.candidate_email,
            "employee_id": employee.id,
            "employee_name": " ".join(filter(None, [employee.first_name, employee.last_name])) or employee.username,
            "programme_id": log.programme_id,
            "programme_name": log.programme.name if log.programme else None,
            "project_id": log.project_id,
            "project_name": log.project.name if log.project else None,
            "invitation_type": log.invitation_type,
            "status": log.status,
            "created_at": log.created_at.isoformat() if log.created_at else None,
        })

    return {
        "items": items,
        "total": total,
        "skip": skip,
        "limit": limit,
    }


# ---------------------------------------------------------------------------
# Queued email inspection and recovery
# ---------------------------------------------------------------------------

def get_queued_emails_preview_service(db: Session, employee_id: int) -> list[dict]:
    """Return a preview list of all candidates whose invitation emails are queued or unsent."""
    from sqlalchemy import inspect as sa_inspect
    inspector = sa_inspect(db.bind)
    existing_tables = inspector.get_table_names()
    has_audit_log = "invitation_audit_log" in existing_tables
    has_assignments = "candidate_test_assignment" in existing_tables

    _, scoped_employee_ids, _ = get_candidate_log_scope(db, employee_id)

    queued_list = []
    seen_candidate_types = set()

    # 1. From invitation_audit_log where status == "QUEUED"
    if has_audit_log:
        logs_query = db.query(InvitationAuditLog).filter(InvitationAuditLog.status == "QUEUED")
        if scoped_employee_ids:
            logs_query = logs_query.filter(InvitationAuditLog.employee_id.in_(scoped_employee_ids))
        logs = logs_query.all()

        for log in logs:
            candidate = db.query(Candidate).filter(Candidate.cid == log.candidate_id).first()
            if not candidate:
                continue

            # Skip if already registered for registration invites
            if log.invitation_type == "REGISTRATION_AND_TEST" and (
                candidate.first_name or getattr(candidate, "registration_status", None) == "REGISTERED"
            ):
                continue

            seen_candidate_types.add((candidate.cid, log.invitation_type))
            programme_name = log.programme.name if log.programme else None
            project_name = log.project.name if log.project else None
            cand_name = " ".join(filter(None, [candidate.first_name, candidate.last_name])) or None

            queued_list.append({
                "candidate_id": candidate.cid,
                "candidate_email": candidate.candidate_email,
                "candidate_name": cand_name,
                "invitation_type": log.invitation_type,
                "programme": programme_name,
                "project": project_name,
                "created_at": log.created_at.isoformat() if log.created_at else None,
                "reason": "Queued in audit log",
            })

    # 2. From candidate table: registration_mail_sent_status is False (not yet registered)
    pending_cand_query = db.query(Candidate).filter(
        Candidate.registration_mail_sent_status == False,  # noqa: E712
        Candidate.registration_token.isnot(None),
        Candidate.first_name.is_(None),
    )
    if scoped_employee_ids:
        pending_cand_query = pending_cand_query.filter(Candidate.employee_id.in_(scoped_employee_ids))
    pending_candidates = pending_cand_query.all()

    for c in pending_candidates:
        if (c.cid, "REGISTRATION_AND_TEST") in seen_candidate_types:
            continue
        seen_candidate_types.add((c.cid, "REGISTRATION_AND_TEST"))
        latest_assign = c.test_assignments[-1] if c.test_assignments else None
        queued_list.append({
            "candidate_id": c.cid,
            "candidate_email": c.candidate_email,
            "candidate_name": None,
            "invitation_type": "REGISTRATION_AND_TEST",
            "programme": latest_assign.programme.name if latest_assign and latest_assign.programme else None,
            "project": latest_assign.project.name if latest_assign and latest_assign.project else None,
            "created_at": c.created_at.isoformat() if c.created_at else None,
            "reason": "Registration mail unsent",
        })

    # 3. From candidate_test_assignment: test_mail_sent_status is False (DIRECT_TEST_ACCESS)
    if has_assignments:
        ass_query = db.query(CandidateTestAssignment).filter(
            CandidateTestAssignment.invitation_type == "DIRECT_TEST_ACCESS",
            CandidateTestAssignment.test_mail_sent_status == False,  # noqa: E712
            CandidateTestAssignment.status != "COMPLETED",
        )
        if scoped_employee_ids:
            ass_query = ass_query.filter(CandidateTestAssignment.employee_id.in_(scoped_employee_ids))
        assignments = ass_query.all()

        for a in assignments:
            if (a.candidate_id, "DIRECT_TEST_ACCESS") in seen_candidate_types:
                continue
            cand = a.candidate
            if not cand:
                continue
            seen_candidate_types.add((a.candidate_id, "DIRECT_TEST_ACCESS"))
            cand_name = " ".join(filter(None, [cand.first_name, cand.last_name])) or None
            queued_list.append({
                "candidate_id": cand.cid,
                "candidate_email": cand.candidate_email,
                "candidate_name": cand_name,
                "invitation_type": "DIRECT_TEST_ACCESS",
                "programme": a.programme.name if a.programme else None,
                "project": a.project.name if a.project else None,
                "created_at": a.created_at.isoformat() if a.created_at else None,
                "reason": "Direct test access mail unsent",
            })

    return queued_list


def recover_queued_emails(candidate_ids: list[int] | None = None) -> dict:
    """Detect emails that were queued but never sent and resend them.

    If candidate_ids is provided, only sends to those candidates.
    Otherwise sends to all queued candidates.
    """
    db = SessionLocal()
    reg_sent = 0
    reg_failed = 0
    direct_sent = 0
    direct_failed = 0

    from sqlalchemy import inspect as sa_inspect
    inspector = sa_inspect(db.bind)
    existing_tables = inspector.get_table_names()
    has_audit_log = "invitation_audit_log" in existing_tables
    has_assignments = "candidate_test_assignment" in existing_tables

    target_set = set(candidate_ids) if candidate_ids is not None else None

    try:
        # ── 1. Registration emails stuck as QUEUED ──────────────────────────
        if has_audit_log:
            stuck_reg_logs = (
                db.query(InvitationAuditLog)
                .filter(
                    InvitationAuditLog.invitation_type == "REGISTRATION_AND_TEST",
                    InvitationAuditLog.status == "QUEUED",
                )
                .all()
            )

            for log in stuck_reg_logs:
                if target_set is not None and log.candidate_id not in target_set:
                    continue

                candidate = db.query(Candidate).filter(Candidate.cid == log.candidate_id).first()
                if not candidate:
                    log.status = "FAILED"
                    continue

                # Skip if already registered
                if candidate.first_name or getattr(candidate, "registration_status", None) == "REGISTERED":
                    log.status = "SKIPPED_REGISTERED"
                    continue

                # Ensure token exists
                if not candidate.registration_token:
                    candidate.registration_token = generate_candidate_token()
                    db.flush()

                try:
                    sent = email_service.send_candidate_registration_link(
                        candidate,
                        candidate.registration_token,
                    )
                    candidate.registration_mail_sent_status = sent
                    log.status = "SENT" if sent else "FAILED"
                    if sent:
                        reg_sent += 1
                        print(f"[email-recovery] Registration email resent to {candidate.candidate_email}")
                    else:
                        reg_failed += 1
                except Exception as exc:
                    log.status = "FAILED"
                    reg_failed += 1
                    print(f"[email-recovery] Error sending registration email to {candidate.candidate_email}: {exc}")

        # ── 2. Direct-test-access emails stuck as QUEUED ───────────────────
        if has_audit_log and has_assignments:
            stuck_direct_logs = (
                db.query(InvitationAuditLog)
                .filter(
                    InvitationAuditLog.invitation_type == "DIRECT_TEST_ACCESS",
                    InvitationAuditLog.status == "QUEUED",
                )
                .all()
            )

            for log in stuck_direct_logs:
                if target_set is not None and log.candidate_id not in target_set:
                    continue

                candidate = db.query(Candidate).filter(Candidate.cid == log.candidate_id).first()
                if not candidate:
                    log.status = "FAILED"
                    continue

                assignment = log.assignment
                if not assignment:
                    assignment = (
                        db.query(CandidateTestAssignment)
                        .filter(
                            CandidateTestAssignment.candidate_id == log.candidate_id,
                            CandidateTestAssignment.invitation_type == "DIRECT_TEST_ACCESS",
                        )
                        .order_by(CandidateTestAssignment.id.desc())
                        .first()
                    )

                if not assignment:
                    log.status = "FAILED"
                    direct_failed += 1
                    continue

                if assignment.test_mail_sent_status:
                    log.status = "SENT"
                    continue

                project_name = assignment.project.name if assignment.project else None
                programme_name = assignment.programme.name if assignment.programme else None

                try:
                    sent = email_service.send_candidate_direct_test_link(
                        candidate,
                        assignment.test_token,
                        project_name=project_name,
                        programme_name=programme_name,
                    )
                    assignment.test_mail_sent_status = sent
                    if sent:
                        assignment.test_link_sent_at = datetime.now(timezone.utc)
                    log.status = "SENT" if sent else "FAILED"
                    if sent:
                        direct_sent += 1
                        print(f"[email-recovery] Direct test email resent to {candidate.candidate_email}")
                    else:
                        direct_failed += 1
                except Exception as exc:
                    log.status = "FAILED"
                    direct_failed += 1
                    print(f"[email-recovery] Error sending direct test email to {candidate.candidate_email}: {exc}")

        # ── 3. Candidates with registration_mail_sent_status=False but no audit log ─
        untracked_pending = (
            db.query(Candidate)
            .filter(
                Candidate.registration_mail_sent_status == False,  # noqa: E712
                Candidate.registration_token.isnot(None),
                Candidate.first_name.is_(None),
            )
            .all()
        )

        for candidate in untracked_pending:
            if target_set is not None and candidate.cid not in target_set:
                continue

            if has_audit_log:
                already_in_logs = (
                    db.query(InvitationAuditLog)
                    .filter(
                        InvitationAuditLog.candidate_id == candidate.cid,
                        InvitationAuditLog.invitation_type == "REGISTRATION_AND_TEST",
                    )
                    .first()
                )
                if already_in_logs:
                    continue

            try:
                sent = email_service.send_candidate_registration_link(
                    candidate,
                    candidate.registration_token,
                )
                candidate.registration_mail_sent_status = sent
                if sent:
                    reg_sent += 1
                    print(f"[email-recovery] (untracked) Registration email sent to {candidate.candidate_email}")
                else:
                    reg_failed += 1
            except Exception as exc:
                reg_failed += 1
                print(f"[email-recovery] (untracked) Error sending to {candidate.candidate_email}: {exc}")

        # ── 4. Assignments with test_mail_sent_status=False (DIRECT_TEST_ACCESS) ─
        if has_assignments:
            untracked_direct = (
                db.query(CandidateTestAssignment)
                .filter(
                    CandidateTestAssignment.invitation_type == "DIRECT_TEST_ACCESS",
                    CandidateTestAssignment.test_mail_sent_status == False,  # noqa: E712
                    CandidateTestAssignment.status != "COMPLETED",
                )
                .all()
            )

            for assignment in untracked_direct:
                if target_set is not None and assignment.candidate_id not in target_set:
                    continue

                if has_audit_log:
                    already_in_logs = (
                        db.query(InvitationAuditLog)
                        .filter(
                            InvitationAuditLog.assignment_id == assignment.id,
                            InvitationAuditLog.invitation_type == "DIRECT_TEST_ACCESS",
                        )
                        .first()
                    )
                    if already_in_logs:
                        continue

                cand = assignment.candidate
                if not cand:
                    continue

                project_name = assignment.project.name if assignment.project else None
                programme_name = assignment.programme.name if assignment.programme else None

                try:
                    sent = email_service.send_candidate_direct_test_link(
                        cand,
                        assignment.test_token,
                        project_name=project_name,
                        programme_name=programme_name,
                    )
                    assignment.test_mail_sent_status = sent
                    if sent:
                        assignment.test_link_sent_at = datetime.now(timezone.utc)
                        direct_sent += 1
                        print(f"[email-recovery] (untracked) Direct test email sent to {cand.candidate_email}")
                    else:
                        direct_failed += 1
                except Exception as exc:
                    direct_failed += 1
                    print(f"[email-recovery] (untracked) Error sending direct test to {cand.candidate_email}: {exc}")

        db.commit()

    except Exception as exc:
        print(f"[email-recovery] Unexpected error during recovery: {exc}")
        db.rollback()
    finally:
        db.close()

    summary = {
        "registration_sent": reg_sent,
        "registration_failed": reg_failed,
        "direct_test_sent": direct_sent,
        "direct_test_failed": direct_failed,
    }
    print(f"[email-recovery] Done. {summary}")
    return summary


async def transfer_candidates(
    db: Session,
    current_employee_id: int,
    candidate_ids: list[int],
    target_employee_id: int,
) -> dict:
    """Transfer ownership of candidates to a target employee (e.g. TA)."""
    if not candidate_ids:
        raise HTTPException(status_code=400, detail="No candidate IDs provided")

    current_employee, scoped_ids, _ = get_candidate_log_scope(db, current_employee_id)
    if not current_employee or not current_employee.role:
        raise HTTPException(status_code=401, detail="Unauthorized")

    role_name = current_employee.role.name
    if role_name not in [RoleEnum.ADMIN, RoleEnum.MANAGER]:
        raise HTTPException(status_code=403, detail="Only admins and managers can transfer candidates")

    target_employee = db.query(Employee).filter(Employee.id == target_employee_id).first()
    if not target_employee:
        raise HTTPException(status_code=404, detail="Target employee not found")

    if not target_employee.is_active:
        raise HTTPException(status_code=400, detail="Target employee account is inactive")

    if target_employee.department_id != current_employee.department_id:
        raise HTTPException(status_code=400, detail="Target employee must belong to the same department")

    candidates = db.query(Candidate).filter(Candidate.cid.in_(candidate_ids)).all()
    if not candidates:
        raise HTTPException(status_code=404, detail="No candidates found matching the provided IDs")

    valid_cids = [c.cid for c in candidates if c.employee_id in scoped_ids]
    if not valid_cids:
        raise HTTPException(status_code=403, detail="Not authorized to transfer any of the selected candidates")

    # 1. Update Candidate table
    db.query(Candidate).filter(Candidate.cid.in_(valid_cids)).update(
        {Candidate.employee_id: target_employee_id},
        synchronize_session=False,
    )

    # 2. Update CandidateTestAssignment table
    db.query(CandidateTestAssignment).filter(CandidateTestAssignment.candidate_id.in_(valid_cids)).update(
        {CandidateTestAssignment.employee_id: target_employee_id},
        synchronize_session=False,
    )

    # 3. Update InvitationAuditLog table
    db.query(InvitationAuditLog).filter(InvitationAuditLog.candidate_id.in_(valid_cids)).update(
        {InvitationAuditLog.employee_id: target_employee_id},
        synchronize_session=False,
    )

    db.commit()

    target_name = (
        " ".join(part for part in [target_employee.first_name, target_employee.last_name] if part)
        or target_employee.username
    )

    return {
        "transferred_count": len(valid_cids),
        "target_employee_id": target_employee_id,
        "target_employee_name": target_name,
        "target_employee_email": target_employee.email,
        "candidate_ids": valid_cids,
    }


async def preview_candidates_for_transfer(
    db: Session,
    current_employee_id: int,
    source_employee_id: int,
    programme_id: int | None = None,
    project_id: int | None = None,
) -> dict:
    """Count and preview candidates matching transfer criteria."""
    current_employee, scoped_ids, _ = get_candidate_log_scope(db, current_employee_id)
    if not current_employee or not current_employee.role:
        raise HTTPException(status_code=401, detail="Unauthorized")

    if current_employee.role.name not in [RoleEnum.ADMIN, RoleEnum.MANAGER]:
        raise HTTPException(status_code=403, detail="Only admins and managers can preview transfers")

    if source_employee_id not in scoped_ids:
        raise HTTPException(status_code=403, detail="Source employee is outside your authorized scope")

    assignment_query = (
        db.query(CandidateTestAssignment)
        .join(Project, Project.id == CandidateTestAssignment.project_id)
        .filter(CandidateTestAssignment.employee_id == source_employee_id)
    )
    if programme_id:
        assignment_query = assignment_query.filter(Project.programme_id == programme_id)
    if project_id:
        assignment_query = assignment_query.filter(CandidateTestAssignment.project_id == project_id)

    matching_assignments = assignment_query.all()
    all_candidate_ids = list({a.candidate_id for a in matching_assignments})

    sample_candidates = (
        db.query(Candidate.candidate_email, Candidate.first_name, Candidate.last_name)
        .filter(Candidate.cid.in_(all_candidate_ids[:10]))
        .all()
        if all_candidate_ids else []
    )
    sample_list = [
        {
            "email": c.candidate_email,
            "name": f"{c.first_name or ''} {c.last_name or ''}".strip() or None,
        }
        for c in sample_candidates
    ]

    return {
        "candidate_count": len(all_candidate_ids),
        "assignment_count": len(matching_assignments),
        "sample": sample_list,
    }


async def transfer_candidates_by_filter(
    db: Session,
    current_employee_id: int,
    source_employee_id: int,
    target_employee_id: int,
    programme_id: int | None = None,
    project_id: int | None = None,
) -> dict:
    """Bulk transfer candidate ownership matching employee and project/programme filter."""
    if source_employee_id == target_employee_id:
        raise HTTPException(status_code=400, detail="Source and target employees must be different")

    current_employee, scoped_ids, _ = get_candidate_log_scope(db, current_employee_id)
    if not current_employee or not current_employee.role:
        raise HTTPException(status_code=401, detail="Unauthorized")

    if current_employee.role.name not in [RoleEnum.ADMIN, RoleEnum.MANAGER]:
        raise HTTPException(status_code=403, detail="Only admins and managers can transfer candidates")

    if source_employee_id not in scoped_ids:
        raise HTTPException(status_code=403, detail="Source employee is outside your authorized scope")

    target_employee = db.query(Employee).filter(Employee.id == target_employee_id).first()
    if not target_employee:
        raise HTTPException(status_code=404, detail="Target employee not found")
    if not target_employee.is_active:
        raise HTTPException(status_code=400, detail="Target employee account is inactive")
    if target_employee.department_id != current_employee.department_id:
        raise HTTPException(status_code=400, detail="Target employee must belong to the same department")

    source_employee = db.query(Employee).filter(Employee.id == source_employee_id).first()
    source_name = (
        " ".join(part for part in [source_employee.first_name, source_employee.last_name] if part)
        or source_employee.username
        if source_employee else f"Employee #{source_employee_id}"
    )

    # 1. Matching assignments
    ass_query = (
        db.query(CandidateTestAssignment)
        .join(Project, Project.id == CandidateTestAssignment.project_id)
        .filter(CandidateTestAssignment.employee_id == source_employee_id)
    )
    if programme_id:
        ass_query = ass_query.filter(Project.programme_id == programme_id)
    if project_id:
        ass_query = ass_query.filter(CandidateTestAssignment.project_id == project_id)

    matching_assignments = ass_query.all()
    matching_assignment_ids = [a.id for a in matching_assignments]
    all_candidate_ids = list({a.candidate_id for a in matching_assignments})

    if not all_candidate_ids and not matching_assignment_ids:
        raise HTTPException(status_code=404, detail="No candidates found matching the selected filter criteria")

    # Update CandidateTestAssignment
    if matching_assignment_ids:
        db.query(CandidateTestAssignment).filter(
            CandidateTestAssignment.id.in_(matching_assignment_ids)
        ).update(
            {CandidateTestAssignment.employee_id: target_employee_id},
            synchronize_session=False,
        )

    # Update Candidate
    if all_candidate_ids:
        cand_update_query = db.query(Candidate).filter(
            Candidate.cid.in_(all_candidate_ids),
            Candidate.employee_id == source_employee_id,
        )
        cand_update_query.update(
            {Candidate.employee_id: target_employee_id},
            synchronize_session=False,
        )

    # Update InvitationAuditLog
    audit_update_query = db.query(InvitationAuditLog).filter(
        InvitationAuditLog.employee_id == source_employee_id,
    )
    if matching_assignment_ids:
        audit_update_query = audit_update_query.filter(InvitationAuditLog.assignment_id.in_(matching_assignment_ids))
    elif all_candidate_ids:
        audit_update_query = audit_update_query.filter(InvitationAuditLog.candidate_id.in_(all_candidate_ids))

    audit_update_query.update(
        {InvitationAuditLog.employee_id: target_employee_id},
        synchronize_session=False,
    )

    db.commit()

    target_name = (
        " ".join(part for part in [target_employee.first_name, target_employee.last_name] if part)
        or target_employee.username
    )

    return {
        "transferred_candidates_count": len(all_candidate_ids),
        "transferred_assignments_count": len(matching_assignment_ids),
        "source_employee_id": source_employee_id,
        "source_employee_name": source_name,
        "target_employee_id": target_employee_id,
        "target_employee_name": target_name,
        "target_employee_email": target_employee.email,
    }


