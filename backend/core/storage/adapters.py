import os
from typing import Optional

from core.config import settings
from core.storage.interface import StoragePort


class LocalStorageAdapter:
    """Local filesystem storage adapter for dev/testing."""

    def __init__(self, root_dir: Optional[str] = None) -> None:
        if root_dir:
            self.root_dir = os.path.abspath(root_dir)
        else:
            backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            self.root_dir = os.path.join(backend_dir, "uploads")
        os.makedirs(self.root_dir, exist_ok=True)

    def _resolve(self, object_key: str) -> str:
        clean_key = object_key.lstrip("/")
        target = os.path.abspath(os.path.join(self.root_dir, clean_key))
        if not target.startswith(self.root_dir + os.sep):
            raise ValueError("Invalid object key path traversal")
        return target

    def upload_bytes(self, object_key: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        target = self._resolve(object_key)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "wb") as f:
            f.write(data)
        return object_key

    def download_bytes(self, object_key: str) -> bytes | None:
        try:
            target = self._resolve(object_key)
        except ValueError:
            return None
        if not os.path.isfile(target):
            return None
        with open(target, "rb") as f:
            return f.read()

    def delete_object(self, object_key: str) -> bool:
        try:
            target = self._resolve(object_key)
        except ValueError:
            return False
        if os.path.isfile(target):
            os.remove(target)
        return True


class GcsStorageAdapter:
    """Google Cloud Storage adapter for production."""

    def __init__(self, bucket_name: str) -> None:
        from google.cloud import storage

        self.client = storage.Client()
        self.bucket = self.client.bucket(bucket_name)

    def upload_bytes(self, object_key: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        blob = self.bucket.blob(object_key)
        blob.upload_from_string(data, content_type=content_type)
        return object_key

    def download_bytes(self, object_key: str) -> bytes | None:
        blob = self.bucket.blob(object_key)
        if not blob.exists():
            return None
        return blob.download_as_bytes()

    def delete_object(self, object_key: str) -> bool:
        blob = self.bucket.blob(object_key)
        if blob.exists():
            blob.delete()
        return True


def get_storage_adapter() -> StoragePort:
    if settings.is_production and settings.GCS_BUCKET_NAME:
        return GcsStorageAdapter(settings.GCS_BUCKET_NAME)
    return LocalStorageAdapter()
