"use client";
// S02 / Photo retirée and its steps (handoff 3's F27; cat §4.3; ADR-046; T6, T13, T51, T54, T72), on
// the page's own step (./steps.ts, through ./actions.ts):
// - the form (built from F27's components; F27 draws the revocation made): the image and the entries
//   that show it now, F27's note that nothing agreed is rewritten; beside them "Motif", "Remplacement"
//   (the labelled placeholder, or an approved image allowed on each entry: src/photos.ts
//   replacementsFor), what a revocation can't undo, the tick that confirms it, and "Retirer l’image";
// - "Image retirée" (F27): the public image withdrawn, each entry that showed it and what it shows
//   now, F27's note, "Action enregistrée" with the reason, "Offres et plans déjà convenus", and
//   "Choisir une image approuvée" to the entry's editor;
// - an image not approved now (revoked meanwhile, perhaps by the operator's own attempt that got no
//   answer), and the refused state (F47): built from components.
// What was typed is the form's own state, kept on every failure (`sendWith`). Focus moves to the title
// when the step changes, to how the last send ended when the form stays, or to the first field a send
// lacked. Enter in a field sends nothing: only the button revokes.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import type { PhotoChoice, PhotoEntry, PhotoKind } from "../../../../../../src/photos.ts";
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
import { ChoiceWords } from "../../photo-choice.tsx";
import { revokeStep } from "./actions.ts";
import type { Result, RevokeState } from "./steps.ts";

/** The image as the page read it, only what the form shows (T9). */
export interface RevokeImage {
  readonly id: string;
  readonly version: number;
  /** Approved (the form), revoked, or any other state (no revocation from here). */
  readonly state: "approved" | "revoked" | "other";
  readonly kind: PhotoKind | null;
  /** "img_x · version 3 · Télésahel 43TS". */
  readonly line: string;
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
    // A replacement refused: the one chosen, which the field says no longer fits.
    const chosen =
      first === "replacement" ? document.querySelector<HTMLInputElement>('input[name="replacement"]:checked') : null;
    (chosen ?? document.getElementById(first === undefined ? "result-title" : TARGETS[first]))?.focus();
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

/** How the last send ended, above the form: nothing for fields it lacked, which are said at each. */
function ResultPanel({
  result,
  image,
  doubt,
}: {
  readonly result: Result;
  readonly image: RevokeImage;
  readonly doubt: boolean;
}) {
  switch (result.kind) {
    case "missing":
      return null;
    case "unknown":
      return (
        <StatusPanel tone="critical" role="alert" titleId="result-title" title={t("photos.revoke.unknownTitle")}>
          <p>{t("photos.revoke.unknown")}</p>
        </StatusPanel>
      );
    case "changed":
      return (
        <StatusPanel tone="neutral" role="alert" titleId="result-title" title={t("photos.revoke.changedTitle")}>
          <p>{t("photos.revoke.changed")}</p>
        </StatusPanel>
      );
    case "gone":
      return (
        <StatusPanel tone="neutral" role="alert" titleId="result-title" title={t("photos.revoke.goneTitle")}>
          <p>{t("photos.image.notFound")}</p>
          <Link className="link-button" href={LIBRARY} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel tone="critical" role="alert" titleId="result-title" title={t("photos.revoke.failedTitle")}>
          {/* With an attempt still in doubt, nothing says it wasn't made: the line by the button says it may have been. */}
          <p>{t(doubt ? "photos.revoke.notTaken" : "common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={imageHref(image.id)} prefetch={false}>
            {t("photos.revoke.toImage")}
          </Link>
        </StatusPanel>
      );
  }
}

/** F27's note: nothing agreed that names the image is rewritten (T72). */
function KeptNote() {
  return (
    <section className="panel status neutral with-icon">
      <Icon name="info" />
      <p>{t("photos.revoke.kept")}</p>
    </section>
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
  const [reason, setReason] = useState(() => typed?.reason ?? "");
  const [replacement, setReplacement] = useState(() => typed?.replacement ?? "");
  const [confirmed, setConfirmed] = useState(() => typed?.confirmed ?? false);
  const [touched, setTouched] = useState(false);
  const result = state.last?.result;
  const missing = (field: RevokeField): boolean => result?.kind === "missing" && result.fields.includes(field);
  const replacementRefused = result?.kind === "missing" && result.replacementRefused === true;
  // The replacements offered: the page's, and the one chosen when the page read again no longer lists
  // it, so the choice the API refused is still the one shown, said refused.
  const offered = replacements ?? [];
  const chosen = replacement === "" || offered.some((choice) => choice.id === replacement) ? null : replacement;
  // A refusal of the image ends the form: nothing more is sent until the page is read again.
  const ended = result?.kind === "gone";
  const reasonInvalid = missing("reason") || (touched && reason.trim() === "");
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={t("photos.revoke.title")} titleRef={titleRef}>
        <p className="secondary">{image.line}</p>
      </PageHead>
      {result === undefined ? null : (
        <ResultPanel result={result} image={image} doubt={state.unanswered !== undefined} />
      )}
      <form action={act} onSubmit={sendWith(act)} onKeyDown={noImplicitSend} className="recordgrid" noValidate>
        <input type="hidden" name="image" value={image.id} />
        <input type="hidden" name="version" value={String(image.version)} />
        <div className="stack">
          <section className="card stack" aria-labelledby="image-title">
            <h2 id="image-title" className="card-lead">
              {t("photos.revoke.imageTitle")}
            </h2>
            {square}
          </section>
          <section className="card stack" aria-labelledby="entries-title">
            <h2 id="entries-title" className="card-lead">
              {t("photos.revoke.entriesTitle")}
            </h2>
            {image.entries.length === 0 ? (
              <p className="secondary">{t("photos.revoke.entriesNone")}</p>
            ) : (
              <>
                <ul className="plain-list">
                  {image.entries.map((entry) => (
                    <li key={entry.id}>
                      <Link className="link-button" href={entryHref(entry.id)} prefetch={false}>
                        {entry.title}
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="secondary">{t("photos.revoke.entriesAfter")}</p>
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
            <div className="decision">
              <ReasonField
                label={t("photos.revoke.reason")}
                help={t("photos.revoke.reasonHelp")}
                missing={t("photos.revoke.missingReason")}
                placeholder={t("photos.revoke.reasonPlaceholder")}
                value={reason}
                required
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
                aria-describedby="replacement-help replacement-error"
              >
                <legend className="card-lead">{t("photos.revoke.replacementLabel")}</legend>
                <label className="choice">
                  <input
                    id="field-replacement"
                    type="radio"
                    name="replacement"
                    value=""
                    checked={replacement === ""}
                    onChange={() => {
                      setReplacement("");
                    }}
                  />
                  <span>
                    <span className="strong block">{t("photos.revoke.replacementNone")}</span>
                    <span className="secondary block">{t("photos.revoke.replacementNoneHelp")}</span>
                  </span>
                </label>
                {chosen === null ? null : (
                  <label className="choice">
                    <input type="radio" name="replacement" value={chosen} checked readOnly />
                    <span className="strong code">{chosen}</span>
                  </label>
                )}
                {offered.map((choice) => (
                  <label key={choice.id} className="choice photochoice">
                    <input
                      type="radio"
                      name="replacement"
                      value={choice.id}
                      checked={replacement === choice.id}
                      onChange={() => {
                        setReplacement(choice.id);
                      }}
                    />
                    <ChoiceWords choice={choice} />
                  </label>
                ))}
                <p id="replacement-help" className="secondary">
                  {replacements === null
                    ? t("photos.revoke.replacementUnread")
                    : more
                      ? `${t("photos.revoke.replacementHelp")} ${t("photos.revoke.replacementMore")}`
                      : t("photos.revoke.replacementHelp")}
                </p>
                <p id="replacement-error" className="field-error" role="alert">
                  {missing("replacement")
                    ? t(replacementRefused ? "photos.revoke.replacementRefused" : "photos.revoke.missingReplacement")
                    : null}
                </p>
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
                  aria-invalid={missing("confirm")}
                  aria-describedby="confirm-error"
                  onChange={(event) => {
                    setConfirmed(event.target.checked);
                  }}
                />
                <span className="strong">{t("photos.revoke.confirm")}</span>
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
          </section>
          <AccessCard operation="revokeCatalogImage" roles={roles} />
          <Link className="text-button centred" href={imageHref(image.id)} prefetch={false}>
            {t("photos.revoke.cancel")}
          </Link>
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
        <p className="secondary">{image.line}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="decided" icon="lock" tone="neutral" title={title}>
            <p>{t(revoked ? "photos.revoke.decidedRevoked" : "photos.revoke.decidedOther")}</p>
            {uncertain ? <p className="strong">{t("photos.revoke.maybeYours")}</p> : null}
          </CircleCard>
        </div>
        <div className="stack">
          <Link className="secondary-button" href={imageHref(image.id)} prefetch={false}>
            {t("photos.revoke.toImage")}
          </Link>
          <Link className="link-button" href={LIBRARY} prefetch={false}>
            {t("photos.image.back")}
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
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={t("photos.revoke.doneTitle")} titleRef={titleRef}>
        <p className="secondary">{line}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="public" icon="photo" tone="warn" title={t("photos.revoke.publicTitle")}>
            <p>{t("photos.revoke.public")}</p>
            {revocation === null ? <p className="secondary">{t("photos.revoke.unread")}</p> : null}
          </CircleCard>
          {revocation === null && image.entries.length > 0 ? (
            // The receipt couldn't be read: the entries the page read before the send, each to check.
            <section className="card stack" aria-labelledby="concerned">
              <h2 id="concerned" className="card-lead">
                {t("photos.revoke.shownBefore")}
              </h2>
              <ul className="plain-list">
                {image.entries.map((entry) => (
                  <li key={entry.id} className="stack">
                    <span id={`entry-${entry.id}`} className="strong">
                      {entry.title}
                    </span>
                    <Link
                      className="link-button"
                      href={`${entryHref(entry.id)}#image`}
                      prefetch={false}
                      aria-describedby={`entry-${entry.id}`}
                    >
                      {t("photos.revoke.choose")}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {revocation === null ? null : (
            <section className="card stack" aria-labelledby="concerned">
              <h2 id="concerned" className="card-lead">
                {t(one === undefined ? "photos.revoke.concernedMany" : "photos.revoke.concernedOne")}
              </h2>
              {entries.length === 0 ? <p className="secondary">{t("photos.revoke.concernedNone")}</p> : null}
              {entries.map((replaced) => {
                const shows = replaced.nowShows === "image" ? kindOf(replaced.imageId) : null;
                return (
                  <div key={replaced.entry.id} className="stack">
                    <div className="mediahead">
                      <div>
                        <h3 id={`entry-${replaced.entry.id}`}>{replaced.entry.title}</h3>
                        <p className="secondary code">{replaced.entry.id}</p>
                      </div>
                      {replaced.nowShows === "placeholder" ? (
                        <CatalogPhoto kind={image.kind ?? "missing"} compact />
                      ) : (
                        <CatalogPhoto kind={shows ?? "missing"} compact />
                      )}
                    </div>
                    <dl className="rows">
                      <div className="row">
                        <dt>{t("photos.revoke.replacedBy")}</dt>
                        <dd className={replaced.nowShows === "image" ? "code" : undefined}>
                          {replaced.nowShows === "image" && replaced.imageId !== null
                            ? t("photos.revoke.imageNamed", { id: replaced.imageId })
                            : t("photos.revoke.placeholder")}
                        </dd>
                      </div>
                    </dl>
                    {replaced.nowShows === "image" ? null : (
                      <p className="secondary">
                        {named === null ? t("photos.revoke.noOther") : t("photos.revoke.pending", { id: named })}
                      </p>
                    )}
                    {one === undefined ? (
                      <Link
                        className="link-button"
                        href={`${entryHref(replaced.entry.id)}#image`}
                        prefetch={false}
                        aria-describedby={`entry-${replaced.entry.id}`}
                      >
                        {t("photos.revoke.choose")}
                      </Link>
                    ) : null}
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
              <p className="kept-text">{revocation.reason}</p>
            </CircleCard>
          )}
          <section className="card" aria-labelledby="agreed">
            <h2 id="agreed">{t("photos.revoke.agreedTitle")}</h2>
            <p>{t("photos.revoke.agreed")}</p>
          </section>
          {one === undefined ? null : (
            <Link className="secondary-button" href={`${entryHref(one.entry.id)}#image`} prefetch={false}>
              {t("photos.revoke.choose")}
            </Link>
          )}
          <Link className="link-button" href={imageHref(revocation?.id ?? image.id)} prefetch={false}>
            {t("photos.revoke.toImage")}
          </Link>
          <Link className="link-button" href={LIBRARY} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </div>
      </div>
    </>
  );
}
