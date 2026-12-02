import { describe, expect, it } from "vitest";
import { CHAPTER_LIST, nextChapter } from "./bible";
import {
  buildChapterQueue,
  chapterTitleText,
  firstIndexOfVerse,
  isSpeechSupported,
  loadSpeechPrefs,
  parseAutoAdvance,
  parseSpeechRate,
  pickPtBrVoice,
  resolveAutoAdvance,
  saveAutoAdvance,
  saveSpeechRate,
  SPEECH_AUTO_ADVANCE_KEY,
  SPEECH_RATE_KEY,
  splitVerseForSpeech,
} from "./speech";

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("fila de leitura", () => {
  it("lê o título e depois cada versículo numerado, sem notas", () => {
    const queue = buildChapterQueue("João", 3, [
      "Havia um homem entre os fariseus.",
      "Este veio a Jesus de noite.",
    ]);
    expect(queue[0]).toEqual({
      kind: "title",
      verse: null,
      text: "João, capítulo 3",
    });
    expect(queue[1]?.text).toBe("1. Havia um homem entre os fariseus.");
    expect(queue[2]?.text).toBe("2. Este veio a Jesus de noite.");
    expect(queue.every((item) => !item.text.includes("comentário"))).toBe(true);
  });

  it("quebra versículo longo em frases sem pular trecho", () => {
    const long =
      "Porque Deus amou o mundo de tal maneira que deu o seu Filho unigênito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna. Porque Deus enviou o seu Filho ao mundo, não para que condenasse o mundo, mas para que o mundo fosse salvo por ele.";
    const parts = splitVerseForSpeech(long, 200);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 200)).toBe(true);
    expect(parts.join(" ").replaceAll("  ", " ")).toContain(
      "não pereça, mas tenha a vida eterna",
    );
    expect(parts.join(" ")).toContain(
      "mas para que o mundo fosse salvo por ele.",
    );
    const spoken = buildChapterQueue("João", 3, [long]);
    expect(spoken[0]?.text).toBe(chapterTitleText("João", 3));
    expect(spoken.slice(1).every((item) => item.verse === 1)).toBe(true);
    expect(firstIndexOfVerse(spoken, 1)).toBe(1);
  });
});

describe("voz pt-BR", () => {
  it("escolhe a melhor voz pt-BR disponível", () => {
    const voices = [
      { lang: "en-US", name: "English", localService: true },
      { lang: "pt-BR", name: "Google português do Brasil", localService: false },
      { lang: "pt-BR", name: "Luciana", localService: true, default: true },
      { lang: "pt-PT", name: "Joana", localService: true },
    ];
    expect(pickPtBrVoice(voices)?.name).toBe("Luciana");
  });

  it("aceita pt_BR e cai para qualquer pt se não houver pt-BR", () => {
    expect(
      pickPtBrVoice([{ lang: "pt_BR", name: "Francisca", localService: false }])
        ?.name,
    ).toBe("Francisca");
    expect(
      pickPtBrVoice([{ lang: "pt-PT", name: "Joana", localService: true }])?.name,
    ).toBe("Joana");
    expect(pickPtBrVoice([{ lang: "en-US", name: "Samantha" }])).toBeNull();
  });

  it("detecta ausência da Web Speech API", () => {
    expect(
      isSpeechSupported({
        speechSynthesis: undefined as unknown as SpeechSynthesis,
      }),
    ).toBe(false);
    expect(
      isSpeechSupported({
        speechSynthesis: {} as SpeechSynthesis,
        SpeechSynthesisUtterance: function Utterance() {},
      }),
    ).toBe(true);
  });
});

describe("preferências em localStorage", () => {
  it("usa 1x e avanço automático ligado por padrão", () => {
    const storage = memoryStorage();
    expect(loadSpeechPrefs(storage)).toEqual({ rate: 1, autoAdvance: true });
    expect(parseSpeechRate(null)).toBe(1);
    expect(parseAutoAdvance(null)).toBe(true);
  });

  it("persiste velocidade e avanço automático", () => {
    const storage = memoryStorage();
    saveSpeechRate(1.25, storage);
    saveAutoAdvance(false, storage);
    expect(storage.getItem(SPEECH_RATE_KEY)).toBe("1.25");
    expect(storage.getItem(SPEECH_AUTO_ADVANCE_KEY)).toBe("0");
    expect(loadSpeechPrefs(storage)).toEqual({
      rate: 1.25,
      autoAdvance: false,
    });
  });

  it("ignora valores inválidos", () => {
    expect(parseSpeechRate("3")).toBe(1);
    expect(parseAutoAdvance("false")).toBe(false);
    expect(parseAutoAdvance("0")).toBe(false);
  });
});

describe("avanço automático via nextChapter", () => {
  it("continua no próximo capítulo, inclusive na troca de livro, sem marcar como lido", () => {
    const jude = CHAPTER_LIST.find((c) => c.bookName === "Judas");
    expect(jude).toBeTruthy();
    const next = nextChapter(jude!.bookId, jude!.chapter);
    expect(next?.bookName).toBe("Apocalipse");
    const decision = resolveAutoAdvance(jude!.bookId, jude!.chapter, true);
    expect(decision.action).toBe("continue");
    if (decision.action === "continue") {
      expect(decision.bookId).toBe(next!.bookId);
      expect(decision.chapter).toBe(next!.chapter);
      expect(decision.verses.length).toBeGreaterThan(0);
    }
  });

  it("para no fim do Novo Testamento mesmo com avanço ligado", () => {
    const last = CHAPTER_LIST[CHAPTER_LIST.length - 1]!;
    expect(nextChapter(last.bookId, last.chapter)).toBeNull();
    expect(resolveAutoAdvance(last.bookId, last.chapter, true)).toEqual({
      action: "stop",
      reason: "end-of-nt",
    });
  });

  it("para no fim do capítulo quando o avanço está desligado", () => {
    expect(resolveAutoAdvance(40, 1, false)).toEqual({
      action: "stop",
      reason: "disabled",
    });
  });
});
