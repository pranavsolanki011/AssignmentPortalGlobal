from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
import sqlalchemy as sa

from modules.auth.models import Employee
from modules.onboarding.models import Candidate, CandidateTestAssignment
from modules.hat.models import QuestionAssignedToCandidate, TestAssignedToCandidate
from modules.admin_questionaire.models import QuestionBank
from modules.verification.schemas import SubmitMarksRequest, BatchSubmitMarksRequest
from modules.onboarding.services import get_candidate_log_scope
from shared.constants import ApiResponseConstants
from shared.enums import Department as DepartmentEnum


def _candidate_name(candidate: Candidate) -> str:
    return " ".join(part for part in [candidate.first_name, candidate.last_name] if part) or None


def _ensure_qa_employee(db: Session, employee_id: int) -> Employee:
    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if not employee or not employee.department or employee.department.name != DepartmentEnum.QA:
        raise HTTPException(status_code=403, detail="Only QA department can access answer verification")
    return employee


def get_pending_candidates_service(
    db: Session,
    employee_id: int,
    skip: int = 0,
    limit: int = 10,
    status: str | None = None,
    search: str | None = None,
) -> dict:
    _ensure_qa_employee(db, employee_id)

    completed_tests = (
        db.query(TestAssignedToCandidate, Candidate)
        .join(CandidateTestAssignment, CandidateTestAssignment.id == TestAssignedToCandidate.assignment_id)
        .join(Candidate, Candidate.cid == CandidateTestAssignment.candidate_id)
        .filter(
            TestAssignedToCandidate.status == "COMPLETED",
        )
        .order_by(TestAssignedToCandidate.submitted_at.desc())
        .all()
    )

    if not completed_tests:
        return {
            "items": [],
            "total": 0,
            "skip": skip,
            "limit": limit,
            "total_pages": 1,
            "counts": {"pending": 0, "graded": 0, "all": 0},
        }

    test_ids = [test.test_id for test, _ in completed_tests]

    subjective_stats = (
        db.query(
            QuestionAssignedToCandidate.test_id,
            func.count().label("total_subjective"),
            func.sum(func.cast(QuestionAssignedToCandidate.review, sa.Integer)).label("graded_subjective"),
        )
        .join(QuestionBank, QuestionBank.id == QuestionAssignedToCandidate.question_id)
        .filter(
            QuestionAssignedToCandidate.test_id.in_(test_ids),
            QuestionBank.question_type == "subjective",
        )
        .group_by(QuestionAssignedToCandidate.test_id)
        .all()
    )

    stats_by_test = {
        row.test_id: (row.total_subjective, row.graded_subjective or 0)
        for row in subjective_stats
    }

    candidates_list = []
    pending_count = 0
    graded_count = 0
    search_term = search.strip().lower() if search and search.strip() else None

    for test, candidate in completed_tests:
        total_subjective, graded_subjective = stats_by_test.get(test.test_id, (0, 0))
        if total_subjective == 0:
            continue

        item_status = "graded" if graded_subjective == total_subjective else "pending"
        if item_status == "pending":
            pending_count += 1
        else:
            graded_count += 1

        if status in ("pending", "graded") and item_status != status:
            continue

        name = _candidate_name(candidate)
        programme_name = test.programme.name if test.programme else None
        if search_term:
            if (
                search_term not in (name or "").lower()
                and search_term not in (candidate.candidate_email or "").lower()
                and search_term not in (programme_name or "").lower()
            ):
                continue

        candidates_list.append({
            "cid": candidate.cid,
            "name": name,
            "candidate_email": candidate.candidate_email,
            "programme": programme_name,
            "project": test.project.name if test.project else None,
            "test_id": test.test_id,
            "submitted_at": test.submitted_at.isoformat() if test.submitted_at else None,
            "total_subjective": total_subjective,
            "graded_subjective": graded_subjective,
            "total_marks": test.total_marks,
            "status": item_status,
            "is_flagged": test.is_flagged,
        })

    total = len(candidates_list)
    paginated = candidates_list[skip : skip + limit]
    total_pages = max(1, (total + limit - 1) // limit) if limit > 0 else 1

    return {
        "items": paginated,
        "total": total,
        "skip": skip,
        "limit": limit,
        "total_pages": total_pages,
        "counts": {
            "pending": pending_count,
            "graded": graded_count,
            "all": pending_count + graded_count,
        },
    }


def _build_candidate_answers(candidate: Candidate, test: TestAssignedToCandidate, db: Session) -> dict:
    assigned = (
        db.query(QuestionAssignedToCandidate, QuestionBank)
        .join(QuestionBank, QuestionBank.id == QuestionAssignedToCandidate.question_id)
        .filter(
            QuestionAssignedToCandidate.test_id == test.test_id,
            QuestionBank.question_type == "subjective",
        )
        .order_by(QuestionAssignedToCandidate.id.asc())
        .all()
    )

    questions = []
    for aq, question in assigned:
        questions.append({
            "question_id": question.id,
            "question": question.question,
            "question_url": question.question_url,
            "question_category": question.question_category,
            "difficulty_level": question.difficulty_level,
            "max_marks": question.marks,
            "answer_text": aq.answer_text,
            "marks_awarded": aq.marks_awarded,
        })

    return {
        "cid": candidate.cid,
        "name": _candidate_name(candidate),
        "candidate_email": candidate.candidate_email,
        "programme": test.programme.name if test.programme else None,
        "project": test.project.name if test.project else None,
        "test_id": test.test_id,
        "submitted_at": test.submitted_at.isoformat() if test.submitted_at else None,
        "total_questions": test.total_questions,
        "answered_questions": test.answered_questions,
        "total_marks": test.total_marks,
        "is_flagged": test.is_flagged,
        "questions": questions,
    }


def get_candidate_answers_by_email(db: Session, employee_id: int, email: str) -> dict:
    _ensure_qa_employee(db, employee_id)

    normalized = email.strip().lower()
    if not normalized:
        raise HTTPException(status_code=400, detail="email is required")

    candidate = db.query(Candidate).filter(
        func.lower(Candidate.candidate_email) == normalized
    ).first()
    if not candidate:
        raise HTTPException(status_code=404, detail=ApiResponseConstants.CANDIDATE_NOT_FOUND)

    test = (
        db.query(TestAssignedToCandidate)
        .join(CandidateTestAssignment, CandidateTestAssignment.id == TestAssignedToCandidate.assignment_id)
        .filter(
            CandidateTestAssignment.candidate_id == candidate.cid,
            TestAssignedToCandidate.status == "COMPLETED",
        )
        .order_by(TestAssignedToCandidate.submitted_at.desc())
        .first()
    )
    if not test:
        raise HTTPException(status_code=404, detail="Candidate has not completed any assessment")

    return _build_candidate_answers(candidate, test, db)


def submit_marks_service(db: Session, employee_id: int, payload: SubmitMarksRequest) -> dict:
    _ensure_qa_employee(db, employee_id)

    test = db.query(TestAssignedToCandidate).filter(
        TestAssignedToCandidate.test_id == payload.test_id
    ).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test attempt not found")
    if test.status != "COMPLETED":
        raise HTTPException(status_code=400, detail="Marks can only be assigned to a completed test")

    aq = db.query(QuestionAssignedToCandidate).filter(
        QuestionAssignedToCandidate.test_id == test.test_id,
        QuestionAssignedToCandidate.question_id == payload.question_id,
    ).first()
    if not aq:
        raise HTTPException(status_code=404, detail="Question not found in this assessment")

    question = db.query(QuestionBank).filter(QuestionBank.id == payload.question_id).first()
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    if question.question_type != "subjective":
        raise HTTPException(status_code=400, detail="Marks can only be assigned to subjective questions")
    if payload.marks_awarded > question.marks:
        raise HTTPException(status_code=400, detail=f"Marks cannot exceed the question maximum of {question.marks}")

    aq.marks_awarded = payload.marks_awarded
    aq.review = True
    db.flush()

    total_marks = db.query(
        func.coalesce(func.sum(QuestionAssignedToCandidate.marks_awarded), 0)
    ).filter(
        QuestionAssignedToCandidate.test_id == test.test_id,
    ).scalar()

    test.total_marks = total_marks
    db.commit()

    return {
        "test_id": test.test_id,
        "question_id": payload.question_id,
        "marks_awarded": payload.marks_awarded,
        "total_marks": total_marks,
    }


def batch_submit_marks_service(db: Session, employee_id: int, payload: BatchSubmitMarksRequest) -> dict:
    _ensure_qa_employee(db, employee_id)

    test = db.query(TestAssignedToCandidate).filter(
        TestAssignedToCandidate.test_id == payload.test_id
    ).first()
    if not test:
        raise HTTPException(status_code=404, detail="Test attempt not found")
    if test.status != "COMPLETED":
        raise HTTPException(status_code=400, detail="Marks can only be assigned to a completed test")

    for item in payload.marks:
        aq = db.query(QuestionAssignedToCandidate).filter(
            QuestionAssignedToCandidate.test_id == test.test_id,
            QuestionAssignedToCandidate.question_id == item.question_id,
        ).first()
        if not aq:
            continue
        question = db.query(QuestionBank).filter(QuestionBank.id == item.question_id).first()
        if not question or question.question_type != "subjective":
            continue
        if item.marks_awarded > question.marks:
            raise HTTPException(
                status_code=400,
                detail=f"Marks for question #{question.id} cannot exceed maximum of {question.marks}"
            )
        aq.marks_awarded = item.marks_awarded
        aq.review = True

    db.flush()

    total_marks = db.query(
        func.coalesce(func.sum(QuestionAssignedToCandidate.marks_awarded), 0)
    ).filter(
        QuestionAssignedToCandidate.test_id == test.test_id,
    ).scalar()

    test.total_marks = total_marks
    db.commit()

    return {
        "test_id": test.test_id,
        "total_marks": total_marks,
        "updated_count": len(payload.marks),
    }


def get_pending_paper_count_service(db: Session, employee_id: int) -> int:
    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if not employee or not employee.department:
        return 0

    query = (
        db.query(QuestionAssignedToCandidate.test_id)
        .join(TestAssignedToCandidate, TestAssignedToCandidate.test_id == QuestionAssignedToCandidate.test_id)
        .join(QuestionBank, QuestionBank.id == QuestionAssignedToCandidate.question_id)
        .filter(
            TestAssignedToCandidate.status == "COMPLETED",
            QuestionBank.question_type == "subjective",
            QuestionAssignedToCandidate.review.is_(False),
        )
    )

    if employee.department.name != DepartmentEnum.QA:
        _, scoped_ids, _ = get_candidate_log_scope(db, employee_id)
        if not scoped_ids:
            return 0
        query = (
            query.join(
                CandidateTestAssignment,
                CandidateTestAssignment.id == TestAssignedToCandidate.assignment_id,
            )
            .join(Candidate, Candidate.cid == CandidateTestAssignment.candidate_id)
            .filter(Candidate.employee_id.in_(scoped_ids))
        )

    return query.distinct().count()

