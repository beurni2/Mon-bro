"use client";
// Publishing a product's draft (studio §6.3, §14.1; cat §2.3, §3.2, §11; T54, T64, T71; FQ53, FQ78),
// from the API's fresh checks (./steps.ts openPreview):
// - while a check fails that naming probable duplicates doesn't resolve: what there is to correct,
//   each with what to do, the products it clashes with, then what passed; "Vérifier à nouveau" and
//   the draft's editor. Nothing can be published, so nothing offers to;
// - else what the version changes, each probable duplicate to say is another product, the card as
//   buyers and shops will read it, an optional reason, and "Publier la version N".
import Link from "next/link";
import { useState, type ReactNode } from "react";

import type { PublishPreviewBody } from "../../../../../src/api.ts";
import {
  attributesLine,
  blockingChecks,
  checkWords,
  CHECKS,
  conditionsText,
  duplicatesStop,
  entryHref,
  isNameable,
  probableDuplicates,
  versionLine,
  type BlockingCheck,
  type Card,
  type Duplicate,
  type DuplicatesStop,
  type EntryPlace,
  type PublishMissing,
} from "../../../../../src/entries.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { PageHead } from "../../../head.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { sendWith } from "../../../send-with.ts";
import { StatusPanel } from "../../../status.tsx";
import { OperatorLine } from "../../../viewer-access.tsx";
import { ChoiceImage } from "../../photo-choice.tsx";
import { CardPhoto } from "../card-photo.tsx";
import { ChangesList, type Changes } from "./changes.tsx";
import { Doubt, ProblemPanel } from "./problem.tsx";
import type { PreviewState } from "./steps.ts";
import { Target, type Act, type ProductRecord } from "./target.tsx";

interface Step {
  readonly record: ProductRecord;
  readonly place: EntryPlace;
  readonly changes: Changes | null;
  readonly canEdit: boolean;
  readonly state: PreviewState;
  readonly act: Act;
  readonly pending: boolean;
}

/** What to do about a probable duplicate that is the same product: only a published variant can be
 * merged (../../fusion/); any other draft is given up. */
const duplicateBody = (record: ProductRecord) =>
  record.kind === "variant" && record.published !== null
    ? "catalog.entries.preview.duplicateBodyPublished"
    : "catalog.entries.preview.duplicateBody";

/** The product it's about, under the step's title. */
function About({ record }: { readonly record: ProductRecord }) {
  const kind = record.kind === "family" ? "family" : record.generic ? "generic" : "exact";
  return (
    <p>{t("catalog.entries.preview.line", { title: record.title, kind: t(`catalog.entries.kindWord.${kind}`) })}</p>
  );
}

/** What a failed duplicates check asks: an entry the catalog holds, listed; more than one publication
 * names; or a cause the preview lists no entry for. */
const STOP_WORDS = { held: "duplicates", tooMany: "duplicatesTooMany", unlisted: "duplicatesUnlisted" } as const;

export function ChecksView({ record, place, canEdit, state, act, pending }: Step) {
  const { preview } = state;
  const refusedNamed = state.duplicatesRefused === true;
  const blocking = blockingChecks(preview, refusedNamed);
  const stop = duplicatesStop(preview, refusedNamed);
  const passed = CHECKS.filter((check) => preview.checks.some((c) => c.check === check && c.passed));
  const edit = entryHref(record.id, place, "modifier");
  // One of its draft's photos was withdrawn since, and others are left: saved again, it keeps those (ADR-084).
  const photosLeft = (preview.card.images ?? []).length > 0;
  return (
    <>
      <PageHead title={t("catalog.entries.preview.titleBlocked")}>
        <About record={record} />
      </PageHead>
      <div className="record">
        <div className="record-main">
          <ul className="checks" aria-label={t("catalog.entries.preview.titleBlocked")}>
            {blocking.map((check) => (
              <ToCorrect key={check} words={wordsFor(check, stop, photosLeft, record)}>
                {check === "duplicates" ? <Duplicates preview={preview} record={record} /> : null}
                {check === "image" && canEdit ? (
                  <Link className="link-button" href={entryHref(record.id, place, "photo")} prefetch={false}>
                    {t(photosLeft ? "photos.fields.changeTitle" : "photos.fields.addTitle")}
                  </Link>
                ) : null}
              </ToCorrect>
            ))}
          </ul>
          {/* Probable duplicates don't stop it by themselves: they're to examine once the rest is right. */}
          {stop !== null || preview.duplicates.length === 0 ? null : (
            <section className="stack" aria-labelledby="duplicates">
              <h2 id="duplicates">{t("catalog.entries.preview.duplicatesTitle")}</h2>
              <Duplicates preview={preview} record={record} />
            </section>
          )}
          {passed.length === 0 ? null : (
            <section className="stack" aria-labelledby="passed">
              <h2 id="passed">{t("catalog.entries.preview.passedTitle")}</h2>
              <ul className="plain-list">
                {passed.map((check) => (
                  <li key={check}>{checkWords(check)}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("review.actions")}</h2>
          {state.problem !== undefined ? (
            <ProblemPanel
              problem={state.problem}
              step={state.problem.kind === "checks" || state.problem.kind === "stale" ? "publish" : "preview"}
              doubt={state.unanswered !== undefined}
            />
          ) : state.unanswered === undefined ? null : (
            <Doubt step="publish" />
          )}
          <form action={act} className="stack">
            <Target record={record} />
            {/* The reason typed for the publication stays with the checks read again. */}
            <input type="hidden" name="reason" value={state.note} />
            <button type="submit" name="intent" value="again" className="primary" disabled={pending}>
              {t("catalog.entries.preview.again")}
            </button>
            {canEdit ? (
              <Link className="secondary-button" href={edit} prefetch={false}>
                {t("catalog.entries.entry.edit")}
              </Link>
            ) : null}
            <button type="submit" name="intent" value="back" className="link-button" disabled={pending}>
              {t("catalog.entries.preview.back")}
            </button>
          </form>
        </section>
      </div>
    </>
  );
}

/** Which words say what a failed check asks. */
function wordsFor(check: BlockingCheck, stop: DuplicatesStop | null, photosLeft: boolean, record: ProductRecord) {
  if (check === "image") return photosLeft ? "imageLeft" : check;
  if (check !== "duplicates") return check;
  // A general product is told apart by its name alone, and a published product keeps all the rest (T64).
  if (stop === "held" && (record.kind === "family" || record.published !== null)) return "duplicatesName";
  return STOP_WORDS[stop ?? "unlisted"];
}

function ToCorrect({ words, children }: { readonly words: ReturnType<typeof wordsFor>; readonly children: ReactNode }) {
  return (
    <li>
      <h2>{t(`catalog.entries.fix.${words}.title`)}</h2>
      <p>{t(`catalog.entries.fix.${words}.body`)}</p>
      {children}
    </li>
  );
}

/** The products a check lists: those whose name or identity the catalog already holds, which saying
 * it's another product doesn't resolve (FQ78), then the probable duplicates. */
function Duplicates({ preview, record }: { readonly preview: PublishPreviewBody; readonly record: ProductRecord }) {
  const listed = [...preview.duplicates].sort((a, b) => Number(isNameable(a)) - Number(isNameable(b)));
  return listed.length === 0 ? null : (
    <ul className="checks">
      {listed.map((duplicate) => (
        <li key={duplicate.id}>
          <DuplicateLine duplicate={duplicate} />
          <p>{t(isNameable(duplicate) ? duplicateBody(record) : "catalog.entries.preview.heldBody")}</p>
        </li>
      ))}
    </ul>
  );
}

/** A product listed: why, its name, what it is, and its page in another window, this one kept. */
function DuplicateLine({ duplicate }: { readonly duplicate: Duplicate }) {
  const lead = t(
    isNameable(duplicate) ? "catalog.entries.preview.duplicateTitle" : "catalog.entries.preview.heldTitle",
  );
  return (
    <>
      <div className="head-line">
        <h3>{duplicate.title}</h3>
        <p className="badge">{lead}</p>
      </div>
      <p className="secondary">
        {t(`catalog.entries.kindWord.${duplicate.kind === "family" ? "family" : "exact"}`)}{" "}
        <span className="reference">{duplicate.id}</span>
      </p>
      <a className="link-button" href={entryHref(duplicate.id)} target="_blank" rel="noopener noreferrer">
        <span>
          {t("catalog.entries.preview.duplicateOpen")}
          <span className="visually-hidden">
            {" "}
            {duplicate.title} {t("catalog.entries.preview.newWindow")}
          </span>
        </span>
      </a>
    </>
  );
}

function missingText(missing: PublishMissing): string {
  switch (missing.kind) {
    case "checks":
      return t("catalog.entries.problem.checksNamed", { checks: missing.checks.map(checkWords).join("\u00A0· ") });
    case "duplicates":
      return t("catalog.entries.preview.duplicatesMissing");
    case "note":
      return t("catalog.entries.preview.noteTooLong");
  }
}

/** Whether a first publication would leave its prices compared to none, for good: neither a reference nor what one
 * weighs or holds says which product it is (FQ158; cat §9.1), and neither can be added once it's published (T64). */
const uncompared = (card: Card): boolean =>
  card.kind === "variant" && card.model === undefined && card.pack.size === undefined;

export function ReadyView({ record, place, changes, canEdit, state, act, pending }: Step) {
  const { preview } = state;
  const [ticked, setTicked] = useState<readonly string[]>(state.ticked);
  const [note, setNote] = useState(state.note);
  const probable = probableDuplicates(preview);
  return (
    <>
      <PageHead title={t("catalog.entries.preview.titleReady", { number: preview.draft_number })}>
        <About record={record} />
      </PageHead>
      <form action={act} onSubmit={sendWith(act)} className="record">
        <Target record={record} />
        <div className="record-main">
          {changes !== null || !uncompared(preview.card) ? null : (
            <StatusPanel tone="neutral" titleId="uncompared-title" title={t("catalog.entries.preview.uncomparedTitle")}>
              <p>
                {t(record.generic ? "catalog.entries.preview.uncomparedGeneric" : "catalog.entries.preview.uncompared")}
              </p>
              {canEdit ? (
                <Link className="link-button" href={entryHref(record.id, place, "modifier")} prefetch={false}>
                  {t("catalog.entries.entry.edit")}
                </Link>
              ) : null}
            </StatusPanel>
          )}
          {probable.length === 0 ? null : (
            <fieldset className="plain-fieldset stack">
              <legend>
                <h2>{t("catalog.entries.preview.duplicatesTitle")}</h2>
              </legend>
              <p>{t(duplicateBody(record))}</p>
              <ul className="checks">
                {probable.map((duplicate) => (
                  <li key={duplicate.id}>
                    <DuplicateLine duplicate={duplicate} />
                    <label className="choice">
                      <input
                        type="checkbox"
                        name="not_duplicate"
                        value={duplicate.id}
                        checked={ticked.includes(duplicate.id)}
                        onChange={(event) => {
                          const on = event.target.checked;
                          setTicked((before) =>
                            on ? [...before, duplicate.id] : before.filter((id) => id !== duplicate.id),
                          );
                        }}
                      />
                      <span>
                        {t("catalog.entries.preview.notDuplicate")}
                        <span className="visually-hidden"> {duplicate.title}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          <section className="stack" aria-labelledby="changes">
            <h2 id="changes">{t("catalog.entries.entry.changesTitle", { number: preview.draft_number })}</h2>
            {changes === null ? <p>{t("catalog.entries.preview.first")}</p> : <ChangesList changes={changes} />}
          </section>
          <CardPreviews card={preview.card} />
        </div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("catalog.entries.preview.publication")}</h2>
          {state.missing !== undefined ? (
            <StatusPanel
              tone="critical"
              role="alert"
              titleId="problem-title"
              title={t(
                state.unanswered === undefined ? "catalog.entries.problem.publishTitle" : "review.notTakenTitle",
              )}
              level={3}
            >
              <p>{missingText(state.missing)}</p>
              {state.unanswered === undefined ? null : <p className="strong">{t("common.earlier")}</p>}
            </StatusPanel>
          ) : state.problem !== undefined ? (
            <ProblemPanel problem={state.problem} step="publish" doubt={state.unanswered !== undefined} />
          ) : state.unanswered === undefined ? null : (
            <Doubt step="publish" />
          )}
          <div className="stack">
            <ReasonField
              label={t("catalog.entries.preview.noteLabel")}
              help={t("catalog.entries.preview.noteHelp")}
              missing={t("catalog.entries.preview.noteTooLong")}
              value={note}
              required={false}
              invalid={state.missing?.kind === "note"}
              onChange={setNote}
            />
          </div>
          <OperatorLine operation="publishCatalogEntry" effect="access.takesEffect" />
          <div className="actions-row">
            <button type="submit" name="intent" value="publish" className="primary" disabled={pending}>
              {t("catalog.entries.preview.publish", { number: preview.draft_number })}
            </button>
            <button type="submit" name="intent" value="back" className="secondary-button" disabled={pending}>
              {t("catalog.entries.preview.back")}
            </button>
          </div>
        </section>
      </form>
    </>
  );
}

/** The public card as a buyer's catalog result, and as a row of a branch's Mes produits (a family is
 * never registered, so it has the first only, FQ53): the API's card, exactly as it will read. The
 * buttons in them are pictures, not controls. */
function CardPreviews({ card }: { readonly card: Card }) {
  const head = (
    <div className="mediahead">
      <div>
        <h3>{card.title}</h3>
        <p className="secondary">{attributesLine(card.attributes)}</p>
      </div>
      <CardPhoto image={card.image} />
    </div>
  );
  return (
    <section className="stack" aria-labelledby="cards">
      <h2 id="cards">{t("catalog.entries.preview.cardsTitle")}</h2>
      <div className="equalgrid">
        <figure
          className="phonepreview"
          aria-label={t("catalog.entries.preview.previewLabel", { label: t("catalog.entries.preview.buyerLabel") })}
        >
          <div className="card">
            <p className="card-lead">{t("catalog.entries.preview.buyerLabel")}</p>
            {head}
            {card.kind === "variant" ? (
              <>
                <p className="secondary">{versionLine("variant", card)}</p>
                <span className="button-look">{t("catalog.entries.preview.choose")}</span>
              </>
            ) : (
              <>
                {card.variants === undefined ? null : (
                  <p className="secondary">
                    {card.variants.length === 1
                      ? t("catalog.entries.preview.familyVariantsOne")
                      : t("catalog.entries.preview.familyVariantsMany", { count: card.variants.length })}
                  </p>
                )}
                <p className="secondary">{t("catalog.entries.preview.familyNote")}</p>
              </>
            )}
          </div>
        </figure>
        {card.kind === "variant" ? (
          <figure
            className="phonepreview"
            aria-label={t("catalog.entries.preview.previewLabel", { label: t("catalog.entries.preview.shopLabel") })}
          >
            <div className="card">
              <p className="card-lead">{t("catalog.entries.preview.shopLabel")}</p>
              {head}
              <span className="badge">{t("catalog.entries.preview.active")}</span>
              <dl className="rows">
                <div className="row">
                  <dt>{t("catalog.entries.preview.soldAs")}</dt>
                  <dd>{conditionsText(card.conditions) ?? "—"}</dd>
                </div>
                <div className="row">
                  <dt>{t("catalog.entries.preview.availability")}</dt>
                  <dd>{t("catalog.entries.preview.availabilityUnknown")}</dd>
                </div>
              </dl>
              <span className="link-look">
                {t("catalog.entries.preview.manage")}
                <Icon name="chevron" />
              </span>
            </div>
          </figure>
        ) : null}
      </div>
      {/* A list shows the main one alone. */}
      {card.images === undefined || card.images.length < 2 ? null : (
        <div className="stack">
          <p>{t("catalog.entries.preview.allPhotos")}</p>
          <ul className="photo-thumbs">
            {card.images.map(({ id, alt_text: alt, sizes }) => (
              <li key={id}>
                <ChoiceImage url={sizes[0]?.url ?? null} alt={alt} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
