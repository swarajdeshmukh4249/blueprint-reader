import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


# At the top of supabase_worker.py
import sys
import traceback

def process_pdf(job_data):
    try:
        filename = job_data['filename']
        print(f"Starting PDF: {filename}")
        
        # Test poppler is available
        import subprocess
        result = subprocess.run(['pdfinfo', '--version'], 
                              capture_output=True, text=True)
        print(f"Poppler version: {result.stdout or result.stderr}")
        
        # Test tesseract
        import pytesseract
        print(f"Tesseract version: {pytesseract.get_tesseract_version()}")
        
        # your existing PDF code...
        
    except Exception as e:
        print(f"PDF CRASH: {type(e).__name__}: {str(e)}")
        traceback.print_exc()
        raise


# Load .env BEFORE blueprint_logic import so GOOGLE_API_KEY is visible to Vision/OCR paths.
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))


def _load_env_early() -> None:
    path = os.path.join(_BACKEND_DIR, ".env")
    if not os.path.exists(path):
        return
    with open(path, "r", encoding="utf-8") as env_file:
        for raw_line in env_file:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key, value = key.strip(), value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value


_load_env_early()

from blueprint_logic import analyze_blueprint  # noqa: E402

try:
    import certifi
except ImportError:
    certifi = None


DEFAULT_POLL_INTERVAL = 5
JOB_COLUMNS = "id,file_name,file_path,file_type,storage_bucket,status,result,error,created_at,updated_at"


def build_ssl_context() -> ssl.SSLContext:
    if certifi is not None:
        return ssl.create_default_context(cafile=certifi.where())
    return ssl.create_default_context()


def load_env_file(path: str) -> None:
    if not os.path.exists(path):
        return

    with open(path, "r", encoding="utf-8") as env_file:
        for raw_line in env_file:
            line = raw_line.strip()

            if not line or line.startswith("#") or "=" not in line:
                continue

            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")

            if key and key not in os.environ:
                os.environ[key] = value


def get_env(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def build_headers(api_key: str, extra_headers: dict[str, str] | None = None) -> dict[str, str]:
    headers = {
        "apikey": api_key,
        "Authorization": f"Bearer {api_key}",
    }
    if extra_headers:
        headers.update(extra_headers)
    return headers


def make_request(
    url: str,
    api_key: str,
    method: str = "GET",
    body: bytes | None = None,
    extra_headers: dict[str, str] | None = None,
) -> Any:
    headers = build_headers(api_key, extra_headers)
    request = urllib.request.Request(url=url, data=body, headers=headers, method=method)
    ssl_context = build_ssl_context()

    try:
        with urllib.request.urlopen(request, timeout=60, context=ssl_context) as response:
            raw = response.read()
            if not raw:
                return None
            return json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"{method} {url} failed with {exc.code}: {detail}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"{method} {url} failed: {exc.reason}") from exc


def fetch_next_job(project_url: str, service_role_key: str) -> dict[str, Any] | None:
    query = urllib.parse.urlencode(
        {
            "select": JOB_COLUMNS,
            "status": "eq.queued",
            "order": "created_at.asc",
            "limit": "1",
        }
    )
    url = f"{project_url}/rest/v1/analysis_jobs?{query}"
    jobs = make_request(
        url,
        service_role_key,
        extra_headers={
            "Prefer": "return=representation",
            "Content-Type": "application/json",
        },
    )

    if not jobs:
        return None

    return jobs[0]


def update_job(
    project_url: str,
    service_role_key: str,
    job_id: str,
    payload: dict[str, Any],
) -> None:
    query = urllib.parse.urlencode({"id": f"eq.{job_id}"})
    url = f"{project_url}/rest/v1/analysis_jobs?{query}"
    make_request(
        url,
        service_role_key,
        method="PATCH",
        body=json.dumps(payload).encode("utf-8"),
        extra_headers={
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
    )


def download_file(project_url: str, service_role_key: str, bucket: str, file_path: str) -> bytes:
    encoded_path = urllib.parse.quote(file_path, safe="/")
    url = f"{project_url}/storage/v1/object/{bucket}/{encoded_path}"
    request = urllib.request.Request(
        url=url,
        headers=build_headers(service_role_key),
        method="GET",
    )
    ssl_context = build_ssl_context()

    try:
        with urllib.request.urlopen(request, timeout=120, context=ssl_context) as response:
            return response.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Download failed with {exc.code}: {detail}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Download failed: {exc.reason}") from exc


def format_user_error(result: dict[str, Any]) -> str:
    """Human-readable job error — never bare FAILED."""
    code = result.get("error_code") or "ANALYSIS_ERROR"
    msg = result.get("error") or result.get("notes") or "Analysis could not complete"
    hint = ""
    if code == "NO_ROOMS_DETECTED":
        hint = " Upload DXF or IFC, or enable Gemini billing for scanned PDFs."
    elif code == "IFC_UNAVAILABLE":
        hint = " Redeploy worker with ifcopenshell installed."
    elif code == "QUOTA_EXCEEDED" or "429" in str(msg):
        hint = " Enable Google AI billing or set GEMINI_MODEL=gemini-3.1-flash-lite."
    elif code == "UNSUPPORTED_FORMAT":
        hint = " Use DXF, DWG, IFC, PDF, or PNG."
    elif code == "DEPENDENCY_MISSING":
        hint = " Export DWG as DXF from AutoCAD, or install LibreDWG (dwg2dxf) on the worker."
    return f"[{code}] {msg}{hint}"


def process_job(project_url: str, service_role_key: str, job: dict[str, Any]) -> None:
    job_id = str(job["id"])
    bucket = str(job.get("storage_bucket") or "blueprints")
    file_path = str(job["file_path"])
    file_name = str(job["file_name"])

    print(f"Processing job {job_id} for {file_name}", flush=True)

    update_job(
        project_url,
        service_role_key,
        job_id,
        {
            "status": "processing",
            "error": None,
        },
    )

    try:
        file_bytes = download_file(project_url, service_role_key, bucket, file_path)
        result = analyze_blueprint(file_bytes, file_name)

        if result.get("error"):
            user_err = format_user_error(result)
            update_job(
                project_url,
                service_role_key,
                job_id,
                {"status": "failed", "result": result, "error": user_err},
            )
            print(f"Failed job {job_id}: {user_err}", file=sys.stderr, flush=True)
            return

        total_area = float(result.get("total_area") or 0)
        rooms_with_area = (result.get("extraction_quality") or {}).get(
            "rooms_with_area", 0,
        )
        warning = result.get("vision_error")
        if result.get("vision_error_code") == "QUOTA_EXCEEDED":
            warning = result.get("vision_error") or (
                "Gemini API quota exceeded (429). Use gemini-3.1-flash-lite, enable billing "
                "in Google AI Studio, or wait and retry."
            )
        if not warning and total_area <= 0 and rooms_with_area == 0:
            warning = (
                "No rooms or areas detected. For scanned PDF/JPG enable Gemini billing "
                "or upload DXF. OCR ran: "
                f"tesseract={result.get('tesseract_available')}."
            )

        update_job(
            project_url,
            service_role_key,
            job_id,
            {
                "status": "completed",
                "result": result,
                "error": warning,
            },
        )
        print(
            f"Completed job {job_id} area={total_area} vision={result.get('vision_used')} "
            f"tesseract={result.get('tesseract_available')}",
            flush=True,
        )
    except Exception as exc:
        user_err = f"[WORKER_ERROR] {type(exc).__name__}: {exc}"
        update_job(
            project_url,
            service_role_key,
            job_id,
            {
                "status": "failed",
                "error": user_err,
                "result": {"error_code": "WORKER_ERROR", "error": str(exc)},
            },
        )
        print(f"Failed job {job_id}: {user_err}", file=sys.stderr, flush=True)


def main() -> int:
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    load_env_file(os.path.join(backend_dir, ".env"))

    project_url = get_env("SUPABASE_URL").rstrip("/")
    service_role_key = get_env("SUPABASE_SERVICE_ROLE_KEY")
    poll_interval = int(os.environ.get("SUPABASE_POLL_INTERVAL", DEFAULT_POLL_INTERVAL))

    print("Supabase worker started", flush=True)

    while True:
        try:
            job = fetch_next_job(project_url, service_role_key)
            if not job:
                time.sleep(poll_interval)
                continue

            process_job(project_url, service_role_key, job)
        except KeyboardInterrupt:
            print("Worker stopped", flush=True)
            return 0
        except Exception as exc:
            print(f"Worker loop error: {exc}", file=sys.stderr, flush=True)
            time.sleep(poll_interval)


if __name__ == "__main__":
    raise SystemExit(main())