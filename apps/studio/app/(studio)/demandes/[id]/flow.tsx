"use client";
// S05 / Demande and its steps (spec §19; ux §19; T1, T8, T13, T14, T54), as handoff 4's part 8 draws
// them (F34 to F43, R04), with handoff 3's F11 for a removal recorded:
// - the request: its reference, product and line, the catalog photograph's label (never loaded,
//   FQ56), the buyer by the masked reference the API gives (T13), what the buyer requires and
//   prefers, the zones and the end, the buyer's description, and where it stands; its offers by
//   branch with their totals and its threads and reservations counted; its reports; its decisions;
//   and its reference photos (links signed for this operator, opened apart, T14). No budget anywhere
//   (T8): Studio never reads it.
// - "Décider", for an administrator: "Préparer le retrait" previews the removal, "Classer les
//   signalements" opens the dismissal's review. Support reads and sees that the Administration decides.
// - The review before deciding (ux §19, "Décision proposée"): who's affected, the outcome, the
//   effective time and the reason. A dismissal shows the reports it decides beside it (F36); a removal
//   "Conséquences par élément" from its preview (each open offer suspended, the threads made
//   read-only, the reservations kept; R04), counted down from the time the API gave it (T1) and at
//   zero "Aperçu périmé", with the reason kept, as the API would (F39). What a send didn't get
//   through is said in that same card, over the reason (F38).
// - "Décision enregistrée" (F37, F11): the outcome, what changed on each offer, thread and
//   reservation, who and when, and the reason, from the API's answer.
// - "La demande a changé" (F40): what happened across the page, the reason that wasn't recorded, and
//   the way to read the request again. The request gone and the refused state (F47) are built from
//   components, as the archive's are.
// F10 and F11 draw a suspension ("Suspendre la publication", "Publication suspendue"); the contract's
// removal is final and the buyer reads "Retirée par Mon Bro" (FQ74), so the page says "Retirer la
// demande" and "Demande retirée" in their place, as part 8 does.
// Each step posts to one server action (./actions.ts) and shows what comes back; focus moves to the
// title when the step changes, or to what happened when nothing was done, and to what went wrong
// when a step fails and stays.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { secondsLeft } from "../../../../src/command.ts";
import { duration } from "../../../../src/format.ts";
import {
  conditionWords,
  intentStateWords,
  offerStateWords,
  outcomeWords,
  previewOffers,
  requiredLine,
  warrantyWords,
  type Decidable,
  type Decision,
  type IntentRecord,
} from "../../../../src/intents.ts";
import { reasonWords } from "../../../../src/review-reports.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";
import { CatalogPhoto } from "../../catalogue/produits/catalog-photo.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { OperatorLine } from "../../viewer-access.tsx";
import { moderationStep } from "./actions.ts";
import type { ModerationState, Previewed, Problem, Recorded } from "./steps.ts";

type Act = (form: FormData) => void;

interface Shared {
  readonly record: IntentRecord;
  readonly openReports: readonly string[];
  readonly decidable: Decidable;
  /** What the viewer's roles may decide. */
  readonly admin: Decidable;
  readonly badge: string | null;
  /** The queue, with the filters it was opened with (ux §19). */
  readonly back: string;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

/** What tells one step from the next: its view, and a preview by its id, so a new preview after
 * "Aperçu périmé" is a new step too. */
const stepOf = (state: ModerationState): string =>
  state.view === "preview" ? `preview ${state.preview.body.preview_id}` : state.view;

/** Focus on what happened, for a step that did nothing: its card is over the request it leaves as it was. */
const focusOutcome = () => {
  document.getElementById("outcome-title")?.focus();
};

export function ModerationFlow({
  record,
  openReports,
  decidable,
  admin,
  badge,
  back,
}: {
  readonly record: IntentRecord;
  readonly openReports: readonly string[];
  readonly decidable: Decidable;
  readonly admin: Decidable;
  readonly badge: string | null;
  readonly back: string;
}) {
  const [state, act, pending] = useActionState(moderationStep, { view: "start", intentId: record.id });
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<ModerationState | null>(null);
  useEffect(() => {
    // The page's first state is announced by its own title and panels; focus moves only after a step.
    const before = shown.current;
    shown.current = state;
    if (before === null) return;
    const failed = "problem" in state; // a state carries `problem` only when one happened
    const missing = "reasonMissing" in state; // and `reasonMissing` only when the reason was
    const moved = stepOf(before) !== stepOf(state);
    // The button pressed was disabled while the step ran, so focus would be lost: a step that failed
    // and stayed shows what went wrong, a reason missing its field (each time it's sent without
    // one, unless the preview went out of date meanwhile: "Aperçu périmé" asks for none), a step that
    // did nothing what happened, and a new step its title (T51).
    if (failed) document.getElementById("problem-title")?.focus();
    else if (missing && document.getElementById("outcome-title") === null)
      document.getElementById("field-reason")?.focus();
    else if (moved && (state.view === "stale" || state.view === "changed")) focusOutcome();
    else if (moved) title.current?.focus();
  }, [state]);

  const shared: Shared = { record, openReports, decidable, admin, badge, back, act, pending, titleRef: title };
  switch (state.view) {
    case "start":
      return <StartView {...shared} problem={state.problem} />;
    case "dismissal":
      return <DismissalView {...shared} state={state} />;
    case "preview":
      return <PreviewView key={state.preview.body.preview_id} {...shared} state={state} />;
    case "stale":
      return <StaleView {...shared} state={state} />;
    case "changed":
      return <ChangedView {...shared} state={state} />;
    case "gone":
      return (
        <>
          <PageHead
            section={t("moderation.section")}
            badge={badge}
            title={t("moderation.request.notFoundTitle")}
            titleRef={title}
          />
          <StatusPanel tone="neutral" title={t("moderation.request.notFoundTitle")}>
            <p>{t("moderation.request.notFound")}</p>
            <Link className="link-button" href={back} prefetch={false}>
              {t("moderation.request.toQueue")}
            </Link>
          </StatusPanel>
        </>
      );
    case "decided":
      return <DecidedView {...shared} recorded={state.recorded} />;
    case "refused":
      return (
        <>
          <PageHead section={t("moderation.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation={state.operation} scope="action" roles={state.roles} reference={state.reference}>
            <Link className="secondary-button" href={back} prefetch={false}>
              {t("moderation.review.back")}
            </Link>
          </Refused>
        </>
      );
  }
}

/** The page's head: its title, the request's reference with its state, or "aperçu avant
 * confirmation" while a decision is reviewed, and when the request was read (T52). */
function Head({ record, badge, titleRef, reviewing }: Shared & { readonly reviewing: boolean }) {
  return (
    <PageHead section={t("moderation.section")} badge={badge} title={t("moderation.request.title")} titleRef={titleRef}>
      <p className="secondary">
        {reviewing
          ? t("moderation.request.subPreview", { id: record.id })
          : t("moderation.request.sub", { id: record.id, state: intentStateWords(record.state) })}
      </p>
      <p className="secondary">
        {t("common.refreshed", { time: formatDateTime(record.serverTime, { now: record.serverTime }) })}
      </p>
    </PageHead>
  );
}

/** The request's card (F34): the reference, product, line and the catalog photograph's label, the buyer
 * by the masked reference (T13), what the buyer requires, the zones and the end; then the
 * preferences, the warranty, the alternatives, the buyer's description, when it was published and
 * where it stands. Never a budget (T8). */
function RequestCard({ record }: { readonly record: IntentRecord }) {
  const now = record.serverTime;
  const { product } = record;
  const condition = conditionWords(record.condition);
  const required = requiredLine(record.requirements);
  const preferences = record.requirements.filter((one) => !one.required);
  return (
    <section className="card stack entrycard" aria-labelledby="request-card">
      <h2 id="request-card">{t("moderation.request.card", { id: record.id })}</h2>
      <div className="mediahead">
        <div>
          <h3 className="doc-title">{product.title}</h3>
          <p className="secondary">
            {product.line === ""
              ? t("moderation.request.lineNoProduct", { condition, quantity: record.quantity })
              : t("moderation.request.line", { product: product.line, condition, quantity: record.quantity })}
          </p>
        </div>
        <CatalogPhoto kind={product.photo} compact />
      </div>
      <p className="secondary">{t("moderation.request.buyer", { reference: record.buyer })}</p>
      {required === null ? null : <p>{t("moderation.request.requirements", { list: required })}</p>}
      <p className="secondary">
        {t("moderation.request.zones", {
          zones: record.zones.join(" · "),
          time: formatDateTime(record.expiresAt, { now }),
        })}
      </p>
      {product.archived ? <p className="secondary">{t("moderation.request.archived")}</p> : null}
      <dl className="rows">
        {preferences.map((one) => (
          <div className="row" key={`${one.label} ${one.words}`}>
            <dt>{t("moderation.request.preference", { label: one.label })}</dt>
            <dd>{one.words}</dd>
          </div>
        ))}
        <div className="row">
          <dt>{t("moderation.request.warranty")}</dt>
          <dd>{warrantyWords(record.warranty)}</dd>
        </div>
        <div className="row">
          <dt>{t("moderation.request.alternatives")}</dt>
          <dd>
            {record.acceptsAlternatives
              ? t("moderation.request.alternativesYes")
              : t("moderation.request.alternativesNo")}
          </dd>
        </div>
      </dl>
      {record.description === null ? null : (
        <>
          <h3>{t("moderation.request.description")}</h3>
          <p className="kept-text">{record.description}</p>
        </>
      )}
      <p className="secondary">
        {t("moderation.request.published", { time: formatDateTime(record.createdAt, { now }) })}
      </p>
      <p className="badge">{intentStateWords(record.state)}</p>
    </section>
  );
}

/** The buyer's reference photos, each in its dashed box (F34): links signed for this operator, opened
 * apart with no referrer (T14). */
function PhotosCard({ record }: { readonly record: IntentRecord }) {
  if (record.photos.length === 0) return null;
  const now = record.serverTime;
  return (
    <section className="card stack" aria-labelledby="photos-title">
      <h2 id="photos-title">{t("moderation.request.photos")}</h2>
      <ul className="plain-list photo-tiles">
        {record.photos.map((photo, index) => (
          <li key={index} className="photo-tile">
            <Icon name="photo" />
            <a
              className="link-button"
              href={photo.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("moderation.request.photoLabel", { number: index + 1 })}
            >
              {t("moderation.request.photoLink", { number: index + 1 })}
            </a>
            <p className="secondary">
              {t("moderation.request.photoUntil", { time: formatDateTime(photo.expiresAt, { now }) })}
            </p>
          </li>
        ))}
      </ul>
      <p className="secondary">{t("moderation.request.photoHelp")}</p>
    </section>
  );
}

/** Every report on the request: why, by which branch, what it added, when, and whether it's decided. */
function ReportsCard({ record }: { readonly record: IntentRecord }) {
  const now = record.serverTime;
  return (
    <section className="card stack" aria-labelledby="reports-title">
      <h2 id="reports-title">{t("moderation.reports.title")}</h2>
      <ul className="plain-list ruled">
        {record.reports.map((report) => (
          <li key={report.id} className="stack tight">
            <h3>{t("moderation.reports.line", { reason: reasonWords(report.reason), branch: report.branch })}</h3>
            {report.note === null ? null : <p className="kept-text">{report.note}</p>}
            <p className="secondary">
              {t("moderation.reports.received", { time: formatDateTime(report.receivedAt, { now }) })} ·{" "}
              {report.state === "open" ? t("moderation.reports.open") : t("moderation.reports.decided")}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The request's offers by branch, each with its state and total, and its threads and reservations,
 * counted (F34; T8: counts only). */
function FollowCard({ record }: { readonly record: IntentRecord }) {
  return (
    <section className="card stack" aria-labelledby="follow-title">
      <h2 id="follow-title">{t("moderation.follow.title")}</h2>
      {record.offers.length === 0 ? (
        <p>{t("moderation.follow.noOffers")}</p>
      ) : (
        <ul className="plain-list ruled">
          {record.offers.map((offer, index) => (
            <li key={index} className="stack tight">
              <h3>{t("moderation.follow.offer", { branch: offer.branch })}</h3>
              <p className="badge">{offerStateWords(offer.state)}</p>
              <div className="offer-total">
                <p className="amount">{formatAmount(offer.totalXof)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <dl className="rows">
        <div className="row">
          <dt>{t("moderation.follow.threads")}</dt>
          <dd>{record.threads}</dd>
        </div>
        <div className="row">
          <dt>{t("moderation.follow.reservations")}</dt>
          <dd>{record.reservations}</dd>
        </div>
      </dl>
    </section>
  );
}

/** "Conséquences par élément" (R04, F35), from the removal's preview: each open offer suspended, the
 * threads made read-only, the reservations kept. */
function EffectCard({ preview }: { readonly preview: Previewed }) {
  const offers = previewOffers(preview.body);
  const { effect } = preview.body;
  return (
    <section className="card stack" aria-labelledby="effect-title">
      <h2 id="effect-title">{t("moderation.effect.title")}</h2>
      <ul className="plain-list ruled">
        {offers.map((offer, index) => (
          <li key={index} className="stack tight">
            <h3>{t("moderation.effect.offer", { branch: offer.branch, amount: formatAmount(offer.totalXof) })}</h3>
            <p>{t("moderation.effect.offerEffect")}</p>
          </li>
        ))}
        {offers.length === 0 ? (
          <li className="stack tight">
            <h3>{t("moderation.effect.noOffers")}</h3>
            <p>{t("moderation.effect.noOffersEffect")}</p>
          </li>
        ) : null}
        <li className="stack tight">
          <h3>{t("moderation.effect.threads", { count: effect.threads_read_only })}</h3>
          <p>{t("moderation.effect.threadsEffect")}</p>
        </li>
        <li className="stack tight">
          <h3>{t("moderation.effect.reservations", { count: effect.reservations_kept })}</h3>
          <p>{t("moderation.effect.reservationsEffect")}</p>
        </li>
      </ul>
    </section>
  );
}

/** The request's decisions, newest first (F42, F43): the outcome, who and when, the reason, and how
 * many reports it decided. */
function DecisionsCard({ record }: { readonly record: IntentRecord }) {
  if (record.decisions.length === 0) return null;
  const now = record.serverTime;
  return (
    <section className="card confirmed stack" aria-labelledby="decisions-title">
      <h2 id="decisions-title">{t("moderation.history.title")}</h2>
      <ul className="plain-list ruled">
        {record.decisions.map((decision, index) => (
          <li key={index} className="stack tight">
            <h3>{decisionLine(decision, formatDateTime(decision.decidedAt, { now }))}</h3>
            <p className="kept-text">{decision.reason}</p>
            <p className="secondary">{t("moderation.decided.reports", { count: decision.reportsDecided })}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const decisionLine = (decision: Decision, time: string): string =>
  decision.by === null
    ? t("moderation.history.line", { outcome: outcomeWords(decision.outcome), time })
    : t("moderation.history.lineBy", { outcome: outcomeWords(decision.outcome), name: decision.by, time });

/** The request beside a review, with what that decision reaches: the reports it decides (F36), or a
 * removal's consequences (R04); then the request's earlier decisions, if any. */
function ReviewColumn({ record, children }: { readonly record: IntentRecord; readonly children: ReactNode }) {
  return (
    <div className="stack">
      <RequestCard record={record} />
      {children}
      <DecisionsCard record={record} />
    </div>
  );
}

/** What a step didn't get through, with the request's reference when there is one; in the decision's
 * own card for a decision (F38). A decision that got no answer may have been recorded, and its retry
 * with nothing changed gets the first receipt (T54). */
function ProblemPanel({
  problem,
  step,
  level = 3,
  inDoubt = false,
}: {
  readonly problem: Problem;
  readonly step: "preview" | "remove" | "dismiss";
  /** The title's level: 3 inside the decision's card. */
  readonly level?: 2 | 3;
  /** An earlier attempt got no answer: this one's failure says nothing about that one. */
  readonly inDoubt?: boolean;
}) {
  if (problem.kind === "unreachable" && step !== "preview") {
    return (
      <CircleCard
        id="problem-title"
        icon="clock"
        tone="neutral"
        role="alert"
        level={level}
        title={t(`moderation.${step}.unknownTitle`)}
      >
        <p>{t(`moderation.${step}.unknown`)}</p>
      </CircleCard>
    );
  }
  const titleKey: StringKey =
    step === "preview" ? "moderation.remove.previewFailedTitle" : `moderation.${step}.failedTitle`;
  const maybe: StringKey = step === "dismiss" ? "moderation.dismiss.maybeDismissed" : "moderation.remove.maybeRemoved";
  return (
    <StatusPanel tone="critical" role="alert" titleId="problem-title" level={level} title={t(titleKey)}>
      {problem.kind === "unreachable" ? (
        <p>{inDoubt ? t(maybe) : t("common.unchanged")}</p>
      ) : (
        <>
          <p>{inDoubt ? t(maybe) : t("common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      )}
      <p className="secondary">{t("common.help")}</p>
    </StatusPanel>
  );
}

/** A form's hidden fields: the request it names. */
const Names = ({ record }: { readonly record: IntentRecord }) => (
  <input type="hidden" name="intent" value={record.id} />
);

/** "Choisir une autre décision", last in the decision's card: back to the request as the API now says it. */
function OtherDecision({ record, act, pending, onSend }: Shared & { readonly onSend: () => void }) {
  return (
    <form action={act} onSubmit={onSend} className="centred-form">
      <Names record={record} />
      <button type="submit" name="step" value="reread" className="link-button centred-link" disabled={pending}>
        {t("moderation.review.other")}
      </button>
    </form>
  );
}

const BackToQueue = ({ back }: { readonly back: string }) => (
  <Link className="link-button centred-link" href={back} prefetch={false}>
    {t("moderation.review.back")}
  </Link>
);

/** The request and what may be decided from it (F34, F41 to F43). */
function StartView({ problem, ...shared }: Shared & { readonly problem: Problem | undefined }) {
  const { record, decidable, admin, act, pending, openReports, back } = shared;
  const dismiss = decidable.dismiss && admin.dismiss;
  const remove = decidable.remove && admin.remove;
  return (
    <>
      <Head {...shared} reviewing={false} />
      <div className="recordgrid divided">
        <div className="stack">
          <RequestCard record={record} />
          <FollowCard record={record} />
          <ReportsCard record={record} />
          <DecisionsCard record={record} />
          <PhotosCard record={record} />
        </div>
        <div className="stack">
          {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" level={2} />}
          {dismiss || remove ? (
            <section className="card" aria-labelledby="decide-title">
              <h2 id="decide-title">{t("moderation.decide.title")}</h2>
              <p>{t("moderation.decide.lead")}</p>
              {remove ? (
                <form action={act} className="decision">
                  <Names record={record} />
                  <button
                    type="submit"
                    name="step"
                    value="preview"
                    className="primary"
                    aria-describedby="remove-help"
                    disabled={pending}
                  >
                    {t("moderation.decide.remove")}
                  </button>
                  <p id="remove-help" className="secondary">
                    {t("moderation.decide.removeHelp")}
                  </p>
                </form>
              ) : null}
              {dismiss ? (
                <form action={act} className={remove ? "decision apart" : "decision"}>
                  <Names record={record} />
                  {openReports.map((id) => (
                    <input key={id} type="hidden" name="report" value={id} />
                  ))}
                  <button
                    type="submit"
                    name="step"
                    value="dismissal"
                    className="secondary-button"
                    aria-describedby="dismiss-help"
                    disabled={pending}
                  >
                    {t("moderation.decide.dismiss")}
                  </button>
                  <p id="dismiss-help" className="secondary">
                    {t("moderation.decide.dismissHelp")}
                  </p>
                </form>
              ) : null}
            </section>
          ) : decidable.dismiss || decidable.remove ? (
            <CircleCard id="decide-title" icon="lock" tone="neutral" title={t("moderation.decide.adminOnlyTitle")}>
              <p>{t("moderation.decide.adminOnly")}</p>
            </CircleCard>
          ) : (
            <CircleCard
              id="decide-title"
              icon="info"
              tone="neutral"
              title={t(record.state === "removed" ? "moderation.decided.removedCard" : "moderation.decide.noneTitle")}
            >
              <p>{t(record.state === "removed" ? "moderation.decide.removedOnly" : "moderation.decide.none")}</p>
            </CircleCard>
          )}
          <BackToQueue back={back} />
        </div>
      </div>
    </>
  );
}

/** "Personnes concernées": the buyer by the masked reference, and each branch the decision reaches. */
function People({ buyer, branches }: { readonly buyer: string; readonly branches: readonly string[] }) {
  return (
    <ul className="plain-list">
      <li>{t("moderation.review.buyer", { reference: buyer })}</li>
      {[...new Set(branches)].map((branch) => (
        <li key={branch}>{branch}</li>
      ))}
    </ul>
  );
}

/** The reason field, marked once it was left empty or sent without a reason the API takes (F49);
 * never where it may stay empty (`required` false: a new preview needs none). */
function useReason(initial: string, missing: boolean, required = true) {
  const [reason, setReason] = useState(initial);
  const [touched, setTouched] = useState(false);
  const shows = required && (missing || (touched && reason.trim() === ""));
  const field = (
    <ReasonField
      label={t("moderation.review.reason")}
      help={t("moderation.review.reasonHelp")}
      missing={t("moderation.review.reasonMissing")}
      placeholder={t("moderation.review.reasonPlaceholder")}
      value={reason}
      required={required}
      invalid={shows}
      onChange={setReason}
      onBlur={() => {
        setTouched(true);
      }}
    />
  );
  return { field };
}

/** The buttons a review's forms send with: its decision, a new preview, or the way to another decision. */
type Sent = "decide" | "preview" | "other";

/** The outcome a review proposes, and what it does (F36, F38). */
function Result({ result, line }: { readonly result: StringKey; readonly line: StringKey }) {
  return (
    <div className="stack tight">
      <h3>{t("moderation.review.result", { result: t(result) })}</h3>
      <p>{t(line)}</p>
    </div>
  );
}

/** The dismissal's review (F36): the open reports it names, who's affected, the request staying as it
 * is, effective at the confirmation, and the reason (ux §19). */
function DismissalView({
  state,
  ...shared
}: Shared & { readonly state: Extract<ModerationState, { view: "dismissal" }> }) {
  const { record, act, pending, back } = shared;
  const { field } = useReason(state.reason, state.reasonMissing === true);
  const [sent, setSent] = useState<Sent | null>(null);
  const named = new Set(state.reports);
  const branches = record.reports.filter((report) => named.has(report.id)).map((report) => report.branch);
  const open = record.reports.filter((report) => report.state === "open").length;
  return (
    <>
      <Head {...shared} reviewing />
      <div className="recordgrid divided">
        <ReviewColumn record={record}>
          <ReportsCard record={record} />
        </ReviewColumn>
        <div className="stack">
          <section className="card stack" aria-labelledby="review-title">
            <h2 id="review-title">{t("moderation.review.title")}</h2>
            <dl className="rows closed">
              <div className="row">
                <dt>{t("moderation.review.people")}</dt>
                <dd>
                  <People buyer={record.buyer} branches={branches} />
                </dd>
              </div>
            </dl>
            <Result result="moderation.dismiss.result" line="moderation.dismiss.resultLine" />
            <dl className="rows closed">
              <div className="row">
                <dt>{t("moderation.dismiss.reports")}</dt>
                <dd>
                  {state.reports.length}
                  {open > state.reports.length ? (
                    <span className="secondary block">
                      {t("moderation.dismiss.oldest", { count: state.reports.length })}
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>
            {state.problem === undefined ? null : (
              <ProblemPanel problem={state.problem} step="dismiss" inDoubt={state.unanswered !== undefined} />
            )}
            {state.problem === undefined && state.unanswered !== undefined ? (
              <p className="strong" role="status">
                {t("moderation.dismiss.maybeDismissed")}
              </p>
            ) : null}
            <form
              action={act}
              onSubmit={() => {
                setSent("decide");
              }}
              className="decision"
              noValidate
            >
              <Names record={record} />
              {field}
              <OperatorLine operation="dismissStudioIntentReports" />
              <button type="submit" name="step" value="dismiss" className="primary" disabled={pending}>
                {pending && sent === "decide" ? t("moderation.dismiss.saving") : t("moderation.dismiss.confirm")}
              </button>
            </form>
            <OtherDecision
              {...shared}
              onSend={() => {
                setSent("other");
              }}
            />
          </section>
          <BackToQueue back={back} />
        </div>
      </div>
    </>
  );
}

/** The seconds the preview has left: from the API's answer, measured since with the browser's
 * monotonic clock (T1). The page keys this view by the preview's id, so a failed attempt at the same
 * preview keeps the count. */
function useSecondsLeft(preview: Previewed): number {
  const total = secondsLeft(preview.body);
  const [left, setLeft] = useState(total);
  useEffect(() => {
    if (total <= 0) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const remaining = Math.max(0, total - (performance.now() - start) / 1000);
      setLeft(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [total]);
  return left;
}

const branchesOf = (preview: Previewed): readonly string[] => previewOffers(preview.body).map((offer) => offer.branch);

/** A removal's review (R04, F35, F38), or the same once its preview is out of date (F39): its
 * consequences beside the request, who's affected, the outcome, effective at the confirmation, then
 * the reason and the button. One layout for both, so a preview whose time runs out while the
 * operator types keeps the field, its words and its caret. */
function RemovalReview({
  shared,
  preview,
  outcome,
  notice,
  field,
  foot,
  button,
  onSend,
  onOther,
}: {
  readonly shared: Shared;
  /** The preview shown; none when there's none left to show. */
  readonly preview: Previewed | null;
  /** What happened, across the page. */
  readonly outcome: ReactNode;
  /** What the operator should know, over the reason. */
  readonly notice: ReactNode;
  readonly field: ReactNode;
  readonly foot: ReactNode;
  readonly button: { readonly step: "remove" | "preview"; readonly label: string };
  readonly onSend: () => void;
  readonly onOther: () => void;
}) {
  const { record, act, pending, back } = shared;
  return (
    <>
      <Head {...shared} reviewing />
      {outcome}
      <div className="recordgrid divided">
        <ReviewColumn record={record}>{preview === null ? null : <EffectCard preview={preview} />}</ReviewColumn>
        <div className="stack">
          <section className="card stack" aria-labelledby="review-title">
            <h2 id="review-title">{t("moderation.review.title")}</h2>
            <dl className="rows closed">
              <div className="row">
                <dt>{t("moderation.review.people")}</dt>
                <dd>
                  <People
                    buyer={preview?.body.buyer ?? record.buyer}
                    branches={preview === null ? [] : branchesOf(preview)}
                  />
                </dd>
              </div>
            </dl>
            <Result result="moderation.remove.result" line="moderation.remove.resultLine" />
            <dl className="rows closed">
              <div className="row">
                <dt>{t("moderation.review.effective")}</dt>
                <dd>{t("moderation.review.effectiveAt")}</dd>
              </div>
            </dl>
            {notice}
            <form action={act} onSubmit={onSend} className="decision" noValidate>
              <Names record={record} />
              {field}
              {foot}
              <OperatorLine operation="removeStudioIntent" />
              <button type="submit" name="step" value={button.step} className="primary" disabled={pending}>
                {button.label}
              </button>
            </form>
            <OtherDecision {...shared} onSend={onOther} />
          </section>
          <BackToQueue back={back} />
        </div>
      </div>
    </>
  );
}

/** "Aperçu périmé", across the page: nothing was removed, or an earlier attempt may have been. */
function StaleOutcome({ preview, uncertain }: { readonly preview: Previewed | null; readonly uncertain: boolean }) {
  return (
    <CircleCard id="outcome-title" icon="clock" tone="neutral" role="alert" title={t("moderation.remove.staleTitle")}>
      <p className={uncertain ? "strong" : undefined}>
        {t(uncertain ? "moderation.remove.maybeRemoved" : "moderation.remove.nothing")}
      </p>
      {preview === null ? null : (
        <p className="secondary">{t("moderation.remove.previewedAt", { time: preview.at })}</p>
      )}
    </CircleCard>
  );
}

const StaleNotice = () => (
  <CircleCard id="stale" icon="clock" tone="neutral" level={3} title={t("moderation.remove.staleCard")}>
    <p>{t("moderation.remove.stale")}</p>
  </CircleCard>
);

/** The removal's review, with the time its preview has left; at the end of it, "Aperçu périmé" in the
 * page, as the API would say (T1). */
function PreviewView({ state, ...shared }: Shared & { readonly state: Extract<ModerationState, { view: "preview" }> }) {
  const { preview } = state;
  const { pending } = shared;
  const left = useSecondsLeft(preview);
  const expired = left <= 0;
  // Which button sent the step that's running: only a removal on its way keeps the preview past its
  // time; a new preview asked from "Aperçu périmé" keeps that view while it runs.
  const [sent, setSent] = useState<Sent | null>(null);
  // Out of time, the preview shows "Aperçu périmé" in the page, unless a removal is on its way or an
  // attempt is in doubt: then only an answer to the same key can tell whether it was made, so the
  // preview stays, with its retry (T54).
  const outOfTime = expired && !(pending && sent === "decide") && state.unanswered === undefined;
  const { field } = useReason(state.reason, state.reasonMissing === true, !outOfTime);
  useEffect(() => {
    // An operator typing the reason keeps their place: the outcome is announced without the focus.
    if (outOfTime && document.activeElement?.id !== "field-reason") focusOutcome();
  }, [outOfTime]);
  const send = (what: Sent) => () => {
    setSent(what);
  };
  if (outOfTime) {
    return (
      <RemovalReview
        shared={shared}
        preview={preview}
        outcome={<StaleOutcome preview={preview} uncertain={false} />}
        notice={<StaleNotice />}
        field={field}
        foot={null}
        button={{ step: "preview", label: t("moderation.remove.previewAgain") }}
        onSend={send("preview")}
        onOther={send("other")}
      />
    );
  }
  return (
    <RemovalReview
      shared={shared}
      preview={preview}
      outcome={null}
      notice={
        state.problem !== undefined ? (
          <ProblemPanel problem={state.problem} step="remove" inDoubt={state.unanswered !== undefined} />
        ) : state.unanswered !== undefined ? (
          <p className="strong" role="status">
            {t("moderation.remove.maybeRemoved")}
          </p>
        ) : null
      }
      field={field}
      foot={
        <p className="secondary with-icon">
          <Icon name="clock" />
          {expired ? t("moderation.remove.expired") : t("moderation.remove.validFor", { time: duration(left) })}
        </p>
      }
      button={{
        step: "remove",
        label: t(pending && sent === "decide" ? "moderation.remove.saving" : "moderation.remove.confirm"),
      }}
      onSend={send("decide")}
      onOther={send("other")}
    />
  );
}

/** "Aperçu périmé" (F39) as the API says it: the review as it was, its reason kept, and a new preview
 * to ask for before removing. */
function StaleView({ state, ...shared }: Shared & { readonly state: Extract<ModerationState, { view: "stale" }> }) {
  const { field } = useReason(state.reason, false, false);
  const uncertain = state.uncertain === true;
  return (
    <RemovalReview
      shared={shared}
      preview={state.preview}
      outcome={<StaleOutcome preview={state.preview} uncertain={uncertain} />}
      notice={
        <>
          <StaleNotice />
          {state.problem === undefined ? null : (
            <ProblemPanel problem={state.problem} step="preview" inDoubt={uncertain} />
          )}
        </>
      }
      field={field}
      foot={null}
      button={{ step: "preview", label: t("moderation.remove.previewAgain") }}
      onSend={() => undefined}
      onOther={() => undefined}
    />
  );
}

/** "La demande a changé" (F40): across the page, that nothing was done from here (or that an earlier
 * attempt may have been); the reason typed, said not recorded unless that attempt may have carried
 * it; and the request to read again before deciding. */
function ChangedView({ state, ...shared }: Shared & { readonly state: Extract<ModerationState, { view: "changed" }> }) {
  const { record, act, pending, back } = shared;
  return (
    <>
      <Head {...shared} reviewing={false} />
      <CircleCard id="outcome-title" icon="info" tone="neutral" role="alert" title={t("moderation.changed.title")}>
        {state.uncertain === true ? (
          <>
            <p>
              {t(
                state.step === "dismiss" ? "moderation.changed.dismissUncertain" : "moderation.changed.removeUncertain",
              )}
            </p>
            <p className="strong">{t("moderation.changed.maybeYours")}</p>
          </>
        ) : (
          <p>{t(state.step === "dismiss" ? "moderation.changed.dismiss" : "moderation.changed.remove")}</p>
        )}
      </CircleCard>
      <div className="recordgrid divided">
        <ReviewColumn record={record}>
          <ReportsCard record={record} />
        </ReviewColumn>
        <div className="stack">
          {state.reason.trim() === "" ? null : (
            <section className="card stack internal" aria-labelledby="typed-title">
              <h2 id="typed-title">
                {t(state.uncertain === true ? "moderation.review.reason" : "moderation.changed.typed")}
              </h2>
              <p className="kept-text">{state.reason}</p>
            </section>
          )}
          <form action={act}>
            <Names record={record} />
            <button
              type="submit"
              name="step"
              value="reread"
              className="secondary-button wide-button"
              disabled={pending}
            >
              {t("moderation.changed.reread")}
            </button>
          </form>
          <BackToQueue back={back} />
        </div>
      </div>
    </>
  );
}

/** "Décision enregistrée" (F37, F11): the outcome, what changed on each offer, thread and reservation for a
 * removal, and the action recorded: who, when and why. */
function DecidedView({ recorded, ...shared }: Shared & { readonly recorded: Recorded }) {
  const { decision, at } = recorded;
  const { act, pending, back, record } = shared;
  const removed = decision.outcome === "removed";
  const applied = decision.applied;
  return (
    <>
      <PageHead
        section={t("moderation.section")}
        badge={shared.badge}
        title={t("moderation.decided.title")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{decision.intentId}</p>
      </PageHead>
      <div className="recordgrid divided">
        <div className="stack">
          <CircleCard
            id="decided"
            icon="check"
            tone="confirmed"
            title={t(removed ? "moderation.decided.removedCard" : "moderation.decided.dismissedCard")}
          >
            <p>{t(removed ? "moderation.decided.removed" : "moderation.decided.dismissed")}</p>
          </CircleCard>
          <dl className="rows">
            <div className="row">
              <dt>{t("moderation.decided.reportsDecided")}</dt>
              <dd>{decision.reportsDecided}</dd>
            </div>
          </dl>
          {removed && applied !== null ? (
            <table className="datatable" role="table">
              <caption className="visually-hidden">{t("moderation.decided.caption")}</caption>
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">
                    {t("moderation.decided.colItem")}
                  </th>
                  <th scope="col" role="columnheader">
                    {t("moderation.decided.colChange")}
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {decision.suspendedOffers.map((offer, index) => (
                  <tr role="row" key={index}>
                    <th scope="row" role="rowheader">
                      {t("moderation.decided.offer", { branch: offer.branch })}
                    </th>
                    <td role="cell" data-label={t("moderation.decided.colChange")}>
                      {t("moderation.decided.offerChange")}
                    </td>
                  </tr>
                ))}
                {decision.suspendedOffers.length === 0 ? (
                  <tr role="row">
                    <th scope="row" role="rowheader">
                      {t("moderation.decided.noOffers")}
                    </th>
                    <td role="cell" data-label={t("moderation.decided.colChange")}>
                      {t("moderation.decided.noOffersChange")}
                    </td>
                  </tr>
                ) : null}
                <tr role="row">
                  <th scope="row" role="rowheader">
                    {t("moderation.decided.threads", { count: applied.threadsReadOnly })}
                  </th>
                  <td role="cell" data-label={t("moderation.decided.colChange")}>
                    {t("moderation.decided.threadsChange")}
                  </td>
                </tr>
                <tr role="row">
                  <th scope="row" role="rowheader">
                    {t("moderation.decided.reservations", { count: applied.reservationsKept })}
                  </th>
                  <td role="cell" data-label={t("moderation.decided.colChange")}>
                    {applied.reservationsKept === 0
                      ? t("moderation.decided.reservationsNone")
                      : t("moderation.decided.reservationsKept")}
                  </td>
                </tr>
              </tbody>
            </table>
          ) : null}
        </div>
        <div className="stack">
          <section className="card confirmed stack" aria-labelledby="action-title">
            <h2 id="action-title">{t("moderation.decided.action")}</h2>
            <p className="strong">
              {decision.by === null ? at : t("moderation.decided.by", { name: decision.by, time: at })}
            </p>
            <p className="kept-text">{t("moderation.decided.reason", { reason: decision.reason })}</p>
          </section>
          <form action={act}>
            <input type="hidden" name="intent" value={record.id} />
            <button
              type="submit"
              name="step"
              value="reread"
              className="secondary-button wide-button"
              disabled={pending}
            >
              {t("moderation.decided.toRecord")}
            </button>
          </form>
          <BackToQueue back={back} />
        </div>
      </div>
    </>
  );
}
