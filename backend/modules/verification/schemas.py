from pydantic import BaseModel, Field


class SubmitMarksRequest(BaseModel):
    test_id: int
    question_id: int
    marks_awarded: int = Field(ge=0)


class MarksItem(BaseModel):
    question_id: int
    marks_awarded: int = Field(ge=0)


class BatchSubmitMarksRequest(BaseModel):
    test_id: int
    marks: list[MarksItem]

