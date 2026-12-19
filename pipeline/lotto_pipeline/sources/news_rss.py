"""Google News Thai RSS fetcher for recent lottery tip articles."""

from __future__ import annotations

import html
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote_plus

import httpx

RSS_QUERIES = [
    "เลขเด็ด งวดนี้",
    "เลขเด็ด ไทยรัฐ แม่จำเนียร",
]
GOOGLE_NEWS_RSS_BASE = "https://news.google.com/rss/search"
USER_AGENT = "Mozilla/5.0 (compatible; MyLottoBot/1.0; +https://github.com/)"
DEFAULT_TIMEOUT = 15.0
MAX_AGE_DAYS = 10
MAX_ARTICLES = 15

_HTML_TAG_RE = re.compile(r"<[^>]+>")


def _strip_html(text: str) -> str:
    return html.unescape(_HTML_TAG_RE.sub(" ", text or "")).strip()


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


def parse_rss_xml(xml_text: str, max_age_days: int = MAX_AGE_DAYS) -> list[dict]:
    """Parse Google News RSS XML into normalized recent article dicts."""
    if not xml_text:
        return []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []

    cutoff = datetime.now(timezone.utc) - timedelta(days=max_age_days)
    items: list[dict] = []
    for item in root.findall("./channel/item"):
        raw_title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_raw = (item.findtext("pubDate") or "").strip()
        desc = _strip_html(item.findtext("description") or "")
        source_el = item.find("source")
        publisher = (source_el.text or "").strip() if source_el is not None else ""

        if not publisher and " - " in raw_title:
            parts = raw_title.rsplit(" - ", 1)
            raw_title, publisher = parts[0].strip(), parts[1].strip()
        elif publisher and raw_title.endswith(f" - {publisher}"):
            raw_title = raw_title[: -(len(publisher) + 3)].strip()

        dt = _parse_pubdate(pub_raw)
        if dt is not None and dt.astimezone(timezone.utc) < cutoff:
            continue

        if not raw_title or not link:
            continue

        items.append(
            {
                "title": raw_title,
                "description": desc,
                "url": link,
                "publisher": publisher or "ข่าวหวย",
                "published_at": dt.isoformat(timespec="seconds") if dt else None,
            }
        )
    return items


def fetch_thai_lottery_news_rss(
    queries: list[str] | None = None,
    max_articles: int = MAX_ARTICLES,
    client: httpx.Client | None = None,
) -> list[dict]:
    """Fetch recent Thai lottery tip news articles from Google News RSS."""
    owns_client = client is None
    if owns_client:
        client = httpx.Client(
            timeout=DEFAULT_TIMEOUT,
            follow_redirects=True,
            headers={"User-Agent": USER_AGENT},
        )
    collected: list[dict] = []
    seen_keys: set[str] = set()
    try:
        for q in queries or RSS_QUERIES:
            url = f"{GOOGLE_NEWS_RSS_BASE}?q={quote_plus(q)}&hl=th&gl=TH&ceid=TH:th"
            try:
                resp = client.get(url)
                resp.raise_for_status()
            except httpx.HTTPError as exc:
                print(f"WARN: RSS fetch failed for {q!r}: {exc}")
                continue
            for art in parse_rss_xml(resp.text):
                key = f"{art['publisher']}::{art['title']}"
                if key in seen_keys or art["url"] in seen_keys:
                    continue
                seen_keys.add(key)
                seen_keys.add(art["url"])
                collected.append(art)
    finally:
        if owns_client and client is not None:
            client.close()

    # Sort newest first
    collected.sort(key=lambda x: x.get("published_at") or "", reverse=True)
    return collected[:max_articles]
