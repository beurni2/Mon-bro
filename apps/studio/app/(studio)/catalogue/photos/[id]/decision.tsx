"use client";
// S02 / Approbation d'une photo's decision (handoff 3's F26; handoff 4's part 7, F53, F54, R04 and
// R05; cat §4.1, §4.2; ADR-046; ux §19; T6, T13, T54, T71) and the page it sits in, on the page's own
// step (./steps.ts, through ./actions.ts): how the last send ended, across the page, or what the image
// is now; then the image and its record (the page's own, ./page.tsx) beside the actions. For an
// administrator, a checked image's are two cards: "Variante montrée", the search the page makes with
// the variants it finds, chosen there for the form under it (R04: one form never sits in another);
// and "Identité à vérifier" ("L’image correspond à l’entrée décrite", exacte or représentative), "Base
// de droits", "Source", "Texte alternatif français", "Motif", then "Approuver l’image" or "Refuser avec
// ce motif". Focus moves to how the send ended, or to the first field it lacked. A decision someone
// else made first (F53) shows what they decided and the reason typed here, not recorded, and takes no
// other; so does a send without an answer once the page reads the image decided, saying it may be the
// one recorded. The form posts to the server action (T13), but its buttons wait until the browser has
// drawn the original (./original.tsx), which needs the page's scripts: an image never seen can't be
// approved, and without its original the page says so and offers nothing else (F54) until it's read
// again. Enter in a field sends nothing, so one key never approves. What was chosen and typed is the
// page's own state, kept on every failure (`sendWith`) and through each reading, and cleared once the
// decision is recorded.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import {
  ALT_MAX,
  KINDS,
  kindWords,
  RIGHTS,
  rightsWords,
  SOURCE_MAX,
  type DecisionField,
  type FoundVariant,
  type PhotoKind,
  type Rights,
} from "../../../../../src/photos.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon, type IconName } from "../../../../icons.tsx";
import { sendWith } from "../../produits/[id]/flow.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { decisionStep } from "./actions.ts";
import { useOriginalShown } from "./original.tsx";
import type { DecisionState, Result } from "./steps.ts";
import { OperatorLine } from "../../../viewer-access.tsx";

/** The fields in the page's order, so a send lacking several focuses the first one shown. */
const ORDER: readonly DecisionField[] = ["variant", "identity", "kind", "rights", "source", "alt", "reason"];
/** The decision's form, which the variants found above it belong to. */
const FORM = "decision";
const TARGETS: Readonly<Record<DecisionField, string>> = {
  kind: "field-kind",
  variant: "field-variant",
  identity: "field-identity",
  source: "field-source",
  rights: "field-rights",
  alt: "field-alt",
  reason: "field-reason",
};

/** Enter in a field submits its form with the first button, "Approuver l’image": not here. */
const noImplicitSend = (event: KeyboardEvent<HTMLElement>) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
};

/** What the variant search found: its words, and the variants, or null when it couldn't be read; and
 * whether more match than its first page. */
export interface Found {
  readonly q: string;
  readonly variants: readonly FoundVariant[] | null;
  readonly more: boolean;
}

/** A variant offered: one found, or the one kept from a send, known by its id alone. */
type Offered = Omit<FoundVariant, "generic"> & { readonly generic: boolean | null };

/** What a send says once the page is read again: one without an answer, now that the image is decided,
 * may be the one recorded ("maybe"); a refusal with nothing in doubt says nothing more, the image's own
 * state being what it is. */
type Ending = Result | { readonly kind: "maybe" };
const endingOf = (result: Result, review: boolean, doubt: boolean): Ending | undefined =>
  review || (result.kind !== "unknown" && result.kind !== "refused") ? result : doubt ? { kind: "maybe" } : undefined;

/** How the last send ended, across the page (F53). A decision recorded is said by the page read again:
 * its banner (F50) or its card (F51); here only if it still reads the image as one to review. */
function ResultPanel({
  result,
  review,
  back,
  doubt,
}: {
  readonly result: Ending;
  readonly review: boolean;
  readonly back: string;
  /** An earlier send still in doubt: a refusal then says it may have been recorded, never that nothing changed. */
  readonly doubt: boolean;
}) {
  const panel = (tone: "neutral" | "critical", icon: IconName, title: string, body: ReactNode) => (
    <StatusPanel tone={tone} icon={icon} title={title} role="alert" titleId="result-title">
      {body}
    </StatusPanel>
  );
  switch (result.kind) {
    case "missing":
      return null;
    case "done":
      if (!review) return null;
      return panel(
        "neutral",
        "check",
        t(result.outcome === "approve" ? "photos.decision.approvedTitle" : "photos.decision.rejectedTitle"),
        null,
      );
    case "unknown":
      return panel("critical", "clock", t("photos.decision.unknownTitle"), <p>{t("photos.decision.unknown")}</p>);
    case "conflict":
      return panel(
        "critical",
        "warning",
        t("photos.decision.conflictTitle"),
        <>
          <p>{t("photos.decision.conflict")}</p>
          {result.uncertain ? <p className="strong">{t("photos.decision.maybeYours")}</p> : null}
        </>,
      );
    case "maybe":
      return panel("critical", "warning", t("photos.decision.conflictTitle"), <p>{t("photos.decision.maybeYours")}</p>);
    case "gone":
      return panel(
        "neutral",
        "info",
        t("photos.decision.goneTitle"),
        <>
          <p>{t("photos.decision.gone")}</p>
          <Link className="secondary-button wide" href={back} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </>,
      );
    case "refused":
      return panel(
        "critical",
        "warning",
        t("photos.decision.failedTitle"),
        <>
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </>,
      );
    case "forbidden":
      return (
        <Refused
          operation="decideCatalogImage"
          scope="action"
          roles={result.roles}
          reference={result.reference}
          titleId="result-title"
        >
          <Link className="secondary-button" href={back} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </Refused>
      );
  }
}

export function PhotoDecision({
  image,
  version,
  review,
  readable,
  admin,
  found,
  search,
  back,
  refresh,
  banner,
  meanwhile,
  aside,
  children,
  initial,
}: {
  readonly image: string;
  readonly version: number;
  /** The image waits for review. */
  readonly review: boolean;
  /** Its original has a link to be shown by. */
  readonly readable: boolean;
  /** The viewer may decide (an administrator). */
  readonly admin: boolean;
  /** The variant search's results, when the address carries its words. */
  readonly found: Found | null;
  /** The variant search's own form, in the card where its results are chosen. */
  readonly search: ReactNode;
  readonly back: string;
  /** This page's address, its variant search with it. */
  readonly refresh: string;
  /** What the image is, across the page: approved (F50). Its title has the id "result-title", which a
   * decision recorded focuses. */
  readonly banner: ReactNode;
  /** Once decided: how, shown after a send that came too late (F53). */
  readonly meanwhile: ReactNode;
  /** The right column, under the form when there's one; a decision that a card says (F51) has its
   * title there with the id "result-title". */
  readonly aside: ReactNode;
  /** The left column: the original to review, or the image and its record. */
  readonly children: ReactNode;
  readonly initial: DecisionState;
}) {
  const [state, act, pending] = useActionState(decisionStep, initial);
  const shownOriginal = useOriginalShown();
  const results: readonly Offered[] = found?.variants ?? [];
  // What was chosen and typed, kept when the send didn't go through; a decision recorded starts the
  // form empty, also when the page was answered before its scripts ran.
  const typed = state.last !== undefined && state.last.result.kind !== "done" ? state.last.typed : null;
  const [kind, setKind] = useState<PhotoKind | null>(() => typed?.kind ?? null);
  // A variant kept from the last send: as the search finds it, or by its id.
  const [variant, setVariant] = useState<Offered | null>(() =>
    typed?.variant == null
      ? null
      : (results.find((item) => item.id === typed.variant) ?? {
          id: typed.variant,
          title: typed.variant,
          draft: false,
          generic: null,
          version: null,
        }),
  );
  const [identity, setIdentity] = useState(() => typed?.identity ?? false);
  const [rights, setRights] = useState<Rights | null>(() => typed?.rights ?? null);
  const [source, setSource] = useState(() => typed?.source ?? "");
  const [alt, setAlt] = useState(() => typed?.alt ?? "");
  const [reason, setReason] = useState(() => typed?.reason ?? "");

  // A decision recorded clears the form (adjusting state during render, React's own pattern).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.last?.result.kind === "done") {
      setKind(null);
      setVariant(null);
      setIdentity(false);
      setRights(null);
      setSource("");
      setAlt("");
      setReason("");
    }
  }

  const shown = useRef<DecisionState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    const result = state.last.result;
    const first = result.kind === "missing" ? ORDER.find((field) => result.fields.includes(field)) : undefined;
    // The variant lacking with none offered yet: the search's field, where it's found.
    const target =
      first === undefined
        ? "result-title"
        : first === "variant" && document.getElementById(TARGETS.variant) === null
          ? "variant-q"
          : TARGETS[first];
    document.getElementById(target)?.focus();
  }, [state]);

  // Without the original, nothing can be checked: no form, and nothing beside what it says (F54).
  const unreadable = review && (!readable || shownOriginal === "failed");
  // The page read again without a send ("Actualiser") can take away what had the focus: it goes to what
  // the image became, or to the original shown again.
  const read = useRef({ review, unreadable });
  useEffect(() => {
    const before = read.current;
    read.current = { review, unreadable };
    if (document.activeElement !== document.body) return;
    if (before.review && !review) document.getElementById("result-title")?.focus();
    else if (before.unreadable && !unreadable) document.getElementById("preview-title")?.focus();
  }, [review, unreadable]);

  const missing = (field: DecisionField): boolean =>
    state.last?.result.kind === "missing" && state.last.result.fields.includes(field);
  const variantRefused = state.last?.result.kind === "missing" && state.last.result.variantRefused === true;
  // A refusal of the role, or an image gone, ends the step: the form isn't offered again until the
  // page is read again.
  const ended = state.last?.result.kind === "forbidden" || state.last?.result.kind === "gone";
  // The variants offered: the search's, in its order, and the one chosen first when a later search
  // no longer finds it, so a choice is never lost.
  const offered = variant === null || results.some((item) => item.id === variant.id) ? results : [variant, ...results];
  // The buttons wait for the original to be drawn (and so for the page's scripts).
  const blocked = pending || shownOriginal !== "shown";

  const error = (field: DecisionField, words: string, id = `${field}-error`) => (
    <p id={id} className="field-error" role="alert">
      {missing(field) ? words : null}
    </p>
  );

  // The two cards of a decision: the variant searched for and chosen, then the rest.
  const decision = (
    <>
      <section className="card" aria-labelledby="search-title">
        <h2 id="search-title">{t("photos.decision.searchTitle")}</h2>
        {search}
        {offered.length === 0 ? (
          missing("variant") ? (
            error("variant", t("photos.decision.missingVariant"))
          ) : null
        ) : (
          <fieldset
            className="choices"
            aria-invalid={missing("variant")}
            aria-describedby="variant-error"
            onKeyDown={noImplicitSend}
          >
            <legend className="visually-hidden">{t("photos.decision.variantLabel")}</legend>
            {offered.map((item, index) => (
              <label key={item.id} className="choice choice-card">
                <input
                  type="radio"
                  name="variant"
                  form={FORM}
                  {...(index === 0 ? { id: "field-variant" } : {})}
                  value={item.id}
                  checked={variant?.id === item.id}
                  onChange={() => {
                    setVariant(item);
                  }}
                />
                <span>
                  {item.generic === null ? null : (
                    <span className="badge block-badge">
                      {t(item.generic ? "catalog.entries.kindWord.generic" : "catalog.entries.kindWord.exact")}
                    </span>
                  )}
                  <span className="strong block">
                    {item.draft ? t("photos.decision.draft", { title: item.title }) : item.title}
                  </span>
                  <span className="secondary block code">
                    {item.version === null
                      ? t("catalog.suggestion.resolveForm.code", { id: item.id })
                      : t("catalog.suggestion.resolveForm.codeVersion", { id: item.id, number: item.version })}
                  </span>
                </span>
              </label>
            ))}
            {error(
              "variant",
              variantRefused ? t("photos.decision.invalidVariant") : t("photos.decision.missingVariant"),
            )}
          </fieldset>
        )}
      </section>
      <section className="card" aria-labelledby="identity-title">
        <form id={FORM} action={act} onSubmit={sendWith(act)} onKeyDown={noImplicitSend} className="stack" noValidate>
          <input type="hidden" name="image" value={image} />
          <input type="hidden" name="version" value={String(version)} />
          <h2 id="identity-title">{t("photos.decision.identityTitle")}</h2>
          <div className="field">
            <label className="choice">
              <input
                id="field-identity"
                type="checkbox"
                name="identity"
                checked={identity}
                aria-invalid={missing("identity")}
                aria-describedby="identity-error"
                onChange={(event) => {
                  setIdentity(event.target.checked);
                }}
              />
              <span>{t("photos.decision.identity")}</span>
            </label>
            {error("identity", t("photos.decision.missingIdentity"))}
          </div>
          <fieldset className="choices" aria-invalid={missing("kind")} aria-describedby="kind-error">
            <legend className="field-label">{t("photos.decision.kindLabel")}</legend>
            {KINDS.map((choice, index) => (
              <label key={choice} className="choice helped">
                <input
                  type="radio"
                  name="kind"
                  {...(index === 0 ? { id: "field-kind" } : {})}
                  value={choice}
                  checked={kind === choice}
                  onChange={() => {
                    setKind(choice);
                  }}
                />
                <span>
                  <span className="block">{kindWords(choice)}</span>
                  <span className="secondary block">{t(`photos.decision.${choice}Help`)}</span>
                </span>
              </label>
            ))}
            {error("kind", t("photos.decision.missingKind"))}
          </fieldset>
          <fieldset className="choices" aria-invalid={missing("rights")} aria-describedby="rights-error">
            <legend className="field-label">{t("photos.decision.rights")}</legend>
            {RIGHTS.map((choice, index) => (
              <label key={choice} className="choice">
                <input
                  type="radio"
                  name="rights"
                  {...(index === 0 ? { id: "field-rights" } : {})}
                  value={choice}
                  checked={rights === choice}
                  onChange={() => {
                    setRights(choice);
                  }}
                />
                <span>{rightsWords(choice)}</span>
              </label>
            ))}
            {error("rights", t("photos.decision.missingRights"))}
          </fieldset>
          <div className="field">
            <label htmlFor="field-source" className="field-label">
              {t("photos.decision.source")}
            </label>
            <input
              id="field-source"
              name="source"
              type="text"
              className={missing("source") ? "text-input invalid" : "text-input"}
              maxLength={SOURCE_MAX}
              autoComplete="off"
              aria-invalid={missing("source")}
              aria-describedby="source-error source-help"
              value={source}
              onChange={(event) => {
                setSource(event.target.value);
              }}
            />
            {error("source", t("photos.decision.missingSource"))}
            <p id="source-help" className="secondary">
              {t("photos.decision.sourceHelp")}
            </p>
          </div>
          <div className="field">
            <label htmlFor="field-alt" className="field-label">
              {t("photos.decision.alt")}
            </label>
            <input
              id="field-alt"
              name="alt"
              type="text"
              lang="fr"
              className={missing("alt") ? "text-input invalid" : "text-input"}
              maxLength={ALT_MAX}
              autoComplete="off"
              aria-invalid={missing("alt")}
              aria-describedby="alt-error alt-help"
              value={alt}
              onChange={(event) => {
                setAlt(event.target.value);
              }}
            />
            {error("alt", t("photos.decision.missingAlt"))}
            <p id="alt-help" className="secondary">
              {t("photos.decision.altHelp")}
            </p>
          </div>
          <div className="decision">
            <ReasonField
              label={t("photos.decision.reason")}
              help={t("photos.decision.reasonHelp")}
              missing={t("photos.decision.missingReason")}
              placeholder=""
              value={reason}
              required={false}
              invalid={missing("reason")}
              onChange={setReason}
              onBlur={() => undefined}
            />
          </div>
          <OperatorLine operation="decideCatalogImage" effect="access.decides" />
          <div className="decision">
            <button
              type="submit"
              name="outcome"
              value="approve"
              className="primary wide-button"
              disabled={blocked}
              aria-describedby={shownOriginal === "shown" ? undefined : "decision-waiting"}
            >
              {pending ? t("photos.decision.sending") : t("photos.decision.approve")}
            </button>
            <button
              type="submit"
              name="outcome"
              value="reject"
              className="secondary-button wide"
              disabled={blocked}
              aria-describedby={shownOriginal === "shown" ? undefined : "decision-waiting"}
            >
              {t("photos.decision.reject")}
            </button>
            {shownOriginal === "shown" ? null : (
              <p id="decision-waiting" className="secondary">
                {t("photos.decision.waitingOriginal")}
              </p>
            )}
          </div>
        </form>
      </section>
    </>
  );

  const doubt = state.unanswered !== undefined;
  const result = state.last === undefined ? undefined : endingOf(state.last.result, review, doubt);
  // Decided by someone else first: what they decided, and the reason typed here, not recorded (F53);
  // with an earlier send in doubt, that decision may be this one, so nothing says it wasn't recorded.
  const late = (result?.kind === "conflict" || result?.kind === "maybe") && !review && meanwhile !== null;
  const unrecorded = result?.kind === "conflict" && !result.uncertain ? (state.last?.typed.reason ?? "").trim() : "";

  return (
    <>
      {result === undefined ? null : <ResultPanel result={result} review={review} back={back} doubt={doubt} />}
      {late ? null : banner}
      {unreadable ? (
        <StatusPanel
          tone="neutral"
          icon="info"
          title={t("photos.image.originalUnavailableTitle")}
          role="alert"
          titleId="original-title"
        >
          <p>{t("photos.image.originalUnavailable")}</p>
          {/* The page read again asks for another original (./original.tsx); the form stays as it was. */}
          <Link className="secondary-button wide" href={refresh} prefetch={false}>
            {t("photos.image.refresh")}
          </Link>
        </StatusPanel>
      ) : (
        <div className="recordgrid">
          <div className="stack">{children}</div>
          <div className="stack">
            {late ? (
              <>
                {meanwhile}
                {unrecorded === "" ? null : (
                  <section className="card" aria-labelledby="typed-title">
                    <h2 id="typed-title">{t("photos.decision.typed")}</h2>
                    <p className="kept-text">{unrecorded}</p>
                  </section>
                )}
                {/* The page itself again, rather than its data: what was typed is left. */}
                <a className="secondary-button" href={refresh}>
                  {t("photos.image.refresh")}
                </a>
                <Link className="link-button centred-link" href={back} prefetch={false}>
                  {t("photos.image.back")}
                </Link>
              </>
            ) : (
              <>
                {!review || ended ? null : admin ? (
                  decision
                ) : (
                  <p className="notice inline-icon">
                    <Icon name="info" />
                    <span>{t("photos.image.adminOnly")}</span>
                  </p>
                )}
                {result?.kind === "gone" || result?.kind === "forbidden" ? null : aside}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
