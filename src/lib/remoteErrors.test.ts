import { describe, expect, it } from "vitest";
import {
  backgroundSyncErrorMessage,
  isChapterReadingPath,
  isTechnicalOrNetworkError,
  shouldShowGlobalSyncBanner,
  userActionErrorMessage,
} from "./remoteErrors";

describe("erros de rede/Supabase", () => {
  it("reconhece TypeError: Load failed do Safari", () => {
    expect(isTechnicalOrNetworkError(new TypeError("Load failed"))).toBe(true);
    expect(isTechnicalOrNetworkError("TypeError: Load failed")).toBe(true);
    expect(isTechnicalOrNetworkError(new TypeError("Failed to fetch"))).toBe(
      true,
    );
  });

  it("não promove falha de rede a banner no carregamento em segundo plano", () => {
    expect(backgroundSyncErrorMessage(new TypeError("Load failed"))).toBeNull();
    expect(backgroundSyncErrorMessage("TypeError: Load failed")).toBeNull();
  });

  it("esconde o banner técnico na tela de leitura do capítulo", () => {
    expect(isChapterReadingPath("/livro/42/1")).toBe(true);
    expect(
      shouldShowGlobalSyncBanner("TypeError: Load failed", "/livro/42/1"),
    ).toBe(false);
    expect(
      shouldShowGlobalSyncBanner("TypeError: Load failed", "/"),
    ).toBe(false);
  });

  it("traduz erro técnico em ação do usuário para mensagem em português", () => {
    expect(userActionErrorMessage(new TypeError("Load failed"))).toBe(
      "Não foi possível salvar agora. Verifique a conexão e tente de novo.",
    );
    expect(userActionErrorMessage("TypeError: Load failed")).not.toMatch(
      /TypeError|Load failed/i,
    );
  });
});
