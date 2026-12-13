"use client";
// S02 / Proposition and its steps (cat §6.1, §6.2; spec §6, §19; ux §19, §27; FQ33, FQ54), built from
// handoff 3's F30 and handoff 2's F33 and F34:
// - the proposal (F30): the product as it stands after the shop's latest answer, its category by
//   name, its model, barcode, pack, attributes and specs, the condition sold, and the original when
//   the shop corrected it; its reference photos as private evidence (T14, T71) or the labelled
//   missing-photo state (FQ19); the shop's consent to its registration on approval (cat §6.2); the
//   shop's note; Studio's requests and the shop's answers; the catalog's variants that may be the
//   same and the other waiting submissions of its duplicate group (Studio's alone); the decision an
//   administrator may take while it waits for Studio; once decided, the decision as the API
//   recorded it, with whether Studio found it as described (FQ79) and the registration;
// - "Ajouter au catalogue" and "Rattacher à une référence existante", each with a note for the
//   record the shop never reads; "Refuser la proposition" (F34) with the reason the shop reads,
//   which says what's missing so it can propose again (FQ33);
// - "Décision enregistrée", "Proposition déjà décidée" and the refused state (F47).
// Each form posts to one server action (./actions.ts) and shows what comes back; focus moves to the
// title when the step changes, to what went wrong when a step fails and stays, and to the first
// field a decision lacks.
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type RefObject } from "react";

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
  stageOneAccepts,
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
import type { Choice, FormState, Problem, ProposalState } from "./steps.ts";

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
}) {
  const [state, act, pending] = useActionState(proposalStep, START);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string>("proposal");
  useEffect(() => {
    const failed = "problem" in state; // a state carries `problem` only when one happened
    const moved = shown.current !== state.view;
    shown.current = state.view;
    // The button pressed was disabled while the step ran, so focus would be lost: a step that
    // failed and stayed shows what went wrong, a new step its title (T51). A search keeps the focus
    // on its results.
    if (failed) document.getElementById("problem-title")?.focus();
    else if (moved) title.current?.focus();
    else if ("search" in state) document.getElementById("results-title")?.focus();
  }, [state]);

  const today = now ?? proposal.decided_at ?? proposal.created_at;
  const shared: Shared = {
    proposal,
    category,
    categoriesAvailable,
    badge,
    roles,
    today,
    back,
    filters,
    canDecide,
    act,
    pending,
    titleRef: title,
  };
  switch (state.view) {
    case "proposal":
      return <ProposalView {...shared} />;
    case "accept":
      return <AcceptView key={state.command.key} {...shared} state={state} />;
    case "match":
      return <MatchView key={state.command.key} {...shared} state={state} />;
    case "reject":
      return <RejectView key={state.command.key} {...shared} state={state} />;
    case "recorded":
      return <RecordedView {...shared} record={state.record} at={state.at} />;
    case "conflict":
      return <ConflictView {...shared} reason={state.reason} uncertain={state.uncertain === true} />;
    case "refused":
      return (
        <>
          <PageHead section={t("catalog.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation="decideCatalogProposal" scope="action" roles={state.roles} reference={state.reference}>
            <form action={act}>
              <button type="submit" name="intent" value="back" className="secondary-button">
                {t("catalog.form.back")}
              </button>
            </form>
          </Refused>
        </>
      );
  }
}

const statusWord = (status: ProposalStatus) => t(`catalog.status.${status}`);

/** "Alimentation Wend · Pissy": the branch the proposal came from. */
/** The pictogram and the edge each status's card takes: forest for a product in the catalog, the
 * control grey otherwise, each with its pictogram, so the status never rests on colour alone. */
const STATUS_LOOK: Readonly<Record<ProposalStatus, { icon: IconName; tone: "confirmed" | "neutral" }>> = {
  submitted: { icon: "clock", tone: "neutral" },
  needs_information: { icon: "clock", tone: "neutral" },
  accepted: { icon: "check", tone: "confirmed" },
  matched: { icon: "check", tone: "confirmed" },
  rejected: { icon: "warning", tone: "neutral" },
  withdrawn: { icon: "warning", tone: "neutral" },
};

/** The product as it stands (F30's "Description de la boutique"): as the shop's latest answer
 * corrected it, else as sent, with its category, brand or grade, model ("Non renseignée" without
 * one), barcode, pack, attributes by their labels, specs and the condition sold; then, when the shop
 * corrected it, the original as sent. */
function ProductCard({ shared, status }: { readonly shared: Shared; readonly status?: ProposalStatus }) {
  const { proposal, category, today } = shared;
  const now = describedNow(proposal);
  return (
    <section className="card" aria-labelledby="product">
      <h2 id="product">{t("catalog.proposal.describedTitle")}</h2>
      <p className="strong">{now.product_name}</p>
      <p className="secondary">{proposedLine(now)}</p>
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
        {(now.attributes ?? []).map((attribute) => (
          <div key={`attribute:${attribute.key}`} className="row">
            <dt>{attribute.label}</dt>
            <dd>{attribute.display}</dd>
          </div>
        ))}
        {now.specs.map((spec) => (
          <div key={`spec:${spec.key}`} className="row">
            <dt>{spec.label}</dt>
            <dd>{spec.value}</dd>
          </div>
        ))}
        {proposal.condition === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.proposal.condition")}</dt>
            <dd>{conditionWord(proposal.condition)}</dd>
          </div>
        )}
        <div className="row">
          <dt>{t("catalog.proposal.state")}</dt>
          <dd>{statusWord(status ?? proposal.status)}</dd>
        </div>
        <div className="row">
          <dt>{t("catalog.proposal.received")}</dt>
          <dd>{formatDateTime(proposal.created_at, { now: today })}</dd>
        </div>
      </dl>
      {proposal.current === undefined ? null : (
        <div className="said">
          <h3>{t("catalog.proposal.asSentTitle")}</h3>
          <p>{`${proposal.proposed.product_name}\u00A0· ${describedLine(proposal.proposed)}`}</p>
        </div>
      )}
    </section>
  );
}

/** The shop's reference photos (F30's "Photo de référence · preuve privée"): links to their
 * short-lived addresses, opened in a new window (Studio's content security policy loads no image
 * from another origin, src/headers.ts), private evidence that never becomes an image of the catalog
 * (T14, T71; the photo library approves those, ADR-046); or the labelled missing-photo state (FQ19). */
function PhotosCard({ proposal }: { readonly proposal: ProposalBody }) {
  const photos = proposal.photos.filter((photo) => isHttps(photo.url));
  return (
    <section className="card" aria-labelledby="photos">
      <h2 id="photos">{t("catalog.proposal.photosTitle")}</h2>
      <p className="secondary">{t("catalog.proposal.photosLimited")}</p>
      {photos.length === 0 ? (
        <div className="photo-missing">
          <Icon name="photo" />
          <p className="strong">{t("catalog.proposal.photoMissingTitle")}</p>
          <p className="secondary">{t("catalog.proposal.photoMissing")}</p>
        </div>
      ) : (
        <>
          <ul className="photo-links">
            {photos.map((photo, index) => (
              <li key={photo.id}>
                <a className="link-button" href={photo.url} target="_blank" rel="noopener noreferrer">
                  {t("catalog.proposal.photoOpen", { n: index + 1 })}
                  <span className="visually-hidden"> {t("catalog.proposal.newWindow")}</span>
                </a>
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
      correctedLine={(corrected) => `${corrected.product_name}\u00A0· ${describedLine(corrected)}`}
    />
  );
}

/** The decision as the API recorded it: the variant accepted or matched, when, by whom, whether
 * Studio found it as described (FQ79), the registration exactly as the API answered it (cat §6.2),
 * and the reason: a rejection's is what the shop reads; an acceptance's or a match's is a note it
 * never sees. */
function DecisionCard({
  record,
  today,
  id,
}: {
  readonly record: ProposalBody;
  readonly today: string;
  readonly id: string;
}) {
  const look = STATUS_LOOK[record.status];
  return (
    <CircleCard id={id} icon={look.icon} tone={look.tone} title={statusWord(record.status)}>
      <dl className="rows">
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
          <h3>{t(record.status === "rejected" ? "catalog.proposal.reason" : "catalog.proposal.note")}</h3>
          <p className="kept-text">{record.reason}</p>
        </>
      )}
    </CircleCard>
  );
}

function ProposalView(shared: Shared) {
  const { proposal } = shared;
  const waiting = decidable(proposal.status);
  const decided = isDecided(proposal.status);
  const accepts = stageOneAccepts(proposal);
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.proposal.title")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">
          {`${t("catalog.proposal.lead", { id: proposal.id, shop: shopWords(proposal.merchant.business_name, proposal.branch) })}\u00A0· ${statusWord(proposal.status)}`}
        </p>
      </PageHead>
      {shared.categoriesAvailable ? null : <p className="notice">{t("catalog.proposal.categoriesUnavailable")}</p>}
      <div className="recordgrid">
        <div className="stack">
          <ProductCard shared={shared} />
          <PhotosCard proposal={proposal} />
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
          {decided ? <DecisionCard record={proposal} today={shared.today} id="decision" /> : null}
          {/* The close references help a decision; a decided proposal has none to show (the API
              lists none once it's decided), so its card would say none was found. */}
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
              {shared.canDecide ? (
                <form action={shared.act} className="decision">
                  <input type="hidden" name="intent" value="open" />
                  <input type="hidden" name="proposal" value={proposal.id} />
                  <button
                    type="submit"
                    name="form"
                    value="match"
                    className="secondary-button"
                    disabled={shared.pending}
                  >
                    {t("catalog.proposal.search")}
                  </button>
                </form>
              ) : null}
            </section>
          ) : null}
          <GroupCard group={shared.proposal.duplicates ?? []} filters={shared.filters} />
          {proposal.status === "needs_information" || proposal.status === "withdrawn" ? (
            <CircleCard
              id="waiting"
              icon={proposal.status === "withdrawn" ? "warning" : "clock"}
              tone="neutral"
              title={statusWord(proposal.status)}
            >
              <p>
                {t(proposal.status === "withdrawn" ? "catalog.proposal.withdrawn" : "catalog.proposal.waitingShop")}
              </p>
            </CircleCard>
          ) : null}
          {shared.canDecide && (waiting || decided) ? (
            <section className="card" aria-labelledby="decide">
              <h2 id="decide">{t("catalog.proposal.decideTitle")}</h2>
              {waiting ? (
                <form action={shared.act} className="decision">
                  <input type="hidden" name="intent" value="open" />
                  <input type="hidden" name="proposal" value={proposal.id} />
                  {/* Stage 1's accept makes the variant from Stage 1's description alone: the API
                      refuses it for a proposal that states more or that the shop corrected (FQ79),
                      which slice 4b approves through the editor. */}
                  {accepts ? (
                    <button type="submit" name="form" value="accept" className="primary" disabled={shared.pending}>
                      {t("catalog.proposal.accept")}
                    </button>
                  ) : (
                    <p className="notice">{t("catalog.proposal.stageOneOnly")}</p>
                  )}
                  <button
                    type="submit"
                    name="form"
                    value="match"
                    className="secondary-button"
                    disabled={shared.pending}
                  >
                    {t("catalog.proposal.match")}
                  </button>
                  <button
                    type="submit"
                    name="form"
                    value="reject"
                    className="text-button centred"
                    disabled={shared.pending}
                  >
                    {t("catalog.proposal.reject")}
                  </button>
                  <p className="secondary">{t("catalog.proposal.decideNote")}</p>
                </form>
              ) : (
                <p>{t("catalog.proposal.noDecision")}</p>
              )}
            </section>
          ) : null}
        </div>
      </div>
      <div className="actions-row">
        <Link className="link-button" href={shared.back} prefetch={false}>
          {t("catalog.proposal.back")}
        </Link>
      </div>
    </>
  );
}

/** What a decision's step didn't get through, with the request's reference when there is one. A
 * decision that got no answer may have been recorded, and its retry with nothing changed gets the
 * first receipt (T54). */
function ProblemPanel({
  problem,
  beyondStageOne = false,
}: {
  readonly problem: Problem;
  /** The proposal read again states more than Stage 1's accept takes, so an acceptance the catalog
   * refused was refused for that (src/submissions.ts `stageOneAccepts`), not for a variant in its
   * way. */
  readonly beyondStageOne?: boolean;
}) {
  const unknown = problem.kind === "unreachable";
  return (
    <StatusPanel
      tone="critical"
      role="alert"
      titleId="problem-title"
      level={3}
      title={t(unknown ? "catalog.problem.unknownTitle" : "catalog.problem.decideTitle")}
    >
      {problem.kind === "unreachable" ? <p>{t("catalog.problem.unknown")}</p> : null}
      {problem.kind === "gone" ? <p>{t("catalog.problem.gone")}</p> : null}
      {problem.kind === "variantGone" ? <p>{t("catalog.problem.variantGone")}</p> : null}
      {problem.kind === "held" ? (
        <p>{t(beyondStageOne ? "catalog.problem.heldBeyond" : "catalog.problem.held")}</p>
      ) : null}
      {problem.kind === "refused" ? (
        <>
          <p>{t("common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "unreachable" || problem.kind === "refused" ? (
        <p className="secondary">{t("common.help")}</p>
      ) : null}
    </StatusPanel>
  );
}

/** A decision form's draft, kept as it's edited, and what it lacks: from the server after a send,
 * or, once the operator has left the reason, from the page (F49's marked field). A match's variant
 * counts only while its choice is on the page: a new search can leave it out. */
function useDraft(state: FormState, visible?: ReadonlySet<string>) {
  const [typed, setDraft] = useState<Draft>(state.draft);
  const draft = visible === undefined || visible.has(typed.variant) ? typed : { ...typed, variant: "" };
  const [touched, setTouched] = useState(false);
  const checked = decisionBody(draft);
  const lacking: readonly Missing[] = "missing" in checked ? checked.missing : [];
  const sentLacking = state.missing ?? [];
  // The send stays disabled while something lacks, so once the reason was left every field that
  // lacks says so, not only the reason.
  const shows = (field: Missing) => lacking.includes(field) && (sentLacking.includes(field) || touched);
  useEffect(() => {
    // After a send that lacked something, focus its first field.
    const firstField = state.missing?.[0];
    if (firstField !== undefined) document.getElementById(`field-${firstField}`)?.focus();
  }, [state]);
  return {
    draft,
    setDraft,
    lacking,
    shows,
    leave: () => {
      setTouched(true);
    },
  };
}

/** The head of a decision's step: its title, then the shop. */
function StepHead({ shared, title }: { readonly shared: Shared; readonly title: string }) {
  return (
    <PageHead section={t("catalog.section")} badge={shared.badge} title={title} titleRef={shared.titleRef}>
      <p className="secondary">{shopWords(shared.proposal.merchant.business_name, shared.proposal.branch)}</p>
    </PageHead>
  );
}

/** The send and back buttons of a decision's form. */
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
  return (
    <>
      <button type="submit" name="intent" value="decide" className="primary" disabled={shared.pending || blocked}>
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

/** An acceptance's buttons once the catalog refused it: the match leads, as the API's way out, then
 * the acceptance again (the catalog may have changed), the rejection and the way back. */
function HeldButtons({ shared, blocked }: { readonly shared: Shared; readonly blocked: boolean }) {
  return (
    <>
      <button
        type="submit"
        name="intent"
        value="instead-match"
        formNoValidate
        className="primary"
        disabled={shared.pending}
      >
        {t("catalog.proposal.match")}
      </button>
      <button
        type="submit"
        name="intent"
        value="decide"
        className="secondary-button"
        disabled={shared.pending || blocked}
      >
        {shared.pending ? t("catalog.form.saving") : t("catalog.accept.confirm")}
      </button>
      <button
        type="submit"
        name="intent"
        value="instead-reject"
        formNoValidate
        className="text-button centred"
        disabled={shared.pending}
      >
        {t("catalog.proposal.reject")}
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

/** The state the proposal takes once the decision is confirmed. */
function AfterRow({ status }: { readonly status: ProposalStatus }) {
  return (
    <dl className="rows">
      <div className="row">
        <dt>{t("catalog.form.after")}</dt>
        <dd>{statusWord(status)}</dd>
      </div>
    </dl>
  );
}

/** The note for the record an acceptance or a match takes: internal, never shown to the shop. */
function NoteField({ form }: { readonly form: ReturnType<typeof useDraft> }) {
  const { draft, setDraft, shows, leave } = form;
  return (
    <ReasonField
      label={t("catalog.form.noteLabel")}
      help={t("catalog.form.noteHelp")}
      missing={t("catalog.form.noteMissing")}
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

/** "Ajouter au catalogue": a new variant from the proposal as written, with a note for the record. */
function AcceptView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const form = useDraft(state);
  const hydrated = useHydrated();
  return (
    <>
      <StepHead shared={shared} title={t("catalog.accept.title")} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <ProductCard shared={shared} />
          <section className="card" aria-labelledby="effect">
            <h2 id="effect">{t("catalog.accept.effectTitle")}</h2>
            <p>{t("catalog.accept.effect")}</p>
          </section>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("catalog.proposal.decideTitle")}</h2>
            <div className="decision">
              <NoteField form={form} />
              <AfterRow status="accepted" />
              {state.problem === undefined ? null : (
                <ProblemPanel problem={state.problem} beyondStageOne={!stageOneAccepts(shared.proposal)} />
              )}
              {state.problem?.kind === "held" ? (
                <HeldButtons shared={shared} blocked={hydrated && form.lacking.length > 0} />
              ) : (
                <FormButtons
                  shared={shared}
                  label={t("catalog.accept.confirm")}
                  blocked={hydrated && form.lacking.length > 0}
                />
              )}
            </div>
          </section>
          <AccessCard operation="decideCatalogProposal" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** One group of variants to match, as radio buttons. */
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
        <label key={choice.id} className="choice">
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
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** "Rattacher à une référence existante": choose the variant, among the possible duplicates or
 * found with the catalog's search, with a note for the record. */
function MatchView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const duplicates: readonly Choice[] = shared.proposal.possible_duplicates.map((v) => ({ ...v, line: "" }));
  const known = new Set(duplicates.map((c) => c.id));
  const found = (state.search?.results ?? []).filter((c) => !known.has(c.id));
  const form = useDraft(state, new Set([...known, ...found.map((c) => c.id)]));
  const hydrated = useHydrated();
  const { draft, setDraft, shows } = form;
  const choose = (variant: string) => {
    setDraft({ ...draft, variant });
  };
  return (
    <>
      <StepHead shared={shared} title={t("catalog.match.title")} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <ProductCard shared={shared} />
          <section className="card" aria-labelledby="choose">
            <h2 id="choose">{t("catalog.match.chooseTitle")}</h2>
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
              <button type="submit" name="intent" value="search" className="secondary-button" disabled={shared.pending}>
                {t("catalog.match.searchButton")}
              </button>
            </div>
            {duplicates.length === 0 ? null : (
              <ChoiceGroup
                legend={t("catalog.match.duplicates")}
                choices={duplicates}
                chosen={draft.variant}
                first
                invalid={shows("variant")}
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
                first={duplicates.length === 0}
                invalid={shows("variant")}
                onChoose={choose}
              />
            )}
            <p id="variant-error" className="field-error" role="alert">
              {shows("variant") ? t("catalog.match.variantMissing") : null}
            </p>
          </section>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("catalog.proposal.decideTitle")}</h2>
            <p>{t("catalog.match.effect")}</p>
            <div className="decision">
              <NoteField form={form} />
              <AfterRow status="matched" />
              {state.problem === undefined ? null : <ProblemPanel problem={state.problem} />}
              <FormButtons
                shared={shared}
                label={t("catalog.match.confirm")}
                blocked={hydrated && form.lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideCatalogProposal" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Refuser la proposition" (handoff 2's F34): the reason the shop will read, which says what's
 * missing or wrong so it can propose again (FQ33). */
function RejectView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const form = useDraft(state);
  const { draft, setDraft, shows, leave } = form;
  const hydrated = useHydrated();
  const { proposal } = shared;
  return (
    <>
      <StepHead shared={shared} title={t("catalog.reject.title")} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <section className="card" aria-labelledby="product">
            <h2 id="product">{proposal.proposed.product_name}</h2>
            <p className="secondary">{proposedLine(proposal.proposed)}</p>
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
                missing={t("catalog.reject.missing")}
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
              {state.problem === undefined ? null : <ProblemPanel problem={state.problem} />}
              <FormButtons
                shared={shared}
                label={t("catalog.reject.confirm")}
                blocked={hydrated && form.lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideCatalogProposal" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Décision enregistrée": the decision as decideCatalogProposal answered it. */
function RecordedView({ record, at, ...shared }: Shared & { readonly record: ProposalBody; readonly at: string }) {
  const done: StringKey =
    record.status === "matched"
      ? "catalog.recorded.matched"
      : record.status === "rejected"
        ? "catalog.recorded.rejected"
        : "catalog.recorded.accepted";
  const place = shopWords(record.merchant.business_name, record.branch);
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.recorded.title")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{at === "" ? place : `${place}\u00A0· ${at}`}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="recorded" icon="check" tone="confirmed" title={t("catalog.recorded.cardTitle")}>
            <p>{t(done, { label: record.variant?.label ?? "" })}</p>
            {record.status === "rejected" || record.reason === undefined ? null : (
              <p className="secondary">{t("catalog.recorded.noteKept")}</p>
            )}
          </CircleCard>
          <ProductCard shared={{ ...shared, proposal: record }} />
        </div>
        <div className="stack">
          <DecisionCard record={record} today={shared.today} id="recorded-decision" />
          <Link className="secondary-button" href={shared.back} prefetch={false}>
            {t("catalog.recorded.back")}
          </Link>
        </div>
      </div>
    </>
  );
}

/** STATE_CONFLICT: the proposal was read again behind this step. Usually another decision was
 * recorded first ("Proposition déjà décidée"); if it is still in review, it changed in another way.
 * After an earlier attempt that went unanswered, the decision now recorded may be this operator's
 * own, so the card says so instead of claiming it was someone else's. The text typed is shown for
 * the record, never sent again. */
function ConflictView({
  reason,
  uncertain,
  ...shared
}: Shared & { readonly reason: string; readonly uncertain: boolean }) {
  const { proposal } = shared;
  // Waiting for Studio or the shop, or withdrawn by it: changed, not decided by someone else.
  const open = !isDecided(proposal.status);
  const cardTitle = open
    ? t("catalog.conflict.changedCard")
    : uncertain
      ? t("catalog.conflict.recordedCard")
      : t("catalog.conflict.cardTitle");
  return (
    <>
      <StepHead shared={shared} title={open ? t("catalog.conflict.changedTitle") : t("catalog.conflict.title")} />
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="conflict" icon="clock" tone="warn" title={cardTitle}>
            <p>{t("catalog.conflict.body")}</p>
            {uncertain && !open ? <p>{t("catalog.conflict.maybeYours")}</p> : null}
            <p className="secondary">{t("catalog.conflict.now", { status: statusWord(proposal.status) })}</p>
          </CircleCard>
          {reason.trim() === "" ? null : (
            <section className="card" aria-labelledby="typed">
              <h2 id="typed">{t("catalog.conflict.typedTitle")}</h2>
              <p className="kept-text">{reason}</p>
              <p className="secondary">{t("catalog.conflict.typedKept")}</p>
            </section>
          )}
        </div>
        <div className="stack">
          {open ? null : <DecisionCard record={proposal} today={shared.today} id="decision" />}
          <form action={shared.act} className="decision">
            <button type="submit" name="intent" value="back" className="secondary-button" disabled={shared.pending}>
              {t("catalog.form.back")}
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
