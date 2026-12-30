"use client";
// A shop's recording on its report's page (S04 / Détails signalés; ADR-092; T13, T14, T52): a button that says how long
// it lasts; pressed, it asks Studio's server for the address and the browser's own player takes its place and plays.
// Nothing is asked for before the press, and nothing plays without one; where the browser wants a press of its own, the
// player waits with its button. The address stays in this component, in memory: it leaves the page a little before it
// stops working, counted from what it had left when the API answered (T1), and the button comes back, as it does when
// the sound can't be played. While the address is awaited, Studio's other pages open as usual: the wait is this
// button's own state, not a transition, which would hold them. Asking waits for the page's scripts.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { t } from "../../../../../../src/details-strings.ts";
import { useHydrated } from "../../../../../use-hydrated.ts";
import { Refused } from "../../../../refused.tsx";
import { hear } from "./actions.ts";

/** Seconds the player goes before its address stops working, for the answer's way to the browser. */
const MARGIN = 5;

type Heard = Awaited<ReturnType<typeof hear>>;
type Phase =
  /** `back`: the player had the focus when it left. */
  | { readonly kind: "ask"; readonly back?: true }
  | { readonly kind: "asking" }
  | Exclude<Heard, { readonly kind: "ended" }>;

export function Recording({ report, length }: { readonly report: string; readonly length: string }) {
  const [phase, setPhase] = useState<Phase>({ kind: "ask" });
  const hydrated = useHydrated();
  const router = useRouter();
  const button = useRef<HTMLButtonElement>(null);
  const player = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    // What the press led to takes the focus, unless the operator has gone to the decision meanwhile. A player whose
    // time ran out gives it back only if it held it.
    if (phase.kind === "asking" || (phase.kind === "ask" && phase.back !== true)) return;
    const at = document.activeElement;
    if (at !== null && at !== document.body && at !== button.current) return;
    const target =
      phase.kind === "ready"
        ? player.current
        : phase.kind === "ask"
          ? button.current
          : document.getElementById("recording-said");
    target?.focus();
  }, [phase]);

  useEffect(() => {
    if (phase.kind !== "ready") return;
    const left = (phase.seconds - MARGIN) * 1000;
    const start = performance.now();
    const check = () => {
      if (performance.now() - start < left) return;
      setPhase({ kind: "ask", ...(document.activeElement === player.current ? { back: true } : {}) });
    };
    check();
    const timer = setInterval(check, 500);
    // A tab in the background has its timers slowed, so coming back checks at once.
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [phase]);

  const ask = async () => {
    setPhase({ kind: "asking" });
    let heard: Heard;
    try {
      heard = await hear(report);
    } catch {
      heard = { kind: "failed" };
    }
    // The session was forgotten on the server; the sign-in says why, also to an operator who left this page meanwhile.
    if (heard.kind === "ended") router.replace(heard.to);
    else setPhase(heard);
  };

  if (phase.kind === "ready") {
    return (
      <audio
        ref={player}
        className="recording"
        src={phase.url}
        aria-label={t("details.voice.player")}
        controls
        controlsList="nodownload"
        autoPlay
        onError={() => {
          setPhase({ kind: "failed" });
        }}
      />
    );
  }
  if (phase.kind === "forbidden") {
    return (
      <Refused
        operation="getStudioDetailsRecording"
        scope="action"
        roles={phase.roles}
        reference={phase.reference}
        titleId="recording-said"
      >
        <></>
      </Refused>
    );
  }
  return (
    <>
      {phase.kind === "failed" || phase.kind === "gone" ? (
        <p id="recording-said" tabIndex={-1} role="alert" className="strong">
          {t(phase.kind === "gone" ? "details.voice.gone" : "details.voice.failed")}
        </p>
      ) : null}
      {phase.kind === "failed" && phase.reference !== undefined ? (
        <p className="secondary">{t("common.reference", { reference: phase.reference })}</p>
      ) : null}
      {phase.kind === "gone" ? null : (
        <button
          ref={button}
          type="button"
          className="secondary-button"
          disabled={!hydrated || phase.kind === "asking"}
          onClick={() => {
            void ask();
          }}
        >
          {phase.kind === "asking" ? t("details.voice.preparing") : t("details.voice.listen", { length })}
        </button>
      )}
    </>
  );
}
