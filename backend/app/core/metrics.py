from prometheus_client import Counter, Gauge, Histogram

HTTP_REQUESTS = Counter(
    "rmt_http_requests_total", "HTTP requests", ["method", "route", "status"]
)
HTTP_LATENCY = Histogram(
    "rmt_http_request_seconds", "HTTP request latency", ["method", "route"]
)
UPLOADS_FAILED = Counter("rmt_uploads_failed_total", "Uploads that failed validation or assembly")
TRANSCODES = Counter("rmt_transcodes_total", "Transcode runs by outcome", ["outcome"])
TRANSCODE_SECONDS = Histogram("rmt_transcode_seconds", "Wall time per transcode")

USER_QUOTA_USAGE = Gauge("rmt_user_quota_usage_ratio", "Fraction of a user storage quota consumed", ["user_id"])
