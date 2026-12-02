import { describe, expect, it } from "vitest";
import { CHAPTER_LIST } from "./bible";
import { ChapterSpeechPlayer, type SpeechEngine } from "./speechPlayer";

type Spoken = {
  text: string;
  lang: string;
  rate: number;
  voice: SpeechSynthesisVoice | null;
  onEnd: () => void;
  onError: (error: string) => void;
};

function createMockEngine(opts?: {
  supported?: boolean;
  voices?: SpeechSynthesisVoice[];
}) {
  let voices = opts?.voices ?? [];
  const spoken: Spoken[] = [];
  let cancelCount = 0;
  const voiceListeners: Array<() => void> = [];
  const engine: SpeechEngine = {
    supported: opts?.supported ?? true,
    cancel() {
      cancelCount += 1;
      spoken.length = 0;
    },
    speak(utterance) {
      spoken.push(utterance);
    },
    getVoices() {
      return voices;
    },
    onVoicesChanged(listener) {
      voiceListeners.push(listener);
      return () => {
        const i = voiceListeners.indexOf(listener);
        if (i >= 0) voiceListeners.splice(i, 1);
      };
    },
  };
  return {
    engine,
    spoken,
    get cancelCount() {
      return cancelCount;
    },
    endCurrent() {
      const current = spoken[0];
      spoken.shift();
      current?.onEnd();
    },
    setVoices(next: SpeechSynthesisVoice[]) {
      voices = next;
      for (const listener of voiceListeners) listener();
    },
  };
}

function storage(): Storage {
  const map = new Map<string, string>();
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

const john3 = {
  bookId: 43,
  chapter: 3,
  bookName: "João",
  verses: [
    "Havia um homem entre os fariseus, chamado Nicodemos.",
    "Este veio a Jesus, de noite, e disse-lhe: Rabi, bem sabemos que és Mestre.",
  ],
};

describe("ChapterSpeechPlayer", () => {
  it("pausa e retoma pelo índice, sem recomeçar o capítulo", () => {
    const mock = createMockEngine();
    const player = new ChapterSpeechPlayer(mock.engine, { storage: storage() });
    player.start(john3);
    expect(mock.spoken[0]?.text).toBe("João, capítulo 3");
    mock.endCurrent();
    expect(mock.spoken[0]?.text.startsWith("1.")).toBe(true);
    const indexAfterTitle = player.getState().currentIndex;
    const cancelsBeforePause = mock.cancelCount;
    player.pause();
    expect(player.getState().status).toBe("paused");
    expect(player.getState().currentIndex).toBe(indexAfterTitle);
    expect(mock.cancelCount).toBe(cancelsBeforePause + 1);
    player.resume();
    expect(player.getState().status).toBe("listening");
    expect(player.getState().currentIndex).toBe(indexAfterTitle);
    expect(mock.spoken[0]?.text.startsWith("1.")).toBe(true);
    expect(mock.spoken.some((u) => u.text === "João, capítulo 3")).toBe(false);
  });

  it("ao trocar a velocidade, reinicia o versículo atual", () => {
    const long =
      "Porque Deus amou o mundo de tal maneira que deu o seu Filho unigênito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna. Porque Deus enviou o seu Filho ao mundo, não para que condenasse o mundo, mas para que o mundo fosse salvo por ele.";
    const mock = createMockEngine();
    const player = new ChapterSpeechPlayer(mock.engine, { storage: storage() });
    player.start({
      bookId: 43,
      chapter: 3,
      bookName: "João",
      verses: [long],
    });
    mock.endCurrent();
    const firstChunk = mock.spoken[0]?.text ?? "";
    expect(firstChunk.startsWith("1.")).toBe(true);
    mock.endCurrent();
    const secondChunk = mock.spoken[0]?.text ?? "";
    expect(secondChunk.length).toBeGreaterThan(0);
    expect(secondChunk).not.toBe(firstChunk);
    player.setRate(1.5);
    expect(player.getState().rate).toBe(1.5);
    expect(mock.spoken[0]?.text).toBe(firstChunk);
    expect(mock.spoken[0]?.rate).toBe(1.5);
    expect(player.getState().currentIndex).toBe(1);
  });

  it("persiste velocidade e avanço automático entre instâncias", () => {
    const shared = storage();
    const first = new ChapterSpeechPlayer(createMockEngine().engine, {
      storage: shared,
    });
    first.setRate(1.25);
    first.setAutoAdvance(false);
    const second = new ChapterSpeechPlayer(createMockEngine().engine, {
      storage: shared,
    });
    expect(second.getState().rate).toBe(1.25);
    expect(second.getState().autoAdvance).toBe(false);
  });

  it("avança automaticamente pelo nextChapter sem marcar como lido", () => {
    const mock = createMockEngine();
    const player = new ChapterSpeechPlayer(mock.engine, { storage: storage() });
    const navigated: Array<[number, number]> = [];
    player.setNavigator((bookId, chapter) => navigated.push([bookId, chapter]));
    player.start({
      bookId: 40,
      chapter: 1,
      bookName: "Mateus",
      verses: ["Livro da geração de Jesus Cristo."],
    });
    mock.endCurrent();
    mock.endCurrent();
    expect(navigated).toEqual([[40, 2]]);
    expect(player.getState().chapter).toBe(2);
    expect(player.getState().status).toBe("listening");
    expect(mock.spoken[0]?.text).toBe("Mateus, capítulo 2");
    expect(mock.spoken.filter((u) => u.text.includes("Mateus, capítulo")).length).toBe(1);
  });

  it("para no último capítulo do NT mesmo com avanço ligado", () => {
    const last = CHAPTER_LIST[CHAPTER_LIST.length - 1]!;
    const mock = createMockEngine();
    const player = new ChapterSpeechPlayer(mock.engine, { storage: storage() });
    const navigated: Array<[number, number]> = [];
    player.setNavigator((bookId, chapter) => navigated.push([bookId, chapter]));
    player.start({
      bookId: last.bookId,
      chapter: last.chapter,
      bookName: last.bookName,
      verses: ["A graça de nosso Senhor Jesus Cristo seja com todos."],
    });
    mock.endCurrent();
    mock.endCurrent();
    expect(navigated).toEqual([]);
    expect(player.getState().status).toBe("finished");
    expect(player.getState().reachedNtEnd).toBe(true);
    expect(player.getState().currentVerse).toBeNull();
  });

  it("chama cancel ao sair ou trocar de capítulo manualmente", () => {
    const mock = createMockEngine();
    const player = new ChapterSpeechPlayer(mock.engine, { storage: storage() });
    player.start(john3);
    const afterStart = mock.cancelCount;
    player.notifyRoute({ type: "chapter", bookId: 43, chapter: 3 });
    expect(player.getState().status).toBe("listening");
    player.notifyRoute({ type: "chapter", bookId: 43, chapter: 4 });
    expect(player.getState().status).toBe("idle");
    expect(mock.cancelCount).toBeGreaterThan(afterStart);
    player.start(john3);
    const beforeLeave = mock.cancelCount;
    player.notifyRoute({ type: "leave" });
    expect(player.getState().status).toBe("idle");
    expect(mock.cancelCount).toBe(beforeLeave + 1);
  });

  it("não inicia leitura quando speechSynthesis não existe", () => {
    const mock = createMockEngine({ supported: false });
    const player = new ChapterSpeechPlayer(mock.engine, { storage: storage() });
    expect(player.getState().supported).toBe(false);
    player.start(john3);
    expect(mock.spoken).toHaveLength(0);
    expect(player.getState().status).toBe("idle");
  });

  it("atualiza a voz pt-BR quando as vozes carregam depois", () => {
    const mock = createMockEngine({ voices: [] });
    const player = new ChapterSpeechPlayer(mock.engine, { storage: storage() });
    expect(player.getState().voiceName).toBeNull();
    mock.setVoices([
      {
        lang: "pt-BR",
        name: "Google português do Brasil",
        localService: true,
        default: true,
        voiceURI: "pt-BR",
      } as SpeechSynthesisVoice,
    ]);
    expect(player.getState().voiceName).toBe("Google português do Brasil");
    player.start(john3);
    expect(mock.spoken[0]?.lang).toBe("pt-BR");
    expect(mock.spoken[0]?.voice?.name).toBe("Google português do Brasil");
  });

  it("Parar limpa o destaque e a próxima leitura recomeça do título", () => {
    const mock = createMockEngine();
    const player = new ChapterSpeechPlayer(mock.engine, { storage: storage() });
    player.start(john3);
    mock.endCurrent();
    expect(player.getState().currentVerse).toBe(1);
    player.stop();
    expect(player.getState().status).toBe("idle");
    expect(player.getState().currentVerse).toBeNull();
    player.start(john3);
    expect(mock.spoken[0]?.text).toBe("João, capítulo 3");
  });
});
