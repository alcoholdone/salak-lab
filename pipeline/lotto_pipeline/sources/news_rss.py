"""Direct Thai lottery RSS fetcher (full article bodies from Khaosod & Sanook)."""

from __future__ import annotations

import html
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import httpx

DIRECT_RSS_FEEDS: list[tuple[str, str]] = [
    ("ข่าวสด", "https://www.khaosod.co.th/lottery/feed"),
    ("Sanook", "https://www.sanook.com/news/lotto/rss/"),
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

# Skip non-tip news (draw results, bank lotteries, foreign lotteries, winner stories, horoscopes)
_SKIP_TITLE_RE = re.compile(
    r"ตรวจหวย|ผลสลาก|ธ\.ก\.ส\.|ออมสิน|หวยลาว|หวยฮานอย|หวยยี่กี|หวยหุ้น|หวยมาเลย์|"
    r"ถูกรางวัลที่\s*1|ถูกหวย|เศรษฐีใหม่|เช็คดวงวันนี้|ดวงวันนี้|สถิติหวย"
)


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
    feeds: list[tuple[str, str]] | None = None,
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
        for publisher, url in feeds or DIRECT_RSS_FEEDS:
            try:
                resp = client.get(url)
                resp.raise_for_status()
            except httpx.HTTPError as exc:
                print(f"WARN: RSS fetch failed for {publisher} ({url}): {exc}")
                continue
            for art in parse_rss_xml(resp.text, default_publisher=publisher):
                if art["url"] in seen_urls:
                    continue
                seen_urls.add(art["url"])
                collected.append(art)
    finally:
        if owns_client and client is not None:
            client.close()

    collected.sort(key=lambda x: x.get("published_at") or "", reverse=True)
    return collected[:max_articles]
