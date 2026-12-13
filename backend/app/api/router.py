from fastapi import APIRouter

from app.api import (
    auth,
    canvas,
    collections,
    devices,
    feed,
    health,
    history,
    search,
    sharing,
    storage,
    stream,
    trash,
    uploads,
    videos,
)

api_router = APIRouter()

# Each module declares full paths (e.g. "/videos/{video_id}"), so nothing is prefixed here.
# Routing order matters for literal vs. parameter paths; each module handles it locally.
for module in (
    health,
    auth,
    uploads,
    videos,
    stream,
    feed,
    canvas,
    collections,
    history,
    search,
    sharing,
    trash,
    devices,
    storage,
):
    api_router.include_router(module.router)
