import mimetypes

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from core.storage import get_storage_adapter

# Register all ORM models so SQLAlchemy relationship resolution has full metadata
import modules.tenant_control.models  # noqa: F401
import modules.identity_access.models  # noqa: F401
import modules.organization.models  # noqa: F401
import modules.question_bank.models  # noqa: F401
import modules.candidate_lifecycle.models  # noqa: F401
import modules.assessment.models  # noqa: F401
import modules.proctoring.models  # noqa: F401
import modules.coding_assessment.models  # noqa: F401

from modules.assessment.routers import assessment_router, verification_router
from modules.candidate_lifecycle.routers import candidate_router, file_router
from modules.coding_assessment.routers import router as coding_router
from modules.identity_access.routers import auth_router, otp_router, rbac_router
from modules.organization.routers import router as org_router
from modules.proctoring.routers import router as proctoring_router
from modules.question_bank.routers import router as question_router
from modules.reporting.routers import router as reporting_router
from modules.tenant_control.routers import router as platform_router

app = FastAPI(
    title="Assignment Portal API",
    version="2.0.0",
    description="Multi-tenant Assessment & Onboarding Platform (Modular Monolith)",
)


@app.exception_handler(StarletteHTTPException)
async def custom_http_exception_handler(request: Request, exc: StarletteHTTPException):
    if exc.status_code == 404 and exc.detail == "Not Found":
        return JSONResponse(
            status_code=404,
            content={
                "detail": "Route not found on HAT backend (API endpoint does not exist)",
                "path": request.url.path,
                "method": request.method,
            },
        )
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {"message": "FastAPI server is running"}


@app.get("/health")
async def health_check():
    return {"status": "ok"}


@app.get("/uploads/{object_path:path}")
async def serve_upload(object_path: str):
    """Serve media from configured StoragePort (GCS or local uploads)."""
    data = get_storage_adapter().download_bytes(object_path)
    if data is None:
        raise HTTPException(status_code=404, detail="File not found")
    media_type = mimetypes.guess_type(object_path)[0] or "application/octet-stream"
    return Response(content=data, media_type=media_type)


app.include_router(platform_router)
app.include_router(auth_router)
app.include_router(otp_router)
app.include_router(rbac_router)
app.include_router(org_router)
app.include_router(question_router)
app.include_router(candidate_router)
app.include_router(file_router)
app.include_router(assessment_router)
app.include_router(verification_router)
app.include_router(proctoring_router)
app.include_router(coding_router)
app.include_router(reporting_router)
