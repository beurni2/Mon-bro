"use client";
// S02 / Proposition and its steps (cat §6.1, §6.2; spec §6, §19; ux §19, §27; FQ33, FQ54, FQ79), built
// from handoff 3's F28 and F30 to F33 and handoff 2's F34, and rebuilt from handoff 4's part 7 F01 to
// F11 in slice 6.3a:
// - the head (F01): the proposal and its shop, its status and its version as badges;
// - the proposal (F01 to F06): the product as it stands after the shop's latest answer, its identity
//   and its attributes in two lines, then its category by name, brand, model, barcode, pack and the
//   condition sold as rows, and the original as sent in one line when the shop corrected it; its
//   reference photos as private evidence, each in its dashed box (T14, T71), or the labelled
//   missing-photo state (FQ19); the shop's consent to its registration on approval (cat §6.2); the
//   shop's note; Studio's requests and the shop's answers, each a card that folds; the other waiting
//   submissions of its duplicate group (Studio's alone) and the catalog's variants that may be the
//   same; "Poursuivre la revue" while it waits for Studio, for an administrator, or "Actualiser" when
//   the API gave no version (F06); once decided (F05), the decision as the API recorded it, with
//   whether Studio found it as described (FQ79) and the registration, then who recorded it;
// - its four decisions through decideCatalogSubmission (slice 4b): "Préparer une nouvelle variante"
//   approves it as the published variant Studio made for it (F07, F08; R10 when the variant prepared
//   can't be chosen), "Rattacher à une entrée" (F32) matches it to an existing one, each with "Même
//   identité et même état que la proposition" (FQ79: the operator ticks it, never by default; F10
//   says beside it when a change unticked it) and a note the shop never reads; "Demander des
//   informations" (F28) with the message the shop reads and Studio's own note; "Refuser avec un
//   motif" (F34) with the reason the shop reads, which says what's missing (FQ33); what went wrong
//   over the step (F10), a variant refused at its field (F11);
// - "Décision catalogue enregistrée" (F09) with the registration exactly as the API answered it,
//   "Une décision existe déjà" (F33) with the text typed kept, and the refused state (F47).
// Each form posts to one server action (./actions.ts) with the proposal's version as this page read
// it, and shows what comes back; focus moves to the title when the step changes, to what went wrong
// when a step fails and stays, and to the first field a decision lacks.
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import type { ProposalBody } from "../../../../src/api.ts";
import {
  capitalised,
  decidable,
  decisionBody,
  packText,
  proposedLine,
  type Draft,
  type Missing,
  type ProposalStatus,
} from "../../../../src/catalog.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import {
  conditionWord,
  describedLine,
  describedNow,
  isDecided,
  isHttps,
  registrationWords,
  shopWords,
  submissionHref,
  type Described,
  type QueueFilters,
} from "../../../../src/submissions.ts";
import { Icon, type IconName } from "../../../icons.tsx";
import { useHydrated } from "../../../use-hydrated.ts";
import { AccessCard } from "../../access.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { ExchangesCard } from "../exchanges.tsx";
import { GroupCard } from "../group.tsx";
import { PageHead } from "../../head.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { proposalStep } from "./actions.ts";
import type { Choice, FormState, Prepared, Problem, ProposalState } from "./steps.ts";

type Act = (form: FormData) => void;

interface Shared {
  readonly proposal: ProposalBody;
  /** The category's name; its id when the catalog's list couldn't be read. */
  readonly category: string;
  readonly categoriesAvailable: boolean;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  /** The instant dates are written against ("aujourd’hui" has no year). */
  readonly today: string;
  /** When the API answered the page's read (its Date header), or null: "Dernière actualisation". */
  readonly now: string | null;
  /** The queue, with the filters the proposal was opened from. */
  readonly back: string;
  /** Those filters, which a duplicate's link carries on. */
  readonly filters: QueueFilters;
  readonly canDecide: boolean;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

const START: ProposalState = { view: "proposal" };

/** The forms that choose a published variant (./steps.ts `choosesVariant`, which the page may import
 * only as a type). */
type VariantForm = FormState & { readonly view: "approve" | "match" };
const isVariantForm = (state: FormState): state is VariantForm => state.view === "approve" || state.view === "match";

/** What the page shows for a state: a form whose proposal, read again, no longer waits for Studio
 * (a conflict, or a key the API says a decision was made under) shows the conflict (F33) in its
 * place. */
function screenOf(state: ProposalState, proposal: ProposalBody): ProposalState["view"] | "conflict" {
  if (state.view === "proposal" || state.view === "recorded" || state.view === "refused") return state.view;
  return decidable(proposal.status) ? state.view : "conflict";
}

export function ProposalFlow({
  proposal,
  category,
  categoriesAvailable,
  badge,
  roles,
  now,
  back,
  filters,
  canDecide,
  initial,
  preparedLeft,
}: {
  readonly proposal: ProposalBody;
  readonly category: string;
  readonly categoriesAvailable: boolean;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  /** When the API answered (its Date header), or null. */
  readonly now: string | null;
  readonly back: string;
  readonly filters: QueueFilters;
  readonly canDecide: boolean;
  /** The step the page opens at, made by its server: the approval with the variant the editor
   * prepared (`?approuver=`, ./steps.ts preparedForm); the proposal otherwise. */
  readonly initial?: ProposalState | undefined;
  /** A variant the editor prepared for a proposal that doesn't wait for Studio now. */
  readonly preparedLeft?: string | undefined;
}) {
  const [state, act, pending] = useActionState(proposalStep, initial ?? START);
  const title = useRef<HTMLHeadingElement>(null);
  // The editor's way back (`?approuver=`) opens the page once: the address loses it, so a reload, or
  // a decision recorded since, opens the proposal as it is, never a new approval with a new key.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("approuver")) return;
    url.searchParams.delete("approuver");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);
  const screen = screenOf(state, proposal);
  // The screen the page opened at isn't a move: focus stays where the browser put it.
  const shown = useRef<string>(screen);
  useEffect(() => {
    const moved = shown.current !== screen;
    shown.current = screen;
    // The button pressed was disabled while the step ran, so focus would be lost: a send that lacked
    // something leaves it to the form (useDraft focuses the field); a step that failed and stayed
    // shows what went wrong (a variant refused, at its field), a new step its title (T51). A search
    // keeps the focus on its results.
    const form = screen !== "conflict" && "command" in state ? state : undefined;
    if (form?.missing !== undefined && form.missing.length > 0) return;
    const problem = form?.problem;
    if (problem !== undefined) {
      document.getElementById(problem.kind === "entry" ? "variant-error" : "problem-title")?.focus();
    } else if (moved) title.current?.focus();
    else if (form?.search !== undefined) document.getElementById("results-title")?.focus();
  }, [state, screen]);

  const today = now ?? proposal.decided_at ?? proposal.created_at;
  const shared: Shared = {
    proposal,
    category,
    categoriesAvailable,
    badge,
    roles,
    today,
    now,
    back,
    filters,
    canDecide,
    act,
    pending,
    titleRef: title,
  };
  switch (state.view) {
    case "proposal":
      return <ProposalView {...shared} preparedLeft={preparedLeft} />;
    case "recorded":
      return <RecordedView {...shared} record={state.record} at={state.at} />;
    case "refused":
      return (
        <>
          <PageHead section={t("catalog.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation="decideCatalogSubmission" scope="action" roles={state.roles} reference={state.reference}>
            <form action={act}>
              <button type="submit" name="intent" value="back" className="secondary-button">
                {t("catalog.form.back")}
              </button>
            </form>
          </Refused>
        </>
      );
    default:
      if (screen === "conflict") {
        return <ConflictView {...shared} draft={state.draft} uncertain={state.unanswered !== undefined} />;
      }
      if (isVariantForm(state)) return <VariantView key={state.command.key} {...shared} state={state} />;
      if (state.view === "request_information") return <AskView key={state.command.key} {...shared} state={state} />;
      return <RejectView key={state.command.key} {...shared} state={state} />;
  }
}

const statusWord = (status: ProposalStatus) => t(`catalog.status.${status}`);

/** The pictogram and the edge each status's card takes: forest for a product in the catalog, the
 * control grey otherwise, each with its pictogram, so the status never rests on colour alone. */
const STATUS_LOOK: Readonly<Record<ProposalStatus, { icon: IconName; tone: "confirmed" | "neutral" }>> = {
  submitted: { icon: "clock", tone: "neutral" },
  needs_information: { icon: "clock", tone: "neutral" },
  accepted: { icon: "check", tone: "confirmed" },
  matched: { icon: "check", tone: "confirmed" },
  rejected: { icon: "warning", tone: "neutral" },
  withdrawn: { icon: "info", tone: "neutral" },
};

/** A shop's description as part 7's F01 writes it: its identity ("Télésahel 43TS · Smart TV 43
 * pouces": its brand or grade and its model, then its name), then each attribute and spec by its
 * label ("Écran 43 pouces", "Wi-Fi Oui"). */
function productWords(described: Described): { readonly title: string; readonly features: readonly string[] } {
  const identity = [described.brand ?? described.grade, described.model].filter((part) => part !== undefined).join(" ");
  return {
    title: identity === "" ? described.product_name : `${identity}\u00A0· ${described.product_name}`,
    features: [
      ...(described.attributes ?? []).map((attribute) => `${attribute.label} ${attribute.display}`),
      ...described.specs.map((spec) => `${spec.label} ${spec.value}`),
    ],
  };
}

/** The same description in one line, as "Telle qu’envoyée" and an answer's correction read it, with
 * its pack last (a correction may change it, and the card says it as a row). */
function productLine(described: Described): string {
  const { title, features } = productWords(described);
  return [title, ...features, packText(described.pack)].join("\u00A0· ");
}

/** The product as it stands (part 7's F01, "Description de la boutique"): as the shop's latest answer
 * corrected it, else as sent. Its identity first, then its attributes and specs in one line
 * (productWords); then its category, brand or grade, model ("Non renseignée" without one), barcode,
 * pack and the condition sold as rows, and when it was received; then, when the shop corrected it,
 * the original as sent in one line (productLine). Its status and version are the page's badges. */
function ProductCard({ shared }: { readonly shared: Shared }) {
  const { proposal, category, today } = shared;
  const now = describedNow(proposal);
  const { title, features } = productWords(now);
  return (
    <section className="card" aria-labelledby="product">
      <h2 id="product">{t("catalog.proposal.describedTitle")}</h2>
      <p className="strong">{title}</p>
      {features.length === 0 ? null : <p>{features.join("\u00A0· ")}</p>}
      <dl className="rows">
        <div className="row">
          <dt>{t("catalog.proposal.category")}</dt>
          <dd>{category}</dd>
        </div>
        {now.brand === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.brand")}</dt>
            <dd>{now.brand}</dd>
          </div>
        )}
        {now.grade === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.grade")}</dt>
            <dd>{now.grade}</dd>
          </div>
        )}
        <div className="row">
          <dt>{t("catalog.proposal.model")}</dt>
          <dd>{now.model ?? t("catalog.proposal.modelMissing")}</dd>
        </div>
        {now.gtin === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.gtin")}</dt>
            <dd className="reference">{now.gtin}</dd>
          </div>
        )}
        <div className="row">
          <dt>{t("catalog.proposal.pack")}</dt>
          <dd>{capitalised(packText(now.pack))}</dd>
        </div>
        {proposal.condition === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.condition")}</dt>
            <dd>{conditionWord(proposal.condition)}</dd>
          </div>
        )}
        <div className="row">
          <dt>{t("catalog.proposal.received")}</dt>
          <dd>{formatDateTime(proposal.created_at, { now: today })}</dd>
        </div>
      </dl>
      {proposal.current === undefined ? null : (
        <p className="secondary">{`${t("catalog.proposal.asSentTitle")}\u00A0· ${productLine(proposal.proposed)}`}</p>
      )}
    </section>
  );
}

/** The product as a decision's step names it (F28, F32): its name as it stands and the condition
 * sold, then the rest of its description in one line. */
function ProposedCard({
  shared,
  title,
  children,
}: {
  readonly shared: Shared;
  readonly title: string;
  readonly children?: ReactNode;
}) {
  const { proposal } = shared;
  const now = describedNow(proposal);
  return (
    <section className="card" aria-labelledby="proposed">
      <h2 id="proposed">{title}</h2>
      <p className="strong">
        {proposal.condition === undefined
          ? now.product_name
          : `${now.product_name}\u00A0· ${conditionWord(proposal.condition)}`}
      </p>
      <p className="secondary">{describedLine(now)}</p>
      {children}
    </section>
  );
}

/** The shop's reference photos (part 7's F01, "Photo de référence · preuve privée"): each in the
 * dashed box F01 draws, with its pictogram and its link to its short-lived address, opened in a new
 * window (Studio's content security policy loads no image from another origin, src/headers.ts), and
 * "Accès limité au dossier"; private evidence that never becomes an image of the catalog (T14, T71;
 * the photo library approves those, ADR-046). Without one, the labelled missing-photo state (FQ19). */
function PhotosCard({ proposal }: { readonly proposal: ProposalBody }) {
  const photos = proposal.photos.filter((photo) => isHttps(photo.url));
  return (
    <section className="card" aria-labelledby="photos">
      <h2 id="photos">{t("catalog.proposal.photosTitle")}</h2>
      {photos.length === 0 ? (
        <div className="photo-missing">
          <Icon name="photo" />
          <p className="strong">{t("catalog.proposal.photoMissingTitle")}</p>
          <p className="secondary">{t("catalog.proposal.photoMissing")}</p>
        </div>
      ) : (
        <>
          <ul className="plain-list photo-tiles">
            {photos.map((photo, index) => (
              <li key={photo.id} className="photo-tile">
                <Icon name="photo" />
                <a className="link-button" href={photo.url} target="_blank" rel="noopener noreferrer">
                  {t("catalog.proposal.photoOpen", { n: index + 1 })}
                  <span className="visually-hidden"> {t("catalog.proposal.newWindow")}</span>
                </a>
                <p className="secondary">{t("catalog.proposal.photosLimited")}</p>
              </li>
            ))}
          </ul>
          <p className="secondary">{t("catalog.proposal.photosNote")}</p>
        </>
      )}
    </section>
  );
}

/** The shop's consent to the product's registration at its branch on approval (cat §6.2; F30's
 * box), said as it was given: Studio can't change it. */
function ConsentCard({ shared }: { readonly shared: Shared }) {
  const { proposal, today } = shared;
  const given = proposal.consented_at;
  return (
    <CircleCard
      id="consent"
      icon={given === undefined ? "info" : "check"}
      tone={given === undefined ? "neutral" : "confirmed"}
      title={t("catalog.proposal.consentTitle")}
    >
      {given === undefined ? (
        <p>{t("catalog.proposal.noConsent")}</p>
      ) : (
        <>
          <p>{t("catalog.proposal.consent")}</p>
          <p className="secondary">
            {t("catalog.proposal.consentGiven", { date: formatDateTime(given, { now: today }) })}
          </p>
        </>
      )}
    </CircleCard>
  );
}

/** Studio's requests for information and the shop's answers, oldest first (../exchanges.tsx). */
function ShopExchanges({ shared }: { readonly shared: Shared }) {
  return (
    <ExchangesCard
      exchanges={shared.proposal.exchanges ?? []}
      today={shared.today}
      title={t("catalog.proposal.exchangesTitle")}
      answer={(date) => t("catalog.proposal.answer", { date })}
      internalNote={t("catalog.proposal.internalNote")}
      correctedLine={productLine}
    />
  );
}

/** The heading a decision's text takes: a rejection's reason is what the shop reads; an approval's
 * or a match's note is one it never sees. */
const reasonHeading = (status: ProposalStatus) =>
  t(status === "rejected" ? "catalog.proposal.reason" : "catalog.form.noteLabel");

/** The decision as the API recorded it: the variant approved or matched, when, by whom, whether
 * Studio found it as described (FQ79), the registration exactly as the API answered it (cat §6.2),
 * and the reason. F33 titles it "Décision enregistrée en premier", with its result as a row. */
function DecisionCard({
  record,
  today,
  id,
  title,
}: {
  readonly record: ProposalBody;
  readonly today: string;
  readonly id: string;
  /** In place of the status as the card's title, which then lists it as the result. */
  readonly title?: string;
}) {
  const look = STATUS_LOOK[record.status];
  return (
    <CircleCard id={id} icon={look.icon} tone={look.tone} title={title ?? statusWord(record.status)}>
      <dl className="rows">
        {title === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.conflict.result")}</dt>
            <dd>{statusWord(record.status)}</dd>
          </div>
        )}
        {record.variant === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.variant")}</dt>
            <dd>{record.variant.label}</dd>
          </div>
        )}
        {record.decided_at === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.decidedAt")}</dt>
            <dd>{formatDateTime(record.decided_at, { now: today })}</dd>
          </div>
        )}
        {record.decided_by?.display_name === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.decidedBy")}</dt>
            <dd>{record.decided_by.display_name}</dd>
          </div>
        )}
        {record.as_described === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.asDescribed")}</dt>
            <dd>{t(record.as_described ? "catalog.proposal.yes" : "catalog.proposal.no")}</dd>
          </div>
        )}
      </dl>
      {record.registration === undefined ? null : (
        <>
          <h3>{t("catalog.proposal.registrationTitle")}</h3>
          <p>{registrationWords(record.registration)}</p>
        </>
      )}
      {record.reason === undefined ? null : (
        <>
          <h3>{reasonHeading(record.status)}</h3>
          <p className="kept-text">{record.reason}</p>
        </>
      )}
    </CircleCard>
  );
}

/** A decided proposal's decision as part 7's F05 draws it, in one card: its result as the card's
 * badge; the variant approved or matched in a box of its own, by its name and its stable id; whether
 * Studio found it as described (FQ79); the registration exactly as the API answered it (cat §6.2),
 * beside its pictogram; then "Action enregistrée", who recorded it and when, with the note or reason
 * (a rejection's card holds its badge and this alone). */
function DecidedCard({ shared }: { readonly shared: Shared }) {
  const { proposal: record, today } = shared;
  const by = record.decided_by?.display_name;
  const at = record.decided_at === undefined ? undefined : formatDateTime(record.decided_at, { now: today });
  const line = by === undefined ? at : at === undefined ? by : t("catalog.recorded.actionBy", { name: by, date: at });
  const registered = record.registration?.outcome === "registered";
  return (
    <section className="card stack" aria-labelledby="decision">
      <h2 id="decision" className="badge">
        {statusWord(record.status)}
      </h2>
      {record.variant === undefined ? null : (
        <div className="inset-card">
          <p className="strong">{record.variant.label}</p>
          <p className="secondary code">{t("catalog.match.code", { id: record.variant.id })}</p>
        </div>
      )}
      {record.as_described === undefined ? null : (
        <dl className="rows">
          <div className="row">
            <dt>{t("catalog.proposal.asDescribed")}</dt>
            <dd>{t(record.as_described ? "catalog.proposal.yes" : "catalog.proposal.no")}</dd>
          </div>
        </dl>
      )}
      {record.registration === undefined ? null : (
        <div className={`panel compact status with-icon ${registered ? "confirmed" : "neutral"}`}>
          <Icon name={registered ? "check" : "info"} />
          <div>
            <h3>{t("catalog.proposal.registrationTitle")}</h3>
            <p>{registrationWords(record.registration)}</p>
          </div>
        </div>
      )}
      {line === undefined && record.reason === undefined ? null : (
        <section className="panel compact status confirmed" aria-labelledby="action">
          <h3 id="action">{t("catalog.recorded.actionTitle")}</h3>
          {line === undefined ? null : <p className="secondary">{line}</p>}
          {record.reason === undefined ? null : (
            <p className="kept-text">{`${reasonHeading(record.status)}\u00A0· ${record.reason}`}</p>
          )}
        </section>
      )}
    </section>
  );
}

/** Part 7's F01 "Poursuivre la revue": the four decisions, each outlined, while the proposal waits
 * for Studio and its version is known (always since slice 2d: the decision sends it back in
 * `If-Match`); without its version (F06), the way to read it again ("Actualiser"). */
function ReviewCard(shared: Shared) {
  const { proposal } = shared;
  return (
    <section className="card" aria-labelledby="decide">
      <h2 id="decide">{t("catalog.proposal.decideTitle")}</h2>
      {proposal.version === undefined ? (
        <div className="decision">
          <p>{t("catalog.proposal.noVersion")}</p>
          {/* A whole new read of the page, which the server makes again. */}
          <a className="secondary-button" href={submissionHref({ source: "shop", id: proposal.id }, shared.filters)}>
            {t("catalog.queue.refresh")}
          </a>
          <p className="secondary">{t("catalog.proposal.decideNote")}</p>
        </div>
      ) : (
        <form action={shared.act} className="decision">
          <input type="hidden" name="intent" value="open" />
          <input type="hidden" name="proposal" value={proposal.id} />
          <input type="hidden" name="version" value={proposal.version} />
          <button type="submit" name="form" value="approve" className="secondary-button" disabled={shared.pending}>
            {t("catalog.proposal.approve")}
          </button>
          <button type="submit" name="form" value="match" className="secondary-button" disabled={shared.pending}>
            {t("catalog.proposal.match")}
          </button>
          <button
            type="submit"
            name="form"
            value="request_information"
            className="secondary-button"
            disabled={shared.pending}
          >
            {t("catalog.proposal.ask")}
          </button>
          <button type="submit" name="form" value="reject" className="text-button centred" disabled={shared.pending}>
            {t("catalog.proposal.reject")}
          </button>
          <p className="secondary">{t("catalog.proposal.decideNote")}</p>
        </form>
      )}
    </section>
  );
}

function ProposalView({ preparedLeft, ...shared }: Shared & { readonly preparedLeft?: string | undefined }) {
  const { proposal } = shared;
  const waiting = decidable(proposal.status);
  const decided = isDecided(proposal.status);
  return (
    <>
      <ProposalHead shared={shared} title={t("catalog.proposal.title")} />
      {shared.categoriesAvailable ? null : <p className="notice">{t("catalog.proposal.categoriesUnavailable")}</p>}
      {/* Back from the editor with a variant, to a proposal that doesn't wait for Studio now. */}
      {preparedLeft === undefined ? null : (
        <p className="notice" role="status">
          {t("catalog.proposal.preparedLeft", { id: preparedLeft })}
        </p>
      )}
      <div className="recordgrid">
        <div className="stack">
          <ProductCard shared={shared} />
          {/* F05 draws a decided proposal without its photos: the decision no longer needs them. */}
          {decided ? null : <PhotosCard proposal={proposal} />}
          <ConsentCard shared={shared} />
          {proposal.note === undefined ? null : (
            <section className="card" aria-labelledby="note">
              <h2 id="note">{t("catalog.proposal.noteTitle")}</h2>
              <p className="kept-text">{proposal.note}</p>
            </section>
          )}
          <ShopExchanges shared={shared} />
        </div>
        <div className="stack">
          {decided ? <DecidedCard shared={shared} /> : null}
          <GroupCard group={shared.proposal.duplicates ?? []} filters={shared.filters} />
          {/* The close references help a decision; a decided proposal has none to show (the API
              lists none once it's decided), so its card would say none was found. F01 doesn't draw
              them: they follow the group, before the decisions. */}
          {waiting ? (
            <section className="card" aria-labelledby="compare">
              <h2 id="compare">{t("catalog.proposal.duplicates")}</h2>
              <p>{t("catalog.proposal.compare")}</p>
              {proposal.possible_duplicates.length === 0 ? (
                <p className="secondary">{t("catalog.proposal.noDuplicate")}</p>
              ) : (
                <ul className="plain-list">
                  {proposal.possible_duplicates.map((variant) => (
                    <li key={variant.id}>{variant.label}</li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
          {proposal.status === "needs_information" || proposal.status === "withdrawn" ? (
            <CircleCard
              id="waiting"
              icon={proposal.status === "withdrawn" ? "info" : "clock"}
              tone="neutral"
              title={statusWord(proposal.status)}
            >
              <p>
                {t(proposal.status === "withdrawn" ? "catalog.proposal.withdrawn" : "catalog.proposal.waitingShop")}
              </p>
            </CircleCard>
          ) : null}
          {shared.canDecide && waiting ? <ReviewCard {...shared} /> : null}
          {/* F05: a decided proposal's way back, under its decision. */}
          {decided ? (
            <Link className="secondary-button" href={shared.back} prefetch={false}>
              {t("catalog.proposal.back")}
            </Link>
          ) : null}
        </div>
      </div>
      {decided ? null : (
        <div className="actions-row">
          <Link className="link-button" href={shared.back} prefetch={false}>
            {t("catalog.proposal.back")}
          </Link>
        </div>
      )}
    </>
  );
}

/** What a decision's step didn't get through, with the request's reference when there is one. A
 * decision that got no answer may have been recorded, and its retry with nothing changed gets the
 * first receipt (T54); while one is in doubt (`unanswered`), the panel says so whatever came after
 * (a search, a refusal, a conflict), and never that nothing was recorded. A variant refused is said
 * at its field instead. */
function ProblemPanel({
  problem,
  unanswered,
}: {
  readonly problem: Problem | undefined;
  readonly unanswered: boolean;
}) {
  const kind = problem?.kind;
  if (kind === undefined || kind === "entry") {
    // Nothing else to say, or said at the variant's field: the panel only keeps the doubt.
    if (!unanswered) return null;
    return (
      <StatusPanel
        tone="critical"
        role="alert"
        titleId="problem-title"
        icon="warning"
        title={t("catalog.problem.unknownTitle")}
      >
        <p>{t(kind === "entry" ? "catalog.problem.earlier" : "catalog.problem.unknown")}</p>
      </StatusPanel>
    );
  }
  const title =
    kind === "unreachable"
      ? "catalog.problem.unknownTitle"
      : unanswered && kind === "refused"
        ? "catalog.problem.doubtTitle"
        : "catalog.problem.decideTitle";
  return (
    <StatusPanel tone="critical" role="alert" titleId="problem-title" icon="warning" title={t(title)}>
      {kind === "unreachable" ? <p>{t("catalog.problem.unknown")}</p> : null}
      {kind === "gone" ? <p>{t("catalog.problem.gone")}</p> : null}
      {kind === "noVersion" ? <p>{t("catalog.proposal.noVersion")}</p> : null}
      {kind === "changed" ? <p>{t("catalog.problem.changed")}</p> : null}
      {problem?.kind === "refused" ? (
        <>
          <p>{t(unanswered ? "common.notTaken" : "common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {kind !== "unreachable" && kind !== "gone" ? (
        <p>{t(unanswered ? "catalog.problem.earlier" : "catalog.problem.nothing")}</p>
      ) : null}
      {kind === "unreachable" || kind === "refused" ? <p className="secondary">{t("common.help")}</p> : null}
    </StatusPanel>
  );
}

/** A decision form's draft, kept as it's edited, and what it lacks: from the server after a send,
 * or, once the operator has left a text, from the page (F49's marked field). A variant counts only
 * while its choice is on the page: a new search can leave it out. */
function useDraft(state: FormState, visible?: ReadonlySet<string>) {
  const [typed, setDraft] = useState<Draft>(state.draft);
  const draft = visible === undefined || visible.has(typed.variant) ? typed : { ...typed, variant: "" };
  const [touched, setTouched] = useState(false);
  const checked = decisionBody(draft);
  const lacking: readonly Missing[] = "missing" in checked ? checked.missing : [];
  const sentLacking = state.missing ?? [];
  // The send stays disabled while something lacks, so once a text was left every field that lacks
  // says so, not only that one.
  const lacks = (field: Missing) => lacking.includes(field) && (sentLacking.includes(field) || touched);
  // A text the API refused though the page let it through: said at its field until it's changed.
  const refusedText = (field: Missing) =>
    (field === "message" || field === "reason") &&
    sentLacking.includes(field) &&
    !lacking.includes(field) &&
    draft[field] === state.draft[field];
  const shows = (field: Missing) => lacks(field) || refusedText(field);
  useEffect(() => {
    // After a send that lacked something, focus its first field; a variant with no choice on the
    // page yet, its search.
    const firstField = state.missing?.[0];
    if (firstField === undefined) return;
    const target =
      document.getElementById(`field-${firstField}`) ??
      (firstField === "variant" ? document.getElementById("q") : null);
    target?.focus();
  }, [state]);
  return {
    draft,
    setDraft,
    lacking,
    shows,
    /** The words under a field: the API's refusal of its text, else what it lacks. */
    missingText: (field: Missing, lackingText: string) =>
      refusedText(field) ? t("catalog.form.textRefused") : lackingText,
    leave: () => {
      setTouched(true);
    },
  };
}

/** The head of the proposal and of its decision's steps (part 7's F01, F07): the title, the
 * proposal and its shop, then its status and its version as badges. */
function ProposalHead({ shared, title }: { readonly shared: Shared; readonly title: string }) {
  const { proposal } = shared;
  return (
    <PageHead section={t("catalog.section")} badge={shared.badge} title={title} titleRef={shared.titleRef}>
      <p className="secondary">
        {t("catalog.proposal.lead", {
          id: proposal.id,
          shop: shopWords(proposal.merchant.business_name, proposal.branch),
        })}
      </p>
      <p className="badges">
        <span className="badge">{statusWord(proposal.status)}</span>
        {proposal.version === undefined ? null : (
          <span className="badge">{t("catalog.proposal.version", { number: proposal.version })}</span>
        )}
      </p>
      {shared.now === null ? null : (
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(shared.now, { now: shared.now }) })}</p>
      )}
    </PageHead>
  );
}

/** The send and back buttons of a decision's form, with the proposal's version as this page read it
 * (`If-Match`): read again after a conflict, the page sends the new one. */
function FormButtons({
  shared,
  label,
  blocked,
}: {
  readonly shared: Shared;
  readonly label: string;
  /** True once the page runs and the draft lacks something: the send waits for it. */
  readonly blocked: boolean;
}) {
  const noVersion = shared.proposal.version === undefined;
  return (
    <>
      <input type="hidden" name="proposal" value={shared.proposal.id} />
      <input type="hidden" name="version" value={shared.proposal.version ?? ""} />
      {noVersion ? <p className="notice">{t("catalog.proposal.noVersion")}</p> : null}
      <button
        type="submit"
        name="intent"
        value="decide"
        className="primary"
        disabled={shared.pending || blocked || noVersion}
      >
        {shared.pending ? t("catalog.form.saving") : label}
      </button>
      <button
        type="submit"
        name="intent"
        value="back"
        formNoValidate
        className="text-button centred"
        disabled={shared.pending}
      >
        {t("catalog.form.back")}
      </button>
    </>
  );
}

/** A row of a decision's card: the state the proposal takes once the decision is confirmed. */
function AfterRow({ status, label = t("catalog.form.after") }: { readonly status: ProposalStatus; label?: string }) {
  return (
    <dl className="rows">
      <div className="row">
        <dt>{label}</dt>
        <dd>{statusWord(status)}</dd>
      </div>
    </dl>
  );
}

/** The note for the record an approval or a match takes: internal, never shown to the shop. */
function NoteField({ form }: { readonly form: ReturnType<typeof useDraft> }) {
  const { draft, setDraft, shows, leave, missingText } = form;
  return (
    <ReasonField
      label={t("catalog.form.noteLabel")}
      help={t("catalog.form.noteHelp")}
      missing={missingText("reason", t("catalog.form.noteMissing"))}
      placeholder={t("catalog.form.placeholder")}
      value={draft.reason}
      required
      invalid={shows("reason")}
      onChange={(reason) => {
        setDraft({ ...draft, reason });
      }}
      onBlur={leave}
    />
  );
}

/** One group of published variants, as radio buttons: each with its title, its line, and its stable
 * id with the version published when the search said it (F32's "Identifiant stable", "Version
 * publiée"). */
function ChoiceGroup({
  legend,
  legendId,
  choices,
  chosen,
  first,
  invalid,
  onChoose,
}: {
  readonly legend: string;
  readonly legendId?: string;
  readonly choices: readonly Choice[];
  readonly chosen: string;
  /** True for the group whose first choice takes the field's id (focused when a send lacked it). */
  readonly first: boolean;
  readonly invalid: boolean;
  readonly onChoose: (id: string) => void;
}) {
  return (
    <fieldset className="choices" aria-describedby="variant-error">
      <legend className="card-lead" id={legendId} tabIndex={legendId === undefined ? undefined : -1}>
        {legend}
      </legend>
      {choices.map((choice, index) => (
        <label key={choice.id} className="choice choice-card">
          <input
            type="radio"
            id={first && index === 0 ? "field-variant" : undefined}
            name="variant"
            value={choice.id}
            aria-invalid={invalid}
            checked={chosen === choice.id}
            onChange={() => {
              onChoose(choice.id);
            }}
          />
          <span>
            <span className="strong">{choice.label}</span>
            {choice.line === "" ? null : <span className="secondary block">{choice.line}</span>}
            <span className="secondary block code">
              {choice.version === undefined
                ? t("catalog.match.code", { id: choice.id })
                : t("catalog.match.codeVersion", { id: choice.id, number: choice.version })}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** The catalog's editor, prefilled from the proposal (slice 4c): it comes back with the variant. */
const editorHref = (proposal: string) =>
  `/catalogue/produits/nouvelle-variante?proposition=${encodeURIComponent(proposal)}`;

/** Why the variant the editor prepared can't be chosen, in words. */
const PREPARED_ISSUE: Readonly<Record<Exclude<Prepared["kind"], "ready">, StringKey>> = {
  draft: "catalog.approve.preparedDraft",
  unusable: "catalog.approve.preparedUnusable",
  elsewhere: "catalog.approve.preparedElsewhere",
  unreadable: "catalog.approve.preparedUnreadable",
};

/** A draft variant's own editor, the proposal kept, to publish it and come back (slice 4c). */
const preparedHref = (variant: string, proposal: string) =>
  `/catalogue/produits/${encodeURIComponent(variant)}?proposition=${encodeURIComponent(proposal)}`;

/**
 * An approval ("Préparer une nouvelle variante": the published variant Studio made for it through
 * the editor, its reference photos never that variant's image, T71) or a match (F32 "Rattacher à
 * une variante existante": among the close references or found in Studio's catalog): the variant
 * chosen, whether Studio found it the product described (FQ79), what the shop's consent will do, and
 * a note for the record.
 */
function VariantView({ state, ...shared }: Shared & { readonly state: VariantForm }) {
  const approving = state.view === "approve";
  const { proposal } = shared;
  // An approval names the variant made for this proposal: the close references are existing ones.
  // A variant the API refused for this decision is offered no more, close references included.
  const refused = new Set(state.refused ?? []);
  const duplicates: readonly Choice[] = approving
    ? []
    : proposal.possible_duplicates
        .filter((v) => !refused.has(v.id))
        .map((v) => ({ id: v.id, label: v.label, line: "" }));
  // The variant the editor prepared for this proposal (slice 4c), offered first while the API hasn't
  // refused it.
  const prepared: readonly Choice[] =
    approving && state.prepared?.kind === "ready" && !refused.has(state.prepared.choice.id)
      ? [state.prepared.choice]
      : [];
  const known = new Set([...prepared, ...duplicates].map((c) => c.id));
  const found = (state.search?.results ?? []).filter((c) => !known.has(c.id) && !refused.has(c.id));
  const unanswered = state.unanswered !== undefined;
  const form = useDraft(state, new Set([...known, ...found.map((c) => c.id)]));
  const hydrated = useHydrated();
  const { draft, setDraft, shows } = form;
  const choose = (variant: string) => {
    setDraft({ ...draft, variant });
  };
  // The API refused the variant chosen: said at the field until another is chosen.
  const variantError =
    state.problem?.kind === "entry" && draft.variant === ""
      ? unanswered
        ? t("catalog.match.entryRefused")
        : `${t("catalog.match.entryRefused")} ${t("catalog.problem.nothing")}`
      : shows("variant")
        ? t("catalog.match.variantMissing")
        : null;
  const shop = shopWords(proposal.merchant.business_name, proposal.branch);
  // F10: "Même identité et même état que la proposition" unticked because the proposal changed, said
  // beside it until it's ticked again: unticked after that, it's the operator's own choice, and the
  // note doesn't come back (a new problem says it afresh).
  const [tickedSince, setTickedSince] = useState<Problem | undefined>(undefined);
  const untickedNote =
    state.problem?.kind === "changed" && state.problem.unticked && !draft.asDescribed && tickedSince !== state.problem;
  // F11's red edge: the variant the API refused, until another is chosen; a variant merely missing
  // is said at the field alone.
  const entryRefused = variantError !== null && state.problem?.kind === "entry";
  return (
    <>
      <ProposalHead shared={shared} title={t(approving ? "catalog.approve.title" : "catalog.match.title")} />
      <ProblemPanel problem={state.problem} unanswered={unanswered} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <ProductCard shared={shared} />
          {approving ? (
            <section className="card" aria-labelledby="prepare">
              <h2 id="prepare">{t("catalog.approve.prepareTitle")}</h2>
              <p>{t("catalog.approve.prepare")}</p>
              <Link className="secondary-button wide" href={editorHref(proposal.id)} prefetch={false}>
                {t("catalog.approve.openEditor")}
              </Link>
            </section>
          ) : null}
          {/* R10: the variant the editor prepared can't be chosen, and why, with its editor when
              it's a draft to publish first. */}
          {!approving || state.prepared === undefined || state.prepared.kind === "ready" ? null : (
            <div className="panel compact status neutral with-icon" role="status">
              <Icon name="info" />
              <div className="stack">
                <p>{t(PREPARED_ISSUE[state.prepared.kind], { id: state.prepared.id })}</p>
                {state.prepared.kind === "draft" ? (
                  <Link
                    className="secondary-button wide"
                    href={preparedHref(state.prepared.id, proposal.id)}
                    prefetch={false}
                  >
                    {t("catalog.approve.openPrepared")}
                  </Link>
                ) : null}
              </div>
            </div>
          )}
          <section className={entryRefused ? "card invalid" : "card"} aria-labelledby="choose">
            <h2 id="choose">{t(approving ? "catalog.approve.chooseTitle" : "catalog.match.chooseTitle")}</h2>
            {approving ? <p className="secondary">{t("catalog.approve.chooseHelp")}</p> : null}
            <div className="search-row">
              <label htmlFor="q" className="card-lead">
                {t("catalog.match.searchLabel")}
              </label>
              <input
                id="q"
                name="q"
                type="search"
                className="search-input"
                maxLength={100}
                defaultValue={state.search?.q ?? ""}
                placeholder={t("catalog.match.searchPlaceholder")}
                aria-describedby="q-help"
              />
              <p id="q-help" className="secondary">
                {t("catalog.match.searchHelp")}
              </p>
              <button
                type="submit"
                name="intent"
                value="search"
                className="secondary-button wide"
                disabled={shared.pending}
              >
                {t("catalog.match.searchButton")}
              </button>
            </div>
            {/* F11: why the variant chosen was refused, under the search, above the choices. */}
            <p id="variant-error" className="field-error" role="alert" tabIndex={-1}>
              {variantError}
            </p>
            {prepared.length === 0 ? null : (
              <ChoiceGroup
                legend={t("catalog.approve.prepared")}
                choices={prepared}
                chosen={draft.variant}
                first
                invalid={variantError !== null}
                onChoose={choose}
              />
            )}
            {duplicates.length === 0 ? null : (
              <ChoiceGroup
                legend={t("catalog.match.duplicates")}
                choices={duplicates}
                chosen={draft.variant}
                first
                invalid={variantError !== null}
                onChoose={choose}
              />
            )}
            {state.search === undefined ? null : state.search.results === null ? (
              <p id="results-title" className="notice" tabIndex={-1}>
                {t("catalog.match.searchUnavailable")}
              </p>
            ) : state.search.results.length === 0 ? (
              <p id="results-title" className="secondary" tabIndex={-1}>
                {t("catalog.match.noResult", { q: state.search.q })}
              </p>
            ) : found.length === 0 ? (
              <p id="results-title" className="secondary" tabIndex={-1}>
                {t("catalog.match.allListed", { q: state.search.q })}
              </p>
            ) : (
              <ChoiceGroup
                legend={t("catalog.match.results", { q: state.search.q })}
                legendId="results-title"
                choices={found}
                chosen={draft.variant}
                first={prepared.length === 0 && duplicates.length === 0}
                invalid={variantError !== null}
                onChoose={choose}
              />
            )}
            <label className="choice">
              <input
                type="checkbox"
                name="as_described"
                value="oui"
                aria-describedby={untickedNote ? "as-described-help as-described-unticked" : "as-described-help"}
                checked={draft.asDescribed}
                onChange={(event) => {
                  if (event.target.checked) setTickedSince(state.problem);
                  setDraft({ ...draft, asDescribed: event.target.checked });
                }}
              />
              <span className="strong">{t("catalog.match.asDescribed")}</span>
            </label>
            <p id="as-described-help" className="secondary">
              {t("catalog.match.asDescribedHelp")}
            </p>
            {untickedNote ? (
              <div className="panel compact status critical with-icon" role="status">
                <Icon name="warning" />
                <p id="as-described-unticked">{t("catalog.problem.unticked")}</p>
              </div>
            ) : null}
          </section>
          {approving ? null : <p className="notice">{t("catalog.match.kept")}</p>}
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t(approving ? "catalog.approve.panelTitle" : "catalog.match.panelTitle")}</h2>
            <div className="decision">
              <NoteField form={form} />
              <p>
                {proposal.consented_at === undefined
                  ? t("catalog.proposal.noConsent")
                  : t("catalog.match.consent", { shop })}
              </p>
              <AfterRow status={approving ? "accepted" : "matched"} />
              <FormButtons
                shared={shared}
                label={t(approving ? "catalog.approve.confirm" : "catalog.match.confirm")}
                blocked={hydrated && form.lacking.length > 0}
              />
            </div>
          </section>
          <ConsentCard shared={shared} />
          <AccessCard operation="decideCatalogSubmission" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Demander une précision" (F28): the message the shop reads and answers, and Studio's own note,
 * which it never reads. The proposal then waits for the shop's answer. */
function AskView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const form = useDraft(state);
  const { draft, setDraft, shows, leave, missingText } = form;
  const hydrated = useHydrated();
  return (
    <>
      <ProposalHead shared={shared} title={t("catalog.ask.title")} />
      <ProblemPanel problem={state.problem} unanswered={state.unanswered !== undefined} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <ProposedCard shared={shared} title={t("catalog.ask.proposalTitle")}>
            <dl className="rows">
              <div className="row">
                <dt>{t("catalog.ask.source")}</dt>
                <dd>{t("catalog.ask.sourceShop")}</dd>
              </div>
            </dl>
            <AfterRow status="needs_information" label={t("catalog.ask.after")} />
          </ProposedCard>
          <PhotosCard proposal={shared.proposal} />
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("catalog.ask.panelTitle")}</h2>
            <div className="decision">
              <ReasonField
                name="message"
                label={t("catalog.ask.messageLabel")}
                help={t("catalog.ask.messageHelp")}
                missing={missingText("message", t("catalog.ask.messageMissing"))}
                placeholder={t("catalog.ask.placeholder")}
                value={draft.message}
                required
                invalid={shows("message")}
                onChange={(message) => {
                  setDraft({ ...draft, message });
                }}
                onBlur={leave}
              />
              <ReasonField
                label={t("catalog.form.noteLabel")}
                help={t("catalog.ask.noteHelp")}
                missing={missingText("reason", t("catalog.ask.noteMissing"))}
                placeholder={t("catalog.form.placeholder")}
                value={draft.reason}
                required={false}
                invalid={shows("reason")}
                onChange={(reason) => {
                  setDraft({ ...draft, reason });
                }}
                onBlur={leave}
              />
              <p className="secondary">{t("catalog.ask.kept")}</p>
              <FormButtons
                shared={shared}
                label={t("catalog.ask.confirm")}
                blocked={hydrated && form.lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideCatalogSubmission" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Refuser la proposition" (handoff 2's F34): the reason the shop will read, which says what's
 * missing or wrong so it can propose again (FQ33). */
function RejectView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const form = useDraft(state);
  const { draft, setDraft, shows, leave, missingText } = form;
  const hydrated = useHydrated();
  const { proposal } = shared;
  const now = describedNow(proposal);
  return (
    <>
      <ProposalHead shared={shared} title={t("catalog.reject.title")} />
      <ProblemPanel problem={state.problem} unanswered={state.unanswered !== undefined} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <section className="card" aria-labelledby="product">
            <h2 id="product">{now.product_name}</h2>
            <p className="secondary">{proposedLine(now)}</p>
            <dl className="rows">
              <div className="row">
                <dt>{t("catalog.reject.current")}</dt>
                <dd>{statusWord(proposal.status)}</dd>
              </div>
            </dl>
          </section>
          <CircleCard id="visible" icon="info" tone="neutral" title={t("catalog.reject.visibleTitle")}>
            <p>{t("catalog.reject.visible")}</p>
          </CircleCard>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("catalog.reject.panelTitle")}</h2>
            <div className="decision">
              <ReasonField
                label={t("catalog.reject.label")}
                help={t("catalog.reject.help")}
                missing={missingText("reason", t("catalog.reject.missing"))}
                placeholder={t("catalog.form.placeholder")}
                value={draft.reason}
                required
                invalid={shows("reason")}
                onChange={(reason) => {
                  setDraft({ ...draft, reason });
                }}
                onBlur={leave}
              />
              <AfterRow status="rejected" />
              <FormButtons
                shared={shared}
                label={t("catalog.reject.confirm")}
                blocked={hydrated && form.lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideCatalogSubmission" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

const RECORDED: Readonly<Record<ProposalStatus, StringKey>> = {
  accepted: "catalog.recorded.accepted",
  matched: "catalog.recorded.matched",
  rejected: "catalog.recorded.rejected",
  needs_information: "catalog.recorded.asked",
  // Not an answer a decision gives; said as the status should an API ever give it.
  submitted: "catalog.status.submitted",
  withdrawn: "catalog.status.withdrawn",
};

/** F31's "Décision catalogue enregistrée": what decideCatalogSubmission answered, never assumed: the
 * variant approved or matched, whether Studio found it as described and the registration exactly as
 * the API answered it (cat §6.2), or the request sent with its message; then who recorded it and
 * when, with the note. */
function RecordedView({ record, at, ...shared }: Shared & { readonly record: ProposalBody; readonly at: string }) {
  const asked = record.status === "needs_information";
  const request = asked ? record.exchanges?.findLast((exchange) => exchange.kind === "request") : undefined;
  const by = asked ? request?.by?.display_name : record.decided_by?.display_name;
  const note = asked ? request?.reason : record.reason;
  const shop = shopWords(record.merchant.business_name, record.branch);
  const chose = record.status === "accepted" || record.status === "matched";
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.recorded.title")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{t("catalog.proposal.lead", { id: record.id, shop })}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="recorded" icon="check" tone="confirmed" title={t(RECORDED[record.status])}>
            {record.variant === undefined ? null : <p>{`${record.variant.label}\u00A0· ${record.variant.id}`}</p>}
            {record.status === "rejected" ? <p>{t("catalog.recorded.rejectedBody")}</p> : null}
            {asked ? <p>{t("catalog.recorded.askedBody")}</p> : null}
          </CircleCard>
          {/* F09: the message the shop reads, a card of its own. */}
          {request === undefined ? null : (
            <section className="card" aria-labelledby="message">
              <h2 id="message">{t("catalog.ask.panelTitle")}</h2>
              <p className="kept-text">{request.message}</p>
            </section>
          )}
          {record.as_described === undefined && record.registration === undefined ? null : (
            <section className="card" aria-labelledby="shop">
              <h2 id="shop">{t("catalog.recorded.shopTitle", { shop })}</h2>
              {record.as_described === undefined ? null : (
                <dl className="rows">
                  <div className="row">
                    <dt>{t("catalog.recorded.identity")}</dt>
                    <dd>{t(record.as_described ? "catalog.recorded.identityYes" : "catalog.recorded.identityNo")}</dd>
                  </div>
                </dl>
              )}
              {record.registration === undefined ? null : (
                <>
                  <h3>{t("catalog.proposal.registrationTitle")}</h3>
                  <p>{registrationWords(record.registration)}</p>
                </>
              )}
            </section>
          )}
          <ConsentCard shared={{ ...shared, proposal: record }} />
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="action">
            <h2 id="action">{t("catalog.recorded.actionTitle")}</h2>
            {by === undefined ? (
              at === "" ? null : (
                <p className="secondary">{at}</p>
              )
            ) : (
              <p className="secondary">{at === "" ? by : t("catalog.recorded.actionBy", { name: by, date: at })}</p>
            )}
          </section>
          {/* F09: the note or reason, a card of its own under its name. */}
          {note === undefined ? null : (
            <section className="card" aria-labelledby="recorded-note">
              <h2 id="recorded-note">{asked ? t("catalog.proposal.internalNote") : reasonHeading(record.status)}</h2>
              <p className="kept-text">{note}</p>
            </section>
          )}
          {chose ? <p className="notice">{t("catalog.recorded.choose")}</p> : null}
          {chose && record.variant !== undefined ? (
            <Link
              className="secondary-button"
              href={`/catalogue/produits/${encodeURIComponent(record.variant.id)}`}
              prefetch={false}
            >
              {t("catalog.recorded.openVariant")}
            </Link>
          ) : null}
          <Link className="secondary-button" href={shared.back} prefetch={false}>
            {t("catalog.recorded.back")}
          </Link>
        </div>
      </div>
    </>
  );
}

/** A decision the proposal no longer takes (VERSION_CONFLICT or STATE_CONFLICT, the proposal read
 * again behind it): F33's "Une décision existe déjà", with "Décision enregistrée en premier", when
 * another decision was recorded; "Proposition modifiée" when the shop withdrew it or Studio asked it
 * a question meanwhile. After an earlier attempt that went unanswered, the decision now recorded may
 * be this operator's own, so the card says so instead of claiming it was someone else's. The text
 * typed is kept on the page ("Votre note conservée"), never sent again. */
function ConflictView({
  draft,
  uncertain,
  ...shared
}: Shared & { readonly draft: Draft; readonly uncertain: boolean }) {
  const { proposal } = shared;
  // Waiting for the shop, or withdrawn by it: changed, not decided by someone else.
  const open = !isDecided(proposal.status);
  // Only a withdrawal is surely the shop's: a decision or a request recorded may be this
  // operator's own attempt that got no answer.
  const maybeYours = uncertain && proposal.status !== "withdrawn";
  const cardTitle = open
    ? t("catalog.conflict.changedCard")
    : uncertain
      ? t("catalog.conflict.recordedCard")
      : t("catalog.conflict.cardTitle");
  const typed = [draft.message, draft.reason].filter((text) => text.trim() !== "");
  const typedNote = maybeYours
    ? "catalog.conflict.typedMaybeSent"
    : open
      ? "catalog.conflict.typedKept"
      : "catalog.conflict.typedNotDecision";
  return (
    <>
      <ProposalHead shared={shared} title={open ? t("catalog.conflict.changedTitle") : t("catalog.conflict.title")} />
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="conflict" icon="clock" tone="warn" title={cardTitle}>
            <p>
              {maybeYours
                ? t("catalog.conflict.body")
                : `${t("catalog.conflict.body")} ${t("catalog.conflict.notSaved")}`}
            </p>
            {maybeYours ? (
              <p>
                {t(
                  proposal.status === "needs_information"
                    ? "catalog.conflict.maybeYoursAsked"
                    : "catalog.conflict.maybeYours",
                )}
              </p>
            ) : null}
            <p className="secondary">{t("catalog.conflict.now", { status: statusWord(proposal.status) })}</p>
          </CircleCard>
          {open ? (
            <ShopExchanges shared={shared} />
          ) : (
            <DecisionCard
              record={proposal}
              today={shared.today}
              id="decision"
              title={t("catalog.conflict.firstTitle")}
            />
          )}
        </div>
        <div className="stack">
          {typed.length === 0 ? null : (
            <section className="card" aria-labelledby="typed">
              <h2 id="typed">{t("catalog.conflict.typedTitle")}</h2>
              {typed.map((text, index) => (
                <p key={String(index)} className="kept-text">
                  {text}
                </p>
              ))}
              <p className="secondary">{t(typedNote)}</p>
            </section>
          )}
          <form action={shared.act} className="decision">
            <button type="submit" name="intent" value="back" className="primary" disabled={shared.pending}>
              {t("catalog.conflict.reload")}
            </button>
            <Link className="link-button centred-link" href={shared.back} prefetch={false}>
              {t("catalog.conflict.back")}
            </Link>
          </form>
        </div>
      </div>
    </>
  );
}
