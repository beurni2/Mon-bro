"use client";
// A photo's record and what can be done with it (studio §4.4, §6.4, §12; cat §4.1, §4.2; ADR-046; T6,
// T13, T54, T71), on the page's own step (./steps.ts, through ./actions.ts). For an administrator, a
// checked photo takes one of two decisions, each closed until it's chosen: "Approuver", with what the
// photo shows (and, for an exact one, the product, found by its words), the right to show it, its source,
// its description and the tick that says it was compared with the product; or "Refuser", with the
// reason. How the last send ended is over them, and takes the focus, unless a field lacked something:
// then the first of those does. A decision someone else made first shows what they decided and the
// words typed here, not recorded; so does a send without an answer once the page reads the photo
// decided, saying it may be the one recorded.
// The forms post to the server action (T13), but their buttons wait until the browser has drawn the
// original (./original.tsx), which needs the page's scripts: a photo never seen can't be approved, and
// without its original the page says so and offers nothing until it's read again. Enter in a field sends
// nothing, so one key never approves. What was chosen and typed is the page's own state, kept on every
// failure (`sendWith`) and through each reading, and cleared once the decision is recorded.
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import {
  ALT_MAX,
  KINDS,
  RIGHTS,
  rightsWords,
  SOURCE_MAX,
  type DecisionField,
  type FoundVariant,
  type PhotoKind,
  type Rights,
} from "../../../../../src/photos.ts";
import { askedBy } from "../../../../../src/live-search.ts";
import { t } from "../../../../../src/strings.ts";
import { useStep } from "../../../../use-step.ts";
import { ActionRow } from "../../../action-row.tsx";
import { DecisionEnding } from "../../../decision-ending.tsx";
import { useLiveForm } from "../../../live-form.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { sendWith } from "../../../send-with.ts";
import { StatusPanel } from "../../../status.tsx";
import { OperatorLine } from "../../../viewer-access.tsx";
import { decisionStep } from "./actions.ts";
import { useOriginalShown } from "./original.tsx";
import type { DecisionState } from "./steps.ts";
import { Doing } from "../../../../interrupted.tsx";

type Outcome = "approve" | "reject";

/** The approval's fields in the form's order, so a send lacking several focuses the first one shown. */
const ORDER: readonly DecisionField[] = ["kind", "variant", "rights", "source", "alt", "reason", "identity"];
/** The product search is a form of its own, whose field stands in the approval's. */
const SEARCH = "variant-search";

/** Enter in a field would send its form: not here. */
const noImplicitSend = (event: KeyboardEvent<HTMLFormElement>) => {
  if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
  if (event.target.form === event.currentTarget) event.preventDefault();
};

/** What the product search found: its words, and the variants, or null when it couldn't be read; and
 * whether more match than its first page. */
export interface Found {
  readonly q: string;
  readonly variants: readonly FoundVariant[] | null;
  readonly more: boolean;
}

/** A product offered: one found, or the one kept from a send, known by its id alone. */
type Offered = Pick<FoundVariant, "id" | "title" | "draft">;

export function PhotoRecord({
  image,
  version,
  review,
  readable,
  admin,
  found,
  place,
  search,
  back,
  refresh,
  picture,
  facts,
  history,
  children,
  initial,
}: {
  readonly image: string;
  readonly version: number;
  /** The photo waits for review. */
  readonly review: boolean;
  /** Its original has a link to be shown by. */
  readonly readable: boolean;
  /** The viewer may decide (an administrator). */
  readonly admin: boolean;
  /** The product search's results, when the address carries its words. */
  readonly found: Found | null;
  /** What the address says of the library it was opened from, kept by the search. */
  readonly place: readonly (readonly [string, string])[];
  /** Where the product search goes. */
  readonly search: string;
  readonly back: string;
  /** This page's address, its search with it. */
  readonly refresh: string;
  /** The original to review, the public photo, or what's said while there is none. */
  readonly picture: ReactNode;
  readonly facts: ReactNode;
  readonly history: ReactNode;
  /** What else can be done, by the photo's state. */
  readonly children: ReactNode;
  readonly initial: DecisionState;
}) {
  const [state, act, pending] = useStep(decisionStep, initial);
  const shownOriginal = useOriginalShown();
  const results: readonly Offered[] = found?.variants ?? [];
  const nothing =
    found === null
      ? null
      : found.variants === null
        ? t("photos.decision.variantsUnavailable")
        : found.more
          ? t("photos.decision.variantsMore", { q: found.q })
          : found.variants.length === 0
            ? t("photos.decision.variantsNone", { q: found.q })
            : null;
  const {
    form: searchForm,
    drawn,
    status: searchStatus,
  } = useLiveForm({
    action: search,
    // The field stands before the form's own, in the approval.
    shown: askedBy([["variante", found?.q ?? ""], ...place]),
    says: nothing,
    held: pending,
  });
  const last = state.last;
  // What was chosen and typed, kept when the send didn't go through; a decision recorded starts the
  // forms empty.
  const typed = last !== undefined && last.result.kind !== "done" ? last.typed : null;
  // The search is the approval's: a page that searched shows it open.
  const [open, setOpen] = useState<Outcome | null>(() => typed?.outcome ?? (found === null ? null : "approve"));
  const [kind, setKind] = useState<PhotoKind | null>(() => typed?.kind ?? (found === null ? null : "exact"));
  // A product kept from the last send: as the search finds it, or by its id.
  const [variant, setVariant] = useState<Offered | null>(() =>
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
  const [reasons, setReasons] = useState<Readonly<Record<Outcome, string>>>(() => ({
    approve: typed?.outcome === "approve" ? typed.reason : "",
    reject: typed?.outcome === "reject" ? typed.reason : "",
  }));

  // A decision recorded clears the forms (adjusting state during render, React's own pattern).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (last?.result.kind === "done") {
      setOpen(null);
      setKind(null);
      setVariant(null);
      setIdentity(false);
      setRights(null);
      setSource("");
      setAlt("");
      setReasons({ approve: "", reject: "" });
    }
  }

  const shown = useRef<DecisionState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    const { result, typed: sent } = state.last;
    const first = result.kind === "missing" ? ORDER.find((field) => result.fields.includes(field)) : undefined;
    // The product lacking with none offered yet: the search's field, where it's found.
    const target =
      first === undefined
        ? "result-title"
        : first === "reason"
          ? `field-${sent.outcome ?? "reject"}-reason`
          : first === "variant" && document.getElementById("field-variant") === null
            ? "variant-q"
            : `field-${first}`;
    document.getElementById(target)?.focus();
  }, [state]);

  // Without the original, nothing can be checked: no form, and the page says so in its place.
  const unreadable = review && (!readable || shownOriginal === "failed");
  // The page read again without a send ("Actualiser") can take away what had the focus: it goes to the
  // photo shown again, or to the page's title once it's decided.
  const read = useRef({ review, unreadable });
  useEffect(() => {
    const before = read.current;
    read.current = { review, unreadable };
    if (document.activeElement !== document.body) return;
    if (before.review && !review) document.querySelector("h1")?.focus();
    else if (before.unreadable && !unreadable) document.getElementById("photo-title")?.focus();
  }, [review, unreadable]);

  const lacks = last?.result.kind === "missing" ? last.result : null;
  const missing = (field: DecisionField, outcome: Outcome = "approve"): boolean =>
    lacks !== null && last?.typed.outcome === outcome && lacks.fields.includes(field);
  // A decision recorded, a refusal of the role or a photo gone ends the step: nothing more is offered
  // until the page is read again.
  const ended = last !== undefined && ["done", "forbidden", "gone"].includes(last.result.kind);
  // The products offered: the search's, in its order, and the one chosen first when a later search no
  // longer finds it, so a choice is never lost.
  const offered = variant === null || results.some((item) => item.id === variant.id) ? results : [variant, ...results];
  // The buttons wait for the original to be drawn (and so for the page's scripts).
  const blocked = pending || shownOriginal !== "shown";

  const error = (field: DecisionField, words: string) => (
    <p id={`${field}-error`} className="field-error" role="alert">
      {missing(field) ? words : null}
    </p>
  );
  const shell = (outcome: Outcome, fields: ReactNode) => (
    <form action={act} onSubmit={sendWith(act)} onKeyDown={noImplicitSend} className="stack" noValidate>
      <input type="hidden" name="image" value={image} />
      <input type="hidden" name="version" value={String(version)} />
      <input type="hidden" name="outcome" value={outcome} />
      {fields}
      <OperatorLine operation="decideCatalogImage" effect="access.decides" />
      <button
        type="submit"
        className="primary"
        disabled={blocked}
        aria-describedby={shownOriginal === "shown" ? undefined : "decision-waiting"}
      >
        <Doing pending={pending} busy={t("photos.decision.sending")}>
          {t(`photos.decision.${outcome}`)}
        </Doing>
      </button>
    </form>
  );
  const reason = (outcome: Outcome) => (
    <div className="stack">
      <ReasonField
        form={outcome}
        label={t(outcome === "approve" ? "photos.decision.reasonOptional" : "photos.decision.reason")}
        help={t(outcome === "approve" ? "photos.decision.reasonOptionalHelp" : "photos.decision.reasonHelp")}
        missing={t("photos.decision.missingReason")}
        value={reasons[outcome]}
        required={outcome === "reject"}
        invalid={missing("reason", outcome)}
        onChange={(value) => {
          setReasons((before) => ({ ...before, [outcome]: value }));
        }}
      />
    </div>
  );
  const row = (outcome: Outcome) => ({
    group: "photo",
    title: t(`photos.decision.${outcome}`),
    open: open === outcome,
    onOpen: (on: boolean) => {
      setOpen((before) => (on ? outcome : before === outcome ? null : before));
    },
  });

  const approval = shell(
    "approve",
    <>
      <fieldset className="choices" aria-invalid={missing("kind")} aria-describedby="kind-error">
        <legend>{t("photos.decision.kindLabel")}</legend>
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
              <span className="block">{t(`photos.decision.${choice}`)}</span>
              <span className="secondary block">{t(`photos.decision.${choice}Help`)}</span>
            </span>
          </label>
        ))}
        {error("kind", t("photos.decision.missingKind"))}
      </fieldset>
      {kind === "exact" ? (
        <div className="stack">
          <div className="fieldbox search-row" role="search">
            <label htmlFor="variant-q">{t("photos.decision.searchLabel")}</label>
            <input
              key={drawn}
              id="variant-q"
              form={SEARCH}
              name="variante"
              type="search"
              className="text-input"
              maxLength={100}
              defaultValue={found?.q ?? ""}
              aria-describedby="variant-q-help variant-error"
            />
            <p id="variant-q-help" className="secondary">
              {t("photos.decision.searchHelp")}
            </p>
            {searchStatus}
          </div>
          {nothing === null ? null : <p>{nothing}</p>}
          {offered.length === 0 ? null : (
            <fieldset className="choices" aria-invalid={missing("variant")} aria-describedby="variant-error">
              <legend>{t("photos.decision.variantLabel")}</legend>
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
            </fieldset>
          )}
          {error(
            "variant",
            t(`photos.decision.${lacks?.variantRefused === true ? "invalidVariant" : "missingVariant"}`),
          )}
        </div>
      ) : null}
      <fieldset className="choices" aria-invalid={missing("rights")} aria-describedby="rights-error">
        <legend>{t("photos.decision.rights")}</legend>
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
      <TextField
        name="source"
        max={SOURCE_MAX}
        value={source}
        refused={missing("source") ? t("photos.decision.missingSource") : null}
        onChange={setSource}
      />
      <TextField
        name="alt"
        max={ALT_MAX}
        value={alt}
        refused={missing("alt") ? t("photos.decision.missingAlt") : null}
        onChange={setAlt}
      />
      {reason("approve")}
      <div>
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
    </>,
  );

  const decides = review && !ended && !unreadable;
  const ending = <Ending state={state} review={review} back={back} />;
  const recorded = last?.result.kind === "done" && !review;
  const more = decides || (ended && !recorded) ? null : children;
  return (
    <div className="record">
      <div className="record-main">
        {unreadable ? (
          <StatusPanel
            tone="critical"
            title={t("photos.image.originalUnavailableTitle")}
            role="alert"
            titleId="original-title"
          >
            <p>{t("photos.image.originalUnavailable")}</p>
            {/* The page read again asks for another original (./original.tsx); the forms stay as they were. */}
            <Link className="secondary-button" href={refresh} prefetch={false}>
              {t("photos.image.refresh")}
            </Link>
          </StatusPanel>
        ) : picture === null ? null : (
          <section aria-labelledby="photo-title">
            <h2 id="photo-title" className="visually-hidden" tabIndex={-1}>
              {t("photos.image.photo")}
            </h2>
            {picture}
          </section>
        )}
        {facts}
      </div>
      {last === undefined && !decides && !more ? null : (
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("review.actions")}</h2>
          {ending}
          {!decides ? (
            more
          ) : admin ? (
            <>
              <div>
                <ActionRow {...row("approve")}>{approval}</ActionRow>
                <ActionRow {...row("reject")}>{shell("reject", reason("reject"))}</ActionRow>
              </div>
              {/* Under the actions: over them, its going as the photo comes would move them under a press. */}
              {shownOriginal === "shown" ? null : (
                <p id="decision-waiting" className="secondary">
                  {t("photos.decision.waitingOriginal")}
                </p>
              )}
              <form ref={searchForm} id={SEARCH} method="get" action={search} role="search" hidden>
                {place.map(([name, value]) => (
                  <input key={name} type="hidden" name={name} value={value} />
                ))}
              </form>
            </>
          ) : (
            <p>{t("photos.image.adminOnly")}</p>
          )}
        </section>
      )}
      {history}
    </div>
  );
}

/** A line of text the approval records: its label, its help, and what it lacked. */
function TextField({
  name,
  max,
  value,
  refused,
  onChange,
}: {
  readonly name: "source" | "alt";
  readonly max: number;
  readonly value: string;
  readonly refused: string | null;
  readonly onChange: (value: string) => void;
}) {
  return (
    <div className="fieldbox">
      <label htmlFor={`field-${name}`}>{t(`photos.decision.${name}`)}</label>
      <input
        id={`field-${name}`}
        name={name}
        type="text"
        className={refused === null ? "text-input" : "text-input invalid"}
        maxLength={max}
        autoComplete="off"
        aria-invalid={refused !== null}
        aria-describedby={`${name}-error ${name}-help`}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p id={`${name}-error`} className="field-error" role="alert">
        {refused}
      </p>
      <p id={`${name}-help`} className="secondary">
        {t(`photos.decision.${name}Help`)}
      </p>
    </div>
  );
}

/** How the last send ended, over the actions: nothing for fields it lacked, said at each. */
function Ending({
  state,
  review,
  back,
}: {
  readonly state: DecisionState;
  readonly review: boolean;
  readonly back: string;
}) {
  if (state.last === undefined) return null;
  const { result, typed } = state.last;
  const doubt = state.unanswered !== undefined;
  const ending = {
    asking: false,
    changedTitle: t("photos.decision.changedTitle"),
    changed: <p>{t("photos.decision.changed")}</p>,
    typed: [typed.reason],
  };
  switch (result.kind) {
    case "done":
      return (
        <StatusPanel
          tone="confirmed"
          role="status"
          title={t(result.outcome === "approve" ? "photos.decision.approvedTitle" : "photos.decision.rejectedTitle")}
          titleId="result-title"
          level={3}
        />
      );
    case "gone":
      return (
        <StatusPanel
          tone="neutral"
          title={t("photos.decision.goneTitle")}
          role="alert"
          titleId="result-title"
          level={3}
        >
          <p>{t("photos.decision.gone")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <Link className="secondary-button" href={back} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </StatusPanel>
      );
    case "forbidden":
      return (
        <Refused
          operation="decideCatalogImage"
          scope="action"
          roles={result.roles}
          reference={result.reference}
          titleId="result-title"
          earlier={doubt}
        >
          <Link className="secondary-button" href={back} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </Refused>
      );
    case "conflict":
      return (
        <DecisionEnding
          {...ending}
          problem={review ? { kind: "changed" } : undefined}
          conflict={review ? null : "decided"}
          doubt={result.uncertain}
        />
      );
    case "missing":
    case "unknown":
    case "refused": {
      // Decided since, as the page read again shows: an earlier send in doubt may be the one recorded;
      // with none, the photo's own state says it all.
      if (!review) {
        return doubt ? <DecisionEnding {...ending} problem={undefined} conflict="decided" doubt /> : null;
      }
      return (
        <DecisionEnding
          {...ending}
          problem={
            result.kind === "unknown"
              ? { kind: "unreachable" }
              : result.kind === "refused"
                ? { kind: "refused", reference: result.reference }
                : undefined
          }
          conflict={null}
          doubt={doubt}
        />
      );
    }
  }
}
