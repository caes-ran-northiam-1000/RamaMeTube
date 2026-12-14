from typing import Annotated

from fastapi import APIRouter, Query, Request, status
from pydantic import BaseModel

from app.core.request import get_client_ip
from app.dependencies import CurrentDevice, CurrentUser, DbSession
from app.services import audit_service, auth_service, diagnostics_service, export_service, quota_service

router = APIRouter(tags=["Storage"])


class AccountDeleteIn(BaseModel):
    password: str
    code: str | None = None           # TOTP or recovery code, when 2FA is on


@router.get("/storage/usage")
def usage(user: CurrentUser, db: DbSession):
    return quota_service.usage(db, user)


@router.delete("/storage/transcodes", status_code=status.HTTP_202_ACCEPTED)
def delete_transcodes(user: CurrentUser, db: DbSession):
    # Removes generated renditions only. Originals are kept.
    return quota_service.queue_delete_transcodes(db, user)


@router.post("/storage/export", status_code=status.HTTP_202_ACCEPTED)
def start_export(user: CurrentUser, db: DbSession):
    return export_service.start(db, user)


@router.get("/storage/export/{job_id}")
def export_status(job_id: str, user: CurrentUser, db: DbSession):
    return export_service.status(db, user, job_id)


@router.get("/system/diagnostics")
def system_diagnostics(user: CurrentUser):
    # Health details are intentionally status-only; no hostnames, credentials or secrets.
    return diagnostics_service.snapshot()


@router.get("/account/activity")
def account_activity(
    user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
):
    return audit_service.recent_events(db, user.id, limit=limit)


@router.delete("/account", status_code=status.HTTP_202_ACCEPTED)
def delete_account(
    body: AccountDeleteIn, user: CurrentUser, device: CurrentDevice, db: DbSession, request: Request
):
    # Requires the password (and a 2FA code if enabled). Removes DB rows and the
    # user's whole storage prefix, which is queued as a Celery task.
    return auth_service.queue_account_delete(
        db, user, body.password, body.code, device.id, get_client_ip(request)
    )
