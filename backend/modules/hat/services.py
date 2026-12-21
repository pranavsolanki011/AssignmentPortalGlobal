from pathlib import Path
from tempfile import NamedTemporaryFile
from io import StringIO
import asyncio
from concurrent.futures import ThreadPoolExecutor
import csv
import json
import logging
import os
import time

logger = logging.getLogger(__name__)

from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session, joinedload

import core.gcs as gcs
from core.config import settings
from modules.hat.utils import verify_candidate_face
from modules.hat.models import QuestionAssignedToCandidate, TestAssignedToCandidate, TestViolation
from modules.hat.schemas import SubmitAnswerRequest, SubmitTestRequest, ViolationRequest, ResultsQueryParams
from modules.auth.models import Programme, Project, ProjectCategory
from modules.onboarding.models import Candidate, CandidateTestAssignment
from modules.onboarding.services import get_candidate_log_scope, get_visible_programmes_and_projects
from shared.constants import ApiResponseConstants
from shared.enums import Department as DepartmentEnum
from modules.admin_questionaire.models import QuestionBank
from sqlalchemy import and_, case, exists, or_
from sqlalchemy.sql import func
from collections import defaultdict
import random

DEFAULT_PASS_MARK = 60


def _finalize_test_attempt(
    db: Session,
    candidate,
    assignment,
    assessment: TestAssignedToCandidate,
    *,
    is_flagged: bool = False,
    auto_submitted: bool = False,
) -> None:
    """Compute final marks/answered count and mark the attempt, assignment, and candidate completed."""
    total_marks = db.query(
        func.coalesce(func.sum(QuestionAssignedToCandidate.marks_awarded), 0)
    ).filter(
        QuestionAssignedToCandidate.test_id == assessment.test_id,
    ).scalar()

    answered_count = db.query(QuestionAssignedToCandidate).filter(
        QuestionAssignedToCandidate.test_id == assessment.test_id,
        QuestionAssignedToCandidate.answer_text.isnot(None),
    ).count()

    assessment.answered_questions = answered_count
    assessment.total_marks = total_marks
    assessment.status = "COMPLETED"
    if is_flagged:
        assessment.is_flagged = True
    if auto_submitted:
        assessment.auto_submitted = True
    assessment.submitted_at = func.now()

    if assignment:
        assignment.status = "COMPLETED"
        assignment.test_completion_at = func.now()


def resolve_candidate_and_test(
    db: Session,
    candidate_token: str,
) -> tuple[Candidate | None, CandidateTestAssignment | None, TestAssignedToCandidate | None]:
    """Resolve candidate, project test assignment, and test attempt from candidate token."""
    assignment = (
        db.query(CandidateTestAssignment)
        .filter(CandidateTestAssignment.test_token == candidate_token)
        .first()
    )
    if not assignment:
        return None, None, None

    return assignment.candidate, assignment, assignment.test


async def create_candidate_assessment(
    db: Session,
    assignment_id: int,
    questions: list[QuestionBank],
) -> TestAssignedToCandidate:
    assessment = TestAssignedToCandidate(
        assignment_id=assignment_id,
        total_questions=len(questions),
    )
    db.add(assessment)
    db.flush()

    assessment_questions = [
        QuestionAssignedToCandidate(test_id=assessment.test_id, question_id=question.id)
        for question in questions
    ]
    db.add_all(assessment_questions)
    db.commit()
    db.refresh(assessment)
    return assessment


def get_test_config_service(db: Session, candidate_token: str):
    """Return pre-start test settings (duration + question count) for a candidate.

    Values are resolved from the candidate's project/process configuration so the
    start screen matches exactly what the assessment will use.
    """
    if not candidate_token:
        raise HTTPException(status_code=400, detail="candidate_token is required")

    candidate, assignment, existing_assessment = resolve_candidate_and_test(db, candidate_token)
    if not candidate:
        raise HTTPException(status_code=404, detail=ApiResponseConstants.CANDIDATE_NOT_FOUND)

    project_id = assignment.project_id
    project = db.query(Project).filter(Project.id == project_id).first() if project_id else None
    programme_id = project.programme_id if project else None

    total_questions = getattr(project, "total_questions", None) if project else None
    if not total_questions and existing_assessment:
        total_questions = existing_assessment.total_questions
    total_questions = max(1, int(total_questions or 10))

    duration_minutes = getattr(project, "test_duration_minutes", None) if project else None
    duration_minutes = max(1, int(duration_minutes or 15))

    return {
        "total_questions": total_questions,
        "duration_minutes": duration_minutes,
        "duration_seconds": duration_minutes * 60,
        "programme_id": programme_id,
        "programme_name": project.programme.name if project and project.programme else None,
        "project_id": project_id,
        "project_name": project.name if project else None,
    }


async def get_test_questions_service(db: Session, candidate_token: str, limit: int = 10):
    if not candidate_token:
        raise HTTPException(status_code=400, detail="candidate_token is required")

    candidate, assignment, existing_assessment = resolve_candidate_and_test(db, candidate_token)
    if not candidate:
        raise HTTPException(status_code=404, detail=ApiResponseConstants.CANDIDATE_NOT_FOUND)

    if (assignment and assignment.status == "COMPLETED") or (
        existing_assessment and existing_assessment.status == "COMPLETED"
    ):
        raise HTTPException(
            status_code=400,
            detail="Your response has been recorded. You cannot retake the assessment.",
        )

    if existing_assessment and existing_assessment.status == "IN_PROGRESS":
        _finalize_test_attempt(
            db,
            candidate,
            assignment,
            existing_assessment,
            is_flagged=True,
            auto_submitted=True,
        )

        db.add(TestViolation(
            test_attempt_id=existing_assessment.test_id,
            violation_type="page_refresh",
            violation_count=1,
        ))

        db.commit()

        raise HTTPException(
            status_code=400,
            detail="Your test was terminated because the page was refreshed. Retaking is not allowed.",
        )

    project_id = assignment.project_id
    project = db.query(Project).filter(Project.id == project_id).first() if project_id else None
    programme_id = project.programme_id if project else None

    # Determine question count and duration from project settings, falling back to defaults
    project_question_count = getattr(project, "total_questions", None) if project else None
    req_limit = max(1, int(project_question_count or limit or 10))

    duration_minutes = getattr(project, "test_duration_minutes", None) if project else None
    duration_minutes = int(duration_minutes) if duration_minutes else 15
    duration_seconds = duration_minutes * 60

    # Check if category-wise question weightage is configured for this project
    project_categories = []
    if project_id:
        project_categories = (
            db.query(ProjectCategory)
            .filter(ProjectCategory.project_id == project_id)
            .all()
        )

    configured_cats = [c for c in project_categories if c.weightage is not None]
    total_configured_weight = sum(c.weightage for c in configured_cats) if configured_cats else 0.0
    use_category_weightage = bool(configured_cats and total_configured_weight > 0)

    selected = []
    selected_ids = set()

    if use_category_weightage:
        # =========================================================================
        # WEIGHTED CATEGORY QUESTION DISTRIBUTION
        # =========================================================================
        zero_weight_cats = {
            c.category_name.strip().lower()
            for c in configured_cats
            if (c.weightage or 0) <= 0
        }
        eligible_cats = [
            c for c in configured_cats
            if (c.weightage or 0) > 0
        ]

        # Calculate category question targets using Largest Remainder Method (Hamilton Method)
        cat_targets = {}
        if eligible_cats:
            norm_weight_sum = sum(c.weightage for c in eligible_cats)
            base_sum = 0
            remainders = []

            for c in eligible_cats:
                c_norm = c.category_name.strip().lower()
                exact_count = req_limit * (c.weightage / norm_weight_sum)
                base_count = int(exact_count)
                rem = exact_count - base_count
                cat_targets[c_norm] = base_count
                base_sum += base_count
                remainders.append((rem, c.weightage, c_norm))

            # Distribute deficit to categories with largest remainders
            deficit = req_limit - base_sum
            remainders.sort(key=lambda x: (x[0], x[1]), reverse=True)
            for i in range(min(deficit, len(remainders))):
                cat_targets[remainders[i][2]] += 1

        # Query all active questions for this project
        available_pool = (
            db.query(QuestionBank)
            .options(joinedload(QuestionBank.category))
            .filter(
                QuestionBank.is_active.is_(True),
                QuestionBank.project_id == project_id,
            )
            .all()
        )

        # Bucket questions by category (excluding 0% weightage categories)
        cat_buckets = defaultdict(list)
        for q in available_pool:
            q_cat = (q.question_category or "").strip().lower()
            if q_cat in zero_weight_cats:
                continue
            cat_buckets[q_cat].append(q)

        # Shuffle each category bucket for randomized selection
        for cat_name in cat_buckets:
            random.shuffle(cat_buckets[cat_name])

        # Step 1: Pick target questions for each eligible category
        for c in eligible_cats:
            c_norm = c.category_name.strip().lower()
            target = cat_targets.get(c_norm, 0)
            avail = cat_buckets.get(c_norm, [])
            to_pick = avail[:target]
            cat_buckets[c_norm] = avail[target:]
            for q in to_pick:
                selected.append(q)
                selected_ids.add(q.id)

        # Step 2: Shortage redistribution among other eligible categories
        if len(selected) < req_limit:
            eligible_cat_names = [c.category_name.strip().lower() for c in eligible_cats]
            weight_map = {c.category_name.strip().lower(): c.weightage for c in eligible_cats}
            # Prioritize categories with higher weightage
            eligible_cat_names.sort(key=lambda name: weight_map.get(name, 0), reverse=True)

            while len(selected) < req_limit:
                picked_in_cycle = False
                for c_norm in eligible_cat_names:
                    if len(selected) >= req_limit:
                        break
                    avail = cat_buckets.get(c_norm, [])
                    if avail:
                        q = avail.pop(0)
                        if q.id not in selected_ids:
                            selected.append(q)
                            selected_ids.add(q.id)
                            picked_in_cycle = True
                if not picked_in_cycle:
                    break

        # Step 3: Safety fill from any remaining eligible pool (strictly excluding 0% categories)
        if len(selected) < req_limit:
            fallback_pool = [
                q for q in available_pool
                if q.id not in selected_ids
                and (q.question_category or "").strip().lower() not in zero_weight_cats
            ]
            random.shuffle(fallback_pool)
            for q in fallback_pool:
                if len(selected) >= req_limit:
                    break
                selected.append(q)
                selected_ids.add(q.id)

        # Shuffle final selected questions for randomized presentation
        random.shuffle(selected)

    else:
        # =========================================================================
        # DEFAULT (UNCONFIGURED): EQUAL ROUND-ROBIN DISTRIBUTION
        # =========================================================================
        easy_count = int(req_limit * 0.5)
        medium_count = int(req_limit * 0.3)
        hard_count = req_limit - easy_count - medium_count

        difficulty_quotas = [
            ('easy', easy_count),
            ('medium', medium_count),
            ('hard', hard_count),
        ]

        # Step 1: For each difficulty, select questions maximizing category distribution
        for diff, target_count in difficulty_quotas:
            if target_count <= 0:
                continue

            available_candidates = (
                db.query(QuestionBank)
                .options(joinedload(QuestionBank.category))
                .filter(
                    QuestionBank.is_active.is_(True),
                    QuestionBank.difficulty_level.ilike(diff),
                    QuestionBank.project_id == project_id,
                )
                .all()
            )

            # Exclude questions already selected
            available_candidates = [q for q in available_candidates if q.id not in selected_ids]
            random.shuffle(available_candidates)

            # Group by category (handling None/empty categories as a fallback group)
            cat_buckets = defaultdict(list)
            for q in available_candidates:
                cat_buckets[q.question_category or "__uncategorized__"].append(q)

            # Round-robin selection across distinct categories to maximize category coverage
            diff_selected = []
            categories = list(cat_buckets.keys())
            random.shuffle(categories)

            while len(diff_selected) < target_count and categories:
                next_categories = []
                for cat in categories:
                    if len(diff_selected) >= target_count:
                        break
                    if cat_buckets[cat]:
                        picked = cat_buckets[cat].pop()
                        diff_selected.append(picked)
                        selected_ids.add(picked.id)
                        if cat_buckets[cat]:
                            next_categories.append(cat)
                categories = next_categories

            selected.extend(diff_selected)

        # Step 2: Fallback fill if some difficulty quotas couldn't be fully satisfied
        if len(selected) < req_limit:
            remaining_pool = (
                db.query(QuestionBank)
                .options(joinedload(QuestionBank.category))
                .filter(
                    QuestionBank.is_active.is_(True),
                    QuestionBank.project_id == project_id,
                )
                .all()
            )
            remaining_pool = [q for q in remaining_pool if q.id not in selected_ids]
            random.shuffle(remaining_pool)

            # Also group fallback pool by category to maintain maximum category spread
            fill_buckets = defaultdict(list)
            for q in remaining_pool:
                fill_buckets[q.question_category or "__uncategorized__"].append(q)

            fill_cats = list(fill_buckets.keys())
            random.shuffle(fill_cats)

            while len(selected) < req_limit and fill_cats:
                next_fill_cats = []
                for cat in fill_cats:
                    if len(selected) >= req_limit:
                        break
                    if fill_buckets[cat]:
                        picked = fill_buckets[cat].pop()
                        selected.append(picked)
                        selected_ids.add(picked.id)
                        if fill_buckets[cat]:
                            next_fill_cats.append(cat)
                fill_cats = next_fill_cats

    if not existing_assessment:
        assessment = await create_candidate_assessment(
            db,
            assignment_id=assignment.id,
            questions=selected,
        )
        assignment.status = "IN_PROGRESS"
        db.commit()

    result = []
    for q in selected:
        result.append({
            "id": q.id,
            "question": q.question,
            "question_url": q.question_url,
            "question_type": q.question_type,
            "options": q.options,
            "difficulty_level": q.difficulty_level,
            "programme_id": q.programme_id,
            "project_id": q.project_id,
            "answer": "",
        })
    return {
        "questions": result,
        "current_index": 0,
        "total_questions": len(result),
        "duration_seconds": duration_seconds,
        "duration_minutes": duration_minutes,
    }


def _cleanup_temp_files(*paths: str) -> None:
    """Best-effort removal of temporary files left by face verification."""
    for path in paths:
        try:
            os.unlink(path)
        except OSError:
            pass


def _resolve_candidate_photo(photo_ref: str | None) -> tuple[str | None, bool]:
    """Locate a candidate photo locally (legacy) or download it from GCS.

    Returns ``(path, is_temp)`` where ``is_temp`` is True when the returned
    path is a temporary file the caller must delete after use.
    """
    if not photo_ref or photo_ref.startswith("data:"):
        return None, False

    backend_root = Path(__file__).resolve().parents[2]
    local_path = Path(photo_ref)
    if not local_path.is_absolute():
        local_path = backend_root / local_path

    if local_path.exists():
        return str(local_path), False

    if photo_ref.startswith("/uploads/"):
        legacy_path = backend_root / photo_ref.lstrip("/")
        if legacy_path.exists():
            return str(legacy_path), False
        tmp_path = Path(gcs.local_media_dir()) / photo_ref.lstrip("/uploads/")
        if tmp_path.exists():
            return str(tmp_path), False

    object_key = photo_ref
    if object_key.startswith("/uploads/"):
        object_key = object_key[len("/uploads/"):]
    elif object_key.startswith("uploads/"):
        object_key = object_key[len("uploads/"):]

    data = gcs.download_bytes(object_key)
    if data is None:
        return None, False

    suffix = os.path.splitext(object_key)[1] or ".jpg"
    with NamedTemporaryFile(delete=False, suffix=suffix) as registered_file:
        registered_file.write(data)
        return registered_file.name, True


async def verify_candidate_face_service(
    db: Session,
    cid: int,
    token: str,
    image: UploadFile,
) -> dict:
    candidate = db.query(Candidate).filter(Candidate.cid == cid).first()

    if not candidate:
        raise HTTPException(status_code=404, detail=ApiResponseConstants.CANDIDATE_NOT_FOUND)

    # Validate token against active assignment token
    assignment = (
        db.query(CandidateTestAssignment)
        .filter(
            CandidateTestAssignment.candidate_id == cid,
            CandidateTestAssignment.test_token == token,
        )
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail=ApiResponseConstants.CANDIDATE_NOT_FOUND)

    if not candidate.candidate_photo:
        raise HTTPException(status_code=400, detail="Candidate image not found")

    with NamedTemporaryFile(delete=False, suffix=".jpg") as webcam_file:
        webcam_file.write(await image.read())
        webcam_image_path = webcam_file.name

    registered_image_path, registered_is_temp = _resolve_candidate_photo(candidate.candidate_photo)

    if registered_image_path is None:
        _cleanup_temp_files(webcam_image_path)
        raise HTTPException(status_code=400, detail="Candidate image file not found")

    try:
        result = verify_candidate_face(
            registered_image_path=registered_image_path,
            webcam_image_path=webcam_image_path,
        )
    finally:
        _cleanup_temp_files(webcam_image_path)
        if registered_is_temp:
            _cleanup_temp_files(registered_image_path)

    if not result.get("verified"):
        raise HTTPException(status_code=400, detail=ApiResponseConstants.FACE_VERIFICATION_FAILED)

    return result


async def submit_single_answer_service(db: Session, body: SubmitAnswerRequest) -> dict:
    if not body.candidate_token:
        raise HTTPException(status_code=400, detail="candidate_token is required")

    candidate, assignment, assessment = resolve_candidate_and_test(db, body.candidate_token)
    if not candidate:
        raise HTTPException(status_code=404, detail=ApiResponseConstants.CANDIDATE_NOT_FOUND)

    if not assessment or assessment.status != "IN_PROGRESS":
        raise HTTPException(status_code=404, detail="No active assessment found")

    aq = db.query(QuestionAssignedToCandidate).filter(
        QuestionAssignedToCandidate.test_id == assessment.test_id,
        QuestionAssignedToCandidate.question_id == body.question_id,
    ).first()
    if not aq:
        raise HTTPException(status_code=404, detail="Question not found in this assessment")

    aq.answer_text = body.answer
    aq.submitted_at = func.now()

    question = db.query(QuestionBank).filter(QuestionBank.id == body.question_id).first()
    if question and question.question_type == "objective":
        aq.review = True
        if question.correct_answer:
            if body.answer == question.correct_answer:
                aq.is_correct = True
                aq.marks_awarded = question.marks or 1
            else:
                aq.is_correct = False
                aq.marks_awarded = 0
        else:
            aq.marks_awarded = 0

    answered_count = db.query(QuestionAssignedToCandidate).filter(
        QuestionAssignedToCandidate.test_id == assessment.test_id,
        QuestionAssignedToCandidate.answer_text.isnot(None),
    ).count()
    assessment.answered_questions = answered_count

    db.commit()
    db.refresh(assessment)

    return {
        "test_id": assessment.test_id,
        "question_id": body.question_id,
        "answered_questions": assessment.answered_questions,
        "total_questions": assessment.total_questions,
    }


async def complete_test_service(db: Session, body: SubmitTestRequest) -> dict:
    if not body.candidate_token:
        raise HTTPException(status_code=400, detail="candidate_token is required")

    candidate, assignment, assessment = resolve_candidate_and_test(db, body.candidate_token)
    if not candidate:
        raise HTTPException(status_code=404, detail=ApiResponseConstants.CANDIDATE_NOT_FOUND)

    if not assessment:
        raise HTTPException(status_code=404, detail="No active assessment found")

    if assessment.status == "COMPLETED" and assessment.auto_submitted:
        # Auto-submit (e.g. violation threshold) may finalize the attempt before finishTest() arrives.
        changed = False
        if assignment:
            if assignment.status != "COMPLETED":
                assignment.status = "COMPLETED"
                changed = True
            if not assignment.test_completion_at:
                assignment.test_completion_at = assessment.submitted_at or func.now()
                changed = True
        if changed:
            db.commit()
        return {
            "total_questions": assessment.total_questions,
            "answered_questions": assessment.answered_questions,
            "total_marks": assessment.total_marks,
        }

    if assessment.status != "IN_PROGRESS":
        raise HTTPException(status_code=404, detail="No active assessment found")

    _finalize_test_attempt(db, candidate, assignment, assessment)

    db.commit()
    db.refresh(assessment)

    return {
        "total_questions": assessment.total_questions,
        "answered_questions": assessment.answered_questions,
        "total_marks": assessment.total_marks,
    }


# ── Violation / Proctoring Services ──────────────────────────────

MAX_VIOLATION_THRESHOLD = 3  # configurable threshold


async def record_violation_service(
    db: Session, candidate_token: str, body: ViolationRequest
) -> dict:
    """Record a proctoring violation and auto-submit+flag if threshold reached."""
    if not candidate_token:
        raise HTTPException(status_code=400, detail="candidate_token is required")

    candidate, assignment, assessment = resolve_candidate_and_test(db, candidate_token)
    if not candidate:
        raise HTTPException(status_code=404, detail=ApiResponseConstants.CANDIDATE_NOT_FOUND)

    if not assessment:
        raise HTTPException(status_code=404, detail="No assessment found")

    # If already auto-submitted, accept silently but don't re-process
    if assessment.auto_submitted:
        return {
            "test_id": assessment.test_id,
            "violation_count": body.count,
            "flagged": True,
            "auto_submitted": True,
            "message": "Attempt already auto-submitted",
        }

    # Server-side debounce: skip if same type was recorded < 1 second ago
    from datetime import datetime, timedelta, timezone

    last_same = (
        db.query(TestViolation)
        .filter(
            TestViolation.test_attempt_id == assessment.test_id,
            TestViolation.violation_type == body.type,
        )
        .order_by(TestViolation.occurred_at.desc())
        .first()
    )
    if last_same and last_same.occurred_at:
        # Make both tz-aware for comparison
        last_ts = last_same.occurred_at
        if last_ts.tzinfo is None:
            last_ts = last_ts.replace(tzinfo=timezone.utc)
        if (datetime.now(timezone.utc) - last_ts).total_seconds() < 1:
            return {
                "test_id": assessment.test_id,
                "violation_count": body.count,
                "flagged": assessment.is_flagged,
                "auto_submitted": assessment.auto_submitted,
                "message": "Debounced — duplicate violation ignored",
            }

    # Persist the violation
    violation = TestViolation(
        test_attempt_id=assessment.test_id,
        violation_type=body.type,
        violation_count=body.count,
    )
    db.add(violation)

    # Check threshold and auto-submit if exceeded
    if body.count >= MAX_VIOLATION_THRESHOLD and not assessment.auto_submitted:
        _finalize_test_attempt(
            db,
            candidate,
            assignment,
            assessment,
            is_flagged=True,
            auto_submitted=True,
        )

    db.commit()

    return {
        "test_id": assessment.test_id,
        "violation_count": body.count,
        "flagged": assessment.is_flagged,
        "auto_submitted": assessment.auto_submitted,
    }


async def get_violations_service(
    db: Session,
    test_id: int,
    attempt_id: int,
    employee_id: int | None = None,
) -> list:
    """List all violations for a given attempt.

    When ``employee_id`` is provided, enforces the same TA scope used by
    results/video so TAs only see attempts for candidates they own.
    """
    assessment = (
        db.query(TestAssignedToCandidate)
        .filter(TestAssignedToCandidate.test_id == attempt_id)
        .first()
    )
    if not assessment or assessment.test_id != test_id:
        raise HTTPException(status_code=404, detail="Test attempt not found")

    if employee_id is not None:
        current_employee, scoped_ids, _ = get_candidate_log_scope(db, employee_id)
        if not current_employee:
            raise HTTPException(status_code=404, detail="Employee not found")
        candidate = db.query(Candidate).filter(Candidate.cid == assessment.candidate_id).first()
        if not candidate:
            raise HTTPException(status_code=404, detail="Candidate not found")
        if current_employee.department and current_employee.department.name == DepartmentEnum.TA:
            in_scope = (
                candidate.employee_id in scoped_ids
                if scoped_ids
                else candidate.employee_id == employee_id
            )
            if not in_scope:
                raise HTTPException(status_code=403, detail="Not authorized to view these violations")

    violations = (
        db.query(TestViolation)
        .filter(TestViolation.test_attempt_id == attempt_id)
        .order_by(TestViolation.occurred_at.asc())
        .all()
    )
    return [
        {
            "id": v.id,
            "test_attempt_id": v.test_attempt_id,
            "violation_type": v.violation_type,
            "violation_count": v.violation_count,
            "occurred_at": str(v.occurred_at) if v.occurred_at else None,
        }
        for v in violations
    ]


# ── Test Video Recording Services ───────────────────────────────


def _video_chunk_seq(object_key: str) -> int:
    """Extract the zero-padded sequence number from a chunk object key."""
    stem = os.path.splitext(os.path.basename(object_key))[0]
    try:
        return int(stem)
    except ValueError:
        return 0


def _ebml_read_vint(data: bytes, pos: int) -> tuple[int, bool, int, int]:
    """Read an EBML/Matroska sized value (VINT).

    Returns ``(value, unknown, vint_len, next_pos)``. ``unknown`` is True when
    all payload bits are 1, meaning the element runs until the next sibling.
    """
    first = data[pos]
    marker = 0x80
    vint_len = 1
    while vint_len <= 8 and not (first & marker):
        marker >>= 1
        vint_len += 1
    if vint_len > 8:
        raise ValueError("Invalid EBML VINT")

    payload_bits = 7 * vint_len
    value = first & (marker - 1)
    for i in range(1, vint_len):
        value = (value << 8) | data[pos + i]

    unknown = value == (1 << payload_bits) - 1
    return value, unknown, vint_len, pos + vint_len


def _ebml_id_len(first_byte: int) -> int:
    """Number of bytes a top-level EBML element ID occupies."""
    marker = 0x80
    length = 1
    while length <= 4 and not (first_byte & marker):
        marker >>= 1
        length += 1
    return length


def _split_webm_chunk(chunk: bytes) -> tuple[bytes | None, list[bytes]]:
    """Split a MediaRecorder webm segment into ``(header, clusters)``.

    ``header`` is the EBML header + Segment header + pre-Cluster elements of the
    *first* segment, with the Segment size rewritten to "unknown" so more
    clusters can be appended inside it. For later segments only the Cluster
    bodies are meaningful; their own duplicated headers are discarded.

    Returns ``(None, [chunk])`` when the segment does not look like an expected
    webm structure, so callers can fall back to a plain byte join.
    """
    if not chunk or len(chunk) < 12:
        return None, [chunk] if chunk else []

    try:
        if chunk[0] != 0x1A or chunk[1] != 0x45:
            return None, [chunk]

        # EBML header element
        pos = 0
        id_len = _ebml_id_len(chunk[pos])
        if int.from_bytes(chunk[pos:pos + id_len], "big") != 0x1A45DFA3:
            return None, [chunk]
        size, _, size_len, pos = _ebml_read_vint(chunk, pos + id_len)
        ebml_end = pos + size
        if ebml_end < 0 or ebml_end >= len(chunk):
            return None, [chunk]

        # Segment element
        pos = ebml_end
        id_len = _ebml_id_len(chunk[pos])
        if int.from_bytes(chunk[pos:pos + id_len], "big") != 0x18538067:
            return None, [chunk]
        seg_size, seg_unknown, seg_size_len, seg_body = _ebml_read_vint(chunk, pos + id_len)
        seg_end = len(chunk) if seg_unknown else seg_body + seg_size

        # Walk top-level Segment children collecting Cluster byte ranges.
        clusters: list[bytes] = []
        first_cluster_start: int | None = None
        cursor = seg_body
        while cursor < seg_end and cursor < len(chunk) - 1:
            id_len = _ebml_id_len(chunk[cursor])
            elem_id = int.from_bytes(chunk[cursor:cursor + id_len], "big")
            elem_size, unknown, _, body = _ebml_read_vint(chunk, cursor + id_len)
            elem_end = len(chunk) if unknown else body + elem_size
            if elem_id == 0x1F43B675:  # Cluster
                if first_cluster_start is None:
                    first_cluster_start = cursor
                clusters.append(chunk[cursor:elem_end])
            if elem_end <= cursor:
                break
            cursor = elem_end

        if not clusters or first_cluster_start is None:
            return None, [chunk]

        # Rewrite the first segment's Segment size VINT to "unknown" so the extra
        # clusters land inside the same Segment element.
        seg_vint_start = seg_body - seg_size_len
        if seg_unknown:
            head = chunk[:first_cluster_start]
        else:
            first_byte = (0x80 >> (seg_size_len - 1)) | ((0x80 >> (seg_size_len - 1)) - 1)
            unknown_size = bytes([first_byte]) + b"\xff" * (seg_size_len - 1)
            head = chunk[:seg_vint_start] + unknown_size + chunk[seg_body:first_cluster_start]

        return head, clusters
    except Exception as exc:
        logger.warning(f"Failed to parse EBML structure in webm chunk ({len(chunk)} bytes): {exc}")
        return None, [chunk]


def _concat_webm_chunks(chunks: list[bytes]) -> bytes:
    """Join MediaRecorder webm segments into one playable webm, not a broken file.

    MediaRecorder emits each ~30s timeslice as a *self-contained* webm (its own
    EBML header, Tracks and Segment). Naively byte-joining those yields a file
    that only plays the first segment. Here the first segment keeps its header
    while every segment's Cluster bodies (which carry the actual frames) are
    appended inside that one Segment element.
    """
    valid_chunks = [c for c in chunks if c and len(c) > 0]
    if not valid_chunks:
        return b""
    if len(valid_chunks) == 1:
        return valid_chunks[0]

    try:
        head, clusters = _split_webm_chunk(valid_chunks[0])
        if head is None:
            return b"".join(valid_chunks)

        for chunk in valid_chunks[1:]:
            try:
                _, extra_clusters = _split_webm_chunk(chunk)
                clusters.extend(extra_clusters)
            except Exception as chunk_exc:
                logger.warning(f"Error extracting clusters from chunk: {chunk_exc}")
                clusters.append(chunk)

        return head + b"".join(clusters)
    except Exception as exc:
        logger.error(f"Fallback to binary concatenation due to error: {exc}")
        return b"".join(valid_chunks)


async def save_test_video_chunk(
    db: Session,
    candidate_token: str,
    seq: int,
    video: UploadFile,
) -> dict:
    """Persist one webm segment for a candidate's test.

    The test is recorded client-side as a series of ~30s webm segments. Each
    segment is uploaded here and stored under ``test_videos/{test_id}/{seq}.webm``
    (GCS in production, local ``uploads/`` elsewhere). Segments are byte-joined
    in order when a reviewer later streams the full video.
    """
    if not candidate_token:
        raise HTTPException(status_code=400, detail="candidate_token is required")

    candidate, assignment, assessment = resolve_candidate_and_test(db, candidate_token)
    if not candidate:
        raise HTTPException(status_code=404, detail=ApiResponseConstants.CANDIDATE_NOT_FOUND)

    if not assessment:
        raise HTTPException(status_code=404, detail="No assessment found")

    data = await video.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty video chunk")

    # Always ensure trailing slash in directory prefix to avoid GCS prefix collisions
    prefix = f"{settings.GCS_VIDEOS_PREFIX}/{assessment.test_id}/"
    object_key = f"{prefix}{int(seq):04d}.webm"

    if not gcs.upload_bytes(object_key, data, "video/webm"):
        filepath = os.path.join(gcs.local_media_dir(), prefix, f"{int(seq):04d}.webm")
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        with open(filepath, "wb") as f:
            f.write(data)

    assessment.video_path = prefix
    db.commit()
    db.refresh(assessment)

    return {
        "test_id": assessment.test_id,
        "seq": int(seq),
        "stored": True,
    }


_VIDEO_CACHE: dict[int, tuple[float, bytes]] = {}
_VIDEO_CACHE_MAX_ENTRIES = 5
_VIDEO_CACHE_TTL_SECONDS = 600.0  # 10 minutes


def _prune_video_cache():
    now = time.time()
    expired = [k for k, (cached_at, _) in _VIDEO_CACHE.items() if now - cached_at > _VIDEO_CACHE_TTL_SECONDS]
    for k in expired:
        _VIDEO_CACHE.pop(k, None)
    while len(_VIDEO_CACHE) > _VIDEO_CACHE_MAX_ENTRIES:
        oldest = min(_VIDEO_CACHE.keys(), key=lambda k: _VIDEO_CACHE[k][0])
        _VIDEO_CACHE.pop(oldest, None)


async def stream_test_video_progress(db: Session, employee_id: int, test_id: int):
    """Stream real-time SSE progress events while downloading and stitching video chunks."""
    current_employee, scoped_ids, _ = get_candidate_log_scope(db, employee_id)
    if not current_employee:
        yield f"data: {json.dumps({'type': 'error', 'message': 'Employee not found'})}\n\n"
        return

    assessment = (
        db.query(TestAssignedToCandidate)
        .filter(TestAssignedToCandidate.test_id == test_id)
        .first()
    )
    if not assessment or not assessment.video_path:
        yield f"data: {json.dumps({'type': 'error', 'message': 'No recording available for this test'})}\n\n"
        return

    candidate = db.query(Candidate).filter(Candidate.cid == assessment.candidate_id).first()
    if not candidate:
        yield f"data: {json.dumps({'type': 'error', 'message': 'Candidate not found'})}\n\n"
        return

    if current_employee.department and current_employee.department.name == DepartmentEnum.TA:
        in_scope = candidate.employee_id in scoped_ids if scoped_ids else candidate.employee_id == employee_id
        if not in_scope:
            yield f"data: {json.dumps({'type': 'error', 'message': 'Not authorized to view this recording'})}\n\n"
            return

    _prune_video_cache()
    if test_id in _VIDEO_CACHE:
        yield f"data: {json.dumps({'type': 'ready', 'cached': True, 'total': 0, 'completed': 0, 'percent': 100})}\n\n"
        return

    video_path = assessment.video_path.rstrip("/") + "/"
    keys = gcs.list_object_keys(video_path)
    keys = [k for k in keys if k.startswith(video_path)]
    if not keys:
        yield f"data: {json.dumps({'type': 'error', 'message': 'No recording clips found'})}\n\n"
        return

    total = len(keys)
    yield f"data: {json.dumps({'type': 'start', 'total': total, 'completed': 0, 'percent': 0})}\n\n"

    loop = asyncio.get_running_loop()
    queue = asyncio.Queue()

    def _worker_download(key: str):
        try:
            data = gcs.download_bytes(key)
            loop.call_soon_threadsafe(queue.put_nowait, (key, data, None))
        except Exception as exc:
            loop.call_soon_threadsafe(queue.put_nowait, (key, None, str(exc)))

    workers = min(12, total)
    executor = ThreadPoolExecutor(max_workers=workers)
    for key in keys:
        executor.submit(_worker_download, key)

    parts: dict[str, bytes] = {}
    completed = 0
    while completed < total:
        key, data, err = await queue.get()
        completed += 1
        if data is not None:
            parts[key] = data
        pct = int(completed * 100 / total)
        chunk_name = os.path.basename(key)
        yield f"data: {json.dumps({'type': 'progress', 'completed': completed, 'total': total, 'percent': pct, 'chunk': chunk_name})}\n\n"

    executor.shutdown(wait=False)

    if not parts:
        yield f"data: {json.dumps({'type': 'error', 'message': 'Failed to download recording chunks'})}\n\n"
        return

    yield f"data: {json.dumps({'type': 'stitching', 'total': total, 'completed': total, 'percent': 100})}\n\n"

    ordered_keys = sorted(parts.keys(), key=_video_chunk_seq)
    chunks = [parts[k] for k in ordered_keys]
    combined = _concat_webm_chunks(chunks)
    if not combined:
        yield f"data: {json.dumps({'type': 'error', 'message': 'Failed to stitch video chunks'})}\n\n"
        return

    _VIDEO_CACHE[test_id] = (time.time(), combined)
    yield f"data: {json.dumps({'type': 'ready', 'total': total, 'completed': total, 'percent': 100})}\n\n"


def get_test_video(db: Session, employee_id: int, test_id: int) -> bytes:
    """Stream the full recorded test video for a reviewer.

    Enforces the same TA scope rules used by ``get_results_service``: a TA can
    only view recordings of candidates in their own scope.
    """
    current_employee, scoped_ids, _ = get_candidate_log_scope(db, employee_id)
    if not current_employee:
        raise HTTPException(status_code=404, detail="Employee not found")

    assessment = (
        db.query(TestAssignedToCandidate)
        .filter(TestAssignedToCandidate.test_id == test_id)
        .first()
    )
    if not assessment or not assessment.video_path:
        raise HTTPException(status_code=404, detail="No recording available for this test")

    candidate = db.query(Candidate).filter(Candidate.cid == assessment.candidate_id).first()
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")

    if current_employee.department and current_employee.department.name == DepartmentEnum.TA:
        in_scope = candidate.employee_id in scoped_ids if scoped_ids else candidate.employee_id == employee_id
        if not in_scope:
            raise HTTPException(status_code=403, detail="Not authorized to view this recording")

    _prune_video_cache()
    if test_id in _VIDEO_CACHE:
        return _VIDEO_CACHE[test_id][1]

    video_path = assessment.video_path.rstrip("/") + "/"
    raw_parts = gcs.download_prefix(video_path)
    # Strictly isolate chunks belonging to this specific test directory
    parts = {k: v for k, v in raw_parts.items() if k.startswith(video_path)}
    if not parts:
        raise HTTPException(status_code=404, detail="No recording available for this test")

    ordered_keys = sorted(parts.keys(), key=_video_chunk_seq)
    chunks = [parts[key] for key in ordered_keys]
    combined = _concat_webm_chunks(chunks)
    if not combined:
        raise HTTPException(status_code=404, detail="No recording available for this test")

    _VIDEO_CACHE[test_id] = (time.time(), combined)
    return combined


# ── Results Service ───────────────────────────────────────────────


def get_results_service(db: Session, employee_id: int, params: ResultsQueryParams) -> dict:
    current_employee, scoped_ids, _ = get_candidate_log_scope(db, employee_id)
    if not current_employee:
        raise HTTPException(status_code=404, detail="Employee not found")

    base_query = (
        db.query(
            TestAssignedToCandidate,
            Candidate,
            Programme,
            Project,
        )
        .join(CandidateTestAssignment, CandidateTestAssignment.id == TestAssignedToCandidate.assignment_id)
        .join(Candidate, Candidate.cid == CandidateTestAssignment.candidate_id)
        .join(Project, Project.id == CandidateTestAssignment.project_id)
        .join(Programme, Programme.id == Project.programme_id)
        .filter(TestAssignedToCandidate.status == "COMPLETED")
    )

    if current_employee.department and current_employee.department.name == DepartmentEnum.TA:
        if scoped_ids:
            base_query = base_query.filter(Candidate.employee_id.in_(scoped_ids))
        else:
            base_query = base_query.filter(Candidate.employee_id == employee_id)

    if params.programme_id:
        base_query = base_query.filter(Project.programme_id == params.programme_id)

    if params.project_id:
        base_query = base_query.filter(CandidateTestAssignment.project_id == params.project_id)

    if params.no_project:
        # All assignments now require a project; keep param for API compatibility
        base_query = base_query.filter(CandidateTestAssignment.project_id.is_(None))

    if params.search:
        term = f"%{params.search.strip().lower()}%"
        base_query = base_query.filter(
            or_(
                func.lower(Candidate.first_name).like(term),
                func.lower(Candidate.last_name).like(term),
                func.lower(Candidate.candidate_email).like(term),
                func.concat(func.lower(Candidate.first_name), " ", func.lower(Candidate.last_name)).like(term),
            )
        )

    if params.is_flagged is True:
        # Flagged attempts are those that recorded at least one proctoring
        # violation. This surfaces two groups:
        #   * attempts auto-submitted because the violation threshold was
        #     crossed (is_flagged + auto_submitted), and
        #   * attempts that finished normally (manual submit / time-up) but
        #     still logged 1-2 violations, which previously stayed hidden
        #     because they never crossed the auto-submit threshold.
        # Time-up auto-submits have no violation rows and are therefore not
        # counted as flagged.
        has_violations = exists().where(
            TestViolation.test_attempt_id == TestAssignedToCandidate.test_id
        )
        base_query = base_query.filter(
            or_(TestAssignedToCandidate.is_flagged.is_(True), has_violations)
        )
    elif params.is_flagged is False:
        base_query = base_query.filter(TestAssignedToCandidate.is_flagged.is_(False))

    all_rows = base_query.order_by(TestAssignedToCandidate.submitted_at.desc()).all()

    # Aggregate marks and subjective grading counts for all matching tests in a
    # single SQL query instead of firing 4 separate queries per row.
    stats_by_test: dict[int, tuple[int, int, int, int]] = {}
    if all_rows:
        all_test_ids = [test.test_id for test, *_ in all_rows]
        agg_rows = (
            db.query(
                QuestionAssignedToCandidate.test_id,
                func.coalesce(func.sum(QuestionAssignedToCandidate.marks_awarded), 0).label("answered_marks"),
                func.coalesce(func.sum(QuestionBank.marks), 0).label("max_marks"),
                func.coalesce(
                    func.sum(case((QuestionBank.question_type == "subjective", 1), else_=0)),
                    0,
                ).label("total_subjective"),
                func.coalesce(
                    func.sum(
                        case(
                            (
                                and_(
                                    QuestionBank.question_type == "subjective",
                                    QuestionAssignedToCandidate.review.is_(True),
                                ),
                                1,
                            ),
                            else_=0,
                        )
                    ),
                    0,
                ).label("graded_subjective"),
            )
            .join(QuestionBank, QuestionBank.id == QuestionAssignedToCandidate.question_id)
            .filter(QuestionAssignedToCandidate.test_id.in_(all_test_ids))
            .group_by(QuestionAssignedToCandidate.test_id)
            .all()
        )
        for row in agg_rows:
            stats_by_test[row.test_id] = (
                int(row.answered_marks or 0),
                int(row.max_marks or 0),
                int(row.total_subjective or 0),
                int(row.graded_subjective or 0),
            )

    filtered_entries = []
    # Counts across every outcome in the current scope, so the status tabs
    # stay meaningful while one status is active and other results are hidden.
    status_counts = {"passed": 0, "failed": 0, "awaiting": 0}
    for test, candidate, programme, project in all_rows:
        score, maximum, total_subjective, graded_subjective = stats_by_test.get(
            test.test_id, (0, 0, 0, 0)
        )
        percentage = round(score / maximum * 100) if maximum > 0 else 0

        pass_mark = DEFAULT_PASS_MARK
        if project and project.pass_mark is not None:
            pass_mark = project.pass_mark

        all_graded = total_subjective == 0 or graded_subjective == total_subjective

        if all_graded:
            outcome = "Passed" if percentage >= pass_mark else "Failed"
        else:
            outcome = "Awaiting result"

        if outcome == "Passed":
            status_counts["passed"] += 1
        elif outcome == "Failed":
            status_counts["failed"] += 1
        else:
            status_counts["awaiting"] += 1

        if params.status:
            if params.status == "passed" and outcome != "Passed":
                continue
            elif params.status == "failed" and outcome != "Failed":
                continue
            elif params.status == "awaiting" and outcome != "Awaiting result":
                continue

        filtered_entries.append((test, candidate, programme, project, score, maximum, percentage, pass_mark, outcome))

    total_count = len(filtered_entries)
    if params.limit is not None:
        paginated_entries = filtered_entries[params.skip : params.skip + params.limit]
        total_pages = max(1, (total_count + params.limit - 1) // params.limit) if params.limit > 0 else 1
    else:
        paginated_entries = filtered_entries[params.skip :]
        total_pages = 1

    # Prefetch violations once for the current page when building a flagged-only list.
    violations_by_attempt: dict[int, list[dict]] = {}
    if params.is_flagged is True and paginated_entries:
        attempt_ids = [entry[0].test_id for entry in paginated_entries]
        violation_rows = (
            db.query(TestViolation)
            .filter(TestViolation.test_attempt_id.in_(attempt_ids))
            .order_by(TestViolation.occurred_at.asc())
            .all()
        )
        for v in violation_rows:
            violations_by_attempt.setdefault(v.test_attempt_id, []).append(
                {
                    "id": v.id,
                    "test_attempt_id": v.test_attempt_id,
                    "violation_type": v.violation_type,
                    "violation_count": v.violation_count,
                    "occurred_at": str(v.occurred_at) if v.occurred_at else None,
                }
            )

    paginated = []
    for test, candidate, programme, project, score, maximum, percentage, pass_mark, outcome in paginated_entries:
        candidate_name = " ".join(
            part for part in [candidate.first_name, candidate.last_name] if part
        ) or candidate.candidate_email

        highspring_id = candidate.candidate_email

        row = {
            "test_id": test.test_id,
            "candidate_id": candidate.cid,
            "highspring_id": highspring_id,
            "registration_status": getattr(candidate, "registration_status", "REGISTERED"),
            "candidate_name": candidate_name,
            "candidate_email": candidate.candidate_email,
            "programme": programme.name if programme else None,
            "project": project.name if project else None,
            "submitted_at": test.submitted_at.isoformat() if test.submitted_at else None,
            "started_at": test.started_at.isoformat() if getattr(test, "started_at", None) else None,
            "score": score,
            "max_marks": maximum,
            "percentage": percentage,
            "pass_mark": pass_mark,
            "outcome": outcome,
            "is_flagged": test.is_flagged,
            "auto_submitted": test.auto_submitted,
            "video_path": test.video_path,
            "video_available": bool(test.video_path),
        }
        if params.is_flagged is True:
            row["violations"] = violations_by_attempt.get(test.test_id, [])
        paginated.append(row)

    return {
        "items": paginated,
        "total": total_count,
        "skip": params.skip,
        "limit": params.limit,
        "total_pages": total_pages,
        "pass_mark": DEFAULT_PASS_MARK,
        "counts": {
            "all": sum(status_counts.values()),
            "passed": status_counts["passed"],
            "failed": status_counts["failed"],
            "awaiting": status_counts["awaiting"],
        },
    }


def get_results_csv_service(db: Session, employee_id: int, params: ResultsQueryParams) -> str:
    result_data = get_results_service(db, employee_id, params)
    output = StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Highspring ID", "Candidate", "Email", "Registration Status",
        "Programme", "Project", "Started At", "Submitted At",
        "Score", "Max Marks", "Percentage", "Pass Mark", "Outcome",
        "Flagged", "Auto Submitted",
    ])
    for item in result_data["items"]:
        writer.writerow([
            item.get("highspring_id") or "",
            item["candidate_name"],
            item["candidate_email"],
            item.get("registration_status") or "",
            item["programme"] or "",
            item["project"] or "",
            item.get("started_at") or "",
            item["submitted_at"] or "",
            item["score"],
            item["max_marks"],
            f"{item['percentage']}%",
            f"{item['pass_mark']}%",
            item["outcome"],
            "Yes" if item.get("is_flagged") else "No",
            "Yes" if item.get("auto_submitted") else "No",
        ])
    return output.getvalue()


def get_results_catalog_service(db: Session, employee_id: int) -> dict:
    """Programme/project catalogue for the results drill-down.

    Returns every QA programme with its projects (as returned by
    ``get_visible_programmes_and_projects``) plus a per-project count of
    completed results that fall within the requesting employee's scope.
    Results whose coalesced project is NULL (candidates tied only to the
    programme) are surfaced as a programme-level ``No project assigned``
    bucket with ``no_project: True``.
    """
    current_employee, scoped_ids, _ = get_candidate_log_scope(db, employee_id)
    if not current_employee:
        raise HTTPException(status_code=404, detail="Employee not found")

    programmes, projects = get_visible_programmes_and_projects(db, current_employee, [])

    counts_query = (
        db.query(
            Project.programme_id,
            CandidateTestAssignment.project_id,
            func.count(TestAssignedToCandidate.test_id),
        )
        .select_from(TestAssignedToCandidate)
        .join(CandidateTestAssignment, CandidateTestAssignment.id == TestAssignedToCandidate.assignment_id)
        .join(Candidate, Candidate.cid == CandidateTestAssignment.candidate_id)
        .join(Project, Project.id == CandidateTestAssignment.project_id)
        .filter(TestAssignedToCandidate.status == "COMPLETED")
    )

    if current_employee.department and current_employee.department.name == DepartmentEnum.TA:
        if scoped_ids:
            counts_query = counts_query.filter(Candidate.employee_id.in_(scoped_ids))
        else:
            counts_query = counts_query.filter(Candidate.employee_id == employee_id)

    project_counts: dict[int, int] = {}
    for _bucket_programme_id, bucket_project_id, count in counts_query.group_by(
        Project.programme_id, CandidateTestAssignment.project_id
    ).all():
        if bucket_project_id is not None:
            project_counts[int(bucket_project_id)] = int(count)

    programmes_list = []
    total_results = 0
    for prog in programmes:
        prog_projects = []
        for proj in projects:
            if proj.programme_id != prog.id:
                continue
            result_count = int(project_counts.get(proj.id, 0))
            total_results += result_count
            prog_projects.append({
                "id": proj.id,
                "name": proj.name,
                "pass_mark": proj.pass_mark,
                "result_count": result_count,
            })

        programmes_list.append({
            "id": prog.id,
            "name": prog.name,
            "projects": prog_projects,
        })

    return {
        "programmes": programmes_list,
        "total_results": total_results,
    }


def get_programme_project_summary_service(db: Session, employee_id: int, programme_id: int) -> dict:
    """Retrieve all participants under a program and their per-project link status:
    - Name
    - Highspring ID
    - Registration Status
    - Each Project/Module column indicating whether a registration link (if not registered)
      or a test link (if registered) has been sent.
    """
    current_employee, scoped_ids, _ = get_candidate_log_scope(db, employee_id)
    if not current_employee:
        raise HTTPException(status_code=404, detail="Employee not found")

    programme = db.query(Programme).filter(Programme.id == programme_id).first()
    if not programme:
        raise HTTPException(status_code=404, detail="Programme not found")

    # Fetch all projects under this programme
    projects = db.query(Project).filter(Project.programme_id == programme_id).order_by(Project.id.asc()).all()

    # Query all candidates that belong to this programme via project test assignments
    cand_query = (
        db.query(Candidate)
        .join(CandidateTestAssignment, CandidateTestAssignment.candidate_id == Candidate.cid)
        .join(Project, Project.id == CandidateTestAssignment.project_id)
        .filter(Project.programme_id == programme_id)
        .distinct()
    )

    if current_employee.department and current_employee.department.name == DepartmentEnum.TA:
        if scoped_ids:
            cand_query = cand_query.filter(Candidate.employee_id.in_(scoped_ids))
        else:
            cand_query = cand_query.filter(Candidate.employee_id == employee_id)

    candidates = cand_query.order_by(Candidate.cid.asc()).all()

    # Fetch all assignments under this programme
    assignments = (
        db.query(CandidateTestAssignment)
        .join(Project, Project.id == CandidateTestAssignment.project_id)
        .filter(Project.programme_id == programme_id)
        .all()
    )
    # Map by (candidate_id, project_id)
    assignment_map: dict[tuple[int, int | None], CandidateTestAssignment] = {}
    for a in assignments:
        assignment_map[(a.candidate_id, a.project_id)] = a

    candidate_rows = []
    for cand in candidates:
        cand_name = " ".join(part for part in [cand.first_name, cand.last_name] if part) or cand.candidate_email
        highspring_id = cand.candidate_email

        raw_reg = (cand.registration_status or "PENDING").strip().upper()
        is_registered = raw_reg in ("REGISTERED", "COMPLETED", "ACTIVE")
        reg_status_display = "Registered" if is_registered else "Not Registered"

        project_statuses: dict[str, str] = {}

        for proj in projects:
            assign = assignment_map.get((cand.cid, proj.id))

            if assign:
                if is_registered:
                    if assign.status == "COMPLETED":
                        p_status = "Test Completed"
                    elif assign.test_mail_sent_status or assign.test_link_sent_at:
                        p_status = "Test Link Sent"
                    elif assign.status == "IN_PROGRESS":
                        p_status = "Test In Progress"
                    else:
                        p_status = "Test Link Pending"
                else:
                    if cand.registration_mail_sent_status or assign.test_mail_sent_status:
                        p_status = "Registration Link Sent"
                    else:
                        p_status = "Registration Link Pending"
            else:
                p_status = "Not Assigned"

            project_statuses[str(proj.id)] = p_status

        candidate_rows.append({
            "cid": cand.cid,
            "name": cand_name,
            "google_id": cand.candidate_email,
            "highspring_id": highspring_id,
            "registration_status": reg_status_display,
            "project_statuses": project_statuses,
        })

    return {
        "programme": {
            "id": programme.id,
            "name": programme.name,
        },
        "projects": [{"id": p.id, "name": p.name} for p in projects],
        "candidates": candidate_rows,
        "total_records": len(candidate_rows),
    }


