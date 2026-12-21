from pydantic import BaseModel
from typing import Optional
from datetime import datetime


class SubmitAnswerRequest(BaseModel):
    candidate_token: str
    question_id: int
    answer: str


class SubmitTestRequest(BaseModel):
    candidate_token: str


class ViolationRequest(BaseModel):
    candidate_token: str
    type: str
    count: int
    timestamp: str


class ViolationResponse(BaseModel):
    id: int
    test_attempt_id: int
    violation_type: str
    violation_count: int
    occurred_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class ResultsQueryParams(BaseModel):
    search: Optional[str] = None
    programme_id: Optional[int] = None
    project_id: Optional[int] = None
    no_project: bool = False
    status: Optional[str] = None
    is_flagged: Optional[bool] = None
    skip: int = 0
    limit: Optional[int] = 50
