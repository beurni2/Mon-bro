"use client";
// Reading one of the shop's documents (spec §32; studio §7.2; T13, T14), under the document in its
// dossier: closed until the operator asks; the reason, which the API audits; then a short-lived link
// that opens outside Studio (`target="_blank"`, `rel="noopener noreferrer"`), the file coming as an
// attachment; and, once its time has run out, the way to ask again, the reason kept.
// The link's time runs out on the API's clock (T1): the seconds it had left when the API answered,
// less a few for the answer's way to the browser, then the browser's monotonic clock, never its date.
// The URL lives only in this component's state while it's valid, and only in the link's `href`: it
// isn't in the page before the API's answer, it leaves the page when it expires or the operator closes
// the document, and it never goes into a cookie, Studio's address, a log or an analytics event.
// The server action is called with the document's id and the reason alone (./actions.ts), so asking
// waits for the page's scripts.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { cleanReason, secondsLeft } from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { useHydrated } from "../../../use-hydrated.ts";
import { ActionRow } from "../../action-row.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { readDocumentLink, type DocumentLinkOutcome } from "./actions.ts";
import type { ReadOutcome } from "./steps.ts";

/** Seconds the page drops a link before its expiry, for the answer's way from the API through
 * Studio's server to the browser, so the page never shows a link that has stopped working. */
const LINK_MARGIN = 5;

type Phase =
  /** `again`: after a link that ran out, so the reason takes the focus. */
  | { readonly kind: "ask"; readonly again?: true }
  | { readonly kind: "missing" }
  | { readonly kind: "gone" }
  | { readonly kind: "unreachable" }
  | { readonly kind: "failed"; readonly reference: string }
  | { readonly kind: "ready"; readonly link: Extract<ReadOutcome, { kind: "ready" }> }
  /** `held`: the focus was in it, and goes with the link that left the page. */
  | { readonly kind: "expired"; readonly held: boolean }
  | { readonly kind: "refused"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export function DocumentRead({ id, name }: { readonly id: string; readonly name: string }) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "ask" });
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const router = useRouter();
  const body = useRef<HTMLDivElement>(null);
  /** The request the page still wants an answer to: closing the document forgets it. */
  const asked = useRef(0);
  const titleId = `read-${id}-title`;
  const linkId = `read-${id}-link`;
  const fieldId = `field-read-${id}-reason`;

  useEffect(() => {
    // The step the operator asked for takes the focus; a link that ran out takes it only from itself,
    // never from a decision being written beside it.
    if (phase.kind === "ask" ? phase.again !== true : phase.kind === "expired" && !phase.held) return;
    const target =
      phase.kind === "ask" || phase.kind === "missing"
        ? fieldId
        : phase.kind === "ready" || phase.kind === "expired"
          ? linkId
          : titleId;
    document.getElementById(target)?.focus();
  }, [phase, fieldId, linkId, titleId]);

  useEffect(() => {
    if (phase.kind !== "ready") return;
    const { link } = phase;
    const total = secondsLeft({ expires_at: link.expiresAt, server_time: link.serverTime }) - LINK_MARGIN;
    const start = performance.now();
    const check = () => {
      if ((performance.now() - start) / 1000 < total) return;
      setPhase({ kind: "expired", held: body.current?.contains(document.activeElement) === true });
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

  const prepare = () => {
    asked.current += 1;
    const mine = asked.current;
    startTransition(async () => {
      let outcome: DocumentLinkOutcome;
      try {
        outcome = await readDocumentLink(id, reason);
      } catch {
        outcome = { kind: "unreachable" };
      }
      // The session was forgotten on the server; the sign-in says why.
      if (outcome.kind === "ended") router.replace(outcome.to);
      else if (mine === asked.current) setPhase(outcome.kind === "ready" ? { kind: "ready", link: outcome } : outcome);
    });
  };

  // The link's own words stand in one place, so a screen reader hears them change when it runs out.
  const linkWords =
    phase.kind === "ready"
      ? t("verification.document.ready", { time: phase.link.until })
      : phase.kind === "expired"
        ? t("verification.document.expired")
        : null;
  return (
    <ActionRow
      group="documents"
      title={
        <>
          {t("verification.document.open")}
          <span className="visually-hidden">{` ${name}`}</span>
        </>
      }
      open={open}
      onOpen={(now) => {
        setOpen(now);
        if (now) return;
        // Closed, the link leaves the page.
        asked.current += 1;
        setPhase({ kind: "ask" });
      }}
    >
      <div ref={body} className="stack">
        <p id={linkId} tabIndex={-1} role="status" className="strong" hidden={linkWords === null}>
          {linkWords}
        </p>
        {phase.kind === "ready" ? (
          <a
            className="secondary-button"
            href={phase.link.url}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            {t("verification.document.link")}
            <span className="visually-hidden"> {t("verification.dossier.newWindow")}</span>
          </a>
        ) : phase.kind === "expired" ? (
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setPhase({ kind: "ask", again: true });
            }}
          >
            {t("verification.document.again")}
          </button>
        ) : phase.kind === "refused" ? (
          <Refused
            operation="createDocumentReadUrl"
            scope="action"
            roles={phase.roles}
            reference={phase.reference}
            titleId={titleId}
          >
            <></>
          </Refused>
        ) : phase.kind === "gone" ? (
          <p id={titleId} tabIndex={-1} role="alert">
            {t("verification.document.gone")}
          </p>
        ) : (
          <form
            className="stack"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              prepare();
            }}
          >
            <ReasonField
              form={`read-${id}`}
              label={t("verification.document.reason")}
              help={t("verification.document.help")}
              missing={t("verification.document.missing")}
              value={reason}
              required
              invalid={phase.kind === "missing" && cleanReason(reason) === null}
              onChange={setReason}
            />
            {phase.kind === "unreachable" || phase.kind === "failed" ? (
              <StatusPanel
                tone="critical"
                role="alert"
                titleId={titleId}
                level={3}
                title={t("verification.document.failedTitle")}
              >
                {phase.kind === "unreachable" ? (
                  <p>{t("verification.document.unreachable")}</p>
                ) : (
                  <>
                    <p>{t("verification.document.refused")}</p>
                    <p className="secondary">{t("common.reference", { reference: phase.reference })}</p>
                  </>
                )}
              </StatusPanel>
            ) : null}
            <button type="submit" className="secondary-button" disabled={!hydrated || pending}>
              {pending ? t("verification.document.preparing") : t("verification.document.prepare")}
            </button>
          </form>
        )}
      </div>
    </ActionRow>
  );
}
