"""Helpers for storing and retrieving files from Google Cloud Storage.

All functions degrade gracefully: when the bucket or credentials are not
configured, uploads/uploads fall back to the local `uploads/` directory so
local development keeps working without a GCP project.
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
import os
import shutil
import tempfile
import time
from dotenv import load_dotenv

from google.api_core.exceptions import NotFound
from google.cloud.storage import Client

from core.config import settings

load_dotenv()

_client: Client | None = None
_LOCAL_MEDIA_ROOT: str | None = None
_GCS_NOT_CONFIGURED_WARNED: bool = False


def local_media_dir() -> str:
    """Absolute path to a writable directory used as the GCS fallback.

    Cloud Run's filesystem is read-only except /tmp, so the fallback dir is
    placed under the temp dir when the app dir is not writable.
    """
    global _LOCAL_MEDIA_ROOT
    if _LOCAL_MEDIA_ROOT is not None:
        return _LOCAL_MEDIA_ROOT

    candidates = [
        os.path.join(os.getcwd(), "uploads"),
        os.path.join(tempfile.gettempdir(), "uploads"),
    ]
    for candidate in candidates:
        try:
            os.makedirs(os.path.join(candidate, "photos"), exist_ok=True)
            os.makedirs(os.path.join(candidate, "resumes"), exist_ok=True)
            _LOCAL_MEDIA_ROOT = candidate
            return candidate
        except OSError:
            continue

    _LOCAL_MEDIA_ROOT = candidates[-1]
    return _LOCAL_MEDIA_ROOT


def is_enabled() -> bool:
    """True when running in production and a bucket name is configured.

    GCS access is restricted to production only; local development always
    falls back to the local `uploads/` directory.

    Credentials are resolved via Application Default Credentials: the
    GOOGLE_APPLICATION_CREDENTIALS key file, or the Cloud Run runtime
    service account on GCP (no key file required).
    """
    return settings.is_production and bool(settings.GCS_BUCKET_NAME)


def _get_client() -> Client | None:
    global _client, _GCS_NOT_CONFIGURED_WARNED
    if not is_enabled():
        if not _GCS_NOT_CONFIGURED_WARNED:
            print("GCS not configured: ENVIRONMENT must be 'production' (or 'prod') and GCS_BUCKET_NAME must be set; using local uploads/")
            _GCS_NOT_CONFIGURED_WARNED = True
        return None
    if _client is None:
        try:
            _client = Client()
        except Exception as e:
            print(f"Failed to initialize GCS client: {e}")
            return None
    return _client


def upload_bytes(object_key: str, data: bytes, content_type: str | None = None) -> bool:
    client = _get_client()
    if client is None:
        return False
    try:
        blob = client.bucket(settings.GCS_BUCKET_NAME).blob(object_key)
        blob.upload_from_string(data, content_type=content_type)
        return True
    except Exception as e:
        print(f"Error uploading to GCS ({object_key}): {e}")
        return False


def download_bytes(object_key: str) -> bytes | None:
    """Read an object from GCS, falling back to the local media dir when GCS is off."""
    client = _get_client()
    if client is None:
        local_path = _local_abspath(object_key)
        if local_path is None or not os.path.isfile(local_path):
            return None
        try:
            with open(local_path, "rb") as f:
                return f.read()
        except OSError as e:
            print(f"Error reading local file ({local_path}): {e}")
            return None
    try:
        blob = client.bucket(settings.GCS_BUCKET_NAME).blob(object_key)
        return blob.download_as_bytes()
    except NotFound:
        return None
    except Exception as e:
        print(f"Error downloading from GCS ({object_key}): {e}")
        return None


def delete_bytes(object_key: str) -> bool:
    """Delete an object from the bucket (GCS when enabled, local otherwise)."""
    if is_enabled():
        client = _get_client()
        if client is None:
            return False
        try:
            client.bucket(settings.GCS_BUCKET_NAME).blob(object_key).delete()
            return True
        except NotFound:
            return True
        except Exception as e:
            print(f"Error deleting from GCS ({object_key}): {e}")
            return False

    local_path = os.path.abspath(os.path.join(local_media_dir(), object_key))
    media_root = os.path.abspath(local_media_dir())
    if not local_path.startswith(media_root + os.sep):
        return False
    try:
        if os.path.isfile(local_path):
            os.remove(local_path)
        return True
    except OSError as e:
        print(f"Error deleting local file ({local_path}): {e}")
        return False


def _local_abspath(object_key: str) -> str | None:
    """Return the absolute local path for an object key if it stays under media root."""
    local_path = os.path.abspath(os.path.join(local_media_dir(), object_key))
    media_root = os.path.abspath(local_media_dir())
    if not local_path.startswith(media_root + os.sep):
        return None
    return local_path


def _normalize_dir_prefix(prefix: str) -> str:
    """Ensure directory prefixes have a trailing slash to prevent substring collisions in GCS."""
    if not prefix:
        return ""
    _, ext = os.path.splitext(prefix)
    if not ext and not prefix.endswith("/"):
        return f"{prefix}/"
    return prefix


def list_object_keys(prefix: str) -> list[str]:
    """List object keys under a prefix (GCS) or a directory (local fallback), sorted."""
    clean_prefix = _normalize_dir_prefix(prefix)
    if is_enabled():
        client = _get_client()
        if client is None:
            return []
        try:
            blobs = client.bucket(settings.GCS_BUCKET_NAME).list_blobs(prefix=clean_prefix)
            keys = sorted(blob.name for blob in blobs)
            # Fallback if objects were created without trailing slash delimiter
            if not keys and clean_prefix != prefix:
                all_blobs = client.bucket(settings.GCS_BUCKET_NAME).list_blobs(prefix=prefix)
                keys = sorted(
                    blob.name for blob in all_blobs
                    if blob.name == prefix or blob.name.startswith(f"{prefix}/")
                )
            return keys
        except Exception as e:
            print(f"Error listing GCS objects ({prefix}): {e}")
            return []

    local_path = _local_abspath(clean_prefix.rstrip("/"))
    if local_path is None or not os.path.isdir(local_path):
        return []
    try:
        return sorted(
            os.path.relpath(os.path.join(dirpath, filename), local_media_dir())
            for dirpath, _, filenames in os.walk(local_path)
            for filename in filenames
        )
    except OSError as e:
        print(f"Error listing local media ({prefix}): {e}")
        return []


def download_prefix(prefix: str, max_workers: int = 12) -> dict[str, bytes]:
    """Download every object under a prefix in parallel, returning {object_key: bytes}."""
    keys = list_object_keys(prefix)
    if not keys:
        return {}

    # For local fallback or single key, skip thread pool overhead
    if len(keys) == 1 or not is_enabled():
        result: dict[str, bytes] = {}
        for key in keys:
            data = download_bytes(key)
            if data is not None:
                result[key] = data
        return result

    result: dict[str, bytes] = {}
    workers = min(max_workers, len(keys))
    start_time = time.time()
    with ThreadPoolExecutor(max_workers=workers) as executor:
        future_to_key = {executor.submit(download_bytes, key): key for key in keys}
        for future in as_completed(future_to_key):
            key = future_to_key[future]
            try:
                data = future.result()
                if data is not None:
                    result[key] = data
            except Exception as e:
                print(f"Error downloading chunk ({key}): {e}")

    elapsed = time.time() - start_time
    print(f"[GCS] Parallel download: fetched {len(result)}/{len(keys)} chunks for '{prefix}' in {elapsed:.2f}s using {workers} workers")
    return result


def delete_prefix(prefix: str) -> bool:
    """Delete every object under a prefix (GCS) or the whole directory (local fallback)."""
    clean_prefix = _normalize_dir_prefix(prefix)
    if is_enabled():
        client = _get_client()
        if client is None:
            return False
        try:
            bucket = client.bucket(settings.GCS_BUCKET_NAME)
            blobs = list(bucket.list_blobs(prefix=clean_prefix))
            if not blobs and clean_prefix != prefix:
                all_blobs = list(bucket.list_blobs(prefix=prefix))
                blobs = [b for b in all_blobs if b.name == prefix or b.name.startswith(f"{prefix}/")]
            if blobs:
                bucket.delete_blobs(blobs)
            return True
        except Exception as e:
            print(f"Error deleting GCS objects under ({prefix}): {e}")
            return False

    local_path = _local_abspath(clean_prefix.rstrip("/"))
    if local_path is None:
        return False
    try:
        if os.path.isdir(local_path):
            shutil.rmtree(local_path)
        return True
    except OSError as e:
        print(f"Error deleting local media dir ({local_path}): {e}")
        return False
        return False