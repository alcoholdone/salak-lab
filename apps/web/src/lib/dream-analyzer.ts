import { THAI_DREAMS, type DreamEntry } from "./dreams";
import type { MatrixCell } from "./schemas";

export interface MatchedSymbol {
  entry: DreamEntry;
  matchedKeyword: string;
}

export interface SynthesizedLast2 {
  number: string;
  score: number;
  reasons: string[];
  stat: MatrixCell | null;
}

export interface DreamAnalysisResult {
  rawStory: string;
  tone: "มงคล / โชคลาภ" | "เตือนสติ / ระวัง" | "การเปลี่ยนแปลง" | "ผสมผสาน";
  toneNote: string;
  matchedSymbols: MatchedSymbol[];
  explicitNumbers: string[];
  summary: string;
  leadDigits: { digit: string; reasons: string[] }[];
  last2: SynthesizedLast2[];
  last3: { number: string; reasons: string[] }[];
}

export const SAMPLE_DREAM_STORIES: readonly string[] = [
  "ฝันว่าขับรถหนีจระเข้ไปหน้าวัด แล้วเจองูใหญ่รัดขา ก่อนจะเก็บสร้อยทองได้ 3 เส้น",
  "ฝันเห็นคุณตาที่เสียไปแล้วมายืนยิ้มหน้าบ้านเลขที่ 42 แล้วชี้ไปที่ปลาตัวใหญ่ในน้ำ",
  "ฝันว่าฟันหลุด 2 ซี่ขณะฝนตกหนัก แล้วขึ้นเครื่องบินไปเจอพระสงฆ์ให้เลข 289",
];

const THAI_DIGIT_MAP: Record<string, string> = {
  "๐": "0",
  "๑": "1",
  "๒": "2",
  "๓": "3",
  "๔": "4",
  "๕": "5",
  "๖": "6",
  "๗": "7",
  "๘": "8",
  "๙": "9",
};

const POSITIVE_WORDS = [
  "เก็บได้", "ได้ทอง", "ได้เงิน", "ยิ้ม", "ทำบุญ", "ไหว้พระ", "เข้าวัด", "คลอด",
  "ตั้งท้อง", "ถูกหวย", "โชค", "บาน", "รุ้ง", "พญานาค", "ช้างเผือก", "ให้พร", "รวย",
];
const CAUTION_WORDS = [
  "กัด", "ฉก", "ไล่", "หนี", "ชน", "หาย", "หลุด", "หัก", "แตก", "ไหม้", "ตก",
  "หลงทาง", "ต่อย", "ร้องไห้", "พัง", "คว่ำ", "ขโมย", "โจร",
];
const CHANGE_WORDS = [
  "ย้าย", "เดินทาง", "บิน", "แต่งงาน", "ตัดผม", "ซื้อบ้าน", "ซื้อรถ", "สร้างบ้าน", "สอบ", "ท่วม",
];

function normalizeThaiDigits(text: string): string {
  return text.replace(/[๐-๙]/g, (ch) => THAI_DIGIT_MAP[ch] ?? ch);
}

function shortSymbolLabel(entry: DreamEntry): string {
  return entry.title.replace(/^ฝัน(?:เห็น|ว่า|โดน|ถูก)/, "").split("/")[0]?.trim() || entry.title;
}

function detectTone(normalizedText: string): {
  tone: DreamAnalysisResult["tone"];
  toneNote: string;
} {
  let pos = 0;
  let caution = 0;
  let change = 0;
  for (const w of POSITIVE_WORDS) if (normalizedText.includes(w)) pos++;
  for (const w of CAUTION_WORDS) if (normalizedText.includes(w)) caution++;
  for (const w of CHANGE_WORDS) if (normalizedText.includes(w)) change++;

  if (pos > 0 && caution > 0) {
    return {
      tone: "ผสมผสาน",
      toneNote: "ในฝันมีทั้งเรื่องน่ากังวลและเรื่องดีปะปนกัน มักหมายถึงผ่านอุปสรรคหรือความตกใจก่อนแล้วจึงได้รับข่าวดีหรือโชคตามมา",
    };
  }
  if (pos > caution && pos >= change) {
    return {
      tone: "มงคล / โชคลาภ",
      toneNote: "ภาพรวมเป็นฝันดีในทางบวก เชื่อมโยงกับการได้รับความช่วยเหลือ โชคลาภ หรือความก้าวหน้า",
    };
  }
  if (caution > pos && caution >= change) {
    return {
      tone: "เตือนสติ / ระวัง",
      toneNote: "ภาพรวมมีสัญญาณให้เพิ่มความรอบคอบเรื่องสุขภาพ การเดินทาง หรือคำพูดคนรอบข้าง",
    };
  }
  if (change > 0) {
    return {
      tone: "การเปลี่ยนแปลง",
      toneNote: "ภาพรวมสะท้อนจังหวะเปลี่ยนผ่านด้านงาน ที่อยู่ หรือการตัดสินใจครั้งใหม่",
    };
  }
  return {
    tone: "ผสมผสาน",
    toneNote: "เป็นความฝันที่เกิดจากภาพความทรงจำหรือสัญลักษณ์หลายอย่างผสมกัน",
  };
}

function extractStoryNumbers(normalizedText: string): {
  singles: string[];
  pairs: string[];
  triples: string[];
  all: string[];
} {
  const singles: string[] = [];
  const pairs: string[] = [];
  const triples: string[] = [];
  const all: string[] = [];
  const matches = normalizedText.match(/\d+/g) ?? [];

  for (const m of matches) {
    if (m.length === 1 && !singles.includes(m)) {
      singles.push(m);
      all.push(m);
    } else if (m.length === 2 && !pairs.includes(m)) {
      pairs.push(m);
      all.push(m);
    } else if (m.length === 3 && !triples.includes(m)) {
      triples.push(m);
      all.push(m);
    } else if (m.length >= 4 && m.length <= 6) {
      const last2 = m.slice(-2);
      const last3 = m.slice(-3);
      if (!pairs.includes(last2)) pairs.push(last2);
      if (!triples.includes(last3)) triples.push(last3);
      if (!all.includes(m)) all.push(m);
    }
  }
  return { singles, pairs, triples, all };
}

function findMatchedSymbols(normalizedText: string): MatchedSymbol[] {
  // Sort candidate (keyword, entry) pairs longest-first so "งูกัด" matches before "งู"
  const pairs: { keyword: string; entry: DreamEntry }[] = [];
  for (const entry of THAI_DREAMS) {
    for (const keyword of entry.keywords) {
      pairs.push({ keyword, entry });
    }
  }
  pairs.sort((a, b) => b.keyword.length - a.keyword.length);

  const matchedIds = new Set<string>();
  const matched: MatchedSymbol[] = [];
  let remaining = normalizedText;

  for (const { keyword, entry } of pairs) {
    if (matchedIds.has(entry.id)) continue;
    if (remaining.includes(keyword)) {
      matchedIds.add(entry.id);
      matched.push({ entry, matchedKeyword: keyword });
      // Mask matched substring to reduce overlapping noise ("ฟันหลุด" shouldn't re-trigger shorter substrings)
      remaining = remaining.replace(keyword, " ".repeat(keyword.length));
    }
  }
  return matched;
}

export function analyzeDreamStory(
  story: string,
  cellMap: Record<string, MatrixCell>
): DreamAnalysisResult | null {
  const cleaned = story.trim();
  if (!cleaned) return null;

  const normalized = normalizeThaiDigits(cleaned);
  const matchedSymbols = findMatchedSymbols(normalized);
  const explicit = extractStoryNumbers(normalized);
  const { tone, toneNote } = detectTone(normalized);

  if (matchedSymbols.length === 0 && explicit.all.length === 0) {
    return {
      rawStory: cleaned,
      tone,
      toneNote,
      matchedSymbols: [],
      explicitNumbers: [],
      summary: "",
      leadDigits: [],
      last2: [],
      last3: [],
    };
  }

  // Score lead digits (0–9)
  const digitScores = new Map<string, { score: number; reasons: Set<string> }>();
  const addDigit = (d: string, pts: number, reason: string) => {
    if (!/^\d$/.test(d)) return;
    const prev = digitScores.get(d) ?? { score: 0, reasons: new Set<string>() };
    prev.score += pts;
    prev.reasons.add(reason);
    digitScores.set(d, prev);
  };

  for (const m of matchedSymbols) {
    const label = shortSymbolLabel(m.entry);
    for (const d of m.entry.leadDigits) addDigit(d, 2.0, label);
    for (const n2 of m.entry.last2) {
      addDigit(n2[0] ?? "", 0.25, label);
      addDigit(n2[1] ?? "", 0.25, label);
    }
  }
  for (const s of explicit.singles) addDigit(s, 3.0, `เลข ${s} ในเรื่อง`);
  for (const p of explicit.pairs) {
    addDigit(p[0] ?? "", 1.0, `เลข ${p} ในเรื่อง`);
    addDigit(p[1] ?? "", 1.0, `เลข ${p} ในเรื่อง`);
  }

  const rankedDigits = [...digitScores.entries()]
    .sort((a, b) => b[1].score - a[1].score || Number(a[0]) - Number(b[0]))
    .slice(0, 3)
    .map(([digit, info]) => ({ digit, reasons: [...info.reasons].slice(0, 3) }));

  // Score 2-digit candidates
  const last2Scores = new Map<string, { score: number; reasons: Set<string> }>();
  const addLast2 = (num: string, pts: number, reason: string) => {
    if (!/^\d{2}$/.test(num)) return;
    const prev = last2Scores.get(num) ?? { score: 0, reasons: new Set<string>() };
    prev.score += pts;
    prev.reasons.add(reason);
    last2Scores.set(num, prev);
  };

  for (const p of explicit.pairs) {
    addLast2(p, 5.0, `เลข ${p} ที่เล่าตรงๆ`);
    const rev = `${p[1]}${p[0]}`;
    if (rev !== p) addLast2(rev, 3.0, `กลับของ ${p}`);
  }
  for (const m of matchedSymbols) {
    const label = shortSymbolLabel(m.entry);
    m.entry.last2.forEach((n, idx) => {
      addLast2(n, Math.max(1.2, 2.4 - idx * 0.25), label);
    });
  }
  // Synthesize cross-pairs from top lead digits across different symbols
  const topD = rankedDigits.map((x) => x.digit);
  if (topD.length >= 2) {
    for (let i = 0; i < topD.length; i++) {
      for (let j = i + 1; j < topD.length; j++) {
        const a = `${topD[i]}${topD[j]}`;
        const b = `${topD[j]}${topD[i]}`;
        addLast2(a, 1.6, `ผสมเลขเด่น ${topD[i]}+${topD[j]}`);
        addLast2(b, 1.4, `ผสมเลขเด่น ${topD[j]}+${topD[i]}`);
      }
    }
  }
  // If single explicit digit + matched symbol lead digits
  for (const s of explicit.singles) {
    for (const d of topD) {
      if (s !== d) {
        addLast2(`${s}${d}`, 2.1, `เลข ${s} ในฝัน + เด่น ${d}`);
        addLast2(`${d}${s}`, 1.8, `เด่น ${d} + เลข ${s} ในฝัน`);
      }
    }
  }

  // Boost slightly using real 20-year hot_score (transparent tie-breaker)
  const last2Ranked: SynthesizedLast2[] = [...last2Scores.entries()]
    .map(([num, info]) => {
      const stat = cellMap[num] ?? null;
      const statsBoost = stat ? (stat.hot_score / 100) * 0.6 : 0;
      return {
        number: num,
        score: Number((info.score + statsBoost).toFixed(2)),
        reasons: [...info.reasons].slice(0, 3),
        stat,
      };
    })
    .sort((a, b) => b.score - a.score || a.number.localeCompare(b.number))
    .slice(0, 6);

  // Score 3-digit candidates
  const last3Scores = new Map<string, { score: number; reasons: Set<string> }>();
  const addLast3 = (num: string, pts: number, reason: string) => {
    if (!/^\d{3}$/.test(num)) return;
    const prev = last3Scores.get(num) ?? { score: 0, reasons: new Set<string>() };
    prev.score += pts;
    prev.reasons.add(reason);
    last3Scores.set(num, prev);
  };
  for (const t of explicit.triples) {
    addLast3(t, 5.0, `เลข ${t} ที่เล่าตรงๆ`);
  }
  for (const m of matchedSymbols) {
    const label = shortSymbolLabel(m.entry);
    m.entry.last3.forEach((n, idx) => {
      addLast3(n, 2.2 - idx * 0.3, label);
    });
  }
  if (topD.length >= 3) {
    const combo = `${topD[0]}${topD[1]}${topD[2]}`;
    addLast3(combo, 2.0, `ผสมเลขเด่น 3 ตัว (${topD[0]}-${topD[1]}-${topD[2]})`);
  } else if (topD.length === 2 && last2Ranked[0]) {
    const combo = `${topD[0]}${last2Ranked[0].number}`;
    addLast3(combo, 1.8, `ผสมเด่น ${topD[0]} + ${last2Ranked[0].number}`);
  }
  const last3Ranked = [...last3Scores.entries()]
    .sort((a, b) => b[1].score - a[1].score || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([number, info]) => ({ number, reasons: [...info.reasons].slice(0, 2) }));

  // Compose natural Thai summary sentence
  const summaryParts: string[] = [];
  if (matchedSymbols.length > 0) {
    const names = matchedSymbols.map((m) => `"${m.matchedKeyword}"`).join(", ");
    summaryParts.push(`ตรวจพบสัญลักษณ์สำคัญ ${matchedSymbols.length} อย่าง ได้แก่ ${names}`);
    summaryParts.push(toneNote);
    const firstMeaning = matchedSymbols[0]?.entry.meaning;
    if (firstMeaning) summaryParts.push(`แก่นหลักของฝัน: ${firstMeaning}`);
  } else {
    summaryParts.push(
      `ไม่พบสัญลักษณ์สัตว์หรือเหตุการณ์ในคลังคำ แต่พบตัวเลขที่เล่ามา (${explicit.all.join(", ")}) จึงนำมาสังเคราะห์ร่วมกับสถิติจริง 20 ปีให้`
    );
  }

  return {
    rawStory: cleaned,
    tone,
    toneNote,
    matchedSymbols,
    explicitNumbers: explicit.all,
    summary: summaryParts.join(" · "),
    leadDigits: rankedDigits,
    last2: last2Ranked,
    last3: last3Ranked,
  };
}
