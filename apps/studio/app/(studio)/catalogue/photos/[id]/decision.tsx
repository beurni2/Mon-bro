"use client";
// S02 / Approbation d'une photo's decision (F26; cat §4.1, §4.2; ADR-046; ux §19: the narrower actions
// panel beside the record; T6, T13, T54, T71), on the page's own step (./steps.ts, through
// ./actions.ts): for an administrator, a checked image's "Identité à vérifier" (exacte, with the
// variant it shows, found by the search the page puts above the form, or représentative; then "L’image
// correspond à l’entrée décrite"), "Source", "Base de droits", "Texte alternatif français", "Motif",
// then "Approuver l’image" or "Refuser avec ce motif". F26 puts the identity under the preview; here it
// opens the form, which can't span the two columns around the variant's own search form. How the last
// send ended shows above, and focus moves there, or to the first field a send lacked. The form posts
// to the server action (T13), but its buttons wait until the browser has drawn the original
// (./original.tsx), which needs the page's scripts: an image never seen can't be approved, and once
// the original failed, the form isn't offered. Enter in a text field sends nothing, so one key never
// approves. What was chosen and typed is the page's own state, kept on every failure (`sendWith`) and
// cleared once the decision is recorded.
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
import { Icon } from "../../../../icons.tsx";
import { sendWith } from "../../produits/[id]/flow.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { decisionStep } from "./actions.ts";
import { useOriginalShown } from "./original.tsx";
import type { DecisionState, Result } from "./steps.ts";

/** The fields in the form's order, so a send lacking several focuses the first one shown. */
const ORDER: readonly DecisionField[] = ["kind", "variant", "identity", "source", "rights", "alt", "reason"];
const TARGETS: Readonly<Record<DecisionField, string>> = {
  kind: "field-kind",
  variant: "field-variant",
  identity: "field-identity",
  source: "field-source",
  rights: "field-rights",
  alt: "field-alt",
  reason: "field-reason",
};

/** Enter in a text field submits the form with its first button, "Approuver l’image": not here. */
const noImplicitSend = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key === "Enter") event.preventDefault();
};

/** What the variant search found: its words, and the variants, or null when it couldn't be read; and
 * whether more match than its first page. */
export interface Found {
  readonly q: string;
  readonly variants: readonly FoundVariant[] | null;
  readonly more: boolean;
}

function ResultPanel({
  result,
  reason,
  back,
  doubt,
}: {
  readonly result: Result;
  readonly reason: string;
  readonly back: string;
  /** An earlier send still in doubt: a refusal then says it may have been recorded, never that nothing changed. */
  readonly doubt: boolean;
}) {
  const panel = (tone: "neutral" | "critical", title: string, body: ReactNode, role: "status" | "alert") => (
    <StatusPanel tone={tone} title={title} role={role} titleId="result-title">
      {body}
    </StatusPanel>
  );
  switch (result.kind) {
    case "missing":
      return null;
    case "done":
      return result.outcome === "approve"
        ? panel("neutral", t("photos.decision.approvedTitle"), <p>{t("photos.decision.approved")}</p>, "status")
        : panel("neutral", t("photos.decision.rejectedTitle"), null, "status");
    case "unknown":
      return panel("critical", t("photos.decision.unknownTitle"), <p>{t("photos.decision.unknown")}</p>, "alert");
    case "conflict":
      return panel(
        "neutral",
        t("photos.decision.conflictTitle"),
        <>
          <p>{t("photos.decision.conflict")}</p>
          {result.uncertain ? <p>{t("photos.decision.maybeYours")}</p> : null}
          {reason.trim() === "" ? null : (
            <div className="said">
              <h3 className="secondary">{t("photos.decision.typed")}</h3>
              <p className="kept-text">{reason}</p>
            </div>
          )}
        </>,
        "alert",
      );
    case "gone":
      return panel(
        "neutral",
        t("photos.decision.goneTitle"),
        <>
          <p>{t("photos.decision.gone")}</p>
          <Link className="link-button" href={back} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </>,
        "alert",
      );
    case "refused":
      return panel(
        "critical",
        t("photos.decision.failedTitle"),
        <>
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </>,
        "alert",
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
  open,
  admin,
  found,
  search,
  back,
  initial,
}: {
  readonly image: string;
  readonly version: number;
  /** The image waits for review, and its original is shown. */
  readonly open: boolean;
  /** The viewer may decide (an administrator). */
  readonly admin: boolean;
  /** The variant search's results, when the address carries its words. */
  readonly found: Found | null;
  /** The variant search's own form, shown above the decision's. */
  readonly search: ReactNode;
  readonly back: string;
  readonly initial: DecisionState;
}) {
  const [state, act, pending] = useActionState(decisionStep, initial);
  const shownOriginal = useOriginalShown();
  const results = found?.variants ?? [];
  // What was chosen and typed, kept when the send didn't go through; a decision recorded starts the
  // form empty, also when the page was answered before its scripts ran.
  const typed = state.last !== undefined && state.last.result.kind !== "done" ? state.last.typed : null;
  const [kind, setKind] = useState<PhotoKind | null>(() => typed?.kind ?? null);
  // A variant kept from the last send: as the search finds it, or by its id.
  const [variant, setVariant] = useState<FoundVariant | null>(() =>
    typed?.variant == null
      ? null
      : (results.find((item) => item.id === typed.variant) ?? {
          id: typed.variant,
          title: typed.variant,
          draft: false,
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

  return (
    <>
      {state.last === undefined ? null : (
        <ResultPanel
          result={state.last.result}
          reason={state.last.typed.reason}
          back={back}
          doubt={state.unanswered !== undefined}
        />
      )}
      {!open || ended || shownOriginal === "failed" ? null : admin ? (
        <>
          {search}
          <section className="card stack" aria-labelledby="identity-title">
            <form action={act} onSubmit={sendWith(act)} className="stack" noValidate>
              <input type="hidden" name="image" value={image} />
              <input type="hidden" name="version" value={String(version)} />
              <h2 id="identity-title" className="card-lead">
                {t("photos.decision.identityTitle")}
              </h2>
              <fieldset className="choices" aria-invalid={missing("kind")} aria-describedby="kind-error">
                <legend className="field-label">{t("photos.decision.kindLabel")}</legend>
                {KINDS.map((choice, index) => (
                  <label key={choice} className="choice">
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
                      <span className="strong block">{kindWords(choice)}</span>
                      <span className="secondary block">{t(`photos.decision.${choice}Help`)}</span>
                    </span>
                  </label>
                ))}
                {error("kind", t("photos.decision.missingKind"))}
              </fieldset>
              {offered.length === 0 ? (
                missing("variant") ? (
                  error("variant", t("photos.decision.missingVariant"))
                ) : null
              ) : (
                <fieldset className="choices" aria-invalid={missing("variant")} aria-describedby="variant-error">
                  <legend className="field-label">{t("photos.decision.variantLabel")}</legend>
                  {offered.map((item, index) => (
                    <label key={item.id} className="choice">
                      <input
                        type="radio"
                        name="variant"
                        {...(index === 0 ? { id: "field-variant" } : {})}
                        value={item.id}
                        checked={variant?.id === item.id}
                        onChange={() => {
                          setVariant(item);
                        }}
                      />
                      <span>
                        <span className="block">
                          {item.draft ? t("photos.decision.draft", { title: item.title }) : item.title}
                        </span>
                        <span className="secondary block code">{item.id}</span>
                      </span>
                    </label>
                  ))}
                  {error(
                    "variant",
                    variantRefused ? t("photos.decision.invalidVariant") : t("photos.decision.missingVariant"),
                  )}
                </fieldset>
              )}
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
                  <span className="strong">{t("photos.decision.identity")}</span>
                </label>
                {error("identity", t("photos.decision.missingIdentity"))}
              </div>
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
                  aria-describedby="source-help source-error"
                  onKeyDown={noImplicitSend}
                  value={source}
                  onChange={(event) => {
                    setSource(event.target.value);
                  }}
                />
                <p id="source-help" className="secondary">
                  {t("photos.decision.sourceHelp")}
                </p>
                {error("source", t("photos.decision.missingSource"))}
              </div>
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
                  aria-describedby="alt-help alt-error"
                  onKeyDown={noImplicitSend}
                  value={alt}
                  onChange={(event) => {
                    setAlt(event.target.value);
                  }}
                />
                <p id="alt-help" className="secondary">
                  {t("photos.decision.altHelp")}
                </p>
                {error("alt", t("photos.decision.missingAlt"))}
              </div>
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
              <p className="secondary">{t("photos.decision.footer")}</p>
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
            </form>
          </section>
        </>
      ) : (
        <p className="notice inline-icon">
          <Icon name="info" />
          <span>{t("photos.image.adminOnly")}</span>
        </p>
      )}
    </>
  );
}
