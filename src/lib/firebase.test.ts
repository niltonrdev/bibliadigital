import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const initializeApp = vi.fn(() => ({ name: "[DEFAULT]" }));
const getApps = vi.fn(() => [] as { name: string }[]);
const getApp = vi.fn(() => ({ name: "[DEFAULT]" }));
const initializeFirestore = vi.fn();
const getFirestore = vi.fn(() => ({ kind: "memory-fallback" }));
const persistentLocalCache = vi.fn(() => ({ kind: "persistent" }));
const persistentMultipleTabManager = vi.fn(() => ({ kind: "tabs" }));
const memoryLocalCache = vi.fn(() => ({ kind: "memory" }));

vi.mock("firebase/app", () => ({
  initializeApp: (...args: unknown[]) => initializeApp(...args),
  getApps: () => getApps(),
  getApp: () => getApp(),
}));

vi.mock("firebase/firestore", () => ({
  initializeFirestore: (...args: unknown[]) => initializeFirestore(...args),
  getFirestore: (...args: unknown[]) => getFirestore(...args),
  persistentLocalCache: (...args: unknown[]) => persistentLocalCache(...args),
  persistentMultipleTabManager: () => persistentMultipleTabManager(),
  memoryLocalCache: () => memoryLocalCache(),
}));

function stubFirebaseEnv(enabled: boolean) {
  const value = enabled ? "x" : "";
  vi.stubEnv("VITE_FIREBASE_API_KEY", value);
  vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", value);
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", value);
  vi.stubEnv("VITE_FIREBASE_STORAGE_BUCKET", value);
  vi.stubEnv("VITE_FIREBASE_MESSAGING_SENDER_ID", value);
  vi.stubEnv("VITE_FIREBASE_APP_ID", value);
}

describe("cliente Firebase", () => {
  beforeEach(() => {
    vi.resetModules();
    initializeApp.mockClear();
    getApps.mockReset();
    getApps.mockReturnValue([]);
    initializeFirestore.mockReset();
    getFirestore.mockReset();
    getFirestore.mockReturnValue({ kind: "memory-fallback" });
    persistentLocalCache.mockClear();
    persistentMultipleTabManager.mockClear();
    memoryLocalCache.mockClear();
    stubFirebaseEnv(false);
  });

  it("não inicializa o SDK sem variáveis VITE_FIREBASE_*", async () => {
    const { isFirebaseConfigured, getDb } = await import("./firebase");
    expect(isFirebaseConfigured()).toBe(false);
    expect(getDb()).toBeNull();
    expect(initializeApp).not.toHaveBeenCalled();
  });

  it("usa persistência local com várias abas quando o navegador suporta", async () => {
    stubFirebaseEnv(true);
    initializeFirestore.mockReturnValue({ kind: "persistent-db" });
    const { getDb, resetFirebase } = await import("./firebase");
    resetFirebase();
    expect(getDb()).toEqual({ kind: "persistent-db" });
    expect(persistentLocalCache).toHaveBeenCalled();
    expect(persistentMultipleTabManager).toHaveBeenCalled();
  });

  it("cai para cache em memória ou getFirestore se a persistência falhar", async () => {
    stubFirebaseEnv(true);
    initializeFirestore
      .mockImplementationOnce(() => {
        throw new Error("Safari private mode");
      })
      .mockImplementationOnce(() => {
        throw new Error("already initialized");
      });
    const { initFirestoreWithPersistence } = await import("./firebase");
    expect(initFirestoreWithPersistence({ name: "app" } as never)).toEqual({
      kind: "memory-fallback",
    });
    expect(memoryLocalCache).toHaveBeenCalled();
    expect(getFirestore).toHaveBeenCalled();
  });
});

describe("firestore.rules", () => {
  it("restringe o acesso ao código do casal e às coleções do app", () => {
    const rules = readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8");
    expect(rules).toContain("couples/{coupleCode}");
    expect(rules).toContain("2508");
    for (const name of [
      "chapter_reads",
      "highlights",
      "comments",
      "presence",
      "reading_days",
      "settings",
    ]) {
      expect(rules).toContain(name);
    }
    expect(rules).toMatch(/allow read, write: if false/);
    expect(rules).toContain("function validWrite(collection, docId)");
    expect(rules).toContain("function validPresence(docId)");
    expect(rules).toContain("function validSettings(docId)");
    expect(rules).toContain("validWrite(collection, docId)");
    expect(rules).toMatch(
      /\(!\('note' in request\.resource\.data\)[\s\S]*request\.resource\.data\.note is string\)/,
    );
    expect(rules).toMatch(
      /\(!\('verse' in request\.resource\.data\)[\s\S]*request\.resource\.data\.verse is int\)/,
    );
  });
});
