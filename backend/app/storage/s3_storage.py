import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from app.config import Settings
from app.storage.base import ObjectStorage

_NOT_FOUND_CODES = {"404", "NoSuchKey", "NotFound"}
_DELETE_BATCH = 1000


class S3Storage(ObjectStorage):
    def __init__(self, settings: Settings) -> None:
        self._bucket = settings.s3_bucket
        shared = dict(
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            region_name=settings.s3_region,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                retries={"max_attempts": 5, "mode": "standard"},
            ),
        )
        # Internal client: uploads and downloads over the Docker network.
        self._client = boto3.client("s3", endpoint_url=settings.s3_endpoint_url, **shared)
        # Signing client: presigned URLs are signed against the public host, because
        # the browser sends that Host header. Signing against the internal name fails.
        self._signer = boto3.client(
            "s3",
            endpoint_url=settings.s3_public_url or settings.s3_endpoint_url,
            **shared,
        )

    def put_file(self, key: str, path, content_type: str | None = None) -> None:
        extra = {"ContentType": content_type} if content_type else None
        self._client.upload_file(str(path), self._bucket, key, ExtraArgs=extra)

    def put_bytes(self, key: str, data: bytes, content_type: str | None = None) -> None:
        kwargs = {"ContentType": content_type} if content_type else {}
        self._client.put_object(Bucket=self._bucket, Key=key, Body=data, **kwargs)

    def get_file(self, key: str, dest) -> None:
        try:
            self._client.download_file(self._bucket, key, str(dest))
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in _NOT_FOUND_CODES:
                raise FileNotFoundError(key) from exc
            raise

    def read_bytes(self, key: str) -> bytes:
        try:
            obj = self._client.get_object(Bucket=self._bucket, Key=key)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in _NOT_FOUND_CODES:
                raise FileNotFoundError(key) from exc
            raise
        return obj["Body"].read()

    def delete_object(self, key: str) -> None:
        self._client.delete_object(Bucket=self._bucket, Key=key)

    def delete_prefix(self, prefix: str) -> int:
        removed = 0
        batch: list[dict] = []
        paginator = self._client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=self._bucket, Prefix=prefix):
            for item in page.get("Contents", []):
                batch.append({"Key": item["Key"]})
                if len(batch) == _DELETE_BATCH:
                    removed += self._delete_batch(batch)
                    batch = []
        if batch:
            removed += self._delete_batch(batch)
        return removed

    def _delete_batch(self, objects: list[dict]) -> int:
        resp = self._client.delete_objects(
            Bucket=self._bucket, Delete={"Objects": objects, "Quiet": True}
        )
        return len(objects) - len(resp.get("Errors", []))

    def presigned_url(self, key: str, ttl_seconds: int) -> str:
        return self._signer.generate_presigned_url(
            "get_object",
            Params={"Bucket": self._bucket, "Key": key},
            ExpiresIn=ttl_seconds,
        )
