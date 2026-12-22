from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.db import DB
from app.models import Application, Job, Status, StatusEvent, User
from app.schemas import ApplicationCreate, ApplicationOut, ApplicationUpdate
from app.security import CurrentUser

router = APIRouter(prefix="/api/applications", tags=["applications"])

# Moving to any of these without an applied date means the user applied today.
PAST_APPLYING = {Status.applied, Status.oa, Status.interview, Status.offer, Status.rejected}


def set_status(app: Application, new: Status, now: datetime) -> None:
    if app.status == new and app.events:
        return
    app.events.append(StatusEvent(from_status=app.status if app.events else None, to_status=new, changed_at=now))
    app.status = new
    if new in PAST_APPLYING and app.applied_on is None:
        app.applied_on = now.date()


def get_owned(db: DB, user: User, app_id: int) -> Application:
    app = db.get(Application, app_id, options=[selectinload(Application.events), selectinload(Application.job)])
    # Someone else's application looks the same as a missing one, so ids can't be probed.
    if app is None or app.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    return app


@router.get("", response_model=list[ApplicationOut])
def list_applications(db: DB, user: CurrentUser, status: Status | None = None) -> list[Application]:
    stmt = (
        select(Application)
        .where(Application.user_id == user.id)
        .options(selectinload(Application.events), selectinload(Application.job))
        .order_by(Application.updated_at.desc(), Application.id.desc())
    )
    if status:
        stmt = stmt.where(Application.status == status)
    return list(db.scalars(stmt))


@router.post("", response_model=ApplicationOut, status_code=status.HTTP_201_CREATED)
def create_application(body: ApplicationCreate, db: DB, user: CurrentUser) -> Application:
    app = Application(
        user_id=user.id,
        notes=body.notes,
        applied_on=body.applied_on,
        status=body.status,
        next_step=body.next_step,
        next_step_on=body.next_step_on,
    )
    if body.job_id is not None:
        job = db.get(Job, body.job_id)
        if job is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
        app.job_id, app.company, app.title, app.url = job.id, job.company, job.title, job.url
    if body.company:
        app.company = body.company
    if body.title:
        app.title = body.title
    if body.url:
        app.url = body.url
    set_status(app, body.status, datetime.now(UTC))
    db.add(app)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "You are already tracking this job") from None
    return app


@router.get("/{app_id}", response_model=ApplicationOut)
def get_application(app_id: int, db: DB, user: CurrentUser) -> Application:
    return get_owned(db, user, app_id)


@router.patch("/{app_id}", response_model=ApplicationOut)
def update_application(app_id: int, body: ApplicationUpdate, db: DB, user: CurrentUser) -> Application:
    app = get_owned(db, user, app_id)
    changes = body.model_dump(exclude_unset=True)
    new_status = changes.pop("status", None)
    for key, value in changes.items():
        if value is None and key not in ("applied_on", "next_step_on"):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{key} cannot be null")
        setattr(app, key, value)
    if new_status is not None:
        set_status(app, new_status, datetime.now(UTC))
    db.commit()
    return app


@router.delete("/{app_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_application(app_id: int, db: DB, user: CurrentUser) -> Response:
    db.delete(get_owned(db, user, app_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
