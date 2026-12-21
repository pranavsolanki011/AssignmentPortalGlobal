from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from core.database import get_db
from modules.auth.utils import get_current_employee
from modules.verification.schemas import SubmitMarksRequest, BatchSubmitMarksRequest
from modules.verification.services import (
    get_candidate_answers_by_email,
    submit_marks_service,
    get_pending_candidates_service,
    batch_submit_marks_service,
    get_pending_paper_count_service,
)
from shared.global_variables import generic_json_body
from shared.constants import ApiResponseConstants

router = APIRouter(
    prefix="/verification",
    tags=["Verification"]
)


@router.get("/pending-candidates")
async def get_pending_candidates_route(
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=200),
    status: str | None = Query(None),
    search: str | None = Query(None),
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    try:
        result = get_pending_candidates_service(
            db=db,
            employee_id=current_employee.id,
            skip=skip,
            limit=limit,
            status=status,
            search=search,
        )
        return generic_json_body(True, result, 200, "Pending candidates fetched successfully", None)
    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/pending-count")
async def get_pending_paper_count_route(
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    try:
        result = get_pending_paper_count_service(db=db, employee_id=current_employee.id)
        return generic_json_body(True, {"pending_count": result}, 200, "Pending paper count fetched successfully", None)
    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/candidate-answers")
async def get_candidate_answers_route(
    email: str = Query(..., min_length=1),
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    try:
        result = get_candidate_answers_by_email(db=db, employee_id=current_employee.id, email=email)
        return generic_json_body(True, result, 200, "Candidate answers fetched successfully", None)
    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/answers/marks")
async def submit_marks(
    payload: SubmitMarksRequest,
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    try:
        result = submit_marks_service(db, current_employee.id, payload)
        return generic_json_body(True, result, 200, "Marks updated successfully", None)
    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/answers/marks/batch")
async def submit_batch_marks(
    payload: BatchSubmitMarksRequest,
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    try:
        result = batch_submit_marks_service(db, current_employee.id, payload)
        return generic_json_body(True, result, 200, "All marks updated successfully", None)
    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))

