import { getBook, nextChapter } from "./bible";

export const SPEECH_RATE_KEY = "biblia.speech.rate";
export const SPEECH_AUTO_ADVANCE_KEY = "biblia.speech.autoAdvance";

export const SPEECH_RATES = [1, 1.25, 1.5] as const;
export type SpeechRate = (typeof SPEECH_RATES)[number];

export const MAX_UTTERANCE_CHARS = 200;

export type SpeechItem = {
  kind: "title" | "verse";
  verse: number | null;
  text: string;
};

export type SpeechStatus = "idle" | "listening" | "paused" | "finished";

export function isSpeechSupported(
  win: Pick<Window, "speechSynthesis"> & {
    SpeechSynthesisUtterance?: unknown;
  } = window,
): boolean {
  return (
    typeof win.speechSynthesis !== "undefined" &&
    typeof win.SpeechSynthesisUtterance === "function"
  );
}

export function formatSpeechRate(rate: SpeechRate): string {
  return `${String(rate).replace(".", ",")}x`;
}

export function parseSpeechRate(value: string | null): SpeechRate {
  const n = Number(value);
  return (SPEECH_RATES as readonly number[]).includes(n)
    ? (n as SpeechRate)
    : 1;
}

export function parseAutoAdvance(value: string | null): boolean {
  if (value === null) return true;
  return value !== "0" && value !== "false";
}

export function loadSpeechPrefs(storage: Storage = localStorage): {
  rate: SpeechRate;
  autoAdvance: boolean;
} {
  return {
    rate: parseSpeechRate(storage.getItem(SPEECH_RATE_KEY)),
    autoAdvance: parseAutoAdvance(storage.getItem(SPEECH_AUTO_ADVANCE_KEY)),
  };
}

export function saveSpeechRate(
  rate: SpeechRate,
  storage: Storage = localStorage,
) {
  storage.setItem(SPEECH_RATE_KEY, String(rate));
}

export function saveAutoAdvance(
  enabled: boolean,
  storage: Storage = localStorage,
) {
  storage.setItem(SPEECH_AUTO_ADVANCE_KEY, enabled ? "1" : "0");
}

type VoiceLike = {
  lang: string;
  name: string;
  localService?: boolean;
  default?: boolean;
};

function normalizeLang(lang: string) {
  return lang.replaceAll("_", "-").toLowerCase();
}

/** Best named pt-BR voice on the device, or null if none is listed. */
export function pickPtBrVoice<T extends VoiceLike>(voices: T[]): T | null {
  const exact = voices.filter((v) => normalizeLang(v.lang) === "pt-br");
  if (exact.length > 0) {
    return (
      exact.find((v) => v.localService) ??
      exact.find((v) => v.default) ??
      exact[0]
    );
  }
  const pt = voices.filter((v) => normalizeLang(v.lang).startsWith("pt"));
  return pt.find((v) => v.localService) ?? pt[0] ?? null;
}

function splitOversized(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const byComma = text.split(/(?<=[,;])\s+/);
  if (byComma.length > 1) {
    return packChunks(byComma, maxChars).flatMap((part) =>
      part.length > maxChars ? splitOversized(part, maxChars) : [part],
    );
  }
  const words = text.split(/\s+/);
  if (words.length > 1) return packChunks(words, maxChars);
  const hard: string[] = [];
  for (let i = 0; i < text.length; i += maxChars) {
    hard.push(text.slice(i, i + maxChars));
  }
  return hard;
}

function packChunks(pieces: string[], maxChars: number): string[] {
  const parts: string[] = [];
  let buf = "";
  for (const raw of pieces) {
    const piece = raw.trim();
    if (!piece) continue;
    const next = buf ? `${buf} ${piece}` : piece;
    if (buf && next.length > maxChars) {
      parts.push(buf);
      if (piece.length > maxChars) {
        const extra = splitOversized(piece, maxChars);
        parts.push(...extra.slice(0, -1));
        buf = extra[extra.length - 1] ?? "";
      } else {
        buf = piece;
      }
    } else if (!buf && piece.length > maxChars) {
      const extra = splitOversized(piece, maxChars);
      parts.push(...extra.slice(0, -1));
      buf = extra[extra.length - 1] ?? "";
    } else {
      buf = next;
    }
  }
  if (buf) parts.push(buf);
  return parts;
}

/** Split a long verse into short utterances, keeping order. */
export function splitVerseForSpeech(
  text: string,
  maxChars = MAX_UTTERANCE_CHARS,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const sentences =
    trimmed.match(/[^.!?]+[.!?]+(?:["”']+)?|[^.!?]+$/g) ?? [trimmed];
  return packChunks(
    sentences.map((s) => s.trim()).filter(Boolean),
    maxChars,
  ).flatMap((part) =>
    part.length > maxChars ? splitOversized(part, maxChars) : [part],
  );
}

export function chapterTitleText(bookName: string, chapter: number) {
  return `${bookName}, capítulo ${chapter}`;
}

export function buildChapterQueue(
  bookName: string,
  chapter: number,
  verses: string[],
): SpeechItem[] {
  const items: SpeechItem[] = [
    {
      kind: "title",
      verse: null,
      text: chapterTitleText(bookName, chapter),
    },
  ];
  verses.forEach((verseText, index) => {
    const n = index + 1;
    const spoken = `${n}. ${verseText}`;
    for (const chunk of splitVerseForSpeech(spoken)) {
      items.push({ kind: "verse", verse: n, text: chunk });
    }
  });
  return items;
}

export function firstIndexOfVerse(
  queue: SpeechItem[],
  verse: number | null,
): number {
  const found = queue.findIndex((item) => item.verse === verse);
  return found === -1 ? 0 : found;
}

export type AutoAdvanceDecision =
  | { action: "continue"; bookId: number; chapter: number; bookName: string; verses: string[] }
  | { action: "stop"; reason: "disabled" | "end-of-nt" };

export function resolveAutoAdvance(
  bookId: number,
  chapter: number,
  autoAdvance: boolean,
): AutoAdvanceDecision {
  if (!autoAdvance) return { action: "stop", reason: "disabled" };
  const next = nextChapter(bookId, chapter);
  if (!next) return { action: "stop", reason: "end-of-nt" };
  const book = getBook(next.bookId);
  const verses = book?.chapters[next.chapter - 1] ?? [];
  return {
    action: "continue",
    bookId: next.bookId,
    chapter: next.chapter,
    bookName: book?.name ?? next.bookName,
    verses,
  };
}
