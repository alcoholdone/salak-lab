from datetime import date

from lotto_pipeline.analysis.backtest import run_detailed_last2_backtest
from lotto_pipeline.models import DrawRecord
from lotto_pipeline.sources.llm_extract import (
    _validate_next_draw_date,
    extract_numbers_regex,
    extract_tips_from_articles,
    parse_interactions_response,
    parse_json_from_text,
)
from lotto_pipeline.sources.manual_tips import merge_tips_docs
from lotto_pipeline.sources.news_rss import filter_articles_for_upcoming_draw, parse_rss_xml
from lotto_pipeline.storage import write_json_if_changed


def test_regex_filters_thai_dates_and_years():
    text = "เลขเด็ดงวดวันที่ 30 ธันวาคม 2569 (16 ธ.ค. 69) โค้งสุดท้ายปี 69 เปิดแนวทาง 25 ชุด เงินรางวัล 6 ล้านบาท จับตา 47-74-289"
    nums = extract_numbers_regex(text)
    assert "47" in nums["last2"]
    assert "74" in nums["last2"]
    assert "289" in nums["last3"]
    assert "30" not in nums["last2"]
    assert "16" not in nums["last2"]
    assert "69" not in nums["last2"]
    assert "25" not in nums["last2"]
    assert "2569" not in nums["last3"]


def test_merge_tips_drops_demo_when_real_exists():
    manual_docs = [
        {
            "draw_date": "2026-12-30",
            "captured_at": "2026-12-19T09:00:00+07:00",
            "sources": [
                {"id": "demo-1", "name": "Demo", "is_demo": True, "numbers": {"last2": ["11"]}},
                {"id": "manual-real", "name": "Manual Real", "is_demo": False, "numbers": {"last2": ["22"]}},
            ],
        }
    ]
    auto_doc = {
        "draw_date": "2026-12-30",
        "captured_at": "2026-12-19T10:00:00+07:00",
        "sources": [
            {"id": "rss-sanook", "name": "Sanook", "is_demo": False, "numbers": {"last2": ["47"]}},
        ],
    }
    merged = merge_tips_docs(manual_docs, auto_doc)
    assert len(merged) == 1
    ids = {s["id"] for s in merged[0]["sources"]}
    assert ids == {"manual-real", "rss-sanook"}


def test_detailed_last2_backtest():
    draws: list[DrawRecord] = []
    year, month = 2020, 1
    for i in range(80):
        day = 1 if i % 2 == 0 else 16
        draws.append(
            DrawRecord(
                draw_date=f"{year:04d}-{month:02d}-{day:02d}",
                status="final",
                first=str((i * 104729) % 1000000).zfill(6),
                front3=["111", "222"],
                last3=["333", "444"],
                last2=str((i * 29 + 3) % 100).zfill(2),
                sources=["test"],
            )
        )
        if i % 2 == 1:
            month += 1
            if month > 12:
                month = 1
                year += 1

    res = run_detailed_last2_backtest(draws, warmup=48, max_eval=30)
    assert res["draws_evaluated"] == 30
    assert {s["id"] for s in res["signals"]} == {"freq", "hot", "gap", "month", "carry", "combined"}
    assert sum(y["draws_evaluated"] for y in res["by_year"]) == 30


def test_parse_json_from_text_code_fence():
    raw = 'นี่คือผลลัพธ์:\n```json\n[{"name":"แม่จำเนียร","last2":["47","74"]}]\n```'
    parsed = parse_json_from_text(raw)
    assert isinstance(parsed, list)
    assert parsed[0]["name"] == "แม่จำเนียร"


def test_validate_next_draw_date_bounds():
    today = date(2026, 12, 19)
    assert _validate_next_draw_date("2027-01-02", "2026-12-17", today) is True
    assert _validate_next_draw_date("2026-12-17", "2026-12-17", today) is False  # not > last
    assert _validate_next_draw_date("2026-12-18", "2026-12-17", today) is False  # < today
    assert _validate_next_draw_date("2027-03-01", "2026-12-17", today) is False  # > 35 days
    assert _validate_next_draw_date("not-a-date", "2026-12-17", today) is False


def test_parse_interactions_response():
    sample = {
        "steps": [
            {"type": "google_search_call", "arguments": {"queries": ["เลขเด็ด"]}},
            {
                "type": "model_output",
                "content": [
                    {
                        "type": "text",
                        "text": '[{"name":"ไทยรัฐ","last2":["47"]}]',
                        "annotations": [
                            {
                                "type": "url_citation",
                                "url": "https://www.thairath.co.th/lottery/news",
                            }
                        ],
                    }
                ],
            },
        ]
    }
    text, urls = parse_interactions_response(sample)
    assert "ไทยรัฐ" in text
    assert urls == ["https://www.thairath.co.th/lottery/news"]


def test_extract_tips_from_khaosod_body_without_api_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    articles = [
        {
            "title": "โค้งสุดท้าย แม่น้ำหนึ่ง จัดให้ เลขเด็ด-เลข 2 ตัวตรง",
            "body": "งวดวันที่ 17 ธ.ค.2569 แม่น้ำหนึ่ง เปิดเลขท้าย 2 ตัว 97 , 94 , 92 , 72 , 74 , 42",
            "url": "https://www.khaosod.co.th/lottery/news_10505260",
            "publisher": "ข่าวสด",
            "published_at": "2026-12-17T10:00:00+07:00",
        }
    ]
    tips = extract_tips_from_articles(articles, "2027-01-02")
    assert len(tips) == 1
    assert tips[0]["is_demo"] is False
    assert "แม่น้ำหนึ่ง" in tips[0]["name"]
    assert tips[0]["extraction_method"] == "rss-regex"
    for expected in ("97", "94", "92", "72", "74", "42"):
        assert expected in tips[0]["numbers"]["last2"]


def test_filter_articles_for_upcoming_draw():
    articles = [
        # Layer 1: published before last draw cutoff (16:00 ICT on Dec 17)
        {
            "title": "แม่น้ำหนึ่ง งวดนี้มาแรง",
            "body": "ปล่อยแนวทางเลขท้าย 2 ตัว 97 94",
            "published_at": "2026-12-17T10:00:00+07:00",
        },
        # Layer 2: published after Dec 17, but talks only about past draw 17 ธ.ค.
        {
            "title": "ควันหลงเลขเด็ด 17 ธ.ค. 69",
            "body": "สรุปแนวทางงวด 17 ธันวาคม 2569 ที่ผ่านมา",
            "published_at": "2026-12-18T09:00:00+07:00",
        },
        # Kept: mentions upcoming draw 2 ม.ค.
        {
            "title": "ปฏิทินหลวงปู่ศิลา งวด 2 ม.ค. 70",
            "body": "เทียบจากงวด 17 ธ.ค. เพื่อเตรียมลุ้นงวด 2 มกราคม 2570",
            "published_at": "2026-12-18T12:00:00+07:00",
        },
        # Kept: fresh article published after cutoff with no past draw mention
        {
            "title": "เลขเด็ดงวดใหม่รับปีใหม่",
            "body": "จับตาแนวทาง 47 74 289",
            "published_at": "2026-12-19T08:00:00+07:00",
        },
    ]
    kept = filter_articles_for_upcoming_draw(articles, "2026-12-17", "2027-01-02")
    assert len(kept) == 2
    assert kept[0]["title"] == "ปฏิทินหลวงปู่ศิลา งวด 2 ม.ค. 70"
    assert kept[1]["title"] == "เลขเด็ดงวดใหม่รับปีใหม่"


def test_write_json_if_changed_ignores_timestamps(tmp_path):
    target = tmp_path / "index.json"
    d1 = {"generated_at": "2026-12-19T08:00:00+07:00", "next_draw": "2027-01-02"}
    d2 = {"generated_at": "2026-12-19T20:00:00+07:00", "next_draw": "2027-01-02"}
    d3 = {"generated_at": "2026-12-20T08:00:00+07:00", "next_draw": "2027-01-17"}
    assert write_json_if_changed(target, d1) is True
    assert write_json_if_changed(target, d2) is False
    assert write_json_if_changed(target, d3) is True


def test_parse_rss_require_lotto_keyword():
    xml = """<rss><channel>
      <item><title>สูตรทำอาหารเย็นวันนี้</title><link>https://example.com/1</link></item>
      <item><title>เลขเด็ดปฏิทินหลวงปู่ศิลา งวด 2 ม.ค. 70</title><link>https://example.com/2</link></item>
    </channel></rss>"""
    items = parse_rss_xml(xml, default_publisher="The Thaiger", require_lotto_keyword=True)
    assert len(items) == 1
    assert items[0]["url"] == "https://example.com/2"


def test_merge_tips_accumulates_existing_sources():
    existing_doc = {
        "draw_date": "2027-01-02",
        "captured_at": "2026-12-19T13:30:00+07:00",
        "sources": [
            {"id": "rss-old", "name": "หลวงปู่ศิลา", "is_demo": False, "numbers": {"last2": ["32"]}},
        ],
    }
    new_doc = {
        "draw_date": "2027-01-02",
        "captured_at": "2026-12-22T10:00:00+07:00",
        "sources": [
            {"id": "rss-new", "name": "แม่น้ำหนึ่ง", "is_demo": False, "numbers": {"last2": ["47"]}},
        ],
    }
    merged = merge_tips_docs([existing_doc], new_doc)
    assert {s["id"] for s in merged[0]["sources"]} == {"rss-old", "rss-new"}


def test_known_gurus_only_filters_noise_and_deduplicates_across_publishers(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    articles = [
        {
            "title": "อรอุมา สิทธิรักษ์ ถอยรถป้ายแดง คอหวยแห่ส่องเลขทะเบียน 42",
            "body": "ทะเบียนรถ 1234 ลงท้าย 42",
            "url": "https://thethaiger.com/1",
            "publisher": "The Thaiger",
            "published_at": "2026-12-20T10:00:00+07:00",
        },
        {
            "title": "แม่จำเนียร 10 อันดับเลขขายดี งวด 2 ม.ค. 70",
            "body": "เลขมาแรง 47 74 29",
            "url": "https://khaosod.co.th/2",
            "publisher": "ข่าวสด",
            "published_at": "2026-12-21T09:00:00+07:00",
        },
        {
            "title": "เปิดเลขขายดี แม่จำเนียร งวด 2 ม.ค. 70",
            "body": "จับตา 47 69",
            "url": "https://matichon.co.th/3",
            "publisher": "มติชน",
            "published_at": "2026-12-22T09:00:00+07:00",
        },
    ]
    tips = extract_tips_from_articles(articles, "2027-01-02", known_gurus_only=True)
    assert len(tips) == 1
    assert tips[0]["name"] == "แม่จำเนียร"
    assert set(tips[0]["numbers"]["last2"]) == {"47", "74", "29", "69"}
