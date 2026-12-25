"use client";
// S02 / Photothèque, withdrawing a photo (studio §6.4, §12, §15; cat §4.3; ADR-046; T6, T13, T51, T54,
// T72), on the page's own step (./steps.ts, through ./actions.ts):
// - the form: the photo and the products that show it now; the reason; what they show in its place, the
//   missing-photo state or an approved photo allowed on each (src/photos.ts replacementsFor; a long
//   list in a box of its own, with a search over it); what a withdrawal can't undo, and the tick that
//   confirms it;
// - a send that got no answer keeps what was sent, no longer to change since the press: the same demand
//   goes again under its key. A replacement refused leaves none chosen, and the tick to make again;
// - "Photo retirée": each product and what it shows now, with the way to choose another photo;
// - a photo not approved now (withdrawn meanwhile, perhaps by the operator's own attempt that got no
//   answer), and the refused state.
// What was typed is the form's own state, kept on every other failure (`sendWith`). Focus moves to the
// title when the step changes, to how the last send ended when the form stays, or to the first field a
// send lacked. Enter in a field sends nothing: only the button withdraws.
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import { entryHref } from "../../../../../../src/entries.ts";
import {
  kindWords,
  LONG_LIST,
  matchingChoices,
  type PhotoChoice,
  type PhotoEntry,
} from "../../../../../../src/photos.ts";
import type { RevokeField } from "../../../../../../src/revocation.ts";
import { t } from "../../../../../../src/strings.ts";
import { useStep } from "../../../../../use-step.ts";
import { Facts, Lines } from "../../../../facts.tsx";
import { Leave } from "../../../../leave.tsx";
import { PageHead } from "../../../../head.tsx";
import { PressKey } from "../../../../press-key.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { sendWith } from "../../../../send-with.ts";
import { ChoiceImage } from "../../photo-choice.tsx";
import { revokeStep } from "./actions.ts";
import type { Result, RevokeState } from "./steps.ts";
import { OperatorLine } from "../../../../viewer-access.tsx";
import { Doing } from "../../../../../interrupted.tsx";

/** The image as the page read it, only what the form shows (T9). */
export interface RevokeImage {
  readonly id: string;
  readonly version: number;
  /** Approved (the form), revoked, or any other state (no revocation from here). */
  readonly state: "approved" | "revoked" | "other";
  /** The entry it's exact for, or the first that shows it; null for neither. */
  readonly entry: string | null;
  /** The entries that show it now. */
  readonly entries: readonly PhotoEntry[];
}

/** The fields in the form's order, so a send lacking several focuses the first one shown. */
const ORDER: readonly RevokeField[] = ["reason", "replacement", "confirm"];
const TARGETS: Readonly<Record<RevokeField, string>> = {
  reason: "field-reason",
  replacement: "field-replacement",
  confirm: "field-confirm",
};
/** Where another image is chosen for a product: its editor (../../../produits/[id]/modifier/page.tsx). */
const chooseHref = (id: string) => `${entryHref(id, undefined, "modifier")}#image`;

/** What tells one step from the next. */
const stepOf = (state: RevokeState, image: RevokeImage): string =>
  state.view === "form" && image.state !== "approved" ? "decided" : state.view;

export function RevokeFlow({
  image,
  square,
  toPhoto,
  library,
  replacements,
  more,
  initial,
}: {
  readonly image: RevokeImage;
  /** The image's square, drawn by the page (./page.tsx). */
  readonly square: ReactNode;
  /** The photo's page, and the library, as they were left. */
  readonly toPhoto: string;
  readonly library: string;
  /** The approved images allowed on every entry, or null when they couldn't be read. */
  readonly replacements: readonly PhotoChoice[] | null;
  /** More approved images than the page read. */
  readonly more: boolean;
  readonly initial: RevokeState;
}) {
  const [state, act, pending] = useStep(revokeStep, initial);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string | null>(null);
  const step = stepOf(state, image);
  useEffect(() => {
    // The page's first state is announced by its own title; focus moves only after a step.
    const before = shown.current;
    shown.current = step;
    if (before === null) return;
    if (before !== step) {
      title.current?.focus();
      return;
    }
    if (state.view !== "form" || state.last === undefined) return;
    const result = state.last.result;
    const first = result.kind === "missing" ? ORDER.find((field) => result.fields.includes(field)) : undefined;
    document.getElementById(first === undefined ? "result-title" : TARGETS[first])?.focus();
  }, [state, step]);

  if (state.view === "revoked") {
    return <RevokedView state={state} image={image} toPhoto={toPhoto} replacements={replacements} titleRef={title} />;
  }
  if (state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} titleRef={title} />
        <Refused
          operation="revokeCatalogImage"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          earlier={state.uncertain === true}
        >
          <Link className="secondary-button" href={toPhoto} prefetch={false}>
            {t("photos.revoke.toImage")}
          </Link>
        </Refused>
      </>
    );
  }
  // Not approved now (the page read it so, or the API answered STATE_CONFLICT): no form.
  if (state.view === "decided" || image.state !== "approved") {
    const uncertain = state.view === "decided" ? state.uncertain === true : state.unanswered !== undefined;
    return <DecidedView image={image} toPhoto={toPhoto} uncertain={uncertain} titleRef={title} />;
  }
  return (
    <FormView
      key={image.id}
      state={state}
      image={image}
      square={square}
      toPhoto={toPhoto}
      library={library}
      replacements={replacements}
      more={more}
      act={act}
      pending={pending}
      titleRef={title}
    />
  );
}

/** How the last send ended, over the form: nothing for fields it lacked, which are said at each. */
function ResultPanel({
  result,
  doubt,
  library,
}: {
  readonly result: Result;
  /** An earlier send got no answer. */
  readonly doubt: boolean;
  readonly library: string;
}) {
  const panel = (tone: "neutral" | "critical", title: string, body: ReactNode) => (
    <StatusPanel tone={tone} role="alert" titleId="result-title" title={title}>
      {body}
    </StatusPanel>
  );
  switch (result.kind) {
    case "missing":
      return null;
    case "unknown":
      return panel("neutral", t("photos.revoke.unknownTitle"), <p>{t("photos.revoke.unknown")}</p>);
    case "changed":
      return panel(
        "neutral",
        t("photos.revoke.changedTitle"),
        <p>{t(doubt ? "photos.revoke.changedInDoubt" : "photos.revoke.changed")}</p>,
      );
    case "gone":
      return panel(
        "neutral",
        t("photos.revoke.goneTitle"),
        <>
          <p>{t("photos.image.notFound")}</p>
          <Link className="secondary-button" href={library} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </>,
      );
    case "refused":
      return panel(
        "critical",
        t(doubt ? "review.notTakenTitle" : "photos.revoke.failedTitle"),
        <>
          {doubt ? <p className="strong">{t("photos.revoke.maybeDone")}</p> : <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </>,
      );
  }
}

/** A replacement offered: its smallest derivative from the storage origin alone, or an empty square,
 * the product it shows, its kind and its id, which tells two photos of one product apart. */
function ReplacementChoice({
  choice,
  checked,
  locked,
  onChoose,
}: {
  readonly choice: PhotoChoice;
  readonly checked: boolean;
  readonly locked: boolean;
  readonly onChoose: () => void;
}) {
  return (
    <label className="choice photochoice">
      <input
        type="radio"
        name="replacement"
        value={choice.id}
        checked={checked}
        aria-disabled={locked}
        onChange={onChoose}
      />
      <ChoiceImage choice={choice} size={64} />
      <span>
        <span className="block">{choice.entry ?? t("photos.library.noProduct")}</span>
        <span className="block secondary code">
          {t("photos.choice.line", { kind: kindWords(choice.kind), entry: choice.id })}
        </span>
      </span>
    </label>
  );
}

/** Enter in a field submits the form with its button: not here. */
const noImplicitSend = (event: KeyboardEvent<HTMLFormElement>) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
};

function FormView({
  state,
  image,
  square,
  toPhoto,
  library,
  replacements,
  more,
  act,
  pending,
  titleRef,
}: {
  readonly state: Extract<RevokeState, { view: "form" }>;
  readonly image: RevokeImage;
  readonly square: ReactNode;
  readonly toPhoto: string;
  readonly library: string;
  readonly replacements: readonly PhotoChoice[] | null;
  readonly more: boolean;
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const typed = state.last?.typed;
  const result = state.last?.result;
  const replacementRefused = result?.kind === "missing" && result.replacementRefused === true;
  const [reason, setReason] = useState(() => typed?.reason ?? "");
  // The replacement chosen: "" for the placeholder, null for none, as after one refused.
  const [replacement, setReplacement] = useState<string | null>(() =>
    replacementRefused ? null : typed === undefined ? "" : typed.replacement,
  );
  const [confirmed, setConfirmed] = useState(() => !replacementRefused && (typed?.confirmed ?? false));
  const [touched, setTouched] = useState(false);
  const [search, setSearch] = useState("");
  // A replacement refused is chosen no more, nor replaced by the placeholder on its own, and the tick
  // that confirmed it is made again (F57). A send without an answer puts back what it held, whatever
  // was changed meanwhile: that is what goes again (F56; adjusting state during render, React's own
  // pattern).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (replacementRefused) {
      setReplacement(null);
      setConfirmed(false);
    } else if (result?.kind === "unknown" && typed !== undefined) {
      setReason(typed.reason);
      setReplacement(typed.replacement);
      setConfirmed(typed.confirmed);
    }
  }
  const missing = (field: RevokeField): boolean => result?.kind === "missing" && result.fields.includes(field);
  const offered = replacements ?? [];
  // The one chosen when the page, read again, no longer lists it: still shown, so what will be sent is.
  const listedNow = replacement === null || replacement === "" || offered.some((choice) => choice.id === replacement);
  const long = offered.length > LONG_LIST;
  const listed = long ? matchingChoices(offered, search, replacement) : offered;
  // Said even while the one chosen stays listed: it's there because it's chosen, not found.
  const unmatched = long && matchingChoices(offered, search, null).length === 0;
  // On its way, or without an answer: what was sent stays as it is, so the retry is the same demand
  // (F56; T54).
  const locked = pending || result?.kind === "unknown";
  const choose = (id: string) => {
    if (!locked) setReplacement(id);
  };
  // A refusal of the image ends the form: nothing more is sent until the page is read again.
  const ended = result?.kind === "gone";
  const reasonInvalid = missing("reason") || (touched && reason.trim() === "");
  return (
    <>
      <PageHead title={t("photos.revoke.title")} titleRef={titleRef} />
      <form action={act} onSubmit={sendWith(act)} onKeyDown={noImplicitSend} className="edit-form" noValidate>
        <PressKey />
        <input type="hidden" name="image" value={image.id} />
        <input type="hidden" name="version" value={String(image.version)} />
        {result === undefined ? null : (
          <ResultPanel result={result} doubt={state.unanswered !== undefined} library={library} />
        )}
        <div className="photo-facts">
          {square}
          <Facts
            facts={[
              // Said once: not again when it's among the products below.
              image.entries.some((entry) => entry.title === image.entry)
                ? null
                : { label: t("photos.image.kind"), value: image.entry ?? t("photos.library.noProduct") },
              {
                label: t("photos.image.usedBy"),
                value:
                  image.entries.length === 0
                    ? t("photos.image.usedByNone")
                    : image.entries.map((entry) => (
                        <Link key={entry.id} className="link-button block" href={entryHref(entry.id)} prefetch={false}>
                          {entry.title}
                        </Link>
                      )),
              },
            ]}
          />
        </div>
        <div className="stack">
          <ReasonField
            label={t("photos.revoke.reason")}
            help={t("photos.revoke.reasonHelp")}
            missing={t("photos.revoke.missingReason")}
            value={reason}
            required
            readOnly={locked}
            invalid={reasonInvalid}
            onChange={setReason}
            onBlur={() => {
              setTouched(true);
            }}
          />
        </div>
        {image.entries.length === 0 ? null : (
          <fieldset
            className="choices"
            aria-invalid={missing("replacement")}
            aria-describedby="replacement-error replacement-help"
          >
            <legend>{t("photos.revoke.replacementLabel")}</legend>
            {/* The form offered the choice: none made is no choice, never the missing-photo state. */}
            <input type="hidden" name="asked" value="yes" />
            <p id="replacement-help" className="secondary">
              {t(replacements === null ? "photos.revoke.replacementUnread" : "photos.revoke.replacementHelp")}
              {replacements !== null && more ? ` ${t("photos.revoke.replacementMore")}` : null}
            </p>
            <p id="replacement-error" className="field-error" role="alert">
              {missing("replacement")
                ? t(replacementRefused ? "photos.revoke.replacementRefused" : "photos.revoke.missingReplacement")
                : null}
            </p>
            <label className="choice helped">
              <input
                id="field-replacement"
                type="radio"
                name="replacement"
                value=""
                checked={replacement === ""}
                aria-disabled={locked}
                onChange={() => {
                  choose("");
                }}
              />
              <span>
                <span className="block">{t("photos.revoke.replacementNone")}</span>
                <span className="secondary block">{t("photos.revoke.replacementNoneHelp")}</span>
              </span>
            </label>
            {listedNow ? null : (
              <label className="choice">
                <input type="radio" name="replacement" value={replacement} checked readOnly />
                <span className="code">{replacement}</span>
              </label>
            )}
            {long ? (
              <div className="fieldbox">
                <label htmlFor="replacement-q">{t("photos.revoke.replacementSearch")}</label>
                <input
                  id="replacement-q"
                  type="search"
                  className="text-input"
                  maxLength={100}
                  autoComplete="off"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                  }}
                />
              </div>
            ) : null}
            {offered.length === 0 ? null : (
              <div className={long ? "replacement-list long-list" : undefined}>
                <p role="status">{unmatched ? t("photos.revoke.replacementUnmatched") : null}</p>
                {listed.map((choice) => (
                  <ReplacementChoice
                    key={choice.id}
                    choice={choice}
                    checked={replacement === choice.id}
                    locked={locked}
                    onChoose={() => {
                      choose(choice.id);
                    }}
                  />
                ))}
              </div>
            )}
          </fieldset>
        )}
        <div>
          <p>{t("photos.revoke.warning")}</p>
          <label className="choice">
            <input
              id="field-confirm"
              type="checkbox"
              name="confirm"
              value="yes"
              checked={confirmed}
              aria-disabled={locked}
              aria-invalid={missing("confirm")}
              aria-describedby="confirm-error"
              onChange={(event) => {
                if (!locked) setConfirmed(event.target.checked);
              }}
            />
            <span>{t("photos.revoke.confirm")}</span>
          </label>
          <p id="confirm-error" className="field-error" role="alert">
            {missing("confirm") ? t("photos.revoke.missingConfirm") : null}
          </p>
        </div>
        {/* Said once: the result's panel says it for these. */}
        {state.unanswered !== undefined && result?.kind !== "unknown" && result?.kind !== "refused" ? (
          <p className="strong" role="status">
            {t("photos.revoke.maybeDone")}
          </p>
        ) : null}
        <div className="stack">
          <OperatorLine operation="revokeCatalogImage" />
          <div className="actions-row">
            <button type="submit" className="primary" disabled={pending || ended}>
              <Doing pending={pending} busy={t("photos.revoke.sending")}>
                {t("photos.revoke.submit")}
              </Doing>
            </button>
            <Leave
              href={toPhoto}
              pending={pending}
              words={state.unanswered === undefined ? null : t("photos.revoke.toImage")}
            />
          </div>
        </div>
      </form>
    </>
  );
}

/** The photo takes no withdrawal from here: withdrawn meanwhile (perhaps by the operator's own attempt
 * that got no answer), or never approved. */
function DecidedView({
  image,
  toPhoto,
  uncertain,
  titleRef,
}: {
  readonly image: RevokeImage;
  readonly toPhoto: string;
  readonly uncertain: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const revoked = image.state === "revoked";
  return (
    <>
      <PageHead
        title={t(revoked ? "photos.revoke.decidedRevokedTitle" : "photos.revoke.decidedOtherTitle")}
        titleRef={titleRef}
      />
      <p>{t(revoked ? "photos.revoke.decidedRevoked" : "photos.revoke.decidedOther")}</p>
      {uncertain ? <p className="strong">{t("photos.revoke.maybeYours")}</p> : null}
      <Link className="secondary-button" href={toPhoto} prefetch={false}>
        {t("photos.revoke.toImage")}
      </Link>
    </>
  );
}

/** "Photo retirée": the withdrawal as the API answered it, and what each product shows now. */
function RevokedView({
  state,
  image,
  toPhoto,
  replacements,
  titleRef,
}: {
  readonly state: Extract<RevokeState, { view: "revoked" }>;
  readonly image: RevokeImage;
  readonly toPhoto: string;
  readonly replacements: readonly PhotoChoice[] | null;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { revocation, named, at } = state;
  // The replacement's kind, as the page offered it; none when it wasn't among them.
  const kindOf = (id: string | null) => replacements?.find((choice) => choice.id === id)?.kind ?? null;
  const nowShown = (nowShows: "image" | "placeholder", id: string | null): readonly string[] => {
    if (nowShows === "placeholder") {
      return [t("photos.revoke.placeholder"), ...(named === null ? [] : [t("photos.revoke.pending")])];
    }
    const kind = kindOf(id);
    return [
      t(
        kind === null
          ? "photos.revoke.replaced"
          : kind === "exact"
            ? "photos.revoke.replacedExact"
            : "photos.revoke.replacedRepresentative",
      ),
    ];
  };
  // The receipt couldn't be read: the products the page read before the send, each to check.
  const products =
    revocation === null
      ? image.entries.map((entry) => ({ entry, now: null }))
      : revocation.entries.map((one) => ({ entry: one.entry, now: nowShown(one.nowShows, one.imageId) }));
  const list = t(revocation === null ? "photos.revoke.shownBefore" : "photos.revoke.nowTitle");
  return (
    <>
      <PageHead title={t("photos.revoke.doneTitle")} titleRef={titleRef}>
        {revocation === null || at === null ? null : (
          <p className="secondary">
            {t("photos.image.byWhen", { who: revocation.by ?? t("photos.image.team"), when: at })}
          </p>
        )}
      </PageHead>
      <p>{t(revocation === null ? "photos.revoke.unread" : "photos.revoke.done")}</p>
      {products.length === 0 ? null : (
        <section className="stack" aria-labelledby="products-title">
          <h2 id="products-title">{list}</h2>
          <table className="datatable worklist" aria-label={list}>
            <thead>
              <tr>
                <th scope="col">{t("photos.revoke.colProduct")}</th>
                {revocation === null ? null : <th scope="col">{t("photos.revoke.colNow")}</th>}
                <th scope="col">
                  <span className="visually-hidden">{t("photos.revoke.colAction")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {products.map(({ entry, now }) => (
                <tr key={entry.id}>
                  <th scope="row">{entry.title}</th>
                  {now === null ? null : (
                    <td data-label={t("photos.revoke.colNow")}>
                      <Lines lines={now} />
                    </td>
                  )}
                  <td className="open">
                    <Link className="link-button" href={chooseHref(entry.id)} prefetch={false}>
                      <span>
                        {t("photos.revoke.choose")}
                        <span className="visually-hidden"> {entry.title}</span>
                      </span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <Link className="secondary-button" href={toPhoto} prefetch={false}>
        {t("photos.revoke.toImage")}
      </Link>
    </>
  );
}
