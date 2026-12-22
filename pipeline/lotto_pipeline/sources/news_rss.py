"""Direct Thai lottery RSS fetcher (full article bodies from Khaosod & Sanook)."""

from __future__ import annotations

import html
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import httpx

DIRECT_RSS_FEEDS: list[tuple[str, str, bool]] = [
    ("ข่าวสด", "https://www.khaosod.co.th/lottery/feed", False),
    ("มติชน", "https://www.matichon.co.th/tag/%E0%B9%80%E0%B8%A5%E0%B8%82%E0%B9%80%E0%B8%94%E0%B9%87%E0%B8%94/feed", False),
    ("The Thaiger", "https://thethaiger.com/th/feed", True),
    ("สยามนิวส์", "https://www.siamnews.com/rss", True),
]
USER_AGENT = (
    "Mozilla/5.0 (compatible; SalakLabBot/1.0; +https://github.com/alcoholdone/salak-lab)"
)
DEFAULT_TIMEOUT = 15.0
MAX_AGE_DAYS = 14
MAX_ARTICLES = 15

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_SPACE_RE = re.compile(r"\s+")
_CONTENT_NS = {"content": "http://purl.org/rss/1.0/modules/content/"}

# Skip non-tip news (draw results, bank/foreign lotteries, winners, horoscopes, car plates, oddities)
_SKIP_TITLE_RE = re.compile(
    r"ตรวจหวย|ผลสลาก|ธ\.ก\.ส\.|ออมสิน|หวยลาว|หวยฮานอย|หวยยี่กี|หวยหุ้น|หวยมาเลย์|"
    r"ถูกรางวัลที่\s*1|ถูกหวย|เศรษฐีใหม่|เช็คดวงวันนี้|ดวงวันนี้|สถิติหวย|"
    r"ป้ายแดง|เลขทะเบียน|งูเหลือม|กล้วยประหลาด|คลอดลูกบนรถ"
)
# Positive keyword filter for general lifestyle/news feeds
_LOTTO_KEYWORD_RE = re.compile(
    r"เลขเด็ด|แนวทางหวย|สลากกินแบ่ง|ปฏิทินจีน|ปฏิทินคำชะโนด|หลวงปู่ศิลา|"
    r"แม่จำเนียร|แม่น้ำหนึ่ง|เจ๊ฟองเบียร์|เจ๊นุ๊ก|ไทยรัฐ|เดลินิวส์|"
    r"ม้าสีหมอก|นกตาทิพย์|มหาทักษา|เสือตกถัง|เณรน้อย|ควายนำโชค|อ\.น๊อตตี้|ดุ่ย ภรัญ"
)

_THAI_MONTHS_SHORT = (
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
)
_THAI_MONTHS_LONG = (
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
)


def _date_mention_regex(iso_date: str) -> re.Pattern[str]:
    _, m_str, d_str = iso_date.split("-")
    day = int(d_str)
    month_idx = int(m_str) - 1
    short_m = re.escape(_THAI_MONTHS_SHORT[month_idx])
    long_m = re.escape(_THAI_MONTHS_LONG[month_idx])
    return re.compile(rf"(?<!\d){day}\s*(?:{short_m}|{long_m})")


def filter_articles_for_upcoming_draw(
    articles: list[dict],
    last_final_draw: str | None,
    next_draw_date: str,
) -> list[dict]:
    """Filter out RSS articles belonging to the previous draw (2-layer check).

    Layer 1: Drop articles published at or before the last draw time (16:00 ICT).
    Layer 2: Drop articles whose headline/opening explicitly cites the last draw date
             without mentioning the upcoming draw date.
    """
    if not articles:
        return []

    cutoff_dt: datetime | None = None
    last_re: re.Pattern[str] | None = None
    if last_final_draw and len(last_final_draw) == 10:
        cutoff_dt = datetime.fromisoformat(f"{last_final_draw}T16:00:00+07:00")
        last_re = _date_mention_regex(last_final_draw)
    next_re = _date_mention_regex(next_draw_date)

    kept: list[dict] = []
    for art in articles:
        pub_raw = art.get("published_at")
        if cutoff_dt is not None and pub_raw:
            try:
                pub_dt = datetime.fromisoformat(pub_raw)
                if pub_dt <= cutoff_dt:
                    continue
            except ValueError:
                pass

        if last_re is not None:
            snippet = f"{art.get('title', '')} {(art.get('body') or '')[:350]}"
            if last_re.search(snippet) and not next_re.search(snippet):
                continue

        kept.append(art)
    return kept


def _strip_html(text: str) -> str:
    cleaned = html.unescape(_HTML_TAG_RE.sub(" ", text or ""))
    return _SPACE_RE.sub(" ", cleaned).strip()


def _parse_pubdate(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone(timedelta(hours=7)))
    except (ValueError, TypeError):
        return None


def parse_rss_xml(
    xml_text: str,
    default_publisher: str = "ข่าวหวย",
    max_age_days: int = MAX_AGE_DAYS,
    require_lotto_keyword: bool = False,
) -> list[dict]:
    """Parse RSS XML (including <content:encoded>) into normalized recent tip article dicts."""
    if not xml_text:
        return []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []

    cutoff = datetime.now(timezone.utc) - timedelta(days=max_age_days)
    items: list[dict] = []
    for item in root.findall("./channel/item"):
        title = _strip_html(item.findtext("title") or "")
        link = (item.findtext("link") or "").strip()
        pub_raw = (item.findtext("pubDate") or "").strip()
        encoded = item.findtext("content:encoded", "", _CONTENT_NS) or ""
        desc = item.findtext("description") or ""
        body = _strip_html(encoded if len(encoded) > len(desc) else desc)
        source_el = item.find("source")
        publisher = (source_el.text or "").strip() if source_el is not None else default_publisher

        if not title or not link:
            continue
        if _SKIP_TITLE_RE.search(title):
            continue
        if require_lotto_keyword and not _LOTTO_KEYWORD_RE.search(title):
            continue

        dt = _parse_pubdate(pub_raw)
        if dt is not None and dt.astimezone(timezone.utc) < cutoff:
            continue

        items.append(
            {
                "title": title,
                "body": body,
                "url": link,
                "publisher": publisher or default_publisher,
                "published_at": dt.isoformat(timespec="seconds") if dt else None,
            }
        )
    return items


def fetch_thai_lottery_news_rss(
    feeds: list[tuple[str, str, bool]] | None = None,
    max_articles: int = MAX_ARTICLES,
    client: httpx.Client | None = None,
) -> list[dict]:
    """Fetch recent Thai lottery tip articles with full bodies from direct RSS feeds."""
    owns_client = client is None
    if owns_client:
        client = httpx.Client(
            timeout=DEFAULT_TIMEOUT,
            follow_redirects=True,
            headers={"User-Agent": USER_AGENT},
        )
    collected: list[dict] = []
    seen_urls: set[str] = set()
    try:
        for publisher, url, req_kw in feeds or DIRECT_RSS_FEEDS:
            try:
                resp = client.get(url)
                resp.raise_for_status()
            except httpx.HTTPError as exc:
                print(f"WARN: RSS fetch failed for {publisher} ({url}): {exc}")
                continue
            for art in parse_rss_xml(
                resp.text, default_publisher=publisher, require_lotto_keyword=req_kw
            ):
                if art["url"] in seen_urls:
                    continue
                seen_urls.add(art["url"])
                collected.append(art)
    finally:
        if owns_client and client is not None:
            client.close()

    collected.sort(key=lambda x: x.get("published_at") or "", reverse=True)
    return collected[:max_articles]
