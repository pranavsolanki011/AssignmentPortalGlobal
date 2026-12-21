from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from fastapi.responses import StreamingResponse
import csv
import threading
from io import StringIO

from core.database import get_db
from modules.onboarding.schemas import (
    CandidateBulkCreate,
    CandidateBulkTransferFilterPayload,
    CandidateCreate,
    CandidateResendPayload,
    CandidateSelfRegister,
    CandidateTaRegister,
    CandidateTransferPayload,
    RecoverEmailsPayload,
)
from modules.onboarding.services import (
    complete_candidate_registration,
    create_candidate,
    create_candidates_bulk,
    delete_candidate,
    delete_candidate_from_programme,
    delete_candidate_from_project,
    get_candidate_logs,
    get_ta_overview_stats,
    create_candidate_test_link,
    register_candidate_by_ta,
    resend_candidate_registration_links,
    get_candidate_registration_status,
    get_invitation_audit_logs_service,
    preview_candidates_for_transfer,
    recover_queued_emails,
    get_queued_emails_preview_service,
    transfer_candidates,
    transfer_candidates_by_filter,
)
from modules.auth.utils import get_current_employee

from shared.global_variables import generic_json_body
from shared.constants import ApiResponseConstants

router = APIRouter(
    prefix="/onboarding",
    tags=["Onboarding"]
)


@router.get("/candidate/overview-stats")
async def get_ta_overview_stats_route(
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee)
):
    try:
        result = await get_ta_overview_stats(db=db, employee_id=current_employee.id)
        return generic_json_body(True, result, 200, "Overview stats fetched successfully", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/candidate/logs")
async def get_candidate_logs_route(
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=1000),
    search_query: str | None = Query(None),
    programme_id: int | None = Query(None),
    project_id: int | None = Query(None),
    employee_id: int | None = Query(None),
    registration_completed: bool | None = Query(None),
    registration_mail_sent_status: bool | None = Query(None),
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee)
):
    try:
        result = await get_candidate_logs(
            db=db,
            employee_id=current_employee.id,
            skip=skip,
            limit=limit,
            search_query=search_query,
            programme_id=programme_id,
            project_id=project_id,
            scoped_employee_id=employee_id,
            registration_completed=registration_completed,
            registration_mail_sent_status=registration_mail_sent_status,
        )
        return generic_json_body(True, result, 200, "Candidate logs fetched successfully", None)

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/candidate")
async def create_candidate_route(
    payload: CandidateCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee)
):
    try:
        if not payload:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)

        payload.employee_id = current_employee.id
        result = await create_candidate(db, payload, background_tasks)
        if not result:
            return generic_json_body(False, None, 400, ApiResponseConstants.EMPLOYEE_ALREADY_EXISTS, ApiResponseConstants.EMPLOYEE_ALREADY_EXISTS)

        msg = result.get("message") if isinstance(result, dict) else "Registration link sent to candidate email"
        return generic_json_body(True, result, 200, msg, None)

    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/candidate/bulk")
async def create_candidates_bulk_route(
    payload: CandidateBulkCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee)
):
    try:
        if not payload or not payload.candidate_emails:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)

        result = await create_candidates_bulk(
            db=db,
            payload=payload,
            employee_id=current_employee.id,
            background_tasks=background_tasks,
        )

        if result["created_count"] == 0:
            msg = "No new invitations were sent. Candidates may already have active/completed invitations."
            return generic_json_body(False, result, 400, msg, None)

        created_cnt = result.get("created_count", 0)
        new_cnt = result.get("new_candidates_count", 0)
        direct_cnt = result.get("direct_test_count", 0)
        reg_cnt = result.get("registration_count", 0)

        msg = (
            f"Processed {created_cnt} invitation(s): {new_cnt} new unique candidate(s), "
            f"{direct_cnt} direct test access, {reg_cnt} registration link(s)."
        )
        return generic_json_body(True, result, 200, msg, None)

    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/candidate/ta-register")
async def register_candidate_by_ta_route(
    payload: CandidateTaRegister,
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee)
):
    try:
        if not payload:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)

        result = await register_candidate_by_ta(db, payload, current_employee.id)
        if not result:
            return generic_json_body(False, None, 400, "Candidate already exists", "Candidate already exists")

        return generic_json_body(True, result, 200, "Candidate registered successfully", None)

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/candidate/complete-registration")
async def complete_candidate_registration_route(
    cid: int = Query(...),
    token: str = Query(...),
    payload: CandidateSelfRegister = None,
    db: Session = Depends(get_db),
    background_tasks: BackgroundTasks = None,
):
    """Complete candidate registration by filling personal details."""
    try:
        if not payload:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)

        result = await complete_candidate_registration(db, cid, payload, token, background_tasks)
        if not result:
            return generic_json_body(False, None, 400, "Failed to complete registration", None)

        return generic_json_body(True, None, 200, "Registration completed successfully", None)

    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))
@router.get("/candidate/registration-status")
async def get_candidate_registration_status_route(
    cid: int = Query(...),
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    """Check candidate registration status if the token matches."""
    try:
        result = await get_candidate_registration_status(db, cid, token)
        if result is None:
            return generic_json_body(False, None, 404, "Invalid registration link", None)
        return generic_json_body(True, result, 200, "Candidate registration status retrieved", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))



@router.get("/candidate/create-test-link")
async def create_candidate_test_link_route(
    background_tasks: BackgroundTasks,
    cid: int = Query(...),
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    """Create and send candidate test link"""
    try:
        result = await create_candidate_test_link(db, cid, token, background_tasks)
        if not result:
            return generic_json_body(False, None, 400, "Failed to create/send test link", None)

        return generic_json_body(True, None, 200, "Test link created and sent successfully", None)

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))



@router.delete("/candidate/{cid}")
async def delete_candidate_route(
    cid: int,
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee)
):
    """Permanently delete a candidate and all records referencing them."""
    try:
        result = await delete_candidate(db, cid, current_employee.id)
        if not result:
            return generic_json_body(False, None, 404, ApiResponseConstants.CANDIDATE_NOT_FOUND, ApiResponseConstants.CANDIDATE_NOT_FOUND)

        return generic_json_body(True, None, 200, "Candidate removed successfully", None)

    except Exception as error:
        status_code = getattr(error, "status_code", 500)
        return generic_json_body(False, None, status_code, str(error), None)


@router.delete("/candidate/{cid}/programmes/{programme_id}")
async def delete_candidate_from_programme_route(
    cid: int,
    programme_id: int,
    db: Session = Depends(get_db),
    current_employee=Depends(get_current_employee),
):
    """Remove a candidate from one programme and all of its projects."""
    try:
        result = delete_candidate_from_programme(
            db, cid, programme_id, current_employee.id
        )
        if result is None:
            return generic_json_body(
                False,
                None,
                404,
                ApiResponseConstants.CANDIDATE_NOT_FOUND,
                ApiResponseConstants.CANDIDATE_NOT_FOUND,
            )
        return generic_json_body(
            True,
            result,
            200,
            "Candidate removed from programme successfully",
            None,
        )
    except Exception as error:
        db.rollback()
        status_code = getattr(error, "status_code", 500)
        return generic_json_body(False, None, status_code, str(error), None)


@router.delete("/candidate/{cid}/programmes/{programme_id}/projects/{project_id}")
async def delete_candidate_from_project_route(
    cid: int,
    programme_id: int,
    project_id: int,
    db: Session = Depends(get_db),
    current_employee=Depends(get_current_employee),
):
    """Remove a candidate from one project while retaining their programme profile."""
    try:
        result = delete_candidate_from_project(
            db, cid, programme_id, project_id, current_employee.id
        )
        if result is None:
            return generic_json_body(
                False,
                None,
                404,
                ApiResponseConstants.CANDIDATE_NOT_FOUND,
                ApiResponseConstants.CANDIDATE_NOT_FOUND,
            )
        return generic_json_body(
            True,
            result,
            200,
            "Candidate removed from project successfully",
            None,
        )
    except Exception as error:
        db.rollback()
        status_code = getattr(error, "status_code", 500)
        return generic_json_body(False, None, status_code, str(error), None)


@router.post("/candidate/resend-registration-link")
async def resend_candidate_registration_link_route(
    payload: CandidateResendPayload,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee)
):
    """Re-send registration link emails to pending-registration candidates (single or bulk)."""
    try:
        if not payload or not payload.cids:
            return generic_json_body(False, None, 400, ApiResponseConstants.INVALID_REQUEST_BODY, ApiResponseConstants.INVALID_REQUEST_BODY)

        result = await resend_candidate_registration_links(
            db=db,
            cids=payload.cids,
            current_employee_id=current_employee.id,
            background_tasks=background_tasks,
        )

        if result["queued_count"] == 0:
            return generic_json_body(False, result, 400, "No registration links were resent", None)

        return generic_json_body(True, result, 200, "Registration link(s) are being sent", None)

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/candidate/logs/export-csv")
async def export_candidate_logs_csv(
    search_query: str | None = Query(None),
    programme_id: int | None = Query(None),
    project_id: int | None = Query(None),
    employee_id: int | None = Query(None),
    registration_completed: bool | None = Query(None),
    registration_mail_sent_status: bool | None = Query(None),
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee)
):
    """Export candidate logs as CSV according to user permissions"""
    try:
        result = await get_candidate_logs(
            db=db,
            employee_id=current_employee.id,
            skip=0,
            limit=10000,
            search_query=search_query,
            programme_id=programme_id,
            project_id=project_id,
            scoped_employee_id=employee_id,
            registration_completed=registration_completed,
            registration_mail_sent_status=registration_mail_sent_status,
        )

        candidates = result.get("items", [])

        si = StringIO()
        writer = csv.writer(si)
        writer.writerow([
            "cid", "employee_id", "employee_name", "employee_email", "candidate_email",
            "first_name", "last_name", "contact_number", "programme_id", "programme",
            "project_id", "project", "registration_mail_sent_status", "registration_completed",
            "test_token", "test_link_sent_at", "test_completion_at", "test_mail_sent_status",
            "created_at"
        ])

        for c in candidates:
            writer.writerow([
                c.get("cid"),
                c.get("employee_id"),
                c.get("employee_name"),
                c.get("employee_email"),
                c.get("candidate_email"),
                c.get("first_name"),
                c.get("last_name"),
                c.get("contact_number"),
                c.get("programme_id"),
                c.get("programme"),
                c.get("project_id"),
                c.get("project"),
                c.get("registration_mail_sent_status"),
                c.get("registration_completed"),
                c.get("test_token"),
                c.get("test_link_sent_at"),
                c.get("test_completion_at"),
                c.get("test_mail_sent_status"),
                c.get("created_at")
            ])

        si.seek(0)
        return StreamingResponse(si, media_type="text/csv", headers={"Content-Disposition":"attachment; filename=candidate_logs_export.csv"})

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/candidate/audit-logs")
async def get_invitation_audit_logs_route(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=1000),
    search_query: str | None = Query(None),
    invitation_type: str | None = Query(None),
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    """Retrieve audit logs of registration vs direct test invitations."""
    try:
        result = await get_invitation_audit_logs_service(
            db=db,
            employee_id=current_employee.id,
            skip=skip,
            limit=limit,
            search_query=search_query,
            invitation_type=invitation_type,
        )
        return generic_json_body(True, result, 200, "Invitation audit logs fetched successfully", None)

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/candidate/queued-emails")
async def get_queued_emails_route(
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    """Retrieve list of candidates whose invitation emails are queued or pending."""
    try:
        items = get_queued_emails_preview_service(db, current_employee.id)
        return generic_json_body(True, {"items": items, "total": len(items)}, 200, "Queued emails fetched", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/candidate/recover-emails")
async def recover_stuck_emails_route(
    payload: RecoverEmailsPayload | None = None,
    current_employee = Depends(get_current_employee),
):
    """Manually trigger sending of emails that were queued but never sent.
    Optionally accepts a list of specific candidate_ids to send to.
    """
    try:
        cids = payload.candidate_ids if payload and payload.candidate_ids else None
        thread = threading.Thread(
            target=recover_queued_emails,
            args=(cids,),
            daemon=True,
            name="email-recovery-manual",
        )
        thread.start()
        return generic_json_body(
            True,
            {"message": "Email sending started in background. Check server logs for progress."},
            200,
            "Email recovery triggered",
            None,
        )
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/candidate/transfer")
async def transfer_candidate_ownership_route(
    payload: CandidateTransferPayload,
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    """Transfer ownership of candidates to a target employee (e.g. TA)."""
    try:
        if not payload or not payload.candidate_ids:
            return generic_json_body(False, None, 400, "candidate_ids are required", None)
        if not payload.target_employee_id:
            return generic_json_body(False, None, 400, "target_employee_id is required", None)

        result = await transfer_candidates(
            db=db,
            current_employee_id=current_employee.id,
            candidate_ids=payload.candidate_ids,
            target_employee_id=payload.target_employee_id,
        )
        msg = f"Successfully transferred {result['transferred_count']} candidate(s) to {result['target_employee_name']}."
        return generic_json_body(True, result, 200, msg, None)

    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/candidate/transfer-preview")
async def preview_transfer_route(
    source_employee_id: int = Query(...),
    programme_id: int | None = Query(None),
    project_id: int | None = Query(None),
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    """Preview count and sample of candidates matching transfer filter."""
    try:
        result = await preview_candidates_for_transfer(
            db=db,
            current_employee_id=current_employee.id,
            source_employee_id=source_employee_id,
            programme_id=programme_id,
            project_id=project_id,
        )
        return generic_json_body(True, result, 200, "Preview fetched successfully", None)

    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/candidate/transfer-by-filter")
async def transfer_candidates_by_filter_route(
    payload: CandidateBulkTransferFilterPayload,
    db: Session = Depends(get_db),
    current_employee = Depends(get_current_employee),
):
    """Bulk transfer candidate ownership matching an employee and project/programme filter."""
    try:
        if not payload.source_employee_id or not payload.target_employee_id:
            return generic_json_body(False, None, 400, "source_employee_id and target_employee_id are required", None)

        result = await transfer_candidates_by_filter(
            db=db,
            current_employee_id=current_employee.id,
            source_employee_id=payload.source_employee_id,
            target_employee_id=payload.target_employee_id,
            programme_id=payload.programme_id,
            project_id=payload.project_id,
        )
        msg = f"Successfully transferred {result['transferred_candidates_count']} candidate(s) from {result['source_employee_name']} to {result['target_employee_name']}."
        return generic_json_body(True, result, 200, msg, None)

    except HTTPException as error:
        return generic_json_body(False, None, error.status_code, error.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))



