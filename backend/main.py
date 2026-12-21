from fastapi import FastAPI, HTTPException, Request
from contextlib import asynccontextmanager
from fastapi.responses import Response, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from modules.auth.routes import router as auth_router
from modules.onboarding.routes import router as onboarding_router
from modules.admin_questionaire.routes import router as admin_questionaire_router
from modules.hat.routes import router as hat_router
from modules.verification.routes import router as verification_router
from modules.hat.utils import initialize_insightface
from fastapi.middleware.cors import CORSMiddleware
import os
import mimetypes
import core.gcs as gcs
from core.database import engine, SessionLocal
import modules.auth.models as auth_models
from modules.auth.models import Department, Role, Programme, Project
from shared.enums import RoleEnum, Department as EnumDepartment, QAProgrammeEnum, QAProjectEnum

@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        for dept in EnumDepartment:
            if not db.query(Department).filter(Department.name == dept.value).first():
                db.add(Department(name=dept.value))
        db.commit()

        qa_dept = db.query(Department).filter(Department.name == EnumDepartment.QA.value).first()
        ta_dept = db.query(Department).filter(Department.name == EnumDepartment.TA.value).first()

        for role in RoleEnum:
            if not db.query(Role).filter(Role.name == role.value).first():
                db.add(Role(name=role.value))

        for prog in QAProgrammeEnum:
            if not db.query(Programme).filter(Programme.name == prog.value).first():
                db.add(Programme(name=prog.value, department_id=qa_dept.id if qa_dept else None))
        db.flush()

        qa_programme = db.query(Programme).filter(Programme.name == QAProgrammeEnum.PSE.value).first()

        for proj in QAProjectEnum:
            project_db = db.query(Project).filter(Project.name == proj.value).first()
            if not project_db:
                db.add(Project(name=proj.value, programme_id=qa_programme.id if qa_programme else None))
            elif project_db.programme_id is None:
                project_db.programme_id = qa_programme.id if qa_programme else None
        
        db.commit()
    except Exception as e:
        print(f"Error initializing database: {e}")
    finally:
        db.close()
    
    # Eagerly load InsightFace model weights before accepting requests
    # initialize_insightface()

    yield

app = FastAPI(lifespan=lifespan)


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
origins = ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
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

gcs.local_media_dir()

@app.get("/uploads/{object_path:path}")
async def serve_upload(object_path: str):
    """Serve private media from GCS, falling back to the local uploads dir."""
    data = gcs.download_bytes(object_path)

    if data is None:
        media_root = os.path.abspath(gcs.local_media_dir())
        local_path = os.path.abspath(os.path.join(media_root, object_path))
        if not local_path.startswith(media_root + os.sep) or not os.path.isfile(local_path):
            raise HTTPException(status_code=404, detail="File not found")
        with open(local_path, "rb") as f:
            data = f.read()

    media_type = mimetypes.guess_type(object_path)[0] or "application/octet-stream"
    return Response(content=data, media_type=media_type)

app.include_router(auth_router)
app.include_router(onboarding_router)
app.include_router(admin_questionaire_router)
app.include_router(hat_router)
app.include_router(verification_router)