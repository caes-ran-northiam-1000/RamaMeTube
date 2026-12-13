from fastapi import APIRouter, status

from app.dependencies import CurrentDevice, CurrentUser, DbSession
from app.services import auth_service

router = APIRouter(tags=["Devices"])


@router.get("/devices")
def list_devices(user: CurrentUser, device: CurrentDevice, db: DbSession):
    return auth_service.list_devices(db, user, device)


@router.delete("/devices/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
def sign_out_device(device_id: str, user: CurrentUser, db: DbSession):
    auth_service.revoke_device(db, user, device_id)


@router.post("/devices/sign-out-all", status_code=status.HTTP_204_NO_CONTENT)
def sign_out_all(user: CurrentUser, db: DbSession):
    # Includes the current device, per the spec.
    auth_service.revoke_all_devices(db, user)
