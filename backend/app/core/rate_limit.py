import logging
import time
from collections.abc import Callable

import redis
from fastapi import HTTPException, Request, status

from app.config import get_settings
from app.core.request import get_client_ip

log = logging.getLogger(__name__)

_client: redis.Redis | None = None
WINDOW_SECONDS = 60


def _redis() -> redis.Redis:
    global _client
    if _client is None:
        _client = redis.Redis.from_url(get_settings().redis_url, socket_timeout=0.5)
    return _client


def _limit_for(scope: str) -> int:
    settings = get_settings()
    if scope == "auth":
        return settings.rate_limit_auth_per_minute
    return settings.rate_limit_default_per_minute


def _client_ip(request: Request) -> str:
    # uvicorn runs with --proxy-headers, so this is the real client behind nginx.
    return get_client_ip(request) or "unknown"


def rate_limit(scope: str, *, key_suffix: Callable[[Request], str] | None = None):
    """Dependency factory: fixed one-minute window per client IP and scope.

    Auth scope fails closed if Redis is down (brute-force protection must not
    switch off silently). Other scopes fail open and log the problem.
    """

    def dependency(request: Request) -> None:
        window = int(time.time()) // WINDOW_SECONDS
        keys = [f"rl:{scope}:ip:{_client_ip(request)}:{window}"]
        if key_suffix is not None:
            suffix = key_suffix(request)
            keys.append(f"rl:{scope}:token:{suffix}:{window}")
        try:
            counts = []
            client = _redis()
            for key in keys:
                count = client.incr(key)
                if count == 1:
                    client.expire(key, WINDOW_SECONDS + 5)
                counts.append(count)
        except redis.RedisError:
            log.exception("rate limiter unavailable (scope=%s)", scope)
            if scope == "auth":
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Service temporarily unavailable",
                ) from None
            return

        if any(count > _limit_for(scope) for count in counts):
            retry_after = WINDOW_SECONDS - (int(time.time()) % WINDOW_SECONDS)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests",
                headers={"Retry-After": str(retry_after)},
            )

    return dependency
