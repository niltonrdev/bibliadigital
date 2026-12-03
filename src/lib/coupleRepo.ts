import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { todayISO } from "./bible";
import { getStoredCode } from "./coupleCode";
import {
  FirebaseNotConfiguredError,
  getDb,
  isFirebaseConfigured,
} from "./firebase";
import type { ReaderId } from "./readers";
import type { ChapterRead, Comment, Highlight, Presence } from "./types";

export const COUPLE_COLLECTIONS = [
  "chapter_reads",
  "highlights",
  "comments",
  "presence",
  "reading_days",
  "settings",
] as const;

export type ReadingDay = { reader: ReaderId; day: string };

export type CoupleSnapshot = {
  reads: ChapterRead[];
  highlights: Highlight[];
  comments: Comment[];
  presence: Presence[];
  days: ReadingDay[];
  planStart: string | null;
};

type DocRow = { id: string } & Record<string, unknown>;

function requireDb(): Firestore {
  if (!isFirebaseConfigured()) throw new FirebaseNotConfiguredError();
  const database = getDb();
  if (!database) throw new FirebaseNotConfiguredError();
  return database;
}

function requireCoupleCode(): string {
  const code = getStoredCode();
  if (!code) throw new FirebaseNotConfiguredError();
  return code;
}

function isReaderId(value: unknown): value is ReaderId {
  return value === "nilton" || value === "tamires";
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function chapterReadId(reader: ReaderId, bookId: number, chapter: number) {
  return `${reader}_${bookId}_${chapter}`;
}

export function highlightId(
  reader: ReaderId,
  bookId: number,
  chapter: number,
  verse: number,
) {
  return `${reader}_${bookId}_${chapter}_${verse}`;
}

export function readingDayId(reader: ReaderId, day: string) {
  return `${reader}_${day}`;
}

function mapReads(rows: DocRow[]): ChapterRead[] {
  const mapped: ChapterRead[] = [];
  for (const row of rows) {
    if (!isReaderId(row.reader)) continue;
    const bookId = asNumber(row.book_id);
    const chapter = asNumber(row.chapter);
    if (bookId == null || chapter == null) continue;
    mapped.push({
      reader: row.reader,
      book_id: bookId,
      chapter,
      read_at: asString(row.read_at) ?? "",
    });
  }
  return mapped;
}

function mapHighlights(rows: DocRow[]): Highlight[] {
  const mapped: Highlight[] = [];
  for (const row of rows) {
    if (!isReaderId(row.reader)) continue;
    const bookId = asNumber(row.book_id);
    const chapter = asNumber(row.chapter);
    const verse = asNumber(row.verse);
    if (bookId == null || chapter == null || verse == null) continue;
    mapped.push({
      id: row.id,
      reader: row.reader,
      book_id: bookId,
      chapter,
      verse,
      color: asString(row.color) ?? "gold",
      note: asString(row.note),
    });
  }
  return mapped;
}

function mapComments(rows: DocRow[]): Comment[] {
  const mapped: Comment[] = [];
  for (const row of rows) {
    if (!isReaderId(row.reader)) continue;
    const bookId = asNumber(row.book_id);
    const chapter = asNumber(row.chapter);
    const body = asString(row.body);
    if (bookId == null || chapter == null || body == null) continue;
    mapped.push({
      id: row.id,
      reader: row.reader,
      book_id: bookId,
      chapter,
      verse: asNumber(row.verse),
      body,
      created_at: asString(row.created_at) ?? "",
    });
  }
  return mapped.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function mapPresence(rows: DocRow[]): Presence[] {
  const mapped: Presence[] = [];
  for (const row of rows) {
    if (!isReaderId(row.reader)) continue;
    const bookId = asNumber(row.book_id);
    const chapter = asNumber(row.chapter);
    if (bookId == null || chapter == null) continue;
    mapped.push({
      reader: row.reader,
      book_id: bookId,
      chapter,
      updated_at: asString(row.updated_at) ?? "",
    });
  }
  return mapped;
}

function mapDays(rows: DocRow[]): ReadingDay[] {
  const mapped: ReadingDay[] = [];
  for (const row of rows) {
    if (!isReaderId(row.reader)) continue;
    const day = asString(row.day);
    if (!day) continue;
    mapped.push({ reader: row.reader, day });
  }
  return mapped;
}

function planStartFrom(rows: DocRow[]): string | null {
  const row = rows.find(
    (item) => item.id === "plan_start" || item.key === "plan_start",
  );
  return asString(row?.value) ?? null;
}

async function listCollection(database: Firestore, code: string, name: string) {
  const snap = await getDocs(collection(database, "couples", code, name));
  return snap.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export async function fetchCoupleData(): Promise<CoupleSnapshot | null> {
  if (!isFirebaseConfigured() || !getStoredCode()) return null;
  const database = getDb();
  if (!database) return null;
  const code = getStoredCode()!;
  const [reads, highlights, comments, presence, days, settings] =
    await Promise.all([
      listCollection(database, code, "chapter_reads"),
      listCollection(database, code, "highlights"),
      listCollection(database, code, "comments"),
      listCollection(database, code, "presence"),
      listCollection(database, code, "reading_days"),
      listCollection(database, code, "settings"),
    ]);
  return {
    reads: mapReads(reads),
    highlights: mapHighlights(highlights),
    comments: mapComments(comments),
    presence: mapPresence(presence),
    days: mapDays(days),
    planStart: planStartFrom(settings),
  };
}

export async function ensurePlanStart(value = todayISO()): Promise<string> {
  const database = requireDb();
  const code = requireCoupleCode();
  const settings = await listCollection(database, code, "settings");
  const existing = planStartFrom(settings);
  if (existing) return existing;
  await setDoc(doc(database, "couples", code, "settings", "plan_start"), {
    key: "plan_start",
    value,
  });
  return value;
}

export type CoupleLiveHandlers = {
  onReads: (rows: ChapterRead[]) => void;
  onHighlights: (rows: Highlight[]) => void;
  onComments: (rows: Comment[]) => void;
  onPresence: (rows: Presence[]) => void;
  onDays: (rows: ReadingDay[]) => void;
  onPlanStart: (value: string) => void;
  onError: (error: unknown) => void;
};

export function subscribeCoupleData(handlers: CoupleLiveHandlers): Unsubscribe {
  if (!isFirebaseConfigured() || !getStoredCode()) {
    return () => {};
  }
  let database: Firestore | null = null;
  try {
    database = getDb();
  } catch (error) {
    handlers.onError(error);
    return () => {};
  }
  if (!database) return () => {};
  const code = getStoredCode()!;
  const unsubs: Unsubscribe[] = [];
  let ensuringPlanStart = false;

  const listen = (
    name: string,
    next: (rows: DocRow[]) => void | Promise<void>,
  ) => {
    unsubs.push(
      onSnapshot(
        collection(database, "couples", code, name),
        (snap) => {
          void next(snap.docs.map((item) => ({ id: item.id, ...item.data() })));
        },
        (error) => handlers.onError(error),
      ),
    );
  };

  listen("chapter_reads", (rows) => handlers.onReads(mapReads(rows)));
  listen("highlights", (rows) => handlers.onHighlights(mapHighlights(rows)));
  listen("comments", (rows) => handlers.onComments(mapComments(rows)));
  listen("presence", (rows) => handlers.onPresence(mapPresence(rows)));
  listen("reading_days", (rows) => handlers.onDays(mapDays(rows)));
  listen("settings", async (rows) => {
    const existing = planStartFrom(rows);
    if (existing) {
      handlers.onPlanStart(existing);
      return;
    }
    if (ensuringPlanStart) return;
    ensuringPlanStart = true;
    const fallback = todayISO();
    handlers.onPlanStart(fallback);
    try {
      await ensurePlanStart(fallback);
    } catch (error) {
      handlers.onError(error);
    } finally {
      ensuringPlanStart = false;
    }
  });

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

export async function markChapterRead(
  reader: ReaderId,
  bookId: number,
  chapter: number,
) {
  const database = requireDb();
  const code = requireCoupleCode();
  const now = new Date().toISOString();
  const day = todayISO();
  await setDoc(
    doc(
      database,
      "couples",
      code,
      "chapter_reads",
      chapterReadId(reader, bookId, chapter),
    ),
    {
      reader,
      book_id: bookId,
      chapter,
      read_at: now,
    },
  );
  await setDoc(
    doc(database, "couples", code, "reading_days", readingDayId(reader, day)),
    { reader, day },
  );
}

export async function unmarkChapterRead(
  reader: ReaderId,
  bookId: number,
  chapter: number,
) {
  const database = requireDb();
  const code = requireCoupleCode();
  await deleteDoc(
    doc(
      database,
      "couples",
      code,
      "chapter_reads",
      chapterReadId(reader, bookId, chapter),
    ),
  );
}

export async function upsertHighlight(
  reader: ReaderId,
  payload: {
    bookId: number;
    chapter: number;
    verse: number;
    color: string;
    note: string;
  },
) {
  const database = requireDb();
  const code = requireCoupleCode();
  await setDoc(
    doc(
      database,
      "couples",
      code,
      "highlights",
      highlightId(reader, payload.bookId, payload.chapter, payload.verse),
    ),
    {
      reader,
      book_id: payload.bookId,
      chapter: payload.chapter,
      verse: payload.verse,
      color: payload.color,
      note: payload.note || null,
    },
  );
}

export async function insertComment(
  reader: ReaderId,
  payload: {
    bookId: number;
    chapter: number;
    verse: number | null;
    body: string;
  },
) {
  const database = requireDb();
  const code = requireCoupleCode();
  await addDoc(collection(database, "couples", code, "comments"), {
    reader,
    book_id: payload.bookId,
    chapter: payload.chapter,
    verse: payload.verse,
    body: payload.body,
    created_at: new Date().toISOString(),
  });
}

export async function upsertPresence(
  reader: ReaderId,
  bookId: number,
  chapter: number,
) {
  const database = requireDb();
  const code = requireCoupleCode();
  await setDoc(doc(database, "couples", code, "presence", reader), {
    reader,
    book_id: bookId,
    chapter,
    updated_at: new Date().toISOString(),
  });
}
