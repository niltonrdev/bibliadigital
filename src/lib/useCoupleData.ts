import { useCallback, useEffect, useState } from "react";
import { todayISO } from "./bible";
import {
  fetchCoupleData,
  insertComment,
  markChapterRead,
  subscribeCoupleData,
  unmarkChapterRead,
  upsertHighlight,
  upsertPresence,
  type ReadingDay,
} from "./coupleRepo";
import type { ReaderId } from "./readers";
import {
  backgroundSyncErrorMessage,
  userActionErrorMessage,
} from "./remoteErrors";
import type { ChapterRead, Comment, Highlight, Presence } from "./types";

async function runUserMutation(task: () => Promise<void>) {
  try {
    await task();
  } catch (error) {
    throw new Error(userActionErrorMessage(error), { cause: error });
  }
}

export function useCoupleData(reader: ReaderId | null) {
  const [reads, setReads] = useState<ChapterRead[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [presence, setPresence] = useState<Presence[]>([]);
  const [days, setDays] = useState<ReadingDay[]>([]);
  const [planStart, setPlanStart] = useState<string>(todayISO());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchCoupleData();
      if (!data) {
        setError(null);
        return;
      }
      setReads(data.reads);
      setHighlights(data.highlights);
      setComments(data.comments);
      setPresence(data.presence);
      setDays(data.days);
      if (data.planStart) setPlanStart(data.planStart);
      setError(null);
    } catch (e) {
      setError(backgroundSyncErrorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
    return subscribeCoupleData({
      onReads: (rows) => {
        setReads(rows);
        setError(null);
      },
      onHighlights: (rows) => {
        setHighlights(rows);
        setError(null);
      },
      onComments: (rows) => {
        setComments(rows);
        setError(null);
      },
      onPresence: (rows) => {
        setPresence(rows);
        setError(null);
      },
      onDays: (rows) => {
        setDays(rows);
        setError(null);
      },
      onPlanStart: (value) => {
        setPlanStart(value);
        setError(null);
      },
      onError: (e) => {
        setError(backgroundSyncErrorMessage(e));
      },
    });
  }, [load]);

  const markRead = async (bookId: number, chapter: number) => {
    if (!reader) return;
    await runUserMutation(async () => {
      await markChapterRead(reader, bookId, chapter);
    });
  };

  const unmarkRead = async (bookId: number, chapter: number) => {
    if (!reader) return;
    await runUserMutation(async () => {
      await unmarkChapterRead(reader, bookId, chapter);
    });
  };

  const saveHighlight = async (payload: {
    bookId: number;
    chapter: number;
    verse: number;
    color: string;
    note: string;
  }) => {
    if (!reader) return;
    await runUserMutation(async () => {
      await upsertHighlight(reader, payload);
    });
  };

  const addComment = async (payload: {
    bookId: number;
    chapter: number;
    verse: number | null;
    body: string;
  }) => {
    if (!reader) return;
    await runUserMutation(async () => {
      await insertComment(reader, payload);
    });
  };

  const pingPresence = useCallback(
    async (bookId: number, chapter: number) => {
      if (!reader) return;
      try {
        await upsertPresence(reader, bookId, chapter);
      } catch {
        // Presença é secundária: falha de rede não deve afetar a leitura.
      }
    },
    [reader],
  );

  return {
    reads,
    highlights,
    comments,
    presence,
    days,
    planStart,
    error,
    reload: load,
    markRead,
    unmarkRead,
    saveHighlight,
    addComment,
    pingPresence,
  };
}
