import json
import logging
import os
from io import BytesIO

from google import genai
from google.genai import types
from PIL import Image

logger = logging.getLogger(__name__)

def google_api_key() -> str:
    return (os.environ.get("GOOGLE_API_KEY") or "").strip()


# gemini-1.5-flash / gemini-2.0-flash(-lite) have been fully retired by
# Google (404 "no longer available to new users") — verified against the
# live API on 2026-09-17. gemini-3.6-flash is the current stable default.
MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.6-flash")
PDF_VISION_MAX_PAGES = int(os.environ.get("PDF_VISION_MAX_PAGES", "5"))
VISION_MODEL_FALLBACKS = (
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
)

# =====================================================
# CLIENT
# =====================================================


def get_client():
    return genai.Client(api_key=google_api_key())


# =====================================================
# PROMPT
# =====================================================

PROMPT = """
Analyze this architectural floor plan image.

Return ONLY valid JSON (no markdown).

Rules:
- List ONLY rooms you can clearly read from labels or dimension text on the drawing.
- For each room include area_sqft if written on the plan; otherwise omit area_sqft (do not guess).
- Use standard names: MASTER BEDROOM, BEDROOM, LIVING ROOM, KITCHEN, BATHROOM, TOILET, BALCONY, etc.
- total_area_sqft: use NET TOTAL / TOTAL BUILT UP from AREA STATEMENT table if visible (sq ft column), else sum of room areas, else null.
- area_statement_net_sqft: official net FSI+built-up total from AREA STATEMENT (sq ft), if shown.
- features: optional list from STAIR, BALCONY, PARKING, LIFT, TERRACE, CORRIDOR.
- scale_detected: return an explicit drawing scale such as "1:100" only when it is visibly printed; otherwise null.

{
  "rooms": [
    {"name": "BEDROOM", "area_sqft": 120, "width_ft": null, "height_ft": null}
  ],
  "total_area_sqft": null,
  "area_statement_net_sqft": null,
  "scale_detected": null,
  "features": []
}
"""


def merge_vision_pages(vision_pages: list[dict]) -> dict:
    """Combine room lists from multiple plan pages."""
    rooms: list[dict] = []
    features: list[str] = []
    total = None
    stmt_net = None
    scale_detected = None

    for data in vision_pages:
        if not data:
            continue
        for room in data.get("rooms") or []:
            if room and room.get("name"):
                rooms.append(room)
        for f in data.get("features") or []:
            if f and str(f).upper() not in features:
                features.append(str(f).upper())
        if data.get("area_statement_net_sqft"):
            stmt_net = data["area_statement_net_sqft"]
        elif data.get("total_area_sqft") and not total:
            total = data["total_area_sqft"]
        if not scale_detected and data.get("scale_detected"):
            scale_detected = data["scale_detected"]

    out: dict = {"rooms": rooms, "features": features}
    if stmt_net:
        out["area_statement_net_sqft"] = stmt_net
        out["total_area_sqft"] = stmt_net
    elif total:
        out["total_area_sqft"] = total
    if scale_detected:
        out["scale_detected"] = scale_detected
    return out


# =====================================================
# IMAGE HELPERS
# =====================================================


def pil_to_bytes(img):
    img = img.convert("RGB")

    buf = BytesIO()

    img.save(buf, format="JPEG", quality=90)

    return buf.getvalue()


# =====================================================
# GEMINI CALL
# =====================================================


def _quota_exceeded(exc: BaseException) -> bool:
    text = str(exc).upper()
    return "429" in text or "RESOURCE_EXHAUSTED" in text or "QUOTA" in text


def _friendly_vision_error(exc: BaseException) -> str:
    if _quota_exceeded(exc):
        return (
            "Gemini API quota exceeded (429). Enable billing in Google AI Studio or wait "
            "~1 minute and retry. PDF/image analysis needs Vision when OCR finds no areas."
        )
    return f"Vision API error: {exc}"


def _models_to_try() -> list[str]:
    primary = MODEL
    models = [primary]
    for m in VISION_MODEL_FALLBACKS:
        if m not in models:
            models.append(m)
    return models


def call_gemini(image_bytes):
    if not google_api_key():
        logger.warning("GOOGLE_API_KEY not set — Vision analysis skipped")
        return {}

    client = get_client()
    last_exc: Exception | None = None

    for model_name in _models_to_try():
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=[
                    types.Part.from_bytes(
                        data=image_bytes,
                        mime_type="image/jpeg",
                    ),
                    PROMPT,
                ],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            raw = response.text.strip()
            data = json.loads(raw)
            data["_model_used"] = model_name
            return data
        except json.JSONDecodeError:
            return {}
        except Exception as e:
            last_exc = e
            logger.warning("Vision model %s failed: %s", model_name, e)
            if not _quota_exceeded(e):
                break

    e = last_exc or RuntimeError("Vision API failed")
    code = "QUOTA_EXCEEDED" if _quota_exceeded(e) else "VISION_ERROR"
    return {
        "error": _friendly_vision_error(e),
        "error_code": code,
        "rooms": [],
    }


# =====================================================
# SAFE MERGE
# =====================================================


def _norm_room(name: str) -> str:
    if not name:
        return ""
    n = str(name).upper().strip()
    aliases = {
        "BED RM": "BEDROOM", "BED ROOM": "BEDROOM",
        "LIVING": "LIVING ROOM", "DINING": "DINING ROOM",
    }
    return aliases.get(n, n)


def merge_results(vision_data, legacy_data):
    if vision_data.get("_model_used"):
        legacy_data["vision_model"] = vision_data["_model_used"]
    if vision_data.get("scale_detected"):
        legacy_data["vision_scale_detected"] = vision_data["scale_detected"]

    if vision_data.get("error"):
        legacy_data["vision_error"] = vision_data["error"]
        if vision_data.get("error_code"):
            legacy_data["vision_error_code"] = vision_data["error_code"]
        legacy_data["notes"] = (
            (legacy_data.get("notes") or "") + " " + str(vision_data["error"])
        ).strip()

    if not vision_data or not vision_data.get("rooms"):
        if vision_data and vision_data.get("error") and not legacy_data.get("room_data"):
            legacy_data["notes"] = (
                (legacy_data.get("notes") or "")
                + " Vision AI found no rooms and reported an error — see vision_error."
            ).strip()
        return legacy_data

    legacy_rooms = list(legacy_data.get("room_data") or [])

    vision_rooms = []
    for room in vision_data.get("rooms", []):
        name = _norm_room(room.get("name") or "")
        if not name:
            continue
        area = room.get("area_sqft") or 0
        if not area and room.get("width_ft") and room.get("height_ft"):
            area = float(room["width_ft"]) * float(room["height_ft"])
        vision_rooms.append({
            "room": name,
            "label": name,
            "area": round(float(area), 2) if area else None,
            "width": room.get("width_ft"),
            "height": room.get("height_ft"),
            "unit": "sq ft",
            "floor": None,
            "wall_type": None,
            "confidence": 0.85,
            "source": "vision_ai",
        })

    if legacy_rooms:
        for legacy_room in legacy_rooms:
            lr = _norm_room(legacy_room.get("room", ""))
            legacy_room["room"] = lr
            for vision_room in vision_rooms:
                if lr == vision_room["room"]:
                    if not legacy_room.get("area") and vision_room.get("area"):
                        legacy_room["area"] = vision_room["area"]
                        legacy_room["confidence"] = max(
                            legacy_room.get("confidence", 0), 0.78,
                        )
                    if not legacy_room.get("width"):
                        legacy_room["width"] = vision_room.get("width")
                    if not legacy_room.get("height"):
                        legacy_room["height"] = vision_room.get("height")
        matched = {_norm_room(r.get("room", "")) for r in legacy_rooms}
        for vr in vision_rooms:
            if _norm_room(vr["room"]) not in matched and vr.get("area"):
                legacy_rooms.append(vr)
        final_rooms = legacy_rooms
    else:
        final_rooms = vision_rooms

    stmt_net = vision_data.get("area_statement_net_sqft")
    vision_total = stmt_net or vision_data.get("total_area_sqft")
    legacy_sum = sum(float(r.get("area") or 0) for r in final_rooms)
    if vision_total and (legacy_sum <= 0 or float(vision_total) > legacy_sum * 1.05):
        legacy_data["total_area"] = float(vision_total)
    else:
        legacy_data["total_area"] = legacy_sum
    if stmt_net:
        legacy_data.setdefault("area_statement", {})["net_built_up_sqft"] = float(stmt_net)

    features = list(legacy_data.get("features_found") or [])
    for f in vision_data.get("features") or []:
        if f and str(f).upper() not in features:
            features.append(str(f).upper())
    legacy_data["features_found"] = features

    legacy_data["room_data"] = final_rooms
    legacy_data["vision_used"] = True
    legacy_data["vision_model"] = MODEL
    legacy_data["vision_confidence"] = 0.72 if final_rooms else 0.0

    return legacy_data


# =====================================================
# PUBLIC FUNCTIONS
# =====================================================


def analyze_pdf_with_vision(file_bytes, legacy_result, max_pages: int | None = None):
    try:
        from blueprint_logic import convert_pdf_to_images

        page_limit = max_pages if max_pages is not None else PDF_VISION_MAX_PAGES
        logger.info(f"Converting PDF to images for vision analysis (max_pages={page_limit})")
        images = convert_pdf_to_images(file_bytes, max_pages=page_limit)

        logger.info("PDF converted to %s image page(s)", len(images) if images else 0)
        if not images:
            legacy_result["notes"] = (
                (legacy_result.get("notes") or "")
                + " PDF-to-image conversion returned no pages for Vision."
            ).strip()
            return legacy_result
        page_results = []
        for img in images[:page_limit]:
            logger.info("PDF page size for Vision: %sx%s", img.width, img.height)
            page_result = call_gemini(pil_to_bytes(img))
            logger.info("Vision result for PDF page: %s", page_result)
            page_results.append(page_result)
            if page_result.get("error_code") == "QUOTA_EXCEEDED":
                merged = merge_results(page_result, legacy_result)
                merged["vision_model"] = page_result.get("_model_used") or MODEL
                return merged

        vision_data = merge_vision_pages(page_results)
        logger.info("Merged PDF vision data: %s", vision_data)
        if not vision_data.get("rooms"):
            for pr in page_results:
                if pr.get("error"):
                    return merge_results(pr, legacy_result)
            return legacy_result

        merged = merge_results(vision_data, legacy_result)
        merged["vision_pages_analyzed"] = len(page_results)
        merged["vision_model"] = MODEL
        return merged

    except Exception as e:
        logger.error("PDF vision failed: %s", e)
        err = {"error": _friendly_vision_error(e), "rooms": []}
        if _quota_exceeded(e):
            err["error_code"] = "QUOTA_EXCEEDED"
        return merge_results(err, legacy_result)



def _resize_for_api(img: Image.Image, max_dim: int = 4096) -> Image.Image:
    w, h = img.size
    if max(w, h) <= max_dim:
        return img
    scale = max_dim / max(w, h)
    return img.resize((int(w * scale), int(h * scale)), Image.Resampling.LANCZOS)


def analyze_image_with_vision(file_bytes, legacy_result):
    try:
        image = _resize_for_api(Image.open(BytesIO(file_bytes)).convert("RGB"))
        vision_data = call_gemini(pil_to_bytes(image))
        if not vision_data:
            return legacy_result
        return merge_results(vision_data, legacy_result)

    except Exception as e:
        logger.error("Image vision failed: %s", e)
        err = {"error": _friendly_vision_error(e), "rooms": []}
        if _quota_exceeded(e):
            err["error_code"] = "QUOTA_EXCEEDED"
        return merge_results(err, legacy_result)



def analyze_dxf_with_vision(file_bytes, legacy_result):
    try:
        return legacy_result

    except Exception as e:
        logger.error(e)
        return legacy_result
