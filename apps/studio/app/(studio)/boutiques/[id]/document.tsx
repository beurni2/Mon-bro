"use client";
// Reading a verification document (spec §32; T13, T14; docs/plans/stage-1-web.md, slice 2), built
// from handoff 2's F39 to F41:
// - "Consulter un document protégé" (F39): the reason asked first, in a field labelled for the
//   consultation (handoff 2's check, D4), since the API audits it;
// - "Document protégé" (F40): the short-lived link, ready, with its expiry; it opens outside Studio
//   (`target="_blank"`, `rel="noopener noreferrer"`), and the file comes as an attachment;
// - "Lien du document expiré" (F41): the link's time ran out on the API's clock (T1): the seconds it
//   had left when the API answered, less a few for the answer's way to the browser, then the
//   browser's monotonic clock. A new link asks the reason again, the last one kept.
// The URL lives only in this component's state while it's valid, and only in the link's `href`: it
// isn't in the page before the API's answer, it leaves the page when it expires or the operator goes
// back, and it never goes into a cookie, Studio's address bar, a log or an analytics event. Opened,
// it is in the new tab's history like any page it opens, and stops working at its expiry. The
// server action is called with the document's id and the reason alone (./actions.ts).
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode, type RefObject } from "react";

import type { VerificationBody } from "../../../../src/api.ts";
import { cleanReason, REASON_MAX, secondsLeft } from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";
import { useHydrated } from "../../../use-hydrated.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { readDocumentLink, type DocumentLinkOutcome } from "./actions.ts";
import { DocumentCard } from "./document-card.tsx";
import type { Problem, ReadOutcome } from "./steps.ts";

type Ready = Extract<ReadOutcome, { kind: "ready" }>;

/** Seconds the page drops a link before its expiry, for the answer's way from the API through
 * Studio's server to the browser, so the page never shows a link that has stopped working. */
const LINK_MARGIN = 5;

type Phase =
  | { readonly kind: "ask"; readonly reason: string; readonly missing?: boolean; readonly problem?: Problem }
  | { readonly kind: "ready"; readonly link: Ready }
  | { readonly kind: "expired"; readonly until: string; readonly reason: string }
  | { readonly kind: "refused"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

type Doc = VerificationBody["documents"][number];

export function DocumentReader({
  verification,
  document: doc,
  badge,
  today,
  onBack,
}: {
  readonly verification: VerificationBody;
  readonly document: Doc;
  readonly badge: string | null;
  readonly today: string;
  readonly onBack: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "ask", reason: "" });
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Each phase moves focus to its title; a send that failed, to what went wrong; a reason
    // missing, to its field.
    if (phase.kind === "ask" && phase.problem !== undefined) document.getElementById("problem-title")?.focus();
    else if (phase.kind === "ask" && phase.missing === true) field.current?.focus();
    else title.current?.focus();
  }, [phase]);

  useEffect(() => {
    // The link expires on the API's clock (T1): from the seconds it had left when the API answered,
    // less LINK_MARGIN, counted with the browser's monotonic clock, never its date. At zero the URL
    // leaves the page. A tab in the background has its timers slowed, so coming back checks at once.
    if (phase.kind !== "ready") return;
    const { link } = phase;
    const total = secondsLeft({ expires_at: link.expiresAt, server_time: link.serverTime }) - LINK_MARGIN;
    const start = performance.now();
    const expire = () => {
      setPhase({ kind: "expired", until: link.until, reason: link.reason });
    };
    if (total <= 0) {
      expire();
      return;
    }
    const check = () => {
      if ((performance.now() - start) / 1000 >= total) {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", check);
        expire();
      }
    };
    const timer = setInterval(check, 500);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [phase]);

  const prepare = (reason: string) => {
    startTransition(async () => {
      let outcome: DocumentLinkOutcome;
      try {
        outcome = await readDocumentLink(doc.id, reason);
      } catch {
        setPhase({ kind: "ask", reason, problem: { kind: "unreachable" } });
        return;
      }
      switch (outcome.kind) {
        case "ready":
          setPhase({ kind: "ready", link: outcome });
          return;
        case "missing":
          setPhase({ kind: "ask", reason, missing: true });
          return;
        case "refused":
          setPhase({ kind: "refused", roles: outcome.roles, reference: outcome.reference });
          return;
        case "gone":
          setPhase({ kind: "ask", reason, problem: { kind: "gone" } });
          return;
        case "problem":
          setPhase({ kind: "ask", reason, problem: outcome.problem });
          return;
        case "ended":
          // The session was forgotten on the server; the sign-in says why.
          router.replace(outcome.to);
          return;
      }
    });
  };

  const subtitle =
    doc.branch === undefined
      ? t("verification.document.subtitle", { name: verification.merchant.business_name })
      : `${t("verification.document.subtitle", { name: verification.merchant.business_name })}\u00A0· ${doc.branch.zone.name}`;
  const head = (key: Parameters<typeof t>[0]) => (
    <PageHead section={t("verification.section")} badge={badge} title={t(key)} titleRef={title}>
      <p className="secondary">{subtitle}</p>
    </PageHead>
  );
  const back = (
    <button type="button" className="text-button centred" onClick={onBack} disabled={pending}>
      {t("verification.backToDossier")}
    </button>
  );

  switch (phase.kind) {
    case "ask":
      return (
        <>
          {head("verification.document.askTitle")}
          <div className="recordgrid">
            <div className="stack">
              <DocumentCard document={doc} today={today} />
              <section className="card neutral" aria-labelledby="why">
                <div className="with-circle">
                  <span className="circle">
                    <Icon name="lock" />
                  </span>
                  <h2 id="why" className="card-lead">
                    {t("verification.document.whyTitle")}
                  </h2>
                </div>
                <p>{t("verification.document.why")}</p>
              </section>
            </div>
            <div className="stack">
              <AskCard key={phase.reason} phase={phase} pending={pending} field={field} onSend={prepare} back={back} />
            </div>
          </div>
        </>
      );
    case "ready":
      return (
        <>
          {head("verification.document.readyTitle")}
          <div className="recordgrid">
            <div className="stack">
              <DocumentCard document={doc} today={today} />
              <section className="card" aria-labelledby="authorised">
                <h2 id="authorised">{t("verification.document.authorisedTitle")}</h2>
                <p>{t("verification.document.authorisedReason", { reason: phase.link.reason })}</p>
                <p className="secondary">{t("verification.document.recordedAt", { time: phase.link.at })}</p>
              </section>
            </div>
            <div className="stack">
              <section className="card" aria-labelledby="link">
                <h2 id="link">{t("verification.document.linkTitle")}</h2>
                {/* A labelled placeholder for the document: its contents open outside Studio. */}
                <div className="doc-placeholder" aria-hidden="true">
                  <Icon name="document" />
                  <span className="strong">{t(`verification.item.${doc.kind}`)}</span>
                </div>
                <p>{t("verification.document.validUntil", { time: phase.link.until })}</p>
                <div className="decision">
                  <a
                    className="secondary-button"
                    href={phase.link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                  >
                    {t("verification.document.open")}
                    <span className="visually-hidden"> {t("verification.document.newWindow")}</span>
                  </a>
                  <p className="secondary">{t("verification.document.opensNote")}</p>
                  {back}
                </div>
              </section>
            </div>
          </div>
        </>
      );
    case "expired":
      return (
        <>
          {head("verification.document.expiredTitle")}
          <div className="recordgrid">
            <div className="stack">
              <DocumentCard document={doc} today={today} />
              <section className="card neutral" aria-labelledby="expired">
                <div className="with-circle">
                  <span className="circle">
                    <Icon name="clock" />
                  </span>
                  <h2 id="expired" className="card-lead">
                    {t("verification.document.expiredCard")}
                  </h2>
                </div>
                <p>{t("verification.document.expired")}</p>
                <p className="secondary">{t("verification.document.expiredAt", { time: phase.until })}</p>
              </section>
            </div>
            <div className="stack">
              <section className="card" aria-labelledby="again">
                <h2 id="again">{t("verification.document.againTitle")}</h2>
                <p>{t("verification.document.again")}</p>
                <div className="decision">
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      setPhase({ kind: "ask", reason: phase.reason });
                    }}
                  >
                    {t("verification.document.askAgain")}
                  </button>
                  {back}
                </div>
              </section>
            </div>
          </div>
        </>
      );
    case "refused":
      return (
        <>
          <PageHead section={t("verification.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation="createDocumentReadUrl" scope="action" roles={phase.roles} reference={phase.reference}>
            <button type="button" className="secondary-button" onClick={onBack}>
              {t("verification.backToDossier")}
            </button>
          </Refused>
        </>
      );
  }
}

/** "Justifier la consultation" (F39): the reason, required, then the link asked for. */
function AskCard({
  phase,
  pending,
  field,
  onSend,
  back,
}: {
  readonly phase: Extract<Phase, { kind: "ask" }>;
  readonly pending: boolean;
  readonly field: RefObject<HTMLTextAreaElement | null>;
  readonly onSend: (reason: string) => void;
  readonly back: ReactNode;
}) {
  const [reason, setReason] = useState(phase.reason);
  const [touched, setTouched] = useState(false);
  const hydrated = useHydrated();
  const empty = cleanReason(reason) === null;
  const invalid = empty && (touched || phase.missing === true);
  return (
    <section className="card" aria-labelledby="justify">
      <h2 id="justify">{t("verification.document.justifyTitle")}</h2>
      <form
        className="decision"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSend(reason);
        }}
      >
        <label htmlFor="read-reason" className="card-lead">
          {t("verification.document.reason")}
        </label>
        <textarea
          ref={field}
          id="read-reason"
          name="reason"
          rows={2}
          maxLength={REASON_MAX}
          required
          className={empty ? "reason-field invalid" : "reason-field"}
          placeholder={t("verification.document.placeholder")}
          aria-invalid={invalid}
          aria-describedby="read-help read-error"
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
          onBlur={() => {
            setTouched(true);
          }}
        />
        <p id="read-help" className="secondary">
          {t("verification.document.help")}
        </p>
        <p id="read-error" className="field-error" role="alert">
          {invalid ? t("verification.document.missing") : null}
        </p>
        {phase.problem === undefined ? null : (
          <StatusPanel
            tone="critical"
            role="alert"
            titleId="problem-title"
            level={3}
            title={t("verification.problem.readTitle")}
          >
            {phase.problem.kind === "gone" ? <p>{t("verification.problem.readGone")}</p> : null}
            {phase.problem.kind === "unreachable" ? <p>{t("verification.problem.readUnreachable")}</p> : null}
            {phase.problem.kind === "refused" ? (
              <>
                <p>{t("verification.problem.readRefused")}</p>
                <p className="secondary">{t("common.reference", { reference: phase.problem.reference })}</p>
              </>
            ) : null}
            {phase.problem.kind === "gone" ? null : <p className="secondary">{t("common.help")}</p>}
          </StatusPanel>
        )}
        <button type="submit" className="primary" disabled={pending || (hydrated && empty)}>
          {pending ? t("verification.document.preparing") : t("verification.document.prepare")}
        </button>
        {back}
      </form>
    </section>
  );
}
