# สลากวิเคราะห์ (My-Lotto)

เว็บแอปวิเคราะห์สถิติสลากกินแบ่งรัฐบาลไทยย้อนหลัง 20 ปี (พ.ศ. 2549–2569) พร้อมปฏิทินวันหวยออก, ตรวจหวยอัตโนมัติ และคะแนนสัญญาณทางสถิติแบบ **Walk-forward Backtest** Deploy ฟรีบน GitHub Pages โดยไม่ต้องมี Backend หรือ Database

> **ข้อจำกัดความรับผิดชอบ:** การออกรางวัลสลากแต่ละงวดเป็นเหตุการณ์สุ่มอิสระ สถิติย้อนหลังไม่ได้เพิ่มโอกาสถูกรางวัลจริง คะแนนในระบบนี้เป็นดัชนีสรุปสัญญาณทางสถิติและฉันทามติเพื่อการศึกษาเท่านั้น ไม่มีการรับแทงหรือจำหน่ายสลาก

## โครงสร้างโปรเจกต์

- `apps/web/` — Next.js App Router (`output: 'export'`), TypeScript strict, Tailwind CSS, Zod, PWA manifest
- `pipeline/` — Python 3.11+ (`uv`): ดึงข้อมูลจริงจาก GLO API + คลังย้อนหลัง, ปฏิทินวันเลื่อน, Scoring 7 สัญญาณ, Walk-forward backtest
- `schemas/` — JSON Schema (Single Source of Truth)
- `data/` — ไฟล์ JSON ผลรางวัล, คะแนนแนะนำ, ตารางความร้อน 00–99, Backtest (อัปเดตโดย GitHub Actions)
- `sources/manual/` — ไฟล์ YAML เลขสำนักสำหรับกรอกมือ (Phase 1)
- `.github/workflows/` — `update-data.yml` (cron วันหวยออก) และ `deploy.yml` (GitHub Pages)

## การรันในเครื่อง

### 1. Pipeline (Python / uv)
```bash
uv sync --project pipeline --extra dev
uv run --project pipeline pytest -v
uv run --project pipeline lotto-pipeline build-all
```

### 2. Web App (Next.js)
```bash
npm --prefix apps/web install
npm --prefix apps/web run dev
```

## การเปิดใช้ GitHub Pages (Public Repo ฟรี)
1. Push โค้ดขึ้น GitHub Public Repository
2. ไปที่ **Settings → Pages → Build and deployment → Source** เลือก **GitHub Actions**
3. ไปที่ **Settings → Actions → General → Workflow permissions** เลือก **Read and write permissions** (เพื่อให้ `update-data.yml` commit ไฟล์ใน `data/` ได้)
4. ทดสอบรัน workflow `Deploy GitHub Pages` จากแท็บ Actions
