from celery import Celery
from celery.schedules import crontab

from app.config import get_settings

_settings = get_settings()

celery_app = Celery(
    "ramametube",
    broker=_settings.celery_broker_url,
    backend=_settings.celery_result_backend,
    include=[
        "workers.transcode",
        "workers.trash_purge",
        "workers.backup",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_default_queue="default",
    timezone="UTC",
    enable_utc=True,
    # A worker killed mid-transcode gives the job back to the queue instead of losing it.
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    # Transcodes are long; one task per worker process at a time.
    worker_prefetch_multiplier=1,
    task_time_limit=6 * 3600,
    task_soft_time_limit=6 * 3600 - 300,
    result_expires=24 * 3600,
    beat_schedule={
        "purge-expired-trash": {
            "task": "workers.trash_purge.purge_expired",
            "schedule": crontab(hour=3, minute=30),
        },
        "expire-upload-sessions": {
            "task": "workers.trash_purge.expire_upload_sessions",
            "schedule": crontab(minute=15),
        },
        "expire-exports": {
            "task": "workers.backup.expire_exports",
            "schedule": crontab(hour=4, minute=0),
        },
    },
)
