from fastapi.responses import JSONResponse
from fastapi.encoders import jsonable_encoder

def generic_json_body(success, data, status_code, message, error=None):
    return JSONResponse(
        content={
            "success": success,
            "status_code": status_code,
            "message": message,
            "data": jsonable_encoder(data) if data is not None else None,
            "error": error
        },
        status_code=status_code
    )