import { describe, expect, it } from "vitest";
import { FirebaseNotConfiguredError } from "./firebase";
import {
  backgroundSyncErrorMessage,
  isChapterReadingPath,
  isTechnicalOrNetworkError,
  shouldShowGlobalSyncBanner,
  userActionErrorMessage,
} from "./remoteErrors";

describe("erros de rede/Firebase", () => {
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

  it("não promove Firebase offline ou falta de config a banner", () => {
    const offline = Object.assign(
      new Error("Failed to get document because the client is offline"),
      { name: "FirebaseError", code: "unavailable" },
    );
    expect(isTechnicalOrNetworkError(offline)).toBe(true);
    expect(backgroundSyncErrorMessage(offline)).toBeNull();
    expect(backgroundSyncErrorMessage(new FirebaseNotConfiguredError())).toBeNull();
    expect(
      shouldShowGlobalSyncBanner(
        "Não foi possível salvar agora. O Firebase ainda não está configurado.",
        "/",
      ),
    ).toBe(false);
    expect(userActionErrorMessage(new FirebaseNotConfiguredError())).toBe(
      "Não foi possível salvar agora. O Firebase ainda não está configurado.",
    );
  });
});
