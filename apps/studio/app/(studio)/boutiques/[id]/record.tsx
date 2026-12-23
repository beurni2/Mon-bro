// A shop's verification as Studio reads it (studio §7.2; spec §18, §19; ux §19, §27; FQ19; T9, T13,
// T14), on the server: the shop or its one branch by name, its state and when its dossier arrived;
// what the shop says of itself, its phone by its last two digits (T13) and the Plans d'offre, which
// are checked apart; where each branch is and when it's open; the façade's photos and the documents'
// facts, whose contents open only through ./document-read.tsx; the history; and the decision, once
// there is one. A text the decision already shows isn't repeated in the history.
import { formatDateTime } from "@monbro/domain/format";

import type { VerificationBody } from "../../../../src/api.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import {
  isHttps,
  lastEvent,
  maskedPhone,
  sizeWords,
  submittedAt,
  week,
  type Eligibility,
  type HistoryEvent,
  type SameDays,
  type VerificationStatus,
} from "../../../../src/verification.ts";
import { Icon } from "../../../icons.tsx";
import { Facts, Lines } from "../../facts.tsx";
import { PageHead } from "../../head.tsx";
import { activityWords } from "./activities.ts";
import { DocumentRead } from "./document-read.tsx";

type When = (at: string) => string;
type Branch = VerificationBody["branches"][number];

const LIST = new Intl.ListFormat("fr-FR", { style: "long", type: "conjunction" });

/** Words inside a sentence keep no capital of their own. */
const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

const branchWords = (branch: Pick<Branch, "name" | "zone">) =>
  t("verification.dossier.branch", { name: branch.name, zone: branch.zone.name });

/** "Maison Awa · Gounghin" for a dossier of one branch; the shop's name alone for any other. */
function titleOf(verification: VerificationBody): string {
  const [branch, ...others] = verification.branches;
  return branch === undefined || others.length > 0 ? verification.merchant.business_name : branchWords(branch);
}

/** What a decision covers: the one branch, or the shop with its branches named. */
export function scopeOf(verification: VerificationBody): string {
  const { branches, merchant } = verification;
  return branches.length < 2
    ? titleOf(verification)
    : t("verification.dossier.branches", {
        name: merchant.business_name,
        count: branches.length,
        list: LIST.format(branches.map(branchWords)),
      });
}

export function VerificationHead({
  verification,
  when,
  refreshed,
}: {
  readonly verification: VerificationBody;
  readonly when: When;
  readonly refreshed: string | null;
}) {
  const received = submittedAt(verification.history);
  const { length } = verification.branches;
  return (
    <PageHead title={titleOf(verification)}>
      <div className="head-line">
        <p className="badge">{t(`verification.status.${verification.status}`)}</p>
        {length < 2 ? null : <p>{t("verification.dossier.branchCount", { count: length })}</p>}
      </div>
      <p>
        {received === null
          ? t("verification.dossier.notSent")
          : t("verification.dossier.receivedOn", { time: when(received) })}
      </p>
      {refreshed === null ? null : <p className="secondary">{t("common.refreshed", { time: refreshed })}</p>}
    </PageHead>
  );
}

export function VerificationRecord({
  verification,
  categories,
  canRead,
  when,
}: {
  readonly verification: VerificationBody;
  /** The shop's categories, by name. */
  readonly categories: readonly string[];
  /** The viewer may open the documents. */
  readonly canRead: boolean;
  readonly when: When;
}) {
  const { merchant, branches, note } = verification;
  return (
    <>
      <section className="stack" aria-labelledby="info-title">
        <h2 id="info-title">{t("verification.dossier.infoTitle")}</h2>
        <Facts
          facts={[
            { label: t("verification.dossier.name"), value: merchant.business_name },
            { label: t("verification.dossier.phone"), value: maskedPhone(merchant.business_phone_suffix) },
            {
              label: t("verification.dossier.categories"),
              value: categories.length === 0 ? t("verification.dossier.noCategory") : categories.join(", "),
            },
            { label: t("verification.dossier.registered"), value: when(merchant.created_at) },
            {
              label: t("verification.dossier.plans"),
              value: <Plans eligibility={verification.campaign_eligibility} />,
            },
            note === undefined
              ? null
              : {
                  label: t("verification.dossier.note"),
                  value: <span className="kept-text">{note}</span>,
                  long: true,
                },
          ]}
        />
      </section>
      <section className="stack" aria-labelledby="address-title">
        <h2 id="address-title">{t("verification.dossier.addressTitle")}</h2>
        {branches.length === 0 ? <p>{t("verification.dossier.noBranch")}</p> : null}
        {branches.map((branch) => (
          <div key={branch.id} className="stack">
            {branches.length < 2 ? null : <h3>{branchWords(branch)}</h3>}
            <Facts
              facts={[
                {
                  label: t("verification.dossier.zone"),
                  value: `${branch.zone.name}, ${branch.locality.name}`,
                },
                { label: t("verification.dossier.address"), value: branch.address },
                branch.landmark === undefined
                  ? null
                  : { label: t("verification.dossier.landmark"), value: branch.landmark },
                { label: t("verification.dossier.hours"), value: <Hours branch={branch} /> },
              ]}
            />
          </div>
        ))}
      </section>
      <Checks verification={verification} canRead={canRead} when={when} />
    </>
  );
}

/** The Plans d'offre are checked apart from the shop (spec §18): their state, and what they lack. */
function Plans({ eligibility }: { readonly eligibility: Eligibility }) {
  const missing = eligibility.missing.map((one) => lower(t(`verification.eligibility.missing.${one}`)));
  return (
    <>
      <span className="block">{t(`verification.eligibility.status.${eligibility.status}`)}</span>
      {missing.length === 0 ? null : (
        <span className="secondary block">
          {t("verification.eligibility.toCheck", { items: LIST.format(missing) })}
        </span>
      )}
    </>
  );
}

/** "Dimanche", "Samedi et dimanche", "Lundi au samedi". */
function daysWords([first, ...others]: SameDays["days"]): string {
  const from = t(`verification.day.${first}`);
  const last = others.at(-1);
  if (last === undefined) return from;
  const to = lower(t(`verification.day.${last}`));
  return t(others.length === 1 ? "verification.dossier.twoDays" : "verification.dossier.days", { from, to });
}

/** "Lundi au samedi · 8 h – 18 h", then "Dimanche · Fermé". */
function Hours({ branch }: { readonly branch: Branch }) {
  if (branch.hours.length === 0) return t("verification.dossier.noHours");
  return (
    <Lines
      lines={week(branch.hours).map(({ days, periods }) =>
        t("verification.dossier.dayHours", {
          days: daysWords(days),
          hours:
            periods.length === 0
              ? t("verification.dossier.closed")
              : periods.map(([opens, closes]) => t("verification.dossier.period", { opens, closes })).join(", "),
        }),
      )}
    />
  );
}

/** The words for each file type the contract accepts (UploadContentType). */
const TYPE_KEY = { "application/pdf": "pdf", "image/jpeg": "jpeg", "image/png": "png" } as const;

/** The evidence: each branch's façade, whose public photos open apart (Studio's content security policy
 * loads no image from another origin, src/headers.ts), or its missing photo said (FQ19); then each
 * document, by what it proves, never its contents (T13, T14). */
function Checks({
  verification,
  canRead,
  when,
}: {
  readonly verification: VerificationBody;
  readonly canRead: boolean;
  readonly when: When;
}) {
  const { branches, documents } = verification;
  const several = branches.length > 1;
  return (
    <section className="stack" aria-labelledby="checks-title">
      <h2 id="checks-title">{t("verification.dossier.checksTitle")}</h2>
      <ul className="checks">
        {branches.map((branch) => {
          const photos = branch.photos.filter((photo) => isHttps(photo.url));
          return (
            <li key={branch.id}>
              <h3>{t("verification.item.branch_photo")}</h3>
              {several ? <p className="secondary">{branchWords(branch)}</p> : null}
              {photos.length === 0 ? (
                <p>{t("verification.dossier.photoMissing")}</p>
              ) : (
                <ul className="evidence">
                  {photos.map((photo, index) => (
                    <li key={photo.id}>
                      <a className="link-button" href={photo.url} target="_blank" rel="noopener noreferrer">
                        <Icon name="photo" />
                        <span>
                          {t("verification.dossier.photoOpen", { n: index + 1 })}
                          <span className="visually-hidden">
                            {several ? `, ${branchWords(branch)}` : ""} {t("verification.dossier.newWindow")}
                          </span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
        {documents.map((doc) => (
          <li key={doc.id}>
            <h3>{t(`verification.item.${doc.kind}`)}</h3>
            {doc.branch === undefined || !several ? null : <p className="secondary">{branchWords(doc.branch)}</p>}
            <p className="secondary">
              {t("verification.dossier.docFacts", {
                type: t(`verification.type.${TYPE_KEY[doc.content_type]}`),
                size: sizeWords(doc.byte_size),
                time: when(doc.uploaded_at),
              })}
            </p>
            {canRead ? (
              <DocumentRead
                id={doc.id}
                name={[
                  t(`verification.item.${doc.kind}`),
                  ...(doc.branch === undefined || !several ? [] : [branchWords(doc.branch)]),
                ].join(", ")}
              />
            ) : null}
          </li>
        ))}
      </ul>
      {documents.length === 0 ? (
        <p>{t("verification.dossier.noDocuments")}</p>
      ) : canRead ? null : (
        <p>{t("verification.dossier.docsReadOnly")}</p>
      )}
    </section>
  );
}

const DECIDED: readonly VerificationStatus[] = ["approved", "restricted", "rejected"];

export const isDecided = (status: VerificationStatus) => DECIDED.includes(status);

/** Studio's last step on a dossier it answered: what the decision shows. */
function answered(verification: VerificationBody): HistoryEvent | null {
  const last = lastEvent(verification.history);
  const open = verification.status === "submitted" || verification.status === "draft";
  return open || last === null || last.by !== "studio" ? null : last;
}

/** Whose words Studio's are: an approval's note is the team's own; the shop reads the others (the
 * contract's Verification carries a reason with needs_information, restricted or rejected only). */
const wordsLabel = (status: VerificationStatus): StringKey =>
  status === "approved" ? "review.note" : status === "needs_information" ? "review.messageShop" : "review.reasonShop";

export function VerificationHistory({
  verification,
  when,
}: {
  readonly verification: VerificationBody;
  readonly when: When;
}) {
  const shown = answered(verification);
  return (
    <section className="stack" aria-labelledby="history-title">
      <h2 id="history-title">{t("verification.dossier.historyTitle")}</h2>
      <ol className="history">
        {verification.history.map((event, index) => (
          // The history is kept whole and in order (ux §27); its steps have no id of their own.
          <li key={index}>
            <div className="history-head">
              <h3>{t(`verification.dossier.step.${event.status}`)}</h3>
              <p className="secondary">
                {t("verification.dossier.historyLine", {
                  who: t(`verification.dossier.by.${event.by}`),
                  time: when(event.at),
                })}
              </p>
            </div>
            {event.reason === undefined || event === shown ? null : (
              <div className={event.status === "approved" ? "note" : undefined}>
                {event.by === "studio" ? <p className="secondary">{t(wordsLabel(event.status))}</p> : null}
                <p className="kept-text">{event.reason}</p>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** In the actions' place once Studio has answered: the decision recorded, or the question the shop has
 * to answer first; and why nothing can be decided yet for a dossier not sent. */
export function Answered({ verification, when }: { readonly verification: VerificationBody; readonly when: When }) {
  const { status, permitted_activities: activities, requested_items: items } = verification;
  const last = answered(verification);
  if (status === "submitted") return <p>{t("verification.decide.adminOnly")}</p>;
  if (status === "draft") return <p>{t("verification.decide.draft")}</p>;
  const asking = status === "needs_information";
  return (
    <>
      {asking ? <p>{t("verification.decide.waiting")}</p> : null}
      <Facts
        stacked
        facts={[
          asking ? null : { label: t("review.decision"), value: t(`verification.dossier.step.${status}`) },
          last === null
            ? null
            : { label: t(asking ? "verification.decide.askedAt" : "review.at"), value: when(last.at) },
          status === "approved" || status === "restricted"
            ? { label: t("verification.decide.activities"), value: <Lines lines={activityWords(activities)} /> }
            : null,
          asking && items.length > 0
            ? {
                label: t("verification.decide.asked"),
                value: <Lines lines={items.map((item) => t(`verification.item.${item}`))} />,
              }
            : null,
          last?.reason === undefined
            ? null
            : { label: t(wordsLabel(status)), value: <span className="kept-text">{last.reason}</span> },
        ]}
      />
    </>
  );
}

/** Dates are written against the instant the API answered, or the dossier's own last step. */
export function dates(now: string | null, verification: VerificationBody): When {
  const against = now ?? lastEvent(verification.history)?.at ?? verification.merchant.created_at;
  return (at) => formatDateTime(at, { now: against });
}
