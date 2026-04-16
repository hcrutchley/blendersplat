"""R2 (S3-compatible) helpers for the Modal pipeline."""

from __future__ import annotations

import io
import json
import os
from pathlib import Path
from typing import Iterable

import boto3
from botocore.client import Config


def _client():
    account_id = os.environ["R2_ACCOUNT_ID"]
    return boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        config=Config(signature_version="s3v4"),
        region_name="auto",
    )


def _bucket() -> str:
    return os.environ["R2_BUCKET_NAME"]


def list_keys(prefix: str) -> list[str]:
    s3 = _client()
    keys: list[str] = []
    continuation: str | None = None
    while True:
        kwargs: dict = {"Bucket": _bucket(), "Prefix": prefix}
        if continuation:
            kwargs["ContinuationToken"] = continuation
        resp = s3.list_objects_v2(**kwargs)
        for obj in resp.get("Contents", []) or []:
            keys.append(obj["Key"])
        if not resp.get("IsTruncated"):
            break
        continuation = resp.get("NextContinuationToken")
    return keys


def download_prefix(prefix: str, dest: Path) -> list[Path]:
    """Download every object under `prefix` into `dest`, preserving basenames."""
    dest.mkdir(parents=True, exist_ok=True)
    keys = list_keys(prefix)
    s3 = _client()
    paths: list[Path] = []
    for key in keys:
        name = key.rsplit("/", 1)[-1]
        if not name:
            continue
        local = dest / name
        s3.download_file(_bucket(), key, str(local))
        paths.append(local)
    return paths


def upload_file(local: Path, key: str, content_type: str | None = None) -> None:
    extra = {"ContentType": content_type} if content_type else {}
    _client().upload_file(str(local), _bucket(), key, ExtraArgs=extra)


def upload_many(files: Iterable[tuple[Path, str]]) -> None:
    for local, key in files:
        upload_file(local, key)


def put_json(key: str, payload: dict) -> None:
    body = io.BytesIO(json.dumps(payload).encode("utf-8"))
    _client().upload_fileobj(body, _bucket(), key, ExtraArgs={"ContentType": "application/json"})


def put_text(key: str, text: str) -> None:
    body = io.BytesIO(text.encode("utf-8"))
    _client().upload_fileobj(body, _bucket(), key, ExtraArgs={"ContentType": "text/plain; charset=utf-8"})
