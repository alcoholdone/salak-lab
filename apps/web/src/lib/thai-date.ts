const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
] as const;

const THAI_MONTHS_LONG = [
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
] as const;

export function getThaiMonthShort(month1To12: number): string {
  return THAI_MONTHS_SHORT[month1To12 - 1] ?? "";
}

export function getThaiMonthLong(month1To12: number): string {
  return THAI_MONTHS_LONG[month1To12 - 1] ?? "";
}

export function formatThaiDateShort(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const yearBE = (Number(parts[0]) + 543) % 100;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = THAI_MONTHS_SHORT[monthIdx] ?? parts[1];
  return `${day} ${month} ${String(yearBE).padStart(2, "0")}`;
}

export function formatThaiDateLong(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const yearBE = Number(parts[0]) + 543;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = THAI_MONTHS_LONG[monthIdx] ?? parts[1];
  return `งวดวันที่ ${day} ${month} ${yearBE}`;
}

export function formatUpdatedTime(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return isoTimestamp;
  const d = formatThaiDateShort(
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
      dt.getDate()
    ).padStart(2, "0")}`
  );
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  return `${d} เวลา ${hh}:${mm} น.`;
}

export function getCountdownLabel(targetIsoDate: string, nowMs?: number): string {
  const now = nowMs ? new Date(nowMs) : new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, d] = targetIsoDate.split("-").map(Number);
  const targetMidnight = new Date(y, (m ?? 1) - 1, d ?? 1).getTime();
  const diffDays = Math.round((targetMidnight - todayMidnight) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "ออกรางวัลวันนี้";
  if (diffDays === 1) return "พรุ่งนี้";
  if (diffDays > 1) return `อีก ${diffDays} วัน`;
  return "ออกรางวัลแล้ว";
}
