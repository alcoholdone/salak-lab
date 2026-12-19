# Manual Tips (`sources/manual/`)

เก็บแนวทางเลขเด็ดจากสำนักที่ยังไม่ได้ดึงอัตโนมัติ (MVP Phase 1) ในรูปแบบไฟล์ YAML ตั้งชื่อตามวันออกรางวัล `YYYY-MM-DD.yaml`

## โครงสร้างไฟล์

```yaml
draw_date: "2026-12-30"
captured_at: "2026-12-19T09:00:00+07:00"
sources:
  - id: "example-source"
    name: "ชื่อสำนัก"
    url: "https://example.com/article"
    note: "หมายเหตุ (ถ้ามี)"
    numbers:
      last2: ["47", "74", "28"]
      last3: ["472"]
      front3: ["129"]
      first6: []
```

## กติกา
- ใส่ `url` แหล่งที่มาเสมอเพื่อให้ตรวจสอบได้
- ตัวเลขจะถูก pad ศูนย์นำหน้าอัตโนมัติ (`last2` 2 หลัก, `last3`/`front3` 3 หลัก, `first6` 6 หลัก)
- เมื่อผลงวดนั้นออกแล้ว Pipeline จะคำนวณ Hit Rate สะสมของแต่ละ `id` อัตโนมัติและอัปเดต `data/sources.json`
