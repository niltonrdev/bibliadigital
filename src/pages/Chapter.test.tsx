/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ChapterPage } from "./Chapter";
import { BOOKS } from "../lib/bible";
import { shouldShowGlobalSyncBanner } from "../lib/remoteErrors";

const speech = {
  player: {
    pause: vi.fn(),
    resume: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    setRate: vi.fn(),
    setAutoAdvance: vi.fn(),
  },
  state: {
    status: "idle" as const,
    currentVerse: null as number | null,
    currentIndex: 0,
    rate: 1 as const,
    autoAdvance: true,
    supported: true,
    bookId: null as number | null,
    chapter: null as number | null,
    reachedNtEnd: false,
    voiceName: null as string | null,
  },
};

vi.mock("../lib/SpeechProvider", () => ({
  useSpeechState: () => speech,
}));

beforeAll(() => {
  window.scrollTo = () => {};
});

afterEach(() => {
  cleanup();
  speech.state = {
    status: "idle",
    currentVerse: null,
    currentIndex: 0,
    rate: 1,
    autoAdvance: true,
    supported: true,
    bookId: null,
    chapter: null,
    reachedNtEnd: false,
    voiceName: null,
  };
});

const lucas = BOOKS.find((book) => book.name === "Lucas")!;

function ChapterHarness({
  pingPresence = async () => {},
}: {
  pingPresence?: () => Promise<void>;
}) {
  return (
    <MemoryRouter initialEntries={[`/livro/${lucas.id}/1`]}>
      <Routes>
        <Route
          path="/livro/:bookId/:chapter"
          element={
            <ChapterPage
              me="nilton"
              fontSize={20}
              readsMine={false}
              highlights={[]}
              comments={[]}
              markRead={async () => {}}
              unmarkRead={async () => {}}
              saveHighlight={async () => {}}
              addComment={async () => {}}
              pingPresence={pingPresence}
            />
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

function renderChapter() {
  return render(<ChapterHarness />);
}

describe("barra de áudio compacta", () => {
  it("começa recolhida em uma linha e expande os controles secundários", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter();

    const screenEl = container.querySelector(".chapter-screen");
    expect(screenEl?.classList.contains("speech-bar-collapsed")).toBe(true);
    expect(screenEl?.classList.contains("speech-bar-expanded")).toBe(false);

    expect(screen.queryByRole("button", { name: "Parar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "1x" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Avançar automaticamente/ }),
    ).toBeNull();

    const expand = screen.getByRole("button", {
      name: "Expandir controles de áudio",
    });
    expect(expand).toHaveProperty("ariaExpanded", "false");
    expect(screen.getByRole("button", { name: "Ouvir" })).toBeTruthy();
    expect(container.querySelector(".speech-bar-compact")).toBeTruthy();

    await user.click(expand);

    expect(screenEl?.classList.contains("speech-bar-expanded")).toBe(true);
    expect(screenEl?.classList.contains("speech-bar-collapsed")).toBe(false);
    expect(
      screen.getByRole("button", { name: "Recolher controles de áudio" }),
    ).toHaveProperty("ariaExpanded", "true");
    expect(screen.getByRole("button", { name: "Parar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "1x" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "1,25x" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "1,5x" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Avançar automaticamente: ligado" }),
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Recolher controles de áudio" }),
    );
    expect(screenEl?.classList.contains("speech-bar-collapsed")).toBe(true);
    expect(screen.queryByRole("button", { name: "Parar" })).toBeNull();
  });
});

describe("leitura local sem banner técnico", () => {
  it("mantém o texto do capítulo visível e não mostra TypeError: Load failed", () => {
    const { container } = renderChapter();
    const firstVerse = lucas.chapters[0]![0]!;

    expect(screen.getByRole("heading", { name: "Lucas 1" })).toBeTruthy();
    expect(container.textContent).toContain(firstVerse);
    expect(screen.getByRole("link", { name: "← Voltar" })).toBeTruthy();

    const error = "TypeError: Load failed";
    expect(shouldShowGlobalSyncBanner(error, `/livro/${lucas.id}/1`)).toBe(
      false,
    );
    expect(container.textContent).not.toMatch(/TypeError: Load failed/);
  });
});

describe("rolagem do capítulo", () => {
  it("não reseta a rolagem quando pingPresence muda de identidade", () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as typeof window.scrollTo;

    const pingA = vi.fn(async () => {});
    const { rerender } = render(<ChapterHarness pingPresence={pingA} />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(pingA).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Marcar como lido e seguir" }),
    ).toBeTruthy();

    const pingB = vi.fn(async () => {});
    rerender(<ChapterHarness pingPresence={pingB} />);

    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Lucas 1" })).toBeTruthy();
  });

  it("volta ao topo só ao navegar para outro capítulo", async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as typeof window.scrollTo;
    const user = userEvent.setup();

    render(<ChapterHarness />);
    expect(scrollTo).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("link", { name: "Próximo →" }));

    expect(screen.getByRole("heading", { name: "Lucas 2" })).toBeTruthy();
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });
});
