"""Extract Thai lottery tips & verify next draw date (Gemini Search Grounding + regex fallback)."""

from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterable

import httpx

from lotto_pipeline.models import CalendarDraw

GEMINI_ENDPOINT = (
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
)

_THAI_MONTHS_LONG = (
    "มกราคม",
    "กุมภาพันธ์",
    "มีนาคม",
    "เมษายน",
    "พฤษภาคม",
    "มิถุนายน",
    "กรกฎาคม",
    "สิงหาคม",
    "กันยายน",
    "ตุลาคม",
    "พฤศจิกายน",
    "ธันวาคม",
)

_THAI_MONTHS_PATTERN = (
    r"(?:ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.|"
    r"มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)"
)
_DATE_RE = re.compile(
    rf"(?<!\d)\d{{1,2}}\s*{_THAI_MONTHS_PATTERN}(?:\s*\d{{2,4}})?|\b\d{{1,2}}/\d{{1,2}}/\d{{2,4}}\b"
)
_NOISE_RE = re.compile(
    r"(?:ปี|พ\.ศ\.)\s*\d{2,4}|\d+(?:,\d{3})*\s*(?:บาท|ล้าน|แสน|หมื่น|พัน|ใบ|งวด|ปี|ครั้ง|โมง|นาที|%|คน|ชุด|ตัว|เลข|สำนัก|อันดับ)"
)
_NON_GLO_RE = re.compile(r"หวยลาว|หวยฮานอย|หวยยี่กี|หวยหุ้น|หวยมาเลย์")
_IGNORED_YEARS = {str(y) for y in range(2555, 2580)} | {str(y) for y in range(2015, 2035)}
_TOKEN_3_RE = re.compile(r"(?<!\d)(\d{3})(?!\d)")
_TOKEN_2_RE = re.compile(r"(?<!\d)(\d{2})(?!\d)")
_CODE_FENCE_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)


def _format_thai_date_long(iso_date: str) -> str:
    y, m, d = iso_date.split("-")
    return f"{int(d)} {_THAI_MONTHS_LONG[int(m) - 1]} {int(y) + 543}"


def _slugify_publisher(name: str, prefix: str = "rss") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9ก-๙]+", "-", (name or "").strip().lower()).strip("-")
    if not cleaned:
        return f"{prefix}-news"
    ascii_part = re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")
    if ascii_part and len(ascii_part) >= 3:
        return f"{prefix}-{ascii_part[:32]}"
    digest = hashlib.sha1(cleaned.encode("utf-8")).hexdigest()[:8]
    return f"{prefix}-{digest}"


def parse_json_from_text(text: str) -> Any | None:
    """Safely extract JSON object or array from model output (with or without code fences)."""
    if not text:
        return None
    raw = text.strip()
    fence = _CODE_FENCE_RE.search(raw)
    if fence:
        raw = fence.group(1).strip()

    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        pass

    # Fallback: locate outermost [...] or {...}
    for open_ch, close_ch in (("[", "]"), ("{", "}")):
        start = raw.find(open_ch)
        end = raw.rfind(close_ch)
        if start != -1 and end > start:
            try:
                return json.loads(raw[start : end + 1])
            except json.JSONDecodeError:
                continue
    return None


def _extract_grounding_urls(candidate: dict) -> list[str]:
    meta = candidate.get("groundingMetadata") or {}
    chunks = meta.get("groundingChunks") or []
    urls: list[str] = []
    for ch in chunks:
        web = ch.get("web") or {}
        uri = str(web.get("uri") or "").strip()
        if uri and uri not in urls:
            urls.append(uri)
    return urls


def _validate_next_draw_date(
    candidate_iso: str, last_final_draw: str | None, today: date
) -> bool:
    """Verify candidate draw date satisfies strict calendar sanity bounds."""
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", candidate_iso or ""):
        return False
    try:
        cand = date.fromisoformat(candidate_iso)
    except ValueError:
        return False
    if cand < today:
        return False
    if last_final_draw:
        try:
            prev = date.fromisoformat(last_final_draw)
            if cand <= prev:
                return False
            if (cand - prev).days > 35:
                return False
        except ValueError:
            pass
    elif (cand - today).days > 35:
        return False
    return True


def verify_next_draw_with_gemini(
    last_final_draw: str | None,
    today: date,
    api_key: str | None = None,
) -> CalendarDraw | None:
    """Verify the actual next Thai GLO draw date using Gemini + Google Search Grounding."""
    key = (api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")).strip()
    if not key:
        return None

    today_th = _format_thai_date_long(today.isoformat())
    prev_th = _format_thai_date_long(last_final_draw) if last_final_draw else "ไม่ระบุ"
    prompt = (
        f"วันนี้คือวันที่ {today_th} ({today.isoformat()})\n"
        f"งวดสลากกินแบ่งรัฐบาลไทยล่าสุดที่ออกรางวัลไปแล้วคือวันที่ {prev_th} ({last_final_draw or '-'})\n"
        "กรุณาค้นหาประกาศทางการของสำนักงานสลากกินแบ่งรัฐบาล (GLO) หรือข่าวไทยรัฐ/สนุก/กะปุก "
        "เพื่อระบุวันที่ออกรางวัลสลากกินแบ่งรัฐบาลไทย 'งวดถัดไป' ที่แน่นอน "
        "(ตรวจสอบการเลื่อนวันเพราะวันขึ้นปีใหม่ วันครู วันแรงงาน หรือวันสำคัญทางศาสนาด้วย)\n"
        "ตอบกลับเป็น JSON Object เท่านั้น ห้ามมีข้อความอื่น:\n"
        '{"draw_date": "YYYY-MM-DD", "is_rescheduled": true, "reason": "เหตุผลภาษาไทยถ้าเลื่อนวัน หรือ null"}'
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "tools": [{"google_search": {}}],
        "generationConfig": {"temperature": 0.0},
    }
    try:
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(
                f"{GEMINI_ENDPOINT}?key={key}",
                json=payload,
                headers={"Content-Type": "application/json"},
            )
            resp.raise_for_status()
            body = resp.json()
        text = body["candidates"][0]["content"]["parts"][0]["text"]
        parsed = parse_json_from_text(text)
        if not isinstance(parsed, dict):
            return None
        cand_date = str(parsed.get("draw_date") or "").strip()
        if not _validate_next_draw_date(cand_date, last_final_draw, today):
            print(f"WARN: Rejected out-of-bounds Gemini draw_date={cand_date!r}")
            return None
        is_rescheduled = bool(parsed.get("is_rescheduled", False))
        reason_raw = parsed.get("reason")
        reason = str(reason_raw).strip() if reason_raw else None
        if reason and reason.lower() in ("null", "none"):
            reason = None
        return CalendarDraw(
            draw_date=cand_date,
            is_rescheduled=is_rescheduled,
            reason=reason,
        )
    except Exception as exc:
        print(f"WARN: Gemini next-draw verification failed: {exc}")
        return None


def _clean_num_list(values: Iterable | None, width: int) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for v in values or []:
        s = str(v).strip()
        if not s.isdigit():
            continue
        padded = s.zfill(width)
        if len(padded) == width and padded not in seen:
            seen.add(padded)
            out.append(padded)
    return out


def fetch_tips_with_gemini_search(
    draw_date: str,
    api_key: str | None = None,
) -> list[dict]:
    """Use Gemini 2.5 Flash + Google Search Grounding to gather real Thai lottery tips."""
    key = (api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")).strip()
    if not key:
        return []

    thai_date = _format_thai_date_long(draw_date)
    now_iso = datetime.now(timezone(timedelta(hours=7))).isoformat(timespec="seconds")
    prompt = (
        f"ค้นหาข่าวและแนวทางเลขเด็ดสลากกินแบ่งรัฐบาลไทยสำหรับงวดวันที่ {thai_date} ({draw_date}) "
        "จากสำนักข่าวและแหล่งดังจริงในไทย เช่น แม่จำเนียร, ไทยรัฐ, เดลินิวส์, "
        "ปฏิทินคำชะโนด, ปฏิทินจีน, ปฏิทินหลวงปู่ศิลา, ม้าสีหมอก, นกตาทิพย์, มหาทักษา "
        "(ห้ามนำเลขจากหวยลาว หวยฮานอย หวยหุ้น หรือวันที่/ปี/จำนวนเงินมาใส่)\n"
        "คัดมา 4–8 สำนักที่มีตัวเลขจริงปรากฏในบทความข่าวล่าสุด ระบุเฉพาะตัวเลขที่พบจริงเท่านั้น\n"
        "ตอบกลับเป็น JSON Array เท่านั้น ห้ามมีข้อความอื่น:\n"
        "[\n"
        "  {\n"
        '    "name": "ชื่อสำนัก",\n'
        '    "url": "https://...",\n'
        '    "note": "สรุปสั้นๆ 1 บรรทัด",\n'
        '    "last2": ["47", "74"],\n'
        '    "last3": ["289"],\n'
        '    "front3": []\n'
        "  }\n"
        "]"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "tools": [{"google_search": {}}],
        "generationConfig": {"temperature": 0.1},
    }
    try:
        with httpx.Client(timeout=45.0) as client:
            resp = client.post(
                f"{GEMINI_ENDPOINT}?key={key}",
                json=payload,
                headers={"Content-Type": "application/json"},
            )
            resp.raise_for_status()
            body = resp.json()
        candidate = body["candidates"][0]
        text = candidate["content"]["parts"][0]["text"]
        grounding_urls = _extract_grounding_urls(candidate)
        parsed = parse_json_from_text(text)
        if not isinstance(parsed, list):
            print("WARN: Gemini Search returned non-list JSON for tips.")
            return []

        results: list[dict] = []
        seen_ids: set[str] = set()
        for idx, row in enumerate(parsed):
            if not isinstance(row, dict):
                continue
            name = str(row.get("name") or "").strip()
            if not name or _NON_GLO_RE.search(name):
                continue
            nums = {
                "last2": _clean_num_list(row.get("last2"), 2)[:12],
                "last3": _clean_num_list(row.get("last3"), 3)[:8],
                "front3": _clean_num_list(row.get("front3"), 3)[:6],
                "first6": _clean_num_list(row.get("first6"), 6)[:3],
            }
            if not any(nums[k] for k in ("last2", "last3", "front3", "first6")):
                continue
            sid = _slugify_publisher(name, prefix="rss")
            if sid in seen_ids:
                continue
            seen_ids.add(sid)

            url = str(row.get("url") or "").strip()
            if not url.startswith(("http://", "https://")):
                url = grounding_urls[idx] if idx < len(grounding_urls) else (
                    grounding_urls[0] if grounding_urls else ""
                )
            note = str(row.get("note") or "").strip() or f"รวบรวมจากข่าวสำหรับงวด {thai_date}"
            results.append(
                {
                    "id": sid,
                    "name": name,
                    "url": url,
                    "note": note,
                    "is_demo": False,
                    "extraction_method": "gemini",
                    "published_at": now_iso,
                    "numbers": nums,
                }
            )
        return results
    except Exception as exc:
        print(f"WARN: Gemini Search tips fetch failed: {exc}")
        return []


def extract_numbers_regex(text: str) -> dict[str, list[str]]:
    """Deterministically extract candidate 2-digit & 3-digit lottery numbers from Thai text."""
    if not text:
        return {"last2": [], "last3": [], "front3": [], "first6": []}

    scrubbed = _DATE_RE.sub(" ", text)
    scrubbed = _NOISE_RE.sub(" ", scrubbed)
    scrubbed = re.sub(
        r"(?<!\d)(\d{4})(?!\d)",
        lambda m: " " if m.group(1) in _IGNORED_YEARS else m.group(0),
        scrubbed,
    )

    last3: list[str] = []
    seen3: set[str] = set()
    for m in _TOKEN_3_RE.finditer(scrubbed):
        n = m.group(1)
        if n not in seen3:
            seen3.add(n)
            last3.append(n)

    last2: list[str] = []
    seen2: set[str] = set()
    for m in _TOKEN_2_RE.finditer(scrubbed):
        n = m.group(1)
        if n not in seen2:
            seen2.add(n)
            last2.append(n)

    return {
        "last2": last2[:12],
        "last3": last3[:8],
        "front3": [],
        "first6": [],
    }


def extract_tips_from_articles(articles: list[dict], draw_date: str) -> list[dict]:
    """Fallback regex extraction from RSS headlines when Gemini Search is unavailable."""
    if not articles:
        return []

    grouped: dict[str, dict] = {}
    for art in articles:
        title = art.get("title", "")
        if _NON_GLO_RE.search(title):
            continue
        nums = extract_numbers_regex(title)
        if not any(nums[k] for k in ("last2", "last3", "front3", "first6")):
            continue

        publisher = str(art.get("publisher") or "ข่าวหวย").strip()
        sid = _slugify_publisher(publisher, prefix="rss")
        if sid not in grouped:
            grouped[sid] = {
                "id": sid,
                "name": publisher,
                "url": art.get("url", ""),
                "note": title,
                "is_demo": False,
                "extraction_method": "rss-regex",
                "published_at": art.get("published_at"),
                "numbers": {"last2": [], "last3": [], "front3": [], "first6": []},
            }
        entry = grouped[sid]
        for prize in ("last2", "last3", "front3", "first6"):
            merged = list(dict.fromkeys([*entry["numbers"][prize], *nums[prize]]))
            entry["numbers"][prize] = merged[:15]
        pub = art.get("published_at")
        if pub and (not entry.get("published_at") or pub > entry["published_at"]):
            entry["published_at"] = pub
            entry["url"] = art.get("url", entry["url"])
            entry["note"] = title

    return sorted(
        grouped.values(),
        key=lambda x: (x.get("published_at") or "", x["id"]),
        reverse=True,
    )
