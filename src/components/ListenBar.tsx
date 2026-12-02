import { formatSpeechRate, SPEECH_RATES } from "../lib/speech";
import { useSpeechState } from "../lib/SpeechProvider";

type Props = {
  bookId: number;
  chapter: number;
  bookName: string;
  verses: string[];
};

function statusLabel(status: string, reachedNtEnd: boolean) {
  if (status === "listening") return "Ouvindo";
  if (status === "paused") return "Pausado";
  if (status === "finished") {
    return reachedNtEnd ? "Fim do Novo Testamento" : "Fim do capítulo";
  }
  return "Parado";
}

export function ListenBar({ bookId, chapter, bookName, verses }: Props) {
  const { player, state } = useSpeechState();

  if (!state.supported) {
    return (
      <div className="speech-bar" role="status">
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

  return (
    <div className="speech-bar" aria-label="Leitura em voz alta">
      <div className="speech-bar-status">
        <span
          className={`speech-dot${state.status === "listening" ? " on" : ""}`}
          aria-hidden
        />
        <strong>{statusLabel(state.status, state.reachedNtEnd)}</strong>
        <span className="muted">
          {bookName} {chapter}
        </span>
      </div>
      <div className="speech-bar-controls">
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
  );
}
