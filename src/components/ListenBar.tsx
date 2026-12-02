import { formatSpeechRate, SPEECH_RATES } from "../lib/speech";
import { useSpeechState } from "../lib/SpeechProvider";

type Props = {
  bookId: number;
  chapter: number;
  bookName: string;
  verses: string[];
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
};

function statusLabel(status: string, reachedNtEnd: boolean) {
  if (status === "listening") return "Ouvindo";
  if (status === "paused") return "Pausado";
  if (status === "finished") {
    return reachedNtEnd ? "Fim do Novo Testamento" : "Fim do capítulo";
  }
  return "Parado";
}

export function compactSpeechMeta(opts: {
  status: string;
  currentVerse: number | null;
  rateLabel: string;
  playingHere: boolean;
  reachedNtEnd: boolean;
}): string {
  const { status, currentVerse, rateLabel, playingHere, reachedNtEnd } = opts;
  const verse = currentVerse != null ? `v. ${currentVerse}` : null;
  if (playingHere && status === "listening") {
    return verse ? `${verse} · ${rateLabel}` : `Ouvindo · ${rateLabel}`;
  }
  if (playingHere && status === "paused") {
    return verse ? `Pausado ${verse}` : `Pausado · ${rateLabel}`;
  }
  if (status === "finished") {
    return reachedNtEnd ? "Fim do NT" : `Fim · ${rateLabel}`;
  }
  return rateLabel;
}

export function ListenBar({
  bookId,
  chapter,
  bookName,
  verses,
  expanded,
  onExpandedChange,
}: Props) {
  const { player, state } = useSpeechState();

  if (!state.supported) {
    return (
      <div className="speech-bar is-collapsed" role="status">
        <p className="speech-bar-warning">
          A leitura em voz alta não está disponível neste aparelho.
        </p>
      </div>
    );
  }

  const playingHere =
    state.bookId === bookId &&
    state.chapter === chapter &&
    (state.status === "listening" || state.status === "paused");

  const rateLabel = formatSpeechRate(state.rate);
  const meta = compactSpeechMeta({
    status: state.status,
    currentVerse: state.currentVerse,
    rateLabel,
    playingHere,
    reachedNtEnd: state.reachedNtEnd,
  });

  return (
    <div
      className={`speech-bar ${expanded ? "is-expanded" : "is-collapsed"}`}
      aria-label="Leitura em voz alta"
    >
      <div className="speech-bar-compact">
        {state.status === "listening" && playingHere ? (
          <button
            type="button"
            className="btn primary speech-hit"
            onClick={() => player.pause()}
          >
            Pausar
          </button>
        ) : state.status === "paused" && playingHere ? (
          <button
            type="button"
            className="btn primary speech-hit"
            onClick={() => player.resume()}
          >
            Retomar
          </button>
        ) : (
          <button
            type="button"
            className="btn primary speech-hit"
            onClick={() =>
              player.start({ bookId, chapter, bookName, verses })
            }
          >
            Ouvir
          </button>
        )}
        <p className="speech-bar-meta">
          <span
            className={`speech-dot${state.status === "listening" ? " on" : ""}`}
            aria-hidden
          />
          <span>{meta}</span>
          <span className="speech-bar-meta-book">
            {bookName} {chapter}
          </span>
        </p>
        <button
          type="button"
          className="btn speech-hit speech-bar-toggle"
          aria-expanded={expanded}
          aria-controls="speech-bar-extras"
          aria-label={
            expanded
              ? "Recolher controles de áudio"
              : "Expandir controles de áudio"
          }
          onClick={() => onExpandedChange(!expanded)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            aria-hidden
            focusable="false"
          >
            {expanded ? (
              <path
                fill="currentColor"
                d="M5.2 12.8a1 1 0 0 1 0-1.4l4.1-4.1a1 1 0 0 1 1.4 0l4.1 4.1a1 1 0 1 1-1.4 1.4L10 9.4l-3.4 3.4a1 1 0 0 1-1.4 0Z"
              />
            ) : (
              <path
                fill="currentColor"
                d="M5.2 7.2a1 1 0 0 1 1.4 0L10 10.6l3.4-3.4a1 1 0 1 1 1.4 1.4l-4.1 4.1a1 1 0 0 1-1.4 0L5.2 8.6a1 1 0 0 1 0-1.4Z"
              />
            )}
          </svg>
        </button>
      </div>
      {expanded && (
        <div id="speech-bar-extras" className="speech-bar-extras">
          <div className="speech-bar-controls">
            <button
              type="button"
              className="btn speech-hit"
              onClick={() => player.stop()}
              disabled={state.status === "idle"}
            >
              Parar
            </button>
          </div>
          <div className="speech-bar-row" aria-label="Velocidade">
            {SPEECH_RATES.map((rate) => (
              <button
                key={rate}
                type="button"
                className={`btn speech-hit${state.rate === rate ? " primary" : ""}`}
                onClick={() => player.setRate(rate)}
                aria-pressed={state.rate === rate}
              >
                {formatSpeechRate(rate)}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`btn speech-hit speech-toggle${state.autoAdvance ? " primary" : ""}`}
            onClick={() => player.setAutoAdvance(!state.autoAdvance)}
            aria-pressed={state.autoAdvance}
          >
            Avançar automaticamente: {state.autoAdvance ? "ligado" : "desligado"}
          </button>
        </div>
      )}
      <span className="sr-only">
        {statusLabel(state.status, state.reachedNtEnd)}
      </span>
    </div>
  );
}
