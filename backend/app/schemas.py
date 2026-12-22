from datetime import datetime

from pydantic import BaseModel, ConfigDict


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
