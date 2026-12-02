/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { BOOKS } from "./lib/bible";

vi.mock("./lib/session", () => ({
  useSession: () => ({
    unlocked: true,
    reader: "nilton",
    fontSize: 20,
    theme: "dark",
    setUnlocked: () => {},
    chooseReader: () => {},
    switchReader: () => {},
    setTheme: () => {},
    setFontSize: () => {},
  }),
}));

vi.mock("./lib/useCoupleData", () => ({
  useCoupleData: () => ({
    error: "TypeError: Load failed",
    reads: [],
    highlights: [],
    comments: [],
    presence: [],
    days: [],
    planStart: "2020-01-01",
    markRead: async () => {},
    unmarkRead: async () => {},
    saveHighlight: async () => {},
    addComment: async () => {},
    pingPresence: async () => {},
    reload: async () => {},
  }),
}));

beforeAll(() => {
  window.scrollTo = () => {};
});

afterEach(() => {
  cleanup();
});

const lucas = BOOKS.find((book) => book.name === "Lucas")!;

describe("App na tela do capítulo", () => {
  it("não exibe TypeError: Load failed no topo enquanto o capítulo continua legível", () => {
    const { container } = render(
      <MemoryRouter initialEntries={[`/livro/${lucas.id}/1`]}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Lucas 1" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "← Voltar" })).toBeTruthy();
    expect(container.textContent).toContain(lucas.chapters[0]![0]);
    expect(container.textContent).not.toMatch(/TypeError/);
    expect(container.textContent).not.toMatch(/Load failed/);
  });
});
