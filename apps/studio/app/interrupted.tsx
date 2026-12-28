"use client";
// What a page says while a send waits on the connection (./use-step.ts), under the page: what became of
// it, and the one thing to do. It takes the focus, and covers nothing of what was typed (studio §4.3);
// from whoever types in a search, which leaves by itself (./(studio)/use-live-search.ts), it takes none
// (T51): it's heard, as an alert.
import { useEffect, useRef, type ReactNode } from "react";

import { t } from "../src/strings.ts";
import { StatusPanel } from "./(studio)/status.tsx";
import { useInterruption } from "./use-step.ts";

const TITLES = {
  lost: "interrupted.title",
  failed: "interrupted.failedTitle",
  updated: "interrupted.updatedTitle",
} as const;

export function Interrupted({ signingIn = false }: { readonly signingIn?: boolean }) {
  const waiting = useInterruption();
  const shown = waiting !== null;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shown) return;
    const on = document.activeElement;
    if (!(on instanceof HTMLInputElement && on.type === "search")) {
      document.getElementById("interrupted-title")?.focus({ preventScroll: true });
    }
    panel.current?.scrollIntoView({ block: "nearest" });
  }, [shown]);
  if (waiting === null) return null;
  const { kind } = waiting;
  const updated = kind === "updated";
  return (
    <div ref={panel} className="interrupted">
      <StatusPanel tone="neutral" role="alert" titleId="interrupted-title" title={t(TITLES[kind])}>
        {updated ? (
          <>
            <p>{t(waiting.maybe ? "common.earlier" : "interrupted.updated")}</p>
            <p>{t("interrupted.note")}</p>
          </>
        ) : (
          <>
            <p>{t(kind === "failed" ? "interrupted.failed" : "interrupted.lost")}</p>
            {signingIn ? null : <p>{t("interrupted.once")}</p>}
            {kind === "failed" ? <p className="secondary">{t("common.help")}</p> : null}
          </>
        )}
        <button
          type="button"
          className="primary"
          aria-disabled={waiting.sending}
          onClick={() => {
            if (updated) location.reload();
            else waiting.settle("resend");
          }}
        >
          {t(updated ? "interrupted.reload" : waiting.sending ? "interrupted.sending" : "interrupted.resend")}
        </button>
      </StatusPanel>
    </div>
  );
}

/** A button's words: what it's doing while its form is on its way (`busy`), what it does otherwise, a
 * send that waits on the connection included. */
export function Doing({
  pending,
  busy,
  children,
}: {
  readonly pending: boolean;
  readonly busy: ReactNode;
  readonly children?: ReactNode;
}) {
  const waiting = useInterruption();
  return pending && (waiting === null || waiting.sending) ? busy : children;
}
