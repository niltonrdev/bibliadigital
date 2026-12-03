import { FirebaseNotConfiguredError } from "./firebase";

export function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const err = error as { message?: string; details?: string; hint?: string };
    return [err.message, err.details, err.hint].filter(Boolean).join(" — ");
  }
  return "";
}

function errorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    return String((error as { code?: unknown }).code ?? "");
  }
  return "";
}

export function isChapterReadingPath(pathname: string): boolean {
  return /^\/livro\/[^/]+\/[^/]+\/?$/.test(pathname);
}

export function isFirebaseNotConfiguredError(error: unknown): boolean {
  if (error instanceof FirebaseNotConfiguredError) return true;
  if (error instanceof Error && error.name === "FirebaseNotConfiguredError") {
    return true;
  }
  return /firebase ainda não está configurado/i.test(errorText(error));
}

export function isTechnicalOrNetworkError(error: unknown): boolean {
  const text = errorText(error);
  const name = error instanceof Error ? error.name : "";
  const code = errorCode(error);
  const combined = `${name} ${code} ${text}`.toLowerCase();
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
    /the internet connection appears to be offline/i.test(combined) ||
    /client is offline/i.test(combined) ||
    code === "unavailable" ||
    code === "deadline-exceeded" ||
    code === "resource-exhausted" ||
    (name === "FirebaseError" &&
      /unavailable|offline|network|deadline/i.test(combined))
  );
}

export function backgroundSyncErrorMessage(error: unknown): string | null {
  if (isFirebaseNotConfiguredError(error)) return null;
  if (isTechnicalOrNetworkError(error)) return null;
  const text = errorText(error).trim();
  if (!text) return null;
  return text;
}

export function userActionErrorMessage(error: unknown): string {
  const text = errorText(error).trim();
  if (text.startsWith("Não foi possível salvar agora.")) return text;
  if (isFirebaseNotConfiguredError(error)) {
    return "Não foi possível salvar agora. O Firebase ainda não está configurado.";
  }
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
  if (isFirebaseNotConfiguredError(error)) return false;
  return true;
}
