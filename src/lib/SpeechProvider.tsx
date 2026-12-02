import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import {
  ChapterSpeechPlayer,
  createBrowserSpeechEngine,
  createBrowserWakeLock,
  type SpeechState,
} from "./speechPlayer";

const SpeechContext = createContext<ChapterSpeechPlayer | null>(null);

export function SpeechProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const player = useMemo(
    () =>
      new ChapterSpeechPlayer(createBrowserSpeechEngine(), {
        wakeLock: createBrowserWakeLock(),
        storage: localStorage,
      }),
    [],
  );

  useEffect(() => {
    player.setNavigator((bookId, chapter) => {
      navigate(`/livro/${bookId}/${chapter}`);
    });
    return () => player.setNavigator(null);
  }, [navigate, player]);

  useEffect(() => {
    const match = matchPath(
      "/livro/:bookId/:chapter",
      location.pathname,
    );
    if (match?.params.bookId && match.params.chapter) {
      player.notifyRoute({
        type: "chapter",
        bookId: Number(match.params.bookId),
        chapter: Number(match.params.chapter),
      });
      return;
    }
    player.notifyRoute({ type: "leave" });
  }, [location.pathname, player]);

  useEffect(() => {
    const stop = () => player.stop();
    window.addEventListener("pagehide", stop);
    window.addEventListener("beforeunload", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("beforeunload", stop);
      player.stop();
    };
  }, [player]);

  return (
    <SpeechContext.Provider value={player}>{children}</SpeechContext.Provider>
  );
}

export function useSpeechPlayer() {
  const ctx = useContext(SpeechContext);
  if (!ctx) throw new Error("SpeechProvider ausente");
  return ctx;
}

export function useSpeechState() {
  const player = useSpeechPlayer();
  const [state, setState] = useState<SpeechState>(() => player.getState());
  useEffect(() => player.subscribe(setState), [player]);
  return { player, state };
}
