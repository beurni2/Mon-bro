"use client";
// S03 / Dossier and its steps (spec §18, §19; ux §19, §27), built from handoff 1's F52 to F54 and
// handoff 2's F39 to F44:
// - the dossier (F52): the shop's details, its phone by its last two digits (T13), its categories
//   by name, its branches with their address, hours and public photos, the documents' facts, the
//   history, its status and what it permits, campaign eligibility apart (spec §18), then the
//   actions an administrator may take while it waits for a decision;
// - a document read with a reason (F39 to F41, ./document.tsx);
// - "Demander une correction" (F53), "Décision de vérification" (F54), "Refuser le dossier" (F42),
//   each with the reason the shop will read, then "Décision enregistrée" (F43), "Le dossier a
//   changé" (F44) and the refused state (F47).
// Each form posts to one server action (./actions.ts) and shows what comes back; focus moves to the
// title when the step changes, to what went wrong when a step fails and stays, and to the first
// field a decision lacks.
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import type { VerificationBody } from "../../../../src/api.ts";
import { REASON_MAX } from "../../../../src/command.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import {
  ACTIVITIES,
  decidable,
  decisionBody,
  isHttps,
  ITEMS,
  lastEvent,
  maskedPhone,
  submittedAt,
  week,
  type Activity,
  type Decision,
  type Draft,
  type Eligibility,
  type Missing,
  type VerificationItem,
  type VerificationStatus,
} from "../../../../src/verification.ts";
import { Icon, type IconName } from "../../../icons.tsx";
import { useHydrated } from "../../../use-hydrated.ts";
import { AccessCard } from "../../access.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { verificationStep } from "./actions.ts";
import { DocumentCard } from "./document-card.tsx";
import { DocumentReader } from "./document.tsx";
import type { FormState, Problem, VerificationState } from "./steps.ts";

/** The dossier's categories by name, in its order; their ids when the catalog couldn't be read. */
export interface CategoryNames {
  readonly available: boolean;
  readonly names: readonly string[];
}

type Act = (form: FormData) => void;

interface Shared {
  readonly verification: VerificationBody;
  readonly categories: CategoryNames;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  /** The instant dates are written against ("aujourd’hui" has no year). */
  readonly today: string;
  /** The queue, with the filter the dossier was opened from. */
  readonly back: string;
  readonly canDecide: boolean;
  readonly canRead: boolean;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

const START: VerificationState = { view: "dossier", kept: null };

export function VerificationFlow({
  verification,
  categories,
  badge,
  roles,
  now,
  back,
  canDecide,
  canRead,
}: {
  readonly verification: VerificationBody;
  readonly categories: CategoryNames;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  /** When the API answered (its Date header), or null. */
  readonly now: string | null;
  readonly back: string;
  readonly canDecide: boolean;
  readonly canRead: boolean;
}) {
  const [state, act, pending] = useActionState(verificationStep, START);
  const [reading, setReading] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string>("dossier");
  /** The document whose "Consulter la pièce" opened the reader, to give focus back to it. */
  const returnTo = useRef<string | null>(null);
  const where = reading === null ? state.view : "document";
  useEffect(() => {
    const failed = "problem" in state; // a state carries `problem` only when one happened
    const moved = shown.current !== where;
    shown.current = where;
    // The button pressed was disabled while the step ran, so focus would be lost: a step that
    // failed and stayed shows what went wrong, a new step its title; back from a document, the
    // button that opened it (T51). The document's steps move focus themselves (./document.tsx).
    if (where === "document") return;
    const opener = returnTo.current;
    returnTo.current = null;
    if (failed) document.getElementById("problem-title")?.focus();
    else if (moved && opener !== null) document.getElementById(`consult-${opener}`)?.focus();
    else if (moved) title.current?.focus();
  }, [state, where]);

  const today = now ?? lastEvent(verification.history)?.at ?? verification.merchant.created_at;
  const shared: Shared = {
    verification,
    categories,
    badge,
    roles,
    today,
    back,
    canDecide,
    canRead,
    act,
    pending,
    titleRef: title,
  };
  const reader = reading === null ? undefined : verification.documents.find((doc) => doc.id === reading);
  if (reader !== undefined) {
    return (
      <DocumentReader
        verification={verification}
        document={reader}
        badge={badge}
        today={today}
        onBack={() => {
          returnTo.current = reader.id;
          setReading(null);
        }}
      />
    );
  }
  switch (state.view) {
    case "dossier":
      return <DossierView {...shared} onRead={setReading} />;
    case "correction":
      return <CorrectionView key={state.command.key} {...shared} state={state} />;
    case "decision":
      return <DecisionView key={state.command.key} {...shared} state={state} />;
    case "reject":
      return <RejectView key={state.command.key} {...shared} state={state} />;
    case "recorded":
      return <RecordedView {...shared} record={state.record} at={state.at} />;
    case "conflict":
      return <ConflictView {...shared} code={state.code} reason={state.kept.reason} />;
    case "refused":
      return (
        <>
          <PageHead section={t("verification.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation="decideVerification" scope="action" roles={state.roles} reference={state.reference}>
            <form action={act}>
              <button type="submit" name="intent" value="back" className="secondary-button">
                {t("verification.backToDossier")}
              </button>
            </form>
          </Refused>
        </>
      );
  }
}

const LIST = new Intl.ListFormat("fr-FR", { style: "long", type: "conjunction" });

const statusWord = (status: VerificationStatus) => t(`verification.status.${status}`);
const activityWords = (activities: readonly Activity[]) =>
  activities.map((activity) => t(`verification.activity.${activity}`)).join(", ");
const itemWords = (items: readonly VerificationItem[]) =>
  items.map((item) => t(`verification.item.${item}`)).join(", ");

/** "Maison Awa · Gounghin" for a dossier of one branch; "Maison Awa · 2 boutiques" when the decision
 * covers several, so no step names one branch for all; the shop's name alone when it has none. */
function placeOf(verification: VerificationBody): string {
  const [branch, ...others] = verification.branches;
  if (branch === undefined) return verification.merchant.business_name;
  return others.length === 0
    ? t("verification.dossier.branch", { name: branch.name, zone: branch.zone.name })
    : `${verification.merchant.business_name}\u00A0· ${t("verification.dossier.branchCount", { count: verification.branches.length })}`;
}

/** The pictogram and the edge each status's card takes: forest for approved, the control grey for
 * the others, each with its pictogram, so the status never rests on colour alone. */
const STATUS_LOOK: Readonly<Record<VerificationStatus, { icon: IconName; tone: "confirmed" | "neutral" }>> = {
  draft: { icon: "info", tone: "neutral" },
  submitted: { icon: "clock", tone: "neutral" },
  needs_information: { icon: "info", tone: "neutral" },
  approved: { icon: "check", tone: "confirmed" },
  restricted: { icon: "warning", tone: "neutral" },
  rejected: { icon: "warning", tone: "neutral" },
};

/** A card with a pictogram in a cream circle beside its title, as F52's status cards. */
function CircleCard({
  id,
  icon,
  tone,
  title,
  children,
}: {
  readonly id: string;
  readonly icon: IconName;
  readonly tone: "confirmed" | "neutral" | "warn";
  readonly title: string;
  readonly children?: ReactNode;
}) {
  return (
    <section className={`card ${tone}`} aria-labelledby={id}>
      <div className="with-circle">
        <span className="circle">
          <Icon name={icon} />
        </span>
        <h2 id={id} className="card-lead">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

/** "Vérification de la boutique · En examen" (F52, F43): the status, then what it permits or asks
 * for, and Studio's last reason: an approval's is the note the shop never reads, and says so. */
function StatusCard({ record, id = "status" }: { readonly record: VerificationBody; readonly id?: string }) {
  const look = STATUS_LOOK[record.status];
  const last = lastEvent(record.history);
  const reason = last?.by === "studio" ? last.reason : undefined;
  const decided = record.status === "approved" || record.status === "restricted";
  return (
    <CircleCard
      id={id}
      icon={look.icon}
      tone={look.tone}
      title={t("verification.dossier.statusTitle", { status: statusWord(record.status) })}
    >
      {record.status === "submitted" || record.status === "draft" ? (
        <p>{t(`verification.dossier.statusBody.${record.status}`)}</p>
      ) : null}
      {record.status === "needs_information" ? (
        <p>
          {record.requested_items.length === 0
            ? t("verification.dossier.statusBody.needs_information")
            : t("verification.dossier.requested", { items: itemWords(record.requested_items) })}
        </p>
      ) : null}
      {decided ? (
        <p>
          {record.permitted_activities.length === 0
            ? t("verification.dossier.permittedNone")
            : t("verification.dossier.permitted", { activities: activityWords(record.permitted_activities) })}
        </p>
      ) : null}
      {reason === undefined ? null : (
        <p className="secondary">
          {t(record.status === "approved" ? "verification.dossier.lastNote" : "verification.dossier.lastReason", {
            reason,
          })}
        </p>
      )}
    </CircleCard>
  );
}

/** "Plans d’offre · Non évalués" (F52): campaign eligibility, apart from the verification (spec
 * §18), with what's still to check. */
function EligibilityCard({
  eligibility,
  title,
  note,
}: {
  readonly eligibility: Eligibility;
  readonly title?: string;
  readonly note?: string;
}) {
  const [first, ...rest] = eligibility.missing.map((missing) => t(`verification.eligibility.missing.${missing}`));
  // "Identité de règlement, préparation opérationnelle et activation du service": labels inside one
  // sentence, so only its first word keeps its capital.
  const items =
    first === undefined ? null : LIST.format([first, ...rest.map((x) => x.charAt(0).toLowerCase() + x.slice(1))]);
  return (
    <CircleCard
      id="eligibility"
      icon="lock"
      tone="neutral"
      title={
        title ??
        t("verification.eligibility.title", {
          status: t(`verification.eligibility.status.${eligibility.status}`),
        })
      }
    >
      <p>
        {note ??
          (items === null ? t("verification.eligibility.separate") : t("verification.eligibility.toCheck", { items }))}
      </p>
    </CircleCard>
  );
}

/** What a decision's step didn't get through, with the request's reference when there is one. A
 * decision that got no answer may have been recorded, and its retry with nothing changed gets the
 * first receipt (T54). */
function ProblemPanel({ problem }: { readonly problem: Problem }) {
  const unknown = problem.kind === "unreachable";
  return (
    <StatusPanel
      tone="critical"
      role="alert"
      titleId="problem-title"
      level={3}
      title={t(unknown ? "verification.problem.unknownTitle" : "verification.problem.decideTitle")}
    >
      {problem.kind === "unreachable" ? <p>{t("verification.problem.unknown")}</p> : null}
      {problem.kind === "gone" ? <p>{t("verification.problem.gone")}</p> : null}
      {problem.kind === "refused" ? (
        <>
          <p>{t("common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "gone" ? null : <p className="secondary">{t("common.help")}</p>}
    </StatusPanel>
  );
}

function DossierView({ onRead, ...shared }: Shared & { readonly onRead: (documentId: string) => void }) {
  const { verification, categories, today } = shared;
  const { merchant } = verification;
  const when = (at: string) => formatDateTime(at, { now: today });
  const [first, ...others] = verification.branches;
  const received = submittedAt(verification.history);
  const subtitle = [
    ...(first === undefined
      ? []
      : others.length === 0
        ? [`${first.zone.name}\u00A0· ${first.locality.name}`]
        : [t("verification.dossier.branchCount", { count: verification.branches.length })]),
    received === null
      ? t("verification.dossier.notSent")
      : t("verification.dossier.receivedOn", { time: when(received) }),
  ].join("\u00A0· ");
  const waiting = decidable(verification.status);
  return (
    <>
      <PageHead
        section={t("verification.section")}
        badge={shared.badge}
        title={t("verification.dossier.title", { name: merchant.business_name })}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{subtitle}</p>
      </PageHead>
      {shared.canDecide ? null : <p className="notice">{t("verification.dossier.readOnly")}</p>}
      {categories.available ? null : <p className="notice">{t("verification.dossier.categoriesUnavailable")}</p>}
      <div className="recordgrid">
        <div className="stack">
          <section className="card" aria-labelledby="info">
            <h2 id="info">{t("verification.dossier.infoTitle")}</h2>
            <dl className="rows">
              <div className="row">
                <dt>{t("verification.dossier.name")}</dt>
                <dd>{merchant.business_name}</dd>
              </div>
              <div className="row">
                <dt>{t("verification.dossier.phone")}</dt>
                <dd>{maskedPhone(merchant.business_phone_suffix)}</dd>
              </div>
              <div className="row">
                <dt>{t("verification.dossier.categories")}</dt>
                <dd>
                  {categories.names.length === 0 ? t("verification.dossier.noCategory") : categories.names.join(", ")}
                </dd>
              </div>
              <div className="row">
                <dt>{t("verification.dossier.registered")}</dt>
                <dd>{when(merchant.created_at)}</dd>
              </div>
            </dl>
          </section>
          {verification.note === undefined ? null : (
            <section className="card" aria-labelledby="note">
              <h2 id="note">{t("verification.dossier.noteTitle")}</h2>
              <p>{verification.note}</p>
            </section>
          )}
          <h2 className="visually-hidden">{t("verification.dossier.branchesTitle")}</h2>
          {verification.branches.map((branch) => (
            <BranchCard key={branch.id} branch={branch} />
          ))}
          <section className="stack" aria-labelledby="documents">
            <h2 id="documents" className="group-title">
              {t("verification.dossier.documentsTitle")}
            </h2>
            {verification.documents.length === 0 ? (
              <p className="card">{t("verification.dossier.noDocuments")}</p>
            ) : (
              verification.documents.map((doc) => (
                <DocumentCard key={doc.id} document={doc} today={today} level={3}>
                  {shared.canRead ? (
                    <button
                      type="button"
                      id={`consult-${doc.id}`}
                      className="link-button"
                      onClick={() => {
                        onRead(doc.id);
                      }}
                    >
                      {t("verification.dossier.consult")}
                      <span className="visually-hidden"> {t(`verification.item.${doc.kind}`)}</span>
                    </button>
                  ) : null}
                </DocumentCard>
              ))
            )}
            <p className="secondary">
              {t(shared.canRead ? "verification.dossier.docsAccess" : "verification.dossier.docsReadOnly")}
            </p>
          </section>
          <section className="card" aria-labelledby="history">
            <h2 id="history">{t("verification.dossier.historyTitle")}</h2>
            <ol className="history-list">
              {verification.history.map((event, index) => (
                // The history is kept whole and in order (ux §27); its steps have no id of their own.
                <li key={index}>
                  <p className="strong">
                    {t("verification.dossier.historyStep", { status: statusWord(event.status), time: when(event.at) })}
                  </p>
                  <p className="secondary">{t(`verification.dossier.historyBy.${event.by}`)}</p>
                  {event.reason === undefined ? null : (
                    <p>
                      {t(
                        event.status === "approved"
                          ? "verification.dossier.historyNote"
                          : "verification.dossier.historyReason",
                        { reason: event.reason },
                      )}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>
        <div className="stack">
          <StatusCard record={verification} />
          <EligibilityCard eligibility={verification.campaign_eligibility} />
          {shared.canDecide ? (
            <section className="card" aria-labelledby="actions">
              <h2 id="actions">{t("verification.dossier.actionsTitle")}</h2>
              {waiting ? (
                <form action={shared.act} className="decision">
                  <DossierFields verification={verification} />
                  <input type="hidden" name="intent" value="open" />
                  <button
                    type="submit"
                    name="form"
                    value="correction"
                    className="secondary-button"
                    disabled={shared.pending}
                  >
                    {t("verification.dossier.correction")}
                  </button>
                  <button type="submit" name="form" value="decision" className="primary" disabled={shared.pending}>
                    {t("verification.dossier.decide")}
                  </button>
                  <button
                    type="submit"
                    name="form"
                    value="reject"
                    className="text-button centred"
                    disabled={shared.pending}
                  >
                    {t("verification.dossier.reject")}
                  </button>
                </form>
              ) : (
                <p>
                  {t(
                    verification.status === "draft" || verification.status === "needs_information"
                      ? `verification.dossier.noDecision.${verification.status}`
                      : "verification.dossier.noDecision.decided",
                  )}
                </p>
              )}
            </section>
          ) : null}
        </div>
      </div>
      <div className="actions-row">
        <Link className="link-button" href={shared.back} prefetch={false}>
          {t("verification.dossier.back")}
        </Link>
      </div>
    </>
  );
}

/** A branch: its name and zone, where it is, its week and its public photos (spec §18). Photos open
 * in a new window: Studio's content security policy loads no image from another origin
 * (src/headers.ts), and the photos are the public derivatives the storefront shows (ADR-010). */
function BranchCard({ branch }: { readonly branch: VerificationBody["branches"][number] }) {
  const id = `branch-${branch.id}`;
  const days = week(branch.hours);
  // Public photos open in a new window; only https links, as for documents.
  const photos = branch.photos.filter((photo) => isHttps(photo.url));
  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id}>{t("verification.dossier.branch", { name: branch.name, zone: branch.zone.name })}</h2>
      <dl className="rows">
        <div className="row">
          <dt>{t("verification.dossier.locality")}</dt>
          <dd>{branch.locality.name}</dd>
        </div>
        <div className="row">
          <dt>{t("verification.dossier.address")}</dt>
          <dd>{branch.address}</dd>
        </div>
        {branch.landmark === undefined ? null : (
          <div className="row">
            <dt>{t("verification.dossier.landmark")}</dt>
            <dd>{branch.landmark}</dd>
          </div>
        )}
      </dl>
      <h3>{t("verification.dossier.hours")}</h3>
      {branch.hours.length === 0 ? (
        <p className="secondary">{t("verification.dossier.noHours")}</p>
      ) : (
        <dl className="rows">
          {days.map(({ day, periods }) => (
            <div key={day} className="row">
              <dt>{t(`verification.day.${day}`)}</dt>
              <dd>
                {periods.length === 0
                  ? t("verification.dossier.closed")
                  : periods.map(([opens, closes]) => t("verification.dossier.period", { opens, closes })).join(", ")}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <h3>{t("verification.dossier.photos")}</h3>
      {photos.length === 0 ? (
        // The labelled missing-photo state (FQ19), as handoff 0's component sheet draws it.
        <div className="photo-missing">
          <Icon name="photo" />
          <p className="strong">{t("verification.item.branch_photo")}</p>
          <p className="secondary">{t("verification.dossier.photoMissing")}</p>
        </div>
      ) : (
        <>
          <ul className="photo-links">
            {photos.map((photo, index) => (
              <li key={photo.id}>
                <a className="link-button" href={photo.url} target="_blank" rel="noopener noreferrer">
                  {t("verification.dossier.photoOpen", { n: index + 1 })}
                  <span className="visually-hidden"> {t("verification.document.newWindow")}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="secondary">{t("verification.dossier.photosNote")}</p>
        </>
      )}
    </section>
  );
}

/** What opening a decision's form sends: the dossier and its version as the page shows it, which
 * the form then keeps for its If-Match (T54; ./steps.ts openForm). */
function DossierFields({ verification }: { readonly verification: VerificationBody }) {
  return (
    <>
      <input type="hidden" name="verification" value={verification.id} />
      <input type="hidden" name="version" value={verification.version} />
    </>
  );
}

/** A decision form's draft, kept as it's edited, and what it lacks: from the server after a send,
 * or, once the operator has left the reason, from the page (F49's marked field). */
function useDraft(state: FormState) {
  const [draft, setDraft] = useState<Draft>(state.draft);
  const [touched, setTouched] = useState(false);
  const checked = decisionBody(draft);
  const lacking: readonly Missing[] = "missing" in checked ? checked.missing : [];
  const sentLacking = state.missing ?? [];
  const shows = (field: Missing) =>
    lacking.includes(field) && (sentLacking.includes(field) || (field === "reason" && touched));
  useEffect(() => {
    // After a send that lacked something, focus its first field.
    const firstField = state.missing?.[0];
    if (firstField !== undefined) document.getElementById(`field-${firstField}`)?.focus();
  }, [state]);
  const toggle = <K extends "activities" | "items">(key: K, value: Draft[K][number], on: boolean) => {
    setDraft((current) => {
      const list = current[key] as readonly string[];
      const nextList = on ? [...list, value] : list.filter((x) => x !== value);
      return { ...current, [key]: nextList };
    });
  };
  return {
    draft,
    setDraft,
    lacking,
    shows,
    toggle,
    leave: () => {
      setTouched(true);
    },
  };
}

/** The reason's field, with its help and what it lacks. */
function ReasonField({
  label,
  help,
  missing,
  placeholder,
  value,
  required,
  invalid,
  onChange,
  onBlur,
}: {
  readonly label: string;
  readonly help: string;
  readonly missing: string;
  readonly placeholder: string;
  readonly value: string;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
}) {
  return (
    <>
      <label htmlFor="field-reason" className="card-lead">
        {label}
      </label>
      <textarea
        id="field-reason"
        name="reason"
        rows={3}
        maxLength={REASON_MAX}
        required={required}
        className={invalid ? "reason-field invalid" : "reason-field"}
        placeholder={placeholder}
        aria-invalid={invalid}
        aria-describedby="reason-help reason-error"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onBlur={onBlur}
      />
      <p id="reason-help" className="secondary">
        {help}
      </p>
      <p id="reason-error" className="field-error" role="alert">
        {invalid ? missing : null}
      </p>
    </>
  );
}

/** A checkbox per choice, in a fieldset with its legend, and what it lacks. */
function Choices<T extends string>({
  field,
  legend,
  title = false,
  help,
  missing,
  choices,
  chosen,
  word,
  invalid,
  name,
  onToggle,
}: {
  readonly field: Missing;
  readonly legend: string;
  /** True when the legend is its card's title (F53's "Pièces à compléter"), set as a heading. */
  readonly title?: boolean;
  readonly help?: string;
  readonly missing: string;
  readonly choices: readonly T[];
  readonly chosen: readonly T[];
  readonly word: (choice: T) => string;
  readonly invalid: boolean;
  readonly name: string;
  readonly onToggle: (choice: T, on: boolean) => void;
}) {
  return (
    <fieldset className="choices" aria-describedby={`${field}-help ${field}-error`}>
      <legend className={title ? "legend-title" : "card-lead"}>{legend}</legend>
      {choices.map((choice, index) => (
        <label key={choice} className="choice">
          <input
            type="checkbox"
            id={index === 0 ? `field-${field}` : undefined}
            name={name}
            aria-invalid={invalid}
            value={choice}
            checked={chosen.includes(choice)}
            onChange={(event) => {
              onToggle(choice, event.target.checked);
            }}
          />
          <span>{word(choice)}</span>
        </label>
      ))}
      <p id={`${field}-help`} className="secondary">
        {help ?? ""}
      </p>
      <p id={`${field}-error`} className="field-error" role="alert">
        {invalid ? missing : null}
      </p>
    </fieldset>
  );
}

/** The head of a decision's step: its title, then the dossier's first branch. */
function StepHead({
  shared,
  title,
  note,
}: {
  readonly shared: Shared;
  readonly title: string;
  readonly note?: string;
}) {
  const where = placeOf(shared.verification);
  return (
    <PageHead section={t("verification.section")} badge={shared.badge} title={title} titleRef={shared.titleRef}>
      <p className="secondary">{note === undefined ? where : `${where}\u00A0· ${note}`}</p>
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
        {shared.pending ? t("verification.saving") : label}
      </button>
      <button
        type="submit"
        name="intent"
        value="back"
        formNoValidate
        className="text-button centred"
        disabled={shared.pending}
      >
        {t("verification.backToDossier")}
      </button>
    </>
  );
}

/** "Demander une correction" (F53): the items to complete, and one message the shop will read (the
 * contract's request_information takes one reason, "as the shop will read it"). */
function CorrectionView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const { draft, setDraft, lacking, shows, toggle, leave } = useDraft(state);
  const hydrated = useHydrated();
  return (
    <>
      <StepHead shared={shared} title={t("verification.correction.title")} />
      <form action={shared.act} className="recordgrid" noValidate>
        <input type="hidden" name="decision" value="request_information" />
        <div className="stack">
          <div className="card">
            <Choices
              field="items"
              legend={t("verification.correction.itemsTitle")}
              title
              missing={t("verification.correction.itemsMissing")}
              choices={ITEMS}
              chosen={draft.items}
              word={(item) => t(`verification.item.${item}`)}
              invalid={shows("items")}
              name="item"
              onToggle={(item, on) => {
                toggle("items", item, on);
              }}
            />
          </div>
          <section className="card" aria-labelledby="after">
            <h2 id="after">{t("verification.correction.afterTitle")}</h2>
            <p className="place-state status-badge">{statusWord("needs_information")}</p>
            <p>{t("verification.correction.after")}</p>
          </section>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="message">
            <h2 id="message">{t("verification.correction.messageTitle")}</h2>
            <div className="decision">
              <ReasonField
                label={t("verification.correction.message")}
                help={t("verification.correction.messageHelp")}
                missing={t("verification.correction.messageMissing")}
                placeholder={t("verification.correction.placeholder")}
                value={draft.reason}
                required
                invalid={shows("reason")}
                onChange={(reason) => {
                  setDraft({ ...draft, reason });
                }}
                onBlur={leave}
              />
              {state.problem === undefined ? null : <ProblemPanel problem={state.problem} />}
              <FormButtons
                shared={shared}
                label={t("verification.correction.send")}
                blocked={hydrated && lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideVerification" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Décision de vérification" (F54): approve with the activities it permits, or approve with a
 * restriction, naming the activities still permitted (the contract's `restrict`). */
function DecisionView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const { draft, setDraft, lacking, shows, toggle, leave } = useDraft(state);
  const hydrated = useHydrated();
  const restrict = draft.decision === "restrict";
  // Each decision keeps its own text: the approval's note is internal, the restriction's reason is
  // read by the shop, so switching never carries one into the other.
  const [other, setOther] = useState("");
  const choose = (decision: Decision) => {
    if (decision === draft.decision) return;
    setOther(draft.reason);
    setDraft({ ...draft, decision, reason: other });
  };
  return (
    <>
      <StepHead shared={shared} title={t("verification.decision.title")} note={t("verification.decision.preview")} />
      <form action={shared.act} className="recordgrid" noValidate>
        <div className="stack">
          <div className="card">
            <fieldset className="choices">
              <legend className="legend-title">{t("verification.decision.choiceTitle")}</legend>
              {(["approve", "restrict"] as const).map((decision) => (
                <label key={decision} className="choice">
                  <input
                    type="radio"
                    name="decision"
                    value={decision}
                    checked={draft.decision === decision}
                    onChange={() => {
                      choose(decision);
                    }}
                  />
                  <span>{t(`verification.decision.${decision}`)}</span>
                </label>
              ))}
            </fieldset>
            <Choices
              field="activities"
              legend={t(restrict ? "verification.decision.keptTitle" : "verification.decision.permittedTitle")}
              {...(restrict ? { help: t("verification.decision.keptHelp") } : {})}
              missing={t("verification.decision.activitiesMissing")}
              choices={ACTIVITIES}
              chosen={draft.activities}
              word={(activity) => t(`verification.activity.${activity}`)}
              invalid={shows("activities")}
              name="activity"
              onToggle={(activity, on) => {
                toggle("activities", activity, on);
              }}
            />
            <div className="decision">
              <ReasonField
                label={t(restrict ? "verification.decision.restrictLabel" : "verification.decision.noteLabel")}
                help={t(restrict ? "verification.decision.restrictHelp" : "verification.decision.noteHelp")}
                missing={t(restrict ? "verification.decision.reasonMissing" : "verification.decision.noteMissing")}
                placeholder={t("verification.decision.placeholder")}
                value={draft.reason}
                required
                invalid={shows("reason")}
                onChange={(reason) => {
                  setDraft({ ...draft, reason });
                }}
                onBlur={leave}
              />
            </div>
          </div>
        </div>
        <div className="stack">
          <EligibilityCard
            eligibility={shared.verification.campaign_eligibility}
            title={t("verification.eligibility.separateTitle")}
            note={t("verification.eligibility.decisionNote")}
          />
          <section className="card" aria-labelledby="effect">
            <h2 id="effect">{t("verification.decision.effectTitle")}</h2>
            <dl className="rows">
              <div className="row">
                <dt>{t("verification.decision.effectShop")}</dt>
                <dd>{statusWord(restrict ? "restricted" : "approved")}</dd>
              </div>
              <div className="row">
                <dt>{t("verification.decision.takesEffect")}</dt>
                <dd>{t("verification.decision.atConfirmation")}</dd>
              </div>
            </dl>
            <p>{t("verification.decision.effectBody")}</p>
            <div className="decision">
              {state.problem === undefined ? null : <ProblemPanel problem={state.problem} />}
              <FormButtons
                shared={shared}
                label={t("verification.decision.confirm")}
                blocked={hydrated && lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideVerification" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Refuser le dossier" (handoff 2's F42): the reason the shop will read. F42's promise of a
 * re-examination is left out: appeals come in Stage 8 (docs/plans/stage-1-web.md). */
function RejectView({ state, ...shared }: Shared & { readonly state: FormState }) {
  const { draft, setDraft, lacking, shows, leave } = useDraft(state);
  const hydrated = useHydrated();
  const { verification } = shared;
  return (
    <>
      <StepHead shared={shared} title={t("verification.reject.title")} />
      <form action={shared.act} className="recordgrid" noValidate>
        <input type="hidden" name="decision" value="reject" />
        <div className="stack">
          <section className="card" aria-labelledby="reject-dossier">
            <h2 id="reject-dossier">
              {t("verification.dossier.title", { name: verification.merchant.business_name })}
            </h2>
            <dl className="rows">
              <div className="row">
                <dt>{t("verification.reject.rowStatus")}</dt>
                <dd>{statusWord(verification.status)}</dd>
              </div>
              <div className="row">
                <dt>{t("verification.reject.rowPlans")}</dt>
                <dd>{t(`verification.eligibility.status.${verification.campaign_eligibility.status}`)}</dd>
              </div>
            </dl>
          </section>
          <CircleCard id="visible" icon="info" tone="neutral" title={t("verification.reject.visibleTitle")}>
            <p>{t("verification.reject.visible")}</p>
          </CircleCard>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("verification.reject.reviewTitle")}</h2>
            <div className="decision">
              <ReasonField
                label={t("verification.reject.label")}
                help={t("verification.reject.help")}
                missing={t("verification.decision.reasonMissing")}
                placeholder={t("verification.decision.placeholder")}
                value={draft.reason}
                required
                invalid={shows("reason")}
                onChange={(reason) => {
                  setDraft({ ...draft, reason });
                }}
                onBlur={leave}
              />
              <dl className="rows">
                <div className="row">
                  <dt>{t("verification.reject.after")}</dt>
                  <dd>{statusWord("rejected")}</dd>
                </div>
              </dl>
              {state.problem === undefined ? null : <ProblemPanel problem={state.problem} />}
              <FormButtons
                shared={shared}
                label={t("verification.reject.confirm")}
                blocked={hydrated && lacking.length > 0}
              />
            </div>
          </section>
          <AccessCard operation="decideVerification" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Décision enregistrée" (handoff 2's F43): the shop's new status, what it permits or asks for, and
 * Studio's reason, as the API recorded them; campaign eligibility stays apart. */
function RecordedView({ record, at, ...shared }: Shared & { readonly record: VerificationBody; readonly at: string }) {
  const reason = lastEvent(record.history)?.reason;
  // An approval's note stays in the dossier's history; the other reasons reach the shop (the
  // merchant's Verification carries a reason with needs_information, restricted or rejected only).
  const follow: StringKey =
    reason === undefined
      ? "verification.recorded.follow"
      : record.status === "approved"
        ? "verification.recorded.followNote"
        : "verification.recorded.followReason";
  return (
    <>
      <PageHead
        section={t("verification.section")}
        badge={shared.badge}
        title={t("verification.recorded.title")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{at === "" ? placeOf(record) : `${placeOf(record)}\u00A0· ${at}`}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <StatusCard record={record} id="recorded-status" />
          <section className="card" aria-labelledby="follow">
            <h2 id="follow">{t("verification.recorded.followTitle")}</h2>
            <p>{t(follow)}</p>
          </section>
        </div>
        <div className="stack">
          <EligibilityCard
            eligibility={record.campaign_eligibility}
            note={t("verification.eligibility.recordedNote")}
          />
          <Link className="secondary-button" href={shared.back} prefetch={false}>
            {t("verification.recorded.back")}
          </Link>
        </div>
      </div>
    </>
  );
}

/** "Le dossier a changé" (handoff 2's F44): another decision was recorded (STATE_CONFLICT), or the
 * dossier changed since it was read (VERSION_CONFLICT). The dossier was read again behind this step;
 * the reason typed is kept for the next decision. */
function ConflictView({
  code,
  reason,
  ...shared
}: Shared & { readonly code: "VERSION_CONFLICT" | "STATE_CONFLICT"; readonly reason: string }) {
  const { verification, today } = shared;
  const last = lastEvent(verification.history);
  const titleKey: StringKey =
    code === "STATE_CONFLICT" ? "verification.conflict.decidedTitle" : "verification.conflict.changedTitle";
  return (
    <>
      <StepHead shared={shared} title={t("verification.conflict.title")} />
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="conflict" icon="clock" tone="warn" title={t(titleKey)}>
            <p>{t("verification.conflict.body")}</p>
            {last === null ? null : (
              <p className="secondary">
                {t("verification.conflict.now", {
                  status: statusWord(verification.status),
                  time: formatDateTime(last.at, { now: today }),
                })}
              </p>
            )}
          </CircleCard>
          {reason.trim() === "" ? null : (
            <section className="card" aria-labelledby="typed">
              <h2 id="typed">{t("verification.conflict.typedTitle")}</h2>
              <p className="kept-text">{reason}</p>
              <p className="secondary">{t("verification.conflict.typedKept")}</p>
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="conflict-actions">
            <h2 id="conflict-actions">{t("verification.conflict.actions")}</h2>
            <form action={shared.act} className="decision">
              <button type="submit" name="intent" value="back" className="primary" disabled={shared.pending}>
                {t("verification.conflict.reload")}
              </button>
              <button type="button" className="primary" disabled>
                {t("verification.conflict.confirm")}
              </button>
              <Link className="link-button centred-link" href={shared.back} prefetch={false}>
                {t("verification.conflict.back")}
              </Link>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
