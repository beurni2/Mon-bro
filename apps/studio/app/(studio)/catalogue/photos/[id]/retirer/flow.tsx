"use client";
// S02 / Retirer une image and Photo retirée (handoff 4's part 7, F55 to F58 and R06 to R09; handoff
// 3's F27; cat §4.3; ADR-046; T6, T13, T51, T54, T72), on the page's own step (./steps.ts, through
// ./actions.ts):
// - the form (F55): the image and the entries that show it now, the note that nothing agreed is
//   rewritten; beside them "Motif", "Remplacement" (the labelled placeholder, or an approved image
//   allowed on each entry: src/photos.ts replacementsFor; a long list in a box of its own, with a
//   search over it, R06), what a revocation can't undo, the tick that confirms it, and "Retirer
//   l’image";
// - a send that got no answer (F56) keeps what was sent, no longer to change since the press: the same
//   demand goes again under its key. A replacement refused (F57) leaves none chosen, and the tick to make again;
// - "Image retirée" (F27; R08 when several entries showed it): the public image withdrawn, each entry
//   and what it shows now, the note, "Action enregistrée" with the reason, "Offres et plans déjà
//   convenus", and "Choisir une image approuvée" to each entry's editor;
// - an image not approved now (F58: revoked meanwhile, perhaps by the operator's own attempt that got
//   no answer), and the refused state (F47 of handoff 2).
// What was typed is the form's own state, kept on every other failure (`sendWith`). Focus moves to the
// title when the step changes, to how the last send ended when the form stays, or to the first field a
// send lacked. Enter in a field sends nothing: only the button revokes.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import {
  kindWords,
  LONG_LIST,
  matchingChoices,
  type PhotoChoice,
  type PhotoEntry,
  type PhotoKind,
} from "../../../../../../src/photos.ts";
import type { RevokeField } from "../../../../../../src/revocation.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/strings.ts";
import { Icon } from "../../../../../icons.tsx";
import { AccessCard } from "../../../../access.tsx";
import { CircleCard } from "../../../../circle-card.tsx";
import { PageHead } from "../../../../head.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { sendWith } from "../../../produits/[id]/flow.tsx";
import { CatalogPhoto } from "../../../produits/catalog-photo.tsx";
import { revokeStep } from "./actions.ts";
import type { Result, RevokeState } from "./steps.ts";

/** The image as the page read it, only what the form shows (T9). */
export interface RevokeImage {
  readonly id: string;
  readonly version: number;
  /** Approved (the form), revoked, or any other state (no revocation from here). */
  readonly state: "approved" | "revoked" | "other";
  readonly kind: PhotoKind | null;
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

const SECTION = () => t("catalog.section");
const LIBRARY = "/catalogue/photos";
const imageHref = (id: string) => `${LIBRARY}/${encodeURIComponent(id)}`;
const entryHref = (id: string) => `/catalogue/produits/${encodeURIComponent(id)}`;

/** What tells one step from the next. */
const stepOf = (state: RevokeState, image: RevokeImage): string =>
  state.view === "form" && image.state !== "approved" ? "decided" : state.view;

export function RevokeFlow({
  image,
  square,
  replacements,
  more,
  badge,
  roles,
  initial,
}: {
  readonly image: RevokeImage;
  /** The image's square, drawn by the page (./page.tsx). */
  readonly square: ReactNode;
  /** The approved images allowed on every entry, or null when they couldn't be read. */
  readonly replacements: readonly PhotoChoice[] | null;
  /** More approved images than the page read. */
  readonly more: boolean;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  readonly initial: RevokeState;
}) {
  const [state, act, pending] = useActionState(revokeStep, initial);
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
    return <RevokedView state={state} image={image} replacements={replacements} badge={badge} titleRef={title} />;
  }
  if (state.view === "refused") {
    return (
      <>
        <PageHead section={SECTION()} badge={badge} title={t("refused.title")} titleRef={title} />
        <Refused operation="revokeCatalogImage" scope="action" roles={state.roles} reference={state.reference}>
          <Link className="secondary-button" href={imageHref(image.id)} prefetch={false}>
            {t("photos.revoke.toImage")}
          </Link>
        </Refused>
      </>
    );
  }
  // Not approved now (the page read it so, or the API answered STATE_CONFLICT): no form.
  if (state.view === "decided" || image.state !== "approved") {
    const uncertain = state.view === "decided" ? state.uncertain === true : state.unanswered !== undefined;
    return <DecidedView image={image} uncertain={uncertain} badge={badge} titleRef={title} />;
  }
  return (
    <FormView
      key={image.id}
      state={state}
      image={image}
      square={square}
      replacements={replacements}
      more={more}
      badge={badge}
      roles={roles}
      act={act}
      pending={pending}
      titleRef={title}
    />
  );
}

/** How the last send ended, first in the form's card (F56): nothing for fields it lacked, which are
 * said at each. */
function ResultPanel({ result, doubt }: { readonly result: Result; readonly doubt: boolean }) {
  switch (result.kind) {
    case "missing":
      return null;
    case "unknown":
      return (
        <StatusPanel
          tone="critical"
          icon="clock"
          role="alert"
          titleId="result-title"
          title={t("photos.revoke.unknownTitle")}
        >
          <p>{t("photos.revoke.unknown")}</p>
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          role="alert"
          titleId="result-title"
          title={t("photos.revoke.changedTitle")}
        >
          <p>{t("photos.revoke.changed")}</p>
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel
          tone="neutral"
          icon="info"
          role="alert"
          titleId="result-title"
          title={t("photos.revoke.goneTitle")}
        >
          <p>{t("photos.image.notFound")}</p>
          <Link className="secondary-button wide" href={LIBRARY} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          role="alert"
          titleId="result-title"
          title={t("photos.revoke.failedTitle")}
        >
          {/* With an attempt still in doubt, nothing says it wasn't made: the line by the button says it may have been. */}
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
  }
}

/** F27's and F55's note: nothing agreed that names the image is rewritten (T72). */
function KeptNote() {
  return (
    <section className="panel status neutral with-icon">
      <Icon name="lock" />
      <p>{t("photos.revoke.kept")}</p>
    </section>
  );
}

/** A replacement offered, a box of its own with the image under its words (F55): its smallest
 * derivative from the storage origin alone, or an empty square; a plain `img`, as the library's
 * squares (../../photo-square.tsx). */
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
    <label className="choice choice-card replacement">
      <input
        type="radio"
        name="replacement"
        value={choice.id}
        checked={checked}
        aria-disabled={locked}
        onChange={onChoose}
      />
      <span className="stack">
        <span className="code">
          {choice.entry === null
            ? t("photos.choice.line", { kind: choice.id, entry: kindWords(choice.kind) })
            : t("photos.choice.line", {
                kind: t("photos.choice.line", { kind: choice.id, entry: kindWords(choice.kind) }),
                entry: choice.entry,
              })}
        </span>
        {choice.thumb === null ? (
          <span className="thumb" aria-hidden="true">
            <Icon name="photo" />
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="choicethumb"
            src={choice.thumb.url}
            alt={choice.thumb.alt}
            width={120}
            height={120}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
          />
        )}
      </span>
    </label>
  );
}

/** Enter in a field submits the form with its button, "Retirer l’image": not here. */
const noImplicitSend = (event: KeyboardEvent<HTMLFormElement>) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
};

function FormView({
  state,
  image,
  square,
  replacements,
  more,
  badge,
  roles,
  act,
  pending,
  titleRef,
}: {
  readonly state: Extract<RevokeState, { view: "form" }>;
  readonly image: RevokeImage;
  readonly square: ReactNode;
  readonly replacements: readonly PhotoChoice[] | null;
  readonly more: boolean;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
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
      <PageHead section={SECTION()} badge={badge} title={t("photos.revoke.title")} titleRef={titleRef}>
        <p className="secondary">{t("photos.image.line", { id: image.id, number: image.version })}</p>
      </PageHead>
      <form action={act} onSubmit={sendWith(act)} onKeyDown={noImplicitSend} className="recordgrid" noValidate>
        <input type="hidden" name="image" value={image.id} />
        <input type="hidden" name="version" value={String(image.version)} />
        <div className="stack">
          <section className="card stack" aria-labelledby="image-title">
            <h2 id="image-title">{t("photos.revoke.imageTitle")}</h2>
            {square}
            {image.entry === null ? null : <h3>{image.entry}</h3>}
          </section>
          <section className="card stack" aria-labelledby="entries-title">
            <h2 id="entries-title">{t("photos.revoke.entriesTitle")}</h2>
            {image.entries.length === 0 ? (
              <p>{t("photos.revoke.entriesNone")}</p>
            ) : (
              <>
                <ul className="plain-list ruled">
                  {image.entries.map((entry) => (
                    <li key={entry.id}>
                      <Link className="link-button" href={entryHref(entry.id)} prefetch={false}>
                        {entry.title}
                      </Link>
                      <p className="secondary code">{entry.id}</p>
                    </li>
                  ))}
                </ul>
                <p>{t("photos.revoke.entriesAfter")}</p>
              </>
            )}
          </section>
          <KeptNote />
        </div>
        <div className="stack">
          <section className="card stack" aria-labelledby="revoke-actions">
            <h2 id="revoke-actions" className="visually-hidden">
              {t("photos.revoke.actions")}
            </h2>
            {result === undefined ? null : <ResultPanel result={result} doubt={state.unanswered !== undefined} />}
            <div className="decision">
              <ReasonField
                label={t("photos.revoke.reason")}
                help={t("photos.revoke.reasonHelp")}
                missing={t("photos.revoke.missingReason")}
                placeholder={t("photos.revoke.reasonPlaceholder")}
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
                <legend className="legend-title">{t("photos.revoke.replacementLabel")}</legend>
                {/* The form offered the choice: none made is no choice, never the placeholder. */}
                <input type="hidden" name="asked" value="yes" />
                <p id="replacement-error" className="field-error" role="alert">
                  {missing("replacement")
                    ? t(replacementRefused ? "photos.revoke.replacementRefused" : "photos.revoke.missingReplacement")
                    : null}
                </p>
                {long ? (
                  <div className="field">
                    <label htmlFor="replacement-q" className="field-label">
                      {t("photos.revoke.replacementSearch")}
                    </label>
                    <input
                      id="replacement-q"
                      type="search"
                      className="search-input"
                      maxLength={100}
                      autoComplete="off"
                      placeholder={t("photos.revoke.replacementSearchPlaceholder")}
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value);
                      }}
                    />
                  </div>
                ) : null}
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
                  <label className="choice choice-card">
                    <input type="radio" name="replacement" value={replacement} checked readOnly />
                    <span className="code">{replacement}</span>
                  </label>
                )}
                {offered.length === 0 ? null : (
                  <div className={long ? "replacement-list long-list" : "replacement-list"}>
                    <p className="secondary" role="status">
                      {unmatched ? t("photos.revoke.replacementUnmatched") : null}
                    </p>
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
                <p id="replacement-help" className="secondary">
                  {t(replacements === null ? "photos.revoke.replacementUnread" : "photos.revoke.replacementHelp")}
                </p>
                {replacements !== null && more ? (
                  <p className="secondary">{t("photos.revoke.replacementMore")}</p>
                ) : null}
              </fieldset>
            )}
            <CircleCard id="warning" icon="warning" tone="warn" title={t("photos.revoke.warningTitle")}>
              <p>{t("photos.revoke.warning")}</p>
            </CircleCard>
            <div className="field">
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
            {state.unanswered !== undefined && result?.kind !== "unknown" ? (
              <p className="strong" role="status">
                {t("photos.revoke.maybeDone")}
              </p>
            ) : null}
            <button type="submit" className="primary wide-button" disabled={pending || ended}>
              {pending ? t("photos.revoke.sending") : t("photos.revoke.submit")}
            </button>
            <Link className="link-button centred-link" href={imageHref(image.id)} prefetch={false}>
              {t("photos.revoke.cancel")}
            </Link>
          </section>
          <AccessCard operation="revokeCatalogImage" roles={roles} />
        </div>
      </form>
    </>
  );
}

/** The image takes no revocation from here: revoked meanwhile (perhaps by the operator's own attempt
 * that got no answer), or never approved. */
function DecidedView({
  image,
  uncertain,
  badge,
  titleRef,
}: {
  readonly image: RevokeImage;
  readonly uncertain: boolean;
  readonly badge: string | null;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const revoked = image.state === "revoked";
  const title = t(revoked ? "photos.revoke.decidedRevokedTitle" : "photos.revoke.decidedOtherTitle");
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={title} titleRef={titleRef}>
        <p className="secondary code">{image.id}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="decided" icon="info" tone="neutral" title={title}>
            <p>{t(revoked ? "photos.revoke.decidedRevoked" : "photos.revoke.decidedOther")}</p>
            {uncertain ? <p className="strong">{t("photos.revoke.maybeYours")}</p> : null}
          </CircleCard>
        </div>
        <div className="stack">
          <Link className="secondary-button" href={imageHref(image.id)} prefetch={false}>
            {t("photos.revoke.toImage")}
          </Link>
        </div>
      </div>
    </>
  );
}

/** "Image retirée" (F27): the revocation as the API answered it. */
function RevokedView({
  state,
  image,
  replacements,
  badge,
  titleRef,
}: {
  readonly state: Extract<RevokeState, { view: "revoked" }>;
  readonly image: RevokeImage;
  readonly replacements: readonly PhotoChoice[] | null;
  readonly badge: string | null;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { revocation, named, at } = state;
  const line = t("photos.image.line", {
    id: revocation?.id ?? image.id,
    number: revocation?.version ?? image.version,
  });
  const entries = revocation?.entries ?? [];
  const one = entries.length === 1 ? entries[0] : undefined;
  // The replacement's kind, as the page offered it; none when it wasn't among them.
  const kindOf = (id: string | null) => replacements?.find((choice) => choice.id === id)?.kind ?? null;
  // Several entries (R08): what became of the image across the page, each entry in a box of its own
  // with its way to another image. One (F27): beside its missing photo, the way among the actions.
  const many = entries.length > 1;
  const withdrawn = (
    <CircleCard id="public" icon="photo" tone="warn" title={t("photos.revoke.publicTitle")}>
      <p>{t("photos.revoke.public")}</p>
      {revocation === null ? <p className="secondary">{t("photos.revoke.unread")}</p> : null}
    </CircleCard>
  );
  const chooseAnother = (entry: string) => (
    <Link
      id={`choose-${entry}`}
      className="secondary-button"
      href={`${entryHref(entry)}#image`}
      prefetch={false}
      aria-labelledby={`choose-${entry} entry-${entry}`}
    >
      {t("photos.revoke.choose")}
    </Link>
  );
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={t("photos.revoke.doneTitle")} titleRef={titleRef}>
        <p className="secondary">{line}</p>
      </PageHead>
      {many ? withdrawn : null}
      <div className="recordgrid">
        <div className="stack">
          {many ? null : withdrawn}
          {revocation === null && image.entries.length > 0 ? (
            // The receipt couldn't be read: the entries the page read before the send, each to check.
            <section className="card stack" aria-labelledby="concerned">
              <h2 id="concerned">{t("photos.revoke.shownBefore")}</h2>
              {image.entries.map((entry) => (
                <div key={entry.id} className="inset-card">
                  <h3 id={`entry-${entry.id}`}>{entry.title}</h3>
                  <p className="secondary code">{entry.id}</p>
                  {chooseAnother(entry.id)}
                </div>
              ))}
            </section>
          ) : null}
          {revocation === null ? null : (
            <section className="card stack" aria-labelledby="concerned">
              <h2 id="concerned">
                {t(one === undefined ? "photos.revoke.concernedMany" : "photos.revoke.concernedOne")}
              </h2>
              {entries.length === 0 ? <p>{t("photos.revoke.concernedNone")}</p> : null}
              {entries.map((replaced) => {
                const replacedByImage = replaced.nowShows === "image";
                const names = (
                  <div>
                    <h3 id={`entry-${replaced.entry.id}`}>{replaced.entry.title}</h3>
                    <p className="secondary code">{replaced.entry.id}</p>
                  </div>
                );
                return (
                  <div key={replaced.entry.id} className={many ? "inset-card" : "stack"}>
                    {many ? (
                      names
                    ) : (
                      <div className="mediahead">
                        {names}
                        <CatalogPhoto
                          kind={(replacedByImage ? kindOf(replaced.imageId) : image.kind) ?? "missing"}
                          compact
                        />
                      </div>
                    )}
                    <dl className="rows">
                      <div className="row">
                        <dt>{t("photos.revoke.replacedBy")}</dt>
                        <dd className={replacedByImage ? "code" : undefined}>
                          {replacedByImage && replaced.imageId !== null
                            ? t("photos.revoke.imageNamed", { id: replaced.imageId })
                            : t("photos.revoke.placeholder")}
                        </dd>
                      </div>
                    </dl>
                    {replacedByImage || (many && named === null) ? null : (
                      <p className="secondary">
                        {named === null ? t("photos.revoke.noOther") : t("photos.revoke.pending", { id: named })}
                      </p>
                    )}
                    {many ? chooseAnother(replaced.entry.id) : null}
                  </div>
                );
              })}
            </section>
          )}
          <KeptNote />
        </div>
        <div className="stack">
          {revocation === null ? null : (
            <CircleCard id="recorded" icon="check" tone="confirmed" title={t("photos.revoke.recordedTitle")}>
              <p className="secondary">
                {revocation.by === null || at === null
                  ? (at ?? "")
                  : t("photos.revoke.recordedBy", { who: revocation.by, when: at })}
              </p>
              <p className="kept-text">{t("photos.image.reasonLine", { reason: revocation.reason })}</p>
            </CircleCard>
          )}
          <CircleCard id="agreed" icon="lock" tone="neutral" title={t("photos.revoke.agreedTitle")}>
            <p>{t("photos.revoke.agreed")}</p>
          </CircleCard>
          {one === undefined ? null : (
            <Link className="secondary-button" href={`${entryHref(one.entry.id)}#image`} prefetch={false}>
              {t("photos.revoke.choose")}
            </Link>
          )}
          <Link className="link-button centred-link" href={imageHref(revocation?.id ?? image.id)} prefetch={false}>
            {t("photos.revoke.toImage")}
          </Link>
          <Link className="link-button centred-link" href={LIBRARY} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </div>
      </div>
    </>
  );
}
