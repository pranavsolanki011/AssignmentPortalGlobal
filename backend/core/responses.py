from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse


def generic_json_body(
    success: bool,
    data,
    status_code: int,
    message: str,
    error: str | None = None,
) -> JSONResponse:
    """Standardized JSON response envelope used across backend endpoints."""
    return JSONResponse(
        content={
            "success": success,
            "status_code": status_code,
            "message": message,
            "data": jsonable_encoder(data) if data is not None else None,
            "error": error,
        },
        status_code=status_code,
    )
