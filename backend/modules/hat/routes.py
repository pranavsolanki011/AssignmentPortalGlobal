import logging
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, Query, Request
from fastapi.responses import Response, StreamingResponse
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

from core.database import get_db
from modules.auth.utils import get_current_employee
from shared.global_variables import generic_json_body
from shared.constants import ApiResponseConstants
from modules.hat.services import (
    verify_candidate_face_service,
    get_test_config_service,
    get_test_questions_service,
    submit_single_answer_service,
    complete_test_service,
    record_violation_service,
    get_violations_service,
    save_test_video_chunk,
    get_test_video,
    stream_test_video_progress,
    get_results_service,
    get_results_csv_service,
    get_results_catalog_service,
    get_programme_project_summary_service,
)
from modules.hat.schemas import SubmitAnswerRequest, SubmitTestRequest, ViolationRequest, ResultsQueryParams
 

router = APIRouter(prefix="/hat", tags=["HAT"])

@router.post("/face-verification")
async def face_verification_route(
    cid: int = Form(...),
    token: str = Form(...),
    image: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    try:
        result = await verify_candidate_face_service(db, cid, token, image)
        return generic_json_body(
            True,
            result,
            200,
            ApiResponseConstants.FACE_VERIFICATION_SUCCESS,
            None,
        )

    except HTTPException as error:
        return generic_json_body(
            False,
            None,
            error.status_code,
            error.detail,
            None,
        )

    except Exception as error:
        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error),
        )



@router.get("/test-config")
async def get_test_config(candidate_token: str = None, db: Session = Depends(get_db)):
    try:
        config = get_test_config_service(db, candidate_token)
        return generic_json_body(
            True,
            config,
            200,
            "Test configuration fetched successfully",
            None,
        )
    except HTTPException as error:
        return generic_json_body(
            False,
            None,
            error.status_code,
            error.detail,
            None,
        )
    except Exception as error:
        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error),
        )


@router.get("/get-test-questions")
async def get_test_questions(candidate_token: str = None, limit: int = 10, db: Session = Depends(get_db)):
    try:
        questions = await get_test_questions_service(db, candidate_token, limit)
        return generic_json_body(
            True,
            questions,
            200,
            ApiResponseConstants.TEST_QUESTIONS_FETCHED_SUCCESSFULLY,
            None,
        )
    except HTTPException as error:
        return generic_json_body(
            False,
            None,
            error.status_code,
            error.detail,
            None,
        )
    except Exception as error:
        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error),
        )


@router.post("/submit-answer")
async def submit_answer(
    body: SubmitAnswerRequest,
    db: Session = Depends(get_db),
):
    try:
        result = await submit_single_answer_service(db, body)
        return generic_json_body(
            True,
            result,
            200,
            ApiResponseConstants.ANSWER_SUBMITTED_SUCCESSFULLY,
            None,
        )
    except HTTPException as error:
        return generic_json_body(
            False,
            None,
            error.status_code,
            error.detail,
            None,
        )
    except Exception as error:
        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error),
        )


@router.post("/complete-test")
async def complete_test(
    body: SubmitTestRequest,
    db: Session = Depends(get_db),
):
    try:
        result = await complete_test_service(db, body)
        return generic_json_body(
            True,
            result,
            200,
            ApiResponseConstants.TEST_ANSWERS_SUBMITTED_SUCCESSFULLY,
            None,
        )
    except HTTPException as error:
        return generic_json_body(
            False,
            None,
            error.status_code,
            error.detail,
            None,
        )
    except Exception as error:
        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error),
        )


# ── Violation / Proctoring Routes ────────────────────────────────

@router.post("/violations")
async def record_violation(
    body: ViolationRequest,
    db: Session = Depends(get_db),
):
    """Record a proctoring violation for a candidate's active test attempt."""
    try:
        result = await record_violation_service(db, body.candidate_token, body)
        return generic_json_body(
            True,
            result,
            200,
            "Violation recorded",
            None,
        )
    except HTTPException as error:
        return generic_json_body(
            False,
            None,
            error.status_code,
            error.detail,
            None,
        )
    except Exception as error:
        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error),
        )


@router.get("/tests/{test_id}/attempts/{attempt_id}/violations")
async def get_attempt_violations(
    test_id: int,
    attempt_id: int,
    db: Session = Depends(get_db),
    current_employee=Depends(get_current_employee),
):
    """List violations for an attempt (scoped to the reviewer's candidates)."""
    try:
        violations = await get_violations_service(
            db, test_id, attempt_id, employee_id=current_employee.id
        )
        return generic_json_body(
            True,
            violations,
            200,
            "Violations fetched successfully",
            None,
        )
    except HTTPException as error:
        return generic_json_body(
            False,
            None,
            error.status_code,
            error.detail,
            None,
        )
    except Exception as error:
        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error),
        )


# ── Test Video Routes ─────────────────────────────────────────────

@router.post("/tests/video")
async def upload_test_video(
    candidate_token: str = Form(...),
    seq: int = Form(0),
    video: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    """Persist one webm recording segment for a candidate's test."""
    try:
        result = await save_test_video_chunk(db, candidate_token, seq, video)
        return generic_json_body(
            True,
            result,
            200,
            "Video chunk stored successfully",
            None,
        )
    except HTTPException as error:
        return generic_json_body(
            False,
            None,
            error.status_code,
            error.detail,
            None,
        )
    except Exception as error:
        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error),
        )


@router.get("/tests/{test_id}/video/progress")
async def get_test_video_progress_route(
    test_id: int,
    db: Session = Depends(get_db),
    current_employee=Depends(get_current_employee),
):
    """Stream real-time SSE chunk download and stitching progress for reviewer."""
    return StreamingResponse(
        stream_test_video_progress(db, current_employee.id, test_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/tests/{test_id}/video")
async def get_test_video_route(
    test_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_employee=Depends(get_current_employee),
):
    """Stream the full recorded test video for a reviewer (scoped).
    
    Streams the video using chunked transfer encoding (no static Content-Length)
    to bypass Google Cloud Run's 32 MiB HTTP/1 non-streaming response limit,
    enabling recordings of arbitrary duration (120+ clips, 60+ minutes) to play seamlessly.
    """
    try:
        data = get_test_video(db, current_employee.id, test_id)
        total_len = len(data)

        # Handle HTTP Range requests for video seeking if requested
        range_header = request.headers.get("Range")
        if range_header and range_header.startswith("bytes="):
            byte_range = range_header.replace("bytes=", "").split("-")
            start = int(byte_range[0]) if byte_range[0] else 0
            end = int(byte_range[1]) if len(byte_range) > 1 and byte_range[1] else total_len - 1
            start = max(0, min(start, total_len - 1))
            end = max(start, min(end, total_len - 1))
            content_length = end - start + 1

            def iter_range():
                chunk_size = 512 * 1024
                curr = start
                while curr <= end:
                    chunk_end = min(curr + chunk_size, end + 1)
                    yield data[curr:chunk_end]
                    curr = chunk_end

            return StreamingResponse(
                iter_range(),
                status_code=206,
                media_type="video/webm",
                headers={
                    "Content-Range": f"bytes {start}-{end}/{total_len}",
                    "Accept-Ranges": "bytes",
                    "Content-Length": str(content_length),
                    "Cache-Control": "private, max-age=600",
                },
            )

        # Full video streaming using chunked transfer encoding (NO static Content-Length)
        # to bypass Cloud Run's 32 MiB HTTP/1 non-streaming response limit
        def iter_video():
            chunk_size = 512 * 1024  # 512 KB chunks
            for offset in range(0, total_len, chunk_size):
                yield data[offset : offset + chunk_size]

        return StreamingResponse(
            iter_video(),
            media_type="video/webm",
            headers={
                "Accept-Ranges": "bytes",
                "Cache-Control": "private, max-age=600",
                "X-Accel-Buffering": "no",
            },
        )
    except HTTPException as error:
        return generic_json_body(
            False,
            None,
            error.status_code,
            error.detail,
            None,
        )
    except Exception as error:
        logger.exception(f"Unexpected error serving video for test {test_id}: {error}")
        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error),
        )


# ── Results Routes ────────────────────────────────────────────────


@router.get("/results")
async def get_results(
    search: str = Query(None),
    programme_id: int = Query(None),
    project_id: int = Query(None),
    no_project: bool = Query(False),
    status: str = Query(None),
    is_flagged: bool = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=200),
    db: Session = Depends(get_db),
    current_employee=Depends(get_current_employee),
):
    try:
        params = ResultsQueryParams(
            search=search,
            programme_id=programme_id,
            project_id=project_id,
            no_project=no_project,
            status=status,
            is_flagged=is_flagged,
            skip=skip,
            limit=limit,
        )
        result = get_results_service(db, current_employee.id, params)
        return generic_json_body(True, result, 200, "Results fetched successfully", None)
    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/results/catalog")
async def get_results_catalog(
    db: Session = Depends(get_db),
    current_employee=Depends(get_current_employee),
):
    try:
        result = get_results_catalog_service(db, current_employee.id)
        return generic_json_body(True, result, 200, "Results catalog fetched successfully", None)
    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/results/csv")
async def get_results_csv(
    search: str = Query(None),
    programme_id: int = Query(None),
    project_id: int = Query(None),
    no_project: bool = Query(False),
    status: str = Query(None),
    is_flagged: bool = Query(None),
    skip: int = Query(0, ge=0),
    limit: int | None = Query(None, ge=1),
    db: Session = Depends(get_db),
    current_employee=Depends(get_current_employee),
):
    try:
        params = ResultsQueryParams(
            search=search,
            programme_id=programme_id,
            project_id=project_id,
            no_project=no_project,
            status=status,
            is_flagged=is_flagged,
            skip=skip,
            limit=limit,
        )
        csv_content = get_results_csv_service(db, current_employee.id, params)
        return Response(
            content=csv_content,
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=results.csv"},
        )
    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/results/programme-summary")
async def get_programme_summary(
    programme_id: int = Query(..., description="ID of the programme"),
    db: Session = Depends(get_db),
    current_employee=Depends(get_current_employee),
):
    try:
        result = get_programme_project_summary_service(db, current_employee.id, programme_id)
        return generic_json_body(True, result, 200, "Programme projects summary fetched successfully", None)
    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))
