/** @vitest-environment jsdom */
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirebaseNotConfiguredError } from "./firebase";
import { userActionErrorMessage } from "./remoteErrors";

const fetchCoupleData = vi.fn();
const subscribeCoupleData = vi.fn(() => () => {});
const markChapterRead = vi.fn();
const unmarkChapterRead = vi.fn();
const upsertHighlight = vi.fn();
const insertComment = vi.fn();
const upsertPresence = vi.fn();

vi.mock("./coupleRepo", () => ({
  fetchCoupleData: (...args: unknown[]) => fetchCoupleData(...args),
  subscribeCoupleData: (...args: unknown[]) => subscribeCoupleData(...args),
  markChapterRead: (...args: unknown[]) => markChapterRead(...args),
  unmarkChapterRead: (...args: unknown[]) => unmarkChapterRead(...args),
  upsertHighlight: (...args: unknown[]) => upsertHighlight(...args),
  insertComment: (...args: unknown[]) => insertComment(...args),
  upsertPresence: (...args: unknown[]) => upsertPresence(...args),
}));

afterEach(() => {
  cleanup();
});

describe("useCoupleData", () => {
  beforeEach(() => {
    fetchCoupleData.mockReset();
    subscribeCoupleData.mockReset();
    subscribeCoupleData.mockReturnValue(() => {});
    markChapterRead.mockReset();
    upsertPresence.mockReset();
  });

  it("degrada em silêncio sem Firebase e mantém a leitura local", async () => {
    fetchCoupleData.mockResolvedValue(null);
    const { useCoupleData } = await import("./useCoupleData");

    let latest: ReturnType<typeof useCoupleData> | null = null;
    function Probe() {
      latest = useCoupleData("nilton");
      return <p>ok</p>;
    }
    const { container } = render(<Probe />);
    await waitFor(() => {
      expect(latest).not.toBeNull();
    });
    expect(container.textContent).toBe("ok");
    expect(latest?.error).toBeNull();
    expect(latest?.reads).toEqual([]);
  });

  it("silencia falha de rede na leitura em segundo plano", async () => {
    fetchCoupleData.mockRejectedValue(
      Object.assign(new Error("the client is offline"), {
        name: "FirebaseError",
        code: "unavailable",
      }),
    );
    const { useCoupleData } = await import("./useCoupleData");
    let latest: ReturnType<typeof useCoupleData> | null = null;
    function Probe() {
      latest = useCoupleData("tamires");
      return null;
    }
    render(<Probe />);
    await waitFor(() => {
      expect(fetchCoupleData).toHaveBeenCalled();
    });
    expect(latest?.error).toBeNull();
  });

  it("traduz escrita sem Firebase para mensagem amigável em português", async () => {
    fetchCoupleData.mockResolvedValue(null);
    markChapterRead.mockRejectedValue(new FirebaseNotConfiguredError());
    const { useCoupleData } = await import("./useCoupleData");
    let latest: ReturnType<typeof useCoupleData> | null = null;
    function Probe() {
      latest = useCoupleData("nilton");
      return null;
    }
    render(<Probe />);
    await waitFor(() => expect(latest).not.toBeNull());
    await expect(latest!.markRead(42, 1)).rejects.toThrow(
      /Não foi possível salvar agora\. O Firebase ainda não está configurado/,
    );
    expect(userActionErrorMessage(new FirebaseNotConfiguredError())).toBe(
      "Não foi possível salvar agora. O Firebase ainda não está configurado.",
    );
  });
});
