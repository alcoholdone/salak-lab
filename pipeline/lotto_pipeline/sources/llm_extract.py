"""Extract lottery numbers from Thai news articles (Gemini API + regex fallback)."""

from __future__ import annotations

import json
import os
import re
from typing import Iterable

import httpx

GEMINI_ENDPOINT = (
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
)

_THAI_MONTHS_PATTERN = (
    r"(?:ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.|"
    r"มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)"
)
# Dates like "16 ธ.ค. 69", "30 ธันวาคม 2569", "1/12/69"
_DATE_RE = re.compile(
    rf"(?<!\d)\d{{1,2}}\s*{_THAI_MONTHS_PATTERN}(?:\s*\d{{2,4}})?|\b\d{{1,2}}/\d{{1,2}}/\d{{2,4}}\b"
)
# Currency/counts/times that are not lottery picks
_NOISE_RE = re.compile(
    r"(?:ปี|พ\.ศ\.)\s*\d{2,4}|\d+(?:,\d{3})*\s*(?:บาท|ล้าน|แสน|หมื่น|พัน|ใบ|งวด|ปี|ครั้ง|โมง|นาที|%|คน|ชุด|ตัว|เลข|สำนัก|อันดับ)"
)
# Foreign / non-GLO lottery keywords to skip
_NON_GLO_RE = re.compile(r"หวยลาว|หวยฮานอย|หวยยี่กี|หวยหุ้น|หวยมาเลย์")
# Years in BE/CE range
_IGNORED_YEARS = {str(y) for y in range(2555, 2580)} | {str(y) for y in range(2015, 2035)}
# Two/three digit token boundaries (allow Thai text or punctuation next to digits)
_TOKEN_3_RE = re.compile(r"(?<!\d)(\d{3})(?!\d)")
_TOKEN_2_RE = re.compile(r"(?<!\d)(\d{2})(?!\d)")


def _slugify_publisher(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9ก-๙]+", "-", (name or "").strip().lower()).strip("-")
    if not cleaned:
        return "news"
    # Keep deterministic ASCII-safe id when possible using hash fallback for Thai names
    ascii_part = re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")
    if ascii_part:
        return f"rss-{ascii_part[:32]}"
    import hashlib

    digest = hashlib.sha1(cleaned.encode("utf-8")).hexdigest()[:8]
    return f"rss-{digest}"


def extract_numbers_regex(text: str) -> dict[str, list[str]]:
    """Deterministically extract candidate 2-digit & 3-digit lottery numbers from Thai text."""
    if not text:
        return {"last2": [], "last3": [], "front3": [], "first6": []}

    scrubbed = _DATE_RE.sub(" ", text)
    scrubbed = _NOISE_RE.sub(" ", scrubbed)

    # Remove standalone 4-digit years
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


def _extract_with_gemini(articles: list[dict], draw_date: str, api_key: str) -> list[dict] | None:
    """Use Gemini 2.5 Flash structured JSON output to extract lottery numbers."""
    condensed = [
        {
            "idx": i,
            "publisher": a.get("publisher", ""),
            "title": a.get("title", ""),
            "description": (a.get("description") or "")[:300],
        }
        for i, a in enumerate(articles)
    ]
    prompt = (
        f"You extract Thai Government Lottery tip numbers for upcoming draw {draw_date}.\n"
        "From each news item below, extract ONLY genuine lottery tip numbers (ignore dates, years, "
        "prize money, age, or counts). Pad last2 to 2 digits, last3/front3 to 3 digits, first6 to 6 digits.\n"
        "Return JSON array matching:\n"
        '[{"idx": 0, "last2": ["47"], "last3": ["289"], "front3": [], "first6": []}]\n'
        f"Items:\n{json.dumps(condensed, ensure_ascii=False)}"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.0,
        },
    }
    try:
        with httpx.Client(timeout=25.0) as client:
            resp = client.post(
                f"{GEMINI_ENDPOINT}?key={api_key}",
                json=payload,
                headers={"Content-Type": "application/json"},
            )
            resp.raise_for_status()
            body = resp.json()
        text = body["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return parsed
    except Exception as exc:
        print(f"WARN: Gemini extraction failed, falling back to regex: {exc}")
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


def extract_tips_from_articles(articles: list[dict], draw_date: str) -> list[dict]:
    """Extract and group lottery tips by publisher from RSS articles."""
    if not articles:
        return []

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    gemini_map: dict[int, dict] = {}
    used_gemini = False
    if api_key:
        gemini_rows = _extract_with_gemini(articles, draw_date, api_key)
        if gemini_rows is not None:
            used_gemini = True
            for row in gemini_rows:
                if isinstance(row, dict) and isinstance(row.get("idx"), int):
                    gemini_map[row["idx"]] = row

    grouped: dict[str, dict] = {}
    for idx, art in enumerate(articles):
        if _NON_GLO_RE.search(art.get("title", "")):
            continue
        if used_gemini and idx in gemini_map:
            raw_nums = gemini_map[idx]
            nums = {
                "last2": _clean_num_list(raw_nums.get("last2"), 2),
                "last3": _clean_num_list(raw_nums.get("last3"), 3),
                "front3": _clean_num_list(raw_nums.get("front3"), 3),
                "first6": _clean_num_list(raw_nums.get("first6"), 6),
            }
            method = "gemini"
        else:
            # Regex mode inspects only the headline (Google News RSS descriptions often repeat publisher names like "pptvhd36")
            nums = extract_numbers_regex(art.get("title", ""))
            method = "rss-regex"

        has_any = any(nums[k] for k in ("last2", "last3", "front3", "first6"))
        if not has_any:
            continue

        publisher = str(art.get("publisher") or "ข่าวหวย").strip()
        sid = _slugify_publisher(publisher)
        if sid not in grouped:
            grouped[sid] = {
                "id": sid,
                "name": publisher,
                "url": art.get("url", ""),
                "note": art.get("title", ""),
                "is_demo": False,
                "extraction_method": method,
                "published_at": art.get("published_at"),
                "numbers": {"last2": [], "last3": [], "front3": [], "first6": []},
            }
        entry = grouped[sid]
        for prize in ("last2", "last3", "front3", "first6"):
            merged = list(dict.fromkeys([*entry["numbers"][prize], *nums[prize]]))
            entry["numbers"][prize] = merged[:15]
        # Keep newest published_at
        pub = art.get("published_at")
        if pub and (not entry.get("published_at") or pub > entry["published_at"]):
            entry["published_at"] = pub
            entry["url"] = art.get("url", entry["url"])
            entry["note"] = art.get("title", entry["note"])

    return sorted(
        grouped.values(),
        key=lambda x: (x.get("published_at") or "", x["id"]),
        reverse=True,
    )
