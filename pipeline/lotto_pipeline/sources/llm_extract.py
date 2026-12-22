"""Extract Thai lottery tips from direct RSS bodies (optional text-only Gemini + free regex)."""

from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterable

import httpx

from lotto_pipeline.models import CalendarDraw

GEMINI_INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"
GEMINI_TEXT_MODEL = "gemini-3.5-flash-lite"
GEMINI_API_REVISION = "2026-05-20"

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
_TIME_RE = re.compile(r"\d{1,2}\.\d{2}\s*น\.?")
_AGE_RE = re.compile(r"อายุ\s*\d{1,3}(?:\s*ปี)?")
_NOISE_RE = re.compile(
    r"(?:ปี|พ\.ศ\.)\s*\d{2,4}|\d+(?:,\d{3})*\s*(?:บาท|ล้าน|แสน|หมื่น|พัน|ใบ|งวด|ปี|ครั้ง|โมง|นาที|%|คน|ชุด|ตัว|เลข|สำนัก|อันดับ|ดอก|หัวปลี|สี|คู่|ที่)"
)
_NON_GLO_RE = re.compile(r"หวยลาว|หวยฮานอย|หวยยี่กี|หวยหุ้น|หวยมาเลย์")
_IGNORED_YEARS = {str(y) for y in range(2555, 2580)} | {str(y) for y in range(2015, 2035)}
_TOKEN_3_RE = re.compile(r"(?<!\d)(\d{3})(?!\d)")
_TOKEN_2_RE = re.compile(r"(?<!\d)(\d{2})(?!\d)")
_CODE_FENCE_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)

_KNOWN_GURUS: list[tuple[str, str]] = [
    ("แม่จำเนียร", "แม่จำเนียร"),
    ("แม่น้ำหนึ่ง", "แม่น้ำหนึ่ง"),
    ("เจ๊ฟองเบียร์", "เจ๊ฟองเบียร์"),
    ("เจ๊นุ๊ก", "เจ๊นุ๊ก บารมีมหาเฮง"),
    ("ไทยรัฐ", "ไทยรัฐ"),
    ("เดลินิวส์", "เดลินิวส์"),
    ("บางกอกทูเดย์", "บางกอกทูเดย์"),
    ("มหาทักษา", "มหาทักษา"),
    ("ปฏิทินจีน", "ปฏิทินจีน"),
    ("คำชะโนด", "คำชะโนด"),
    ("หลวงปู่ศิลา", "ปฏิทินหลวงปู่ศิลา"),
    ("ม้าสีหมอก", "ม้าสีหมอก"),
    ("นกตาทิพย์", "นกตาทิพย์"),
    ("โปเตโต้", "เพจ POTATO (โปเตโต้)"),
    ("POTATO", "เพจ POTATO (โปเตโต้)"),
    ("บอล เชิญยิ้ม", "บอล เชิญยิ้ม"),
    ("เสือตกถัง", "เสือตกถังพลังเงินดี"),
    ("เณรน้อย", "เณรน้อย ซื้อหวยยังโยม"),
    ("ควายนำโชค", "ควายนำโชค"),
    ("อ.น๊อตตี้", "อ.น๊อตตี้"),
    ("ดุ่ย ภรัญ", "ดุ่ย ภรัญฯ"),
    ("มนต์สิทธิ์", "มนต์สิทธิ์ คำสร้อย"),
    ("ฮาย อาภาพร", "ฮาย อาภาพร"),
    ("สุนารี", "สุนารี ราชสีมา"),
    ("พญาบึ้ง", "พญาบึ้ง"),
    ("ไอ้ไข่", "ไอ้ไข่วัดเจดีย์"),
    ("ท้าวเวสสุวรรณ", "ท้าวเวสสุวรรณ"),
]


def _format_thai_date_long(iso_date: str) -> str:
    y, m, d = iso_date.split("-")
    return f"{int(d)} {_THAI_MONTHS_LONG[int(m) - 1]} {int(y) + 543}"


def _slugify_publisher(name: str, prefix: str = "rss") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9ก-๙]+", "-", (name or "").strip().lower()).strip("-")
    if not cleaned:
        return f"{prefix}-news"
    # Hash when Thai characters are present so distinct gurus from the same publisher don't collide
    if re.search(r"[ก-๙]", cleaned):
        digest = hashlib.sha1(cleaned.encode("utf-8")).hexdigest()[:8]
        return f"{prefix}-{digest}"
    ascii_part = re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")
    if ascii_part and len(ascii_part) >= 4:
        return f"{prefix}-{ascii_part[:32]}"
    digest = hashlib.sha1(cleaned.encode("utf-8")).hexdigest()[:8]
    return f"{prefix}-{digest}"


def match_known_guru(title: str, body: str = "") -> str | None:
    """Return canonical Thai lottery guru name if matched in title/opening, else None."""
    hay = f"{title} {body[:400]}"
    for keyword, label in _KNOWN_GURUS:
        if keyword in hay:
            return label
    return None


def _detect_guru_name(title: str, body: str, publisher: str) -> str:
    matched = match_known_guru(title, body)
    if matched is not None:
        return matched
    short_title = title.strip()
    if len(short_title) > 36:
        short_title = short_title[:36].rstrip() + "…"
    return f"{publisher}: {short_title}"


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
    for open_ch, close_ch in (("[", "]"), ("{", "}")):
        start = raw.find(open_ch)
        end = raw.rfind(close_ch)
        if start != -1 and end > start:
            try:
                return json.loads(raw[start : end + 1])
            except json.JSONDecodeError:
                continue
    return None


def parse_interactions_response(body: dict) -> tuple[str, list[str]]:
    """Extract output text and url_citation URLs from Gemini Interactions API response."""
    texts: list[str] = []
    urls: list[str] = []

    def _collect_content(blocks: list) -> None:
        for block in blocks:
            if not isinstance(block, dict):
                continue
            if block.get("type") == "text" and isinstance(block.get("text"), str):
                texts.append(block["text"])
            for ann in block.get("annotations") or []:
                if isinstance(ann, dict) and ann.get("type") == "url_citation":
                    u = str(ann.get("url") or "").strip()
                    if u and u not in urls:
                        urls.append(u)

    for step in body.get("steps") or []:
        if isinstance(step, dict) and step.get("type") == "model_output":
            _collect_content(step.get("content") or [])
    if not texts and isinstance(body.get("outputs"), list):
        _collect_content(body["outputs"])
    if not texts and isinstance(body.get("output_text"), str):
        texts.append(body["output_text"])
    return "\n".join(texts).strip(), urls


def _validate_next_draw_date(
    candidate_iso: str, last_final_draw: str | None, today: date
) -> bool:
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
            if cand <= prev or (cand - prev).days > 35:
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
    """Best-effort online verification of next draw date using Gemini (skipped cleanly if 429)."""
    key = (api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")).strip()
    if not key:
        return None
    today_th = _format_thai_date_long(today.isoformat())
    prev_th = _format_thai_date_long(last_final_draw) if last_final_draw else "ไม่ระบุ"
    prompt = (
        f"วันนี้คือ {today_th} ({today.isoformat()}) งวดสลากล่าสุดคือ {prev_th} ({last_final_draw or '-'})\n"
        "ค้นหาวันออกรางวัลสลากกินแบ่งรัฐบาลไทยงวดถัดไปอย่างเป็นทางการ\n"
        'ตอบเป็น JSON Object เท่านั้น: {"draw_date":"YYYY-MM-DD","is_rescheduled":true,"reason":"... หรือ null"}'
    )
    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                GEMINI_INTERACTIONS_ENDPOINT,
                json={
                    "model": GEMINI_TEXT_MODEL,
                    "input": prompt,
                    "tools": [{"type": "google_search"}],
                },
                headers={
                    "x-goog-api-key": key,
                    "Content-Type": "application/json",
                    "Api-Revision": GEMINI_API_REVISION,
                },
            )
            if not resp.is_success:
                print(f"INFO: Gemini next-draw verify skipped (HTTP {resp.status_code}).")
                return None
            text, _ = parse_interactions_response(resp.json())
        parsed = parse_json_from_text(text)
        if not isinstance(parsed, dict):
            return None
        cand_date = str(parsed.get("draw_date") or "").strip()
        if not _validate_next_draw_date(cand_date, last_final_draw, today):
            return None
        reason_raw = parsed.get("reason")
        reason = str(reason_raw).strip() if reason_raw else None
        if reason and reason.lower() in ("null", "none"):
            reason = None
        return CalendarDraw(
            draw_date=cand_date,
            is_rescheduled=bool(parsed.get("is_rescheduled", False)),
            reason=reason,
        )
    except Exception:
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


def extract_numbers_regex(text: str) -> dict[str, list[str]]:
    """Deterministically extract candidate 2-digit & 3-digit lottery numbers from Thai article text."""
    if not text:
        return {"last2": [], "last3": [], "front3": [], "first6": []}

    scrubbed = _DATE_RE.sub(" ", text)
    scrubbed = _TIME_RE.sub(" ", scrubbed)
    scrubbed = _AGE_RE.sub(" ", scrubbed)
    scrubbed = _NOISE_RE.sub(" ", scrubbed)
    scrubbed = re.sub(
        r"(?<!\d)(\d{4})(?!\d)",
        lambda m: " " if m.group(1) in _IGNORED_YEARS else m.group(0),
        scrubbed,
    )
    # Remove very long digit sequences (phone numbers / article IDs)
    scrubbed = re.sub(r"\d{7,}", " ", scrubbed)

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
        "last2": last2[:10],
        "last3": last3[:6],
        "front3": [],
        "first6": [],
    }


def _try_gemini_text_extract(articles: list[dict], draw_date: str, api_key: str) -> dict[int, dict] | None:
    """Single batched text-only call to Gemini (NO search grounding tool) to refine picks."""
    condensed = [
        {
            "idx": i,
            "title": a.get("title", ""),
            "body": (a.get("body") or a.get("description") or "")[:900],
        }
        for i, a in enumerate(articles[:10])
    ]
    prompt = (
        f"สกัดเลขเด็ดสลากกินแบ่งรัฐบาลไทยจากเนื้อข่าวต่อไปนี้ (งวดอ้างอิง {draw_date})\n"
        "เอาเฉพาะเลขแนวทาง 2 ตัว และ 3 ตัว เท่านั้น (ไม่เอาวันที่ เวลา ปี อายุ เลขที่บ้านที่ไม่ใช่แนวทาง หรือเงินรางวัล)\n"
        'ตอบเป็น JSON Array เท่านั้น: [{"idx":0,"name":"ชื่อสำนัก","last2":["97","94"],"last3":["588"]}]\n'
        f"{json.dumps(condensed, ensure_ascii=False)}"
    )
    try:
        with httpx.Client(timeout=25.0) as client:
            resp = client.post(
                GEMINI_INTERACTIONS_ENDPOINT,
                json={"model": GEMINI_TEXT_MODEL, "input": prompt},
                headers={
                    "x-goog-api-key": api_key,
                    "Content-Type": "application/json",
                    "Api-Revision": GEMINI_API_REVISION,
                },
            )
            if not resp.is_success:
                print(
                    f"INFO: Gemini text-only extract skipped (HTTP {resp.status_code}); using free RSS regex."
                )
                return None
            text, _ = parse_interactions_response(resp.json())
        parsed = parse_json_from_text(text)
        if not isinstance(parsed, list):
            return None
        mapping: dict[int, dict] = {}
        for row in parsed:
            if isinstance(row, dict) and isinstance(row.get("idx"), int):
                mapping[row["idx"]] = row
        return mapping
    except Exception as exc:
        print(f"INFO: Gemini text-only extract unavailable ({type(exc).__name__}); using free RSS regex.")
        return None


def extract_tips_from_articles(
    articles: list[dict],
    draw_date: str,
    known_gurus_only: bool = True,
) -> list[dict]:
    """Extract lottery tips from RSS article bodies (text-only Gemini if available, else free regex).

    When `known_gurus_only=True`, only articles matching a curated major Thai lottery source
    are kept, and duplicate reports of the same guru across publishers are merged into one entry.
    """
    if not articles:
        return []

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    gemini_map: dict[int, dict] | None = None
    if api_key:
        gemini_map = _try_gemini_text_extract(articles, draw_date, api_key)

    grouped: dict[str, dict] = {}
    for idx, art in enumerate(articles):
        title = art.get("title", "")
        body = art.get("body") or art.get("description") or ""
        if _NON_GLO_RE.search(title):
            continue

        canonical_guru = match_known_guru(title, body)
        if known_gurus_only and canonical_guru is None:
            continue

        publisher = str(art.get("publisher") or "ข่าวหวย").strip()
        if gemini_map is not None and idx in gemini_map:
            row = gemini_map[idx]
            nums = {
                "last2": _clean_num_list(row.get("last2"), 2)[:10],
                "last3": _clean_num_list(row.get("last3"), 3)[:6],
                "front3": _clean_num_list(row.get("front3"), 3)[:4],
                "first6": _clean_num_list(row.get("first6"), 6)[:2],
            }
            name = canonical_guru or str(row.get("name") or "").strip() or _detect_guru_name(title, body, publisher)
            method = "gemini"
        else:
            nums = extract_numbers_regex(f"{title} {body}")
            name = canonical_guru or _detect_guru_name(title, body, publisher)
            method = "rss-regex"

        if not any(nums[k] for k in ("last2", "last3", "front3", "first6")):
            continue

        # Slugify by canonical guru name so reports from multiple publishers merge cleanly
        sid = _slugify_publisher(name, prefix="rss")
        if name.startswith(f"{publisher}:"):
            digest = hashlib.sha1(art.get("url", title).encode("utf-8")).hexdigest()[:8]
            sid = f"rss-{digest}"
        if sid not in grouped:
            grouped[sid] = {
                "id": sid,
                "name": name,
                "url": art.get("url", ""),
                "note": title,
                "is_demo": False,
                "extraction_method": method,
                "published_at": art.get("published_at"),
                "numbers": nums,
            }
        else:
            entry = grouped[sid]
            for prize in ("last2", "last3", "front3", "first6"):
                entry["numbers"][prize] = list(
                    dict.fromkeys([*entry["numbers"][prize], *nums[prize]])
                )[:12]
            pub = art.get("published_at")
            if pub and (not entry.get("published_at") or pub > entry["published_at"]):
                entry["published_at"] = pub
                entry["url"] = art.get("url", entry["url"])
                entry["note"] = title

    return sorted(
        grouped.values(),
        key=lambda x: (x.get("published_at") or "", x["id"]),
        reverse=True,
    )[:10]


def fetch_tips_with_gemini_search(draw_date: str, api_key: str | None = None) -> list[dict]:
    """Kept for backward compatibility; returns empty when grounding quota is unavailable."""
    return []
