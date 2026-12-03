import { beforeEach, describe, expect, it, vi } from "vitest";

type DocData = Record<string, unknown>;
type Listener = (snap: { docs: Array<{ id: string; data: () => DocData }> }) => void;
type ErrorListener = (error: unknown) => void;

const firebaseState = vi.hoisted(() => ({
  configured: true,
  db: { name: "db" } as object | null,
}));

const memory = vi.hoisted(() => {
  const docs = new Map<string, DocData>();
  const colListeners = new Map<string, Set<Listener>>();
  const errListeners = new Map<string, Set<ErrorListener>>();

  function collectionSnap(path: string) {
    const prefix = `${path}/`;
    const rows = [...docs.entries()]
      .filter(
        ([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes("/"),
      )
      .map(([key, data]) => ({
        id: key.slice(prefix.length),
        data: () => ({ ...data }),
      }));
    return { docs: rows };
  }

  function notify(docPath: string) {
    const col = docPath.split("/").slice(0, -1).join("/");
    for (const listener of colListeners.get(col) ?? []) {
      listener(collectionSnap(col));
    }
  }

  return {
    docs,
    colListeners,
    errListeners,
    collectionSnap,
    notify,
    reset() {
      docs.clear();
      colListeners.clear();
      errListeners.clear();
    },
    failNextSnapshot: null as unknown,
  };
});

vi.mock("./coupleCode", () => ({
  getStoredCode: () => "2508",
}));

vi.mock("./firebase", () => ({
  FirebaseNotConfiguredError: class FirebaseNotConfiguredError extends Error {
    constructor() {
      super("Não foi possível salvar agora. O Firebase ainda não está configurado.");
      this.name = "FirebaseNotConfiguredError";
    }
  },
  isFirebaseConfigured: () => firebaseState.configured,
  getDb: () => firebaseState.db,
}));

vi.mock("firebase/firestore", () => {
  function collection(_db: unknown, ...segments: string[]) {
    return { type: "collection", _path: segments.join("/") };
  }
  function doc(_db: unknown, ...segments: string[]) {
    return {
      type: "doc",
      _path: segments.join("/"),
      id: segments[segments.length - 1],
    };
  }
  async function getDocs(ref: { _path: string }) {
    return memory.collectionSnap(ref._path);
  }
  async function setDoc(ref: { _path: string }, data: DocData) {
    memory.docs.set(ref._path, { ...data });
    memory.notify(ref._path);
  }
  async function deleteDoc(ref: { _path: string }) {
    memory.docs.delete(ref._path);
    memory.notify(ref._path);
  }
  async function addDoc(ref: { _path: string }, data: DocData) {
    const id = `c${memory.docs.size + 1}`;
    const path = `${ref._path}/${id}`;
    memory.docs.set(path, { ...data });
    memory.notify(path);
    return { id };
  }
  function onSnapshot(
    ref: { _path: string },
    onNext: Listener,
    onError?: ErrorListener,
  ) {
    if (memory.failNextSnapshot) {
      onError?.(memory.failNextSnapshot);
      memory.failNextSnapshot = null;
      return () => {};
    }
    const listeners = memory.colListeners.get(ref._path) ?? new Set();
    listeners.add(onNext);
    memory.colListeners.set(ref._path, listeners);
    if (onError) {
      const errors = memory.errListeners.get(ref._path) ?? new Set();
      errors.add(onError);
      memory.errListeners.set(ref._path, errors);
    }
    onNext(memory.collectionSnap(ref._path));
    return () => {
      listeners.delete(onNext);
    };
  }
  return { collection, doc, getDocs, setDoc, deleteDoc, addDoc, onSnapshot };
});

describe("camada Firestore do casal", () => {
  beforeEach(() => {
    memory.reset();
    firebaseState.configured = true;
    firebaseState.db = { name: "db" };
  });

  it("lê e grava as coleções dos dois leitores", async () => {
    const repo = await import("./coupleRepo");
    await repo.markChapterRead("nilton", 42, 1);
    await repo.upsertHighlight("tamires", {
      bookId: 42,
      chapter: 1,
      verse: 3,
      color: "gold",
      note: "olá",
    });
    await repo.insertComment("nilton", {
      bookId: 42,
      chapter: 1,
      verse: 3,
      body: "comentário",
    });
    await repo.upsertPresence("tamires", 43, 2);
    await repo.unmarkChapterRead("nilton", 42, 1);

    const data = await repo.fetchCoupleData();
    expect(data).not.toBeNull();
    expect(data?.reads).toEqual([]);
    expect(data?.highlights).toEqual([
      {
        id: "tamires_42_1_3",
        reader: "tamires",
        book_id: 42,
        chapter: 1,
        verse: 3,
        color: "gold",
        note: "olá",
      },
    ]);
    expect(data?.comments[0]?.body).toBe("comentário");
    expect(data?.comments[0]?.reader).toBe("nilton");
    expect(data?.presence).toEqual([
      expect.objectContaining({
        reader: "tamires",
        book_id: 43,
        chapter: 2,
      }),
    ]);
    expect(data?.days[0]).toEqual({
      reader: "nilton",
      day: expect.any(String),
    });
  });

  it("propaga mudanças em tempo real via onSnapshot", async () => {
    const repo = await import("./coupleRepo");
    const highlights: unknown[] = [];
    const unsub = repo.subscribeCoupleData({
      onReads: () => {},
      onHighlights: (rows) => {
        highlights.splice(0, highlights.length, ...rows);
      },
      onComments: () => {},
      onPresence: () => {},
      onDays: () => {},
      onPlanStart: () => {},
      onError: () => {},
    });

    await repo.upsertHighlight("nilton", {
      bookId: 40,
      chapter: 2,
      verse: 1,
      color: "blue",
      note: "",
    });
    expect(highlights).toEqual([
      expect.objectContaining({
        reader: "nilton",
        book_id: 40,
        verse: 1,
        color: "blue",
        note: null,
      }),
    ]);
    unsub();
  });

  it("inicializa plan_start quando a configuração ainda não existe", async () => {
    const repo = await import("./coupleRepo");
    const starts: string[] = [];
    repo.subscribeCoupleData({
      onReads: () => {},
      onHighlights: () => {},
      onComments: () => {},
      onPresence: () => {},
      onDays: () => {},
      onPlanStart: (value) => starts.push(value),
      onError: () => {},
    });
    await vi.waitFor(() => {
      expect(memory.docs.has("couples/2508/settings/plan_start")).toBe(true);
    });
    const stored = memory.docs.get("couples/2508/settings/plan_start");
    expect(stored).toEqual({
      key: "plan_start",
      value: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(starts.length).toBeGreaterThan(0);
    expect(starts[0]).toBe(stored?.value);
  });

  it("não quebra e não escreve quando o Firebase não está configurado", async () => {
    firebaseState.configured = false;
    firebaseState.db = null;
    const repo = await import("./coupleRepo");
    expect(await repo.fetchCoupleData()).toBeNull();
    const unsub = repo.subscribeCoupleData({
      onReads: () => {
        throw new Error("não deveria assinar");
      },
      onHighlights: () => {},
      onComments: () => {},
      onPresence: () => {},
      onDays: () => {},
      onPlanStart: () => {},
      onError: () => {},
    });
    unsub();
    await expect(repo.markChapterRead("nilton", 1, 1)).rejects.toMatchObject({
      name: "FirebaseNotConfiguredError",
    });
  });

  it("encaminha falha de rede do onSnapshot sem lançar na leitura", async () => {
    memory.failNextSnapshot = Object.assign(new Error("Failed to get document because the client is offline"), {
      name: "FirebaseError",
      code: "unavailable",
    });
    const repo = await import("./coupleRepo");
    const errors: unknown[] = [];
    const unsub = repo.subscribeCoupleData({
      onReads: () => {},
      onHighlights: () => {},
      onComments: () => {},
      onPresence: () => {},
      onDays: () => {},
      onPlanStart: () => {},
      onError: (error) => errors.push(error),
    });
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toMatchObject({ code: "unavailable" });
    unsub();
  });
});
