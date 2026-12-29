from typing import Protocol


class StoragePort(Protocol):
    """Port for private object storage (GCS in production, local filesystem in dev)."""

    def upload_bytes(self, object_key: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        """Persist bytes under object_key and return the object_key."""
        ...

    def download_bytes(self, object_key: str) -> bytes | None:
        """Return object bytes or None if not found."""
        ...

    def delete_object(self, object_key: str) -> bool:
        """Delete object by key; return True if deleted or absent."""
        ...
