import { loadSpeechPrefs, saveAutoAdvance, saveSpeechRate } from "./speech";
import type { SpeechItem, SpeechRate, SpeechStatus } from "./speech";
import {
  buildChapterQueue,
  firstIndexOfVerse,
  isSpeechSupported,
  pickPtBrVoice,
  resolveAutoAdvance,
} from "./speech";

export type SpeechState = {
  status: SpeechStatus;
  currentVerse: number | null;
  currentIndex: number;
  rate: SpeechRate;
  autoAdvance: boolean;
  supported: boolean;
  bookId: number | null;
  chapter: number | null;
  reachedNtEnd: boolean;
  voiceName: string | null;
};

export type ChapterPayload = {
  bookId: number;
  chapter: number;
  bookName: string;
  verses: string[];
};

export type SpeechEngine = {
  supported: boolean;
  cancel: () => void;
  speak: (opts: {
    text: string;
    lang: string;
    rate: number;
    voice: SpeechSynthesisVoice | null;
    onEnd: () => void;
    onError: (error: string) => void;
  }) => void;
  getVoices: () => SpeechSynthesisVoice[];
  onVoicesChanged: (listener: () => void) => () => void;
};

export type WakeLockHandle = {
  request: () => Promise<void>;
  release: () => Promise<void>;
};

type NavigatorFn = (bookId: number, chapter: number) => void;

const IGNORED_SPEECH_ERRORS = new Set(["interrupted", "canceled", "cancelled"]);

export function createBrowserSpeechEngine(
  win: Window & typeof globalThis = window,
): SpeechEngine {
  const supported = isSpeechSupported(win);
  return {
    supported,
    cancel() {
      if (!supported) return;
      win.speechSynthesis.cancel();
    },
    speak({ text, lang, rate, voice, onEnd, onError }) {
      if (!supported) return;
      const utterance = new win.SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.rate = rate;
      if (voice) utterance.voice = voice;
      utterance.onend = () => onEnd();
      utterance.onerror = (event) => onError(event.error);
      win.speechSynthesis.speak(utterance);
    },
    getVoices() {
      if (!supported) return [];
      return win.speechSynthesis.getVoices();
    },
    onVoicesChanged(listener) {
      if (!supported) return () => {};
      const synth = win.speechSynthesis;
      const handler = () => listener();
      synth.addEventListener?.("voiceschanged", handler);
      synth.onvoiceschanged = handler;
      return () => {
        synth.removeEventListener?.("voiceschanged", handler);
        if (synth.onvoiceschanged === handler) synth.onvoiceschanged = null;
      };
    },
  };
}

export function createBrowserWakeLock(
  nav: Navigator = navigator,
): WakeLockHandle {
  let sentinel: WakeLockSentinel | null = null;
  return {
    async request() {
      try {
        await sentinel?.release();
      } catch {
        /* already released */
      }
      sentinel = null;
      try {
        const lock = await nav.wakeLock?.request("screen");
        if (!lock) return;
        sentinel = lock;
        lock.addEventListener("release", () => {
          if (sentinel === lock) sentinel = null;
        });
      } catch {
        sentinel = null;
      }
    },
    async release() {
      try {
        await sentinel?.release();
      } catch {
        /* ignore */
      }
      sentinel = null;
    },
  };
}

export class ChapterSpeechPlayer {
  private engine: SpeechEngine;
  private wakeLock: WakeLockHandle;
  private storage: Storage;
  private listeners = new Set<(state: SpeechState) => void>();
  private queue: SpeechItem[] = [];
  private index = 0;
  private status: SpeechStatus = "idle";
  private rate: SpeechRate;
  private autoAdvance: boolean;
  private bookId: number | null = null;
  private chapter: number | null = null;
  private reachedNtEnd = false;
  private voice: SpeechSynthesisVoice | null = null;
  private speakGen = 0;
  private navigateTo: NavigatorFn | null = null;
  private unsubVoices: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;

  constructor(
    engine: SpeechEngine,
    opts?: { wakeLock?: WakeLockHandle; storage?: Storage },
  ) {
    this.engine = engine;
    this.wakeLock = opts?.wakeLock ?? {
      request: async () => {},
      release: async () => {},
    };
    this.storage = opts?.storage ?? createMemoryStorage();
    const prefs = loadSpeechPrefs(this.storage);
    this.rate = prefs.rate;
    this.autoAdvance = prefs.autoAdvance;
    this.refreshVoice();
    this.unsubVoices = this.engine.onVoicesChanged(() => this.refreshVoice());
    this.attachVisibility();
  }

  setNavigator(fn: NavigatorFn | null) {
    this.navigateTo = fn;
  }

  getState(): SpeechState {
    const item = this.queue[this.index];
    return {
      status: this.status,
      currentVerse:
        this.status === "idle" || this.status === "finished"
          ? null
          : (item?.verse ?? null),
      currentIndex: this.index,
      rate: this.rate,
      autoAdvance: this.autoAdvance,
      supported: this.engine.supported,
      bookId: this.bookId,
      chapter: this.chapter,
      reachedNtEnd: this.reachedNtEnd,
      voiceName: this.voice?.name ?? null,
    };
  }

  subscribe(listener: (state: SpeechState) => void) {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  start(payload: ChapterPayload) {
    if (!this.engine.supported) return;
    this.engine.cancel();
    this.speakGen += 1;
    this.queue = buildChapterQueue(
      payload.bookName,
      payload.chapter,
      payload.verses,
    );
    this.index = 0;
    this.bookId = payload.bookId;
    this.chapter = payload.chapter;
    this.reachedNtEnd = false;
    this.status = "listening";
    this.emit();
    this.speakCurrent();
    void this.wakeLock.request();
  }

  pause() {
    if (this.status !== "listening") return;
    this.engine.cancel();
    this.speakGen += 1;
    this.status = "paused";
    void this.wakeLock.release();
    this.emit();
  }

  resume() {
    if (this.status !== "paused" || !this.engine.supported) return;
    this.engine.cancel();
    this.speakGen += 1;
    this.status = "listening";
    this.emit();
    this.speakCurrent();
    void this.wakeLock.request();
  }

  stop() {
    this.hardStop("idle");
  }

  setRate(rate: SpeechRate) {
    this.rate = rate;
    saveSpeechRate(rate, this.storage);
    if (this.status === "listening") {
      this.engine.cancel();
      this.speakGen += 1;
      const verse = this.queue[this.index]?.verse ?? null;
      this.index = firstIndexOfVerse(this.queue, verse);
      this.emit();
      this.speakCurrent();
      return;
    }
    this.emit();
  }

  setAutoAdvance(enabled: boolean) {
    this.autoAdvance = enabled;
    saveAutoAdvance(enabled, this.storage);
    this.emit();
  }

  notifyRoute(route: { type: "chapter"; bookId: number; chapter: number } | { type: "leave" }) {
    if (this.status === "idle" || this.status === "finished") {
      if (route.type === "leave") this.hardStop("idle");
      return;
    }
    if (route.type === "leave") {
      this.hardStop("idle");
      return;
    }
    if (route.bookId !== this.bookId || route.chapter !== this.chapter) {
      this.hardStop("idle");
    }
  }

  dispose() {
    this.unsubVoices?.();
    this.unsubVoices = null;
    if (this.visibilityHandler) {
      document.removeEventListener("visibilitychange", this.visibilityHandler);
      this.visibilityHandler = null;
    }
    this.hardStop("idle");
  }

  private refreshVoice() {
    this.voice = pickPtBrVoice(this.engine.getVoices());
    this.emit();
  }

  private speakCurrent() {
    const item = this.queue[this.index];
    if (!item) {
      this.onQueueExhausted();
      return;
    }
    const gen = this.speakGen;
    let settled = false;
    const advance = () => {
      if (gen !== this.speakGen || settled) return;
      settled = true;
      this.index += 1;
      this.emit();
      this.speakCurrent();
    };
    this.engine.speak({
      text: item.text,
      lang: "pt-BR",
      rate: this.rate,
      voice: this.voice,
      onEnd: advance,
      onError: (error) => {
        if (IGNORED_SPEECH_ERRORS.has(error)) return;
        advance();
      },
    });
  }

  private onQueueExhausted() {
    this.speakGen += 1;
    if (this.bookId == null || this.chapter == null) {
      this.hardStop("finished");
      return;
    }
    const decision = resolveAutoAdvance(
      this.bookId,
      this.chapter,
      this.autoAdvance,
    );
    if (decision.action === "continue") {
      this.engine.cancel();
      this.queue = buildChapterQueue(
        decision.bookName,
        decision.chapter,
        decision.verses,
      );
      this.index = 0;
      this.bookId = decision.bookId;
      this.chapter = decision.chapter;
      this.reachedNtEnd = false;
      this.status = "listening";
      this.emit();
      this.navigateTo?.(decision.bookId, decision.chapter);
      this.speakCurrent();
      return;
    }
    this.reachedNtEnd = decision.reason === "end-of-nt";
    this.status = "finished";
    this.speakGen += 1;
    this.engine.cancel();
    void this.wakeLock.release();
    this.emit();
  }

  private hardStop(status: "idle" | "finished") {
    this.speakGen += 1;
    this.engine.cancel();
    this.status = status;
    this.queue = [];
    this.index = 0;
    this.bookId = null;
    this.chapter = null;
    if (status === "idle") this.reachedNtEnd = false;
    void this.wakeLock.release();
    this.emit();
  }

  private emit() {
    const state = this.getState();
    for (const listener of this.listeners) listener(state);
  }

  private attachVisibility() {
    if (typeof document === "undefined") return;
    this.visibilityHandler = () => {
      if (document.visibilityState === "hidden") {
        void this.wakeLock.release();
        return;
      }
      if (this.status === "listening") void this.wakeLock.request();
    };
    document.addEventListener("visibilitychange", this.visibilityHandler);
  }
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key) {
      return map.get(key) ?? null;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key) {
      map.delete(key);
    },
    setItem(key, value) {
      map.set(key, value);
    },
  };
}
