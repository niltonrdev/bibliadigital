export function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const err = error as { message?: string; details?: string; hint?: string };
    return [err.message, err.details, err.hint].filter(Boolean).join(" — ");
  }
  return "";
}

export function isChapterReadingPath(pathname: string): boolean {
  return /^\/livro\/[^/]+\/[^/]+\/?$/.test(pathname);
}

export function isTechnicalOrNetworkError(error: unknown): boolean {
  const text = errorText(error);
  const name = error instanceof Error ? error.name : "";
  const combined = `${name} ${text}`.toLowerCase();
  return (
    name === "TypeError" ||
    /^typeerror:/i.test(text) ||
    /load failed/i.test(combined) ||
    /failed to fetch/i.test(combined) ||
    /networkerror/i.test(combined) ||
    /fetch failed/i.test(combined) ||
    /network request failed/i.test(combined) ||
    /failed to load/i.test(combined) ||
    /err_internet_disconnected/i.test(combined) ||
    /the internet connection appears to be offline/i.test(combined)
  );
}

export function backgroundSyncErrorMessage(error: unknown): string | null {
  if (isTechnicalOrNetworkError(error)) return null;
  const text = errorText(error).trim();
  if (!text) return null;
  return text;
}

export function userActionErrorMessage(error: unknown): string {
  const text = errorText(error).trim();
  if (text.startsWith("Não foi possível salvar agora.")) return text;
  if (isTechnicalOrNetworkError(error) || !text) {
    return "Não foi possível salvar agora. Verifique a conexão e tente de novo.";
  }
  return "Não foi possível salvar agora. Tente de novo em instantes.";
}

export function shouldShowGlobalSyncBanner(
  error: string | null,
  pathname: string,
): boolean {
  if (!error) return false;
  if (isChapterReadingPath(pathname)) return false;
  if (isTechnicalOrNetworkError(error)) return false;
  return true;
}
