from datetime import date, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, model_validator

from app.models import Status


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    source: str
    company: str
    domain: str
    title: str
    location: str
    country: str
    countries: list[str]
    salary: str
    description: str
    url: str
    category: str
    bachelors: bool
    sponsorship: str
    posted_at: datetime | None
    is_active: bool


class JobPage(BaseModel):
    items: list[JobOut]
    total: int
    page: int
    page_size: int
    updated_at: datetime | None = None  # when the ingestion worker last saw a posting


# ---------- auth ----------


class RegisterIn(BaseModel):
    email: EmailStr
    password: Annotated[str, Field(min_length=8, max_length=128)]


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ---------- applications ----------

Text200 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Text300 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
Url = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]
Notes = Annotated[str, Field(max_length=10_000)]
NextStep = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]


class ApplicationCreate(BaseModel):
    """Either job_id (an ingested posting) or company + title (a job found elsewhere)."""

    job_id: int | None = None
    company: Text200 | None = None
    title: Text300 | None = None
    url: Url = ""
    status: Status = Status.saved
    notes: Notes = ""
    applied_on: date | None = None
    next_step: NextStep = ""
    next_step_on: date | None = None

    @model_validator(mode="after")
    def job_or_details(self):
        if self.job_id is None and not (self.company and self.title):
            raise ValueError("give job_id, or company and title")
        return self


class ApplicationUpdate(BaseModel):
    company: Text200 | None = None
    title: Text300 | None = None
    url: Url | None = None
    status: Status | None = None
    notes: Notes | None = None
    applied_on: date | None = None
    next_step: NextStep | None = None
    next_step_on: date | None = None


class StatusEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    from_status: Status | None
    to_status: Status
    changed_at: datetime


class ApplicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    job_id: int | None
    company: str
    title: str
    url: str
    domain: str
    status: Status
    notes: str
    applied_on: date | None
    next_step: str
    next_step_on: date | None
    created_at: datetime
    updated_at: datetime
    events: list[StatusEventOut]
