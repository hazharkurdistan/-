export interface MatchRange {
  start: number;
  end: number; // inclusive
}

export interface HighlightedSnippet {
  snippet: string;
  matchRanges: MatchRange[];
}

const DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const WHITESPACE_REGEX = /\s+/g;
const GROUPED_NUMBER_REGEX = /(?<!\d)\d{1,3}(?:[,،٬\s]\d{3})+(?!\d)/g;
const SEPARATOR_IN_NUMBER_REGEX = /[,،٬\s]/g;
const FTS_UNSAFE_REGEX = /[^\p{L}\p{N}\s]/gu;

function mapCharForSearch(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0x06f0 && code <= 0x06f9) {
    return String.fromCharCode(48 + (code - 0x06f0));
  }
  if (code >= 0x0660 && code <= 0x0669) {
    return String.fromCharCode(48 + (code - 0x0660));
  }
  switch (ch) {
    case "\u064A":
    case "\u0649":
    case "\u0626":
      return "\u06CC";
    case "\u0643":
      return "\u06A9";
    case "\u0629":
    case "\u06C0":
      return "\u0647";
    case "\u0622":
    case "\u0623":
    case "\u0625":
      return "\u0627";
    case "\u0624":
      return "\u0648";
    case "\u200C":
    case "\u200D":
    case "\u200E":
    case "\u200F":
      return " ";
    case "\u060C":
    case "\u066C":
      return ",";
    case "\u066B":
      return ".";
    default:
      return ch.toLowerCase();
  }
}

export function normalizeForSearch(input: string): string {
  if (!input.trim()) return "";
  const cleaned = input.replace(DIACRITICS_REGEX, "");
  let mapped = "";
  for (const ch of cleaned) {
    mapped += mapCharForSearch(ch);
  }
  const base = mapped.replace(WHITESPACE_REGEX, " ").trim();
  const expanded: string[] = [];
  for (const match of base.matchAll(GROUPED_NUMBER_REGEX)) {
    const compact = match[0].replace(SEPARATOR_IN_NUMBER_REGEX, "");
    if (compact && compact !== match[0] && !expanded.includes(compact)) {
      expanded.push(compact);
    }
  }
  return expanded.length === 0 ? base : `${base} ${expanded.join(" ")}`;
}

export function extractSearchTerms(rawQuery: string): string[] {
  const normalized = normalizeForSearch(rawQuery);
  if (!normalized) return [];
  return Array.from(
    new Set(
      normalized
        .replace(FTS_UNSAFE_REGEX, " ")
        .split(WHITESPACE_REGEX)
        .filter((t) => t.length > 0)
    )
  );
}

export function buildFtsQuery(rawQuery: string): string {
  const terms = extractSearchTerms(rawQuery);
  return terms.map((t) => `${t}*`).join(" ");
}

function buildNormalizedCharMap(raw: string): { normString: string; rawIndexMap: number[] } {
  const chars: string[] = [];
  const rawIndexMap: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/.test(ch)) continue;
    chars.push(mapCharForSearch(ch));
    rawIndexMap.push(i);
  }
  return { normString: chars.join(""), rawIndexMap };
}

function mergeRanges(ranges: MatchRange[]): MatchRange[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: MatchRange[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    const cur = sorted[i];
    if (cur.start <= last.end + 1) {
      last.end = Math.max(last.end, cur.end);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

export function extractHighlightedSnippet(
  rawOcrText: string,
  rawQuery: string,
  maxSnippetLength = 140
): HighlightedSnippet {
  const compactRaw = rawOcrText.replace(/[\r\n]+/g, " • ").trim();
  if (!compactRaw) return { snippet: "", matchRanges: [] };

  const queryTerms = extractSearchTerms(rawQuery);
  if (queryTerms.length === 0) {
    const clipped =
      compactRaw.length > maxSnippetLength
        ? `${compactRaw.slice(0, maxSnippetLength).trimEnd()}…`
        : compactRaw;
    return { snippet: clipped, matchRanges: [] };
  }

  const { normString, rawIndexMap } = buildNormalizedCharMap(compactRaw);
  const allRanges: MatchRange[] = [];

  for (const term of queryTerms) {
    let idx = 0;
    while (idx < normString.length) {
      const found = normString.indexOf(term, idx);
      if (found < 0) break;
      const rawStart = rawIndexMap[found];
      const rawEnd = rawIndexMap[Math.min(found + term.length - 1, rawIndexMap.length - 1)];
      allRanges.push({ start: rawStart, end: rawEnd });
      idx = found + term.length;
    }

    if (/^\d{4,}$/.test(term)) {
      const pattern = new RegExp(term.split("").join("[,\\s]*"), "g");
      for (const m of normString.matchAll(pattern)) {
        if (m.index !== undefined) {
          const rawStart = rawIndexMap[m.index];
          const rawEnd = rawIndexMap[m.index + m[0].length - 1];
          allRanges.push({ start: rawStart, end: rawEnd });
        }
      }
    }
  }

  if (allRanges.length === 0) {
    const clipped =
      compactRaw.length > maxSnippetLength
        ? `${compactRaw.slice(0, maxSnippetLength).trimEnd()}…`
        : compactRaw;
    return { snippet: clipped, matchRanges: [] };
  }

  const sorted = mergeRanges(allRanges);
  const first = sorted[0];
  const halfWindow = Math.floor(Math.max(24, maxSnippetLength - (first.end - first.start + 1)) / 2);
  let windowStart = Math.max(0, first.start - halfWindow);
  let windowEnd = Math.min(compactRaw.length, first.end + 1 + halfWindow);

  if (windowEnd - windowStart < maxSnippetLength && windowStart > 0) {
    windowStart = Math.max(0, windowEnd - maxSnippetLength);
  }
  if (windowEnd - windowStart < maxSnippetLength && windowEnd < compactRaw.length) {
    windowEnd = Math.min(compactRaw.length, windowStart + maxSnippetLength);
  }

  const prefix = windowStart > 0 ? "…" : "";
  const suffix = windowEnd < compactRaw.length ? "…" : "";
  const snippetBody = compactRaw.slice(windowStart, windowEnd);
  const finalSnippet = `${prefix}${snippetBody}${suffix}`;
  const offset = prefix.length - windowStart;

  const snippetRanges = sorted
    .map((r) => {
      const s = Math.max(r.start, windowStart);
      const e = Math.min(r.end, windowEnd - 1);
      return s <= e ? { start: s + offset, end: e + offset } : null;
    })
    .filter((r): r is MatchRange => r !== null);

  return { snippet: finalSnippet, matchRanges: snippetRanges };
}
