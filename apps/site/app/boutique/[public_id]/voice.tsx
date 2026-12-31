"use client";
// « Écouter la boutique · 14 s »: pressed, the browser's own player takes the button's place and plays. Nothing of the
// sound is asked for before (T52), and its address stays in the player (T14): the button waits for this script rather
// than lead there. A sound that can't be heard, or that no answer brings in time, says so, and the button comes back.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";

/** Longer than the site's own two reads may take (src/api.ts), so that its answer comes first. */
const WAIT_MS = 25_000;

const never = () => () => undefined;

export function Voice({
  src,
  label,
  player,
  waiting,
  unheard,
}: {
  readonly src: string;
  readonly label: ReactNode;
  /** The player's name, for a screen reader. */
  readonly player: string;
  readonly waiting: string;
  readonly unheard: string;
}) {
  const [phase, setPhase] = useState<"ask" | "waiting" | "heard" | "unheard">("ask");
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const audio = useRef<HTMLAudioElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<number>(undefined);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );

  const fail = () => {
    window.clearTimeout(timer.current);
    const held = document.activeElement === audio.current;
    flushSync(() => {
      setPhase("unheard");
    });
    // The player takes the focus away with it: back to the button, unless the visitor went elsewhere meanwhile.
    if (held) button.current?.focus();
  };
  const press = () => {
    // Drawn before the press is over: an iPhone plays only what's asked for within it.
    flushSync(() => {
      setPhase("waiting");
    });
    timer.current = window.setTimeout(fail, WAIT_MS);
    audio.current?.focus();
    // A browser that still wants a press of its own leaves the player with its button; a sound that fails is `onError`'s.
    audio.current?.play().catch(() => undefined);
  };

  if (phase === "waiting" || phase === "heard") {
    return (
      <>
        <audio
          ref={audio}
          src={src}
          aria-label={player}
          controls
          controlsList="nodownload"
          onLoadedMetadata={() => {
            window.clearTimeout(timer.current);
            setPhase("heard");
          }}
          onError={fail}
        />
        {phase === "waiting" ? (
          <p role="status" className="sub">
            {waiting}
          </p>
        ) : null}
      </>
    );
  }
  return (
    <>
      {phase === "unheard" ? <p role="alert">{unheard}</p> : null}
      <button ref={button} type="button" className="secondary-button" disabled={!ready} onClick={press}>
        {label}
      </button>
    </>
  );
}
