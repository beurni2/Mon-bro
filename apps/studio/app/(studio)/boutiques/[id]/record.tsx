// A shop as Studio reads it (studio §7.2, §7.3; spec §18, §19; ux §19, §27; FQ19; T9, T13, T14), on the
// server: the shop or its one branch by name, its state, and since when it waits for a decision; what
// the shop says of itself, its phone and its owner's by their last two digits (T13), what it may do and
// the Plans d'offre, which are checked apart; each of its branches (./branches.tsx); the façade's photos
// and the documents' facts, whose contents open only through ./document-read.tsx, closed under one line
// once Studio has decided; the history; and the decision, once there is one. A text the decision already
// shows isn't repeated in the history. An address added since the shop's file was sent has its own check
// (../adresses/[branch]/page.tsx), whose evidence, history and decision read as the file's do.
import { formatDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";

import type { VerificationBody } from "../../../../src/api.ts";
import type { BranchCheck } from "../../../../src/branch-checks.ts";
import { branchName, type Shop } from "../../../../src/shops.ts";
import { t, type StringKey } from "../../../../src/page-strings.ts";
import {
  isHttps,
  lastEvent,
  maskedPhone,
  sizeWords,
  plansLack,
  plansLackAfter,
  plansStanding,
  submittedAt,
  type HistoryEvent,
  type Judged,
  type PlansLack,
  type VerificationStatus,
} from "../../../../src/verification.ts";
import { Icon } from "../../../icons.tsx";
import { Facts, Lines } from "../../facts.tsx";
import { PageHead } from "../../head.tsx";
import { activityWords } from "./activities.ts";
import { DocumentRead } from "./document-read.tsx";

type When = (at: string) => string;

/** What Studio examines, whichever it judges: a shop's file, or an address's own check (FQ146). */
export type Examined = Pick<VerificationBody, "status" | "branches" | "documents" | "requested_items" | "history"> & {
  readonly of: Judged;
  /** Each photo and each document says its address: the page shows several, some judged apart. */
  readonly named: boolean;
};

/** A shop's file, without the addresses added since, each of which has its own check. */
export const shopFile = (verification: VerificationBody): VerificationBody & Examined => ({
  ...verification,
  of: "shop",
  named: verification.branches.length > 1,
  branches: verification.branches.filter((branch) => branch.check_state === undefined),
});

/** An address's own check. */
export const branchFile = ({ state, branch, documents, requested_items, history }: BranchCheck): Examined => ({
  of: "branch",
  named: false,
  status: state === "to_send" ? "draft" : state,
  branches: [branch],
  documents,
  requested_items,
  history,
});

const LIST = new Intl.ListFormat("fr-FR", { style: "long", type: "conjunction" });

/** "Maison Awa · Gounghin" for a shop of one branch; the shop's name alone for any other. */
function titleOf(name: string, [branch, ...others]: readonly Parameters<typeof branchName>[0][]): string {
  return branch === undefined || others.length > 0 ? name : branchName(branch);
}

/** What a decision covers: the one branch, or the shop with its branches named. */
export function scopeOf(verification: VerificationBody): string {
  const { branches, merchant } = verification;
  return branches.length < 2
    ? titleOf(merchant.business_name, branches)
    : t("verification.dossier.branches", {
        name: merchant.business_name,
        count: branches.length,
        list: LIST.format(branches.map(branchName)),
      });
}

/** The addresses approved by their own check before the shop is let in: its approval opens them too. */
export function opensToo({ branches }: VerificationBody): string | null {
  const names = branches.filter((branch) => branch.check_state === "approved").map(branchName);
  return names.length === 0
    ? null
    : t(names.length === 1 ? "branchCheck.shop.opensToo" : "branchCheck.shop.opensTooMany", {
        list: LIST.format(names),
      });
}

export function ShopHead({
  shop,
  verification,
  when,
  refreshed,
}: {
  readonly shop: Shop;
  readonly verification: VerificationBody;
  readonly when: When;
  readonly refreshed: string;
}) {
  const received = submittedAt(verification.history);
  const branches = shop.branches.map(({ branch }) => branch);
  const { length } = branches;
  return (
    <PageHead title={titleOf(shop.business_name, branches)}>
      <div className="head-line">
        <p className="badge">{t(`verification.status.${verification.status}`)}</p>
        {length < 2 ? null : <p>{t("verification.dossier.branchCount", { count: length })}</p>}
      </div>
      {isDecided(verification.status) ? null : (
        <p>
          {received === null
            ? t("verification.dossier.notSent")
            : t("verification.dossier.receivedOn", { time: when(received) })}
        </p>
      )}
      <p className="secondary">{t("common.refreshed", { time: refreshed })}</p>
    </PageHead>
  );
}

/** What a decision needs looked at: open while it waits for one, closed under one line once it's made. */
export function Evidence({
  file,
  canRead,
  when,
}: {
  readonly file: Examined;
  /** The viewer may open the documents. */
  readonly canRead: boolean;
  readonly when: When;
}) {
  return isDecided(file.status) ? (
    <details className="action">
      <summary>
        <h2>{t("verification.dossier.checkedTitle")}</h2>
        <Icon name="chevron" />
      </summary>
      <Checks file={file} canRead={canRead} when={when} />
    </details>
  ) : (
    <section className="stack" aria-labelledby="checks-title">
      <h2 id="checks-title">{t("verification.dossier.checksTitle")}</h2>
      <Checks file={file} canRead={canRead} when={when} />
    </section>
  );
}

export function ShopRecord({
  shop,
  verification,
  categories,
  canRead,
  naming,
  branches: places,
  when,
}: {
  readonly shop: Shop;
  readonly verification: VerificationBody & Examined;
  /** The shop's categories, by name. */
  readonly categories: readonly string[];
  /** The viewer may open the documents. */
  readonly canRead: boolean;
  /** The owner's verified name, for whoever may write it down; null for anyone else, told nothing of it. */
  readonly naming: { readonly current: string | null } | null;
  /** Its branches (./branches.tsx). */
  readonly branches: ReactNode;
  readonly when: When;
}) {
  const { merchant, note, status, verified_names: names } = verification;
  const [first, ...others] = shop.branches;
  const permitted = status === "approved" || status === "restricted" ? verification.permitted_activities : null;
  return (
    <>
      <section className="stack" aria-labelledby="info-title">
        <h2 id="info-title">{t("verification.dossier.infoTitle")}</h2>
        <Facts
          facts={[
            // Said by the title already, unless its one branch has a name of its own there.
            first === undefined || others.length > 0 || first.branch.name === merchant.business_name
              ? null
              : { label: t("verification.dossier.name"), value: merchant.business_name },
            { label: t("verification.dossier.phone"), value: maskedPhone(merchant.business_phone_suffix) },
            shop.owner.phone_suffix === undefined
              ? null
              : { label: t("shops.page.owner"), value: maskedPhone(shop.owner.phone_suffix) },
            naming === null
              ? null
              : { label: t("verification.owner.verified"), value: naming.current ?? t("verification.owner.none") },
            // The name the shop had when Studio let it in, which an account in its name must bear.
            names === undefined || names.shop === merchant.business_name
              ? null
              : { label: t("verification.owner.shop"), value: names.shop },
            {
              label: t("verification.dossier.categories"),
              value: categories.length === 0 ? t("verification.dossier.noCategory") : categories.join(", "),
            },
            permitted === null
              ? null
              : { label: t("verification.decide.activities"), value: <Lines lines={activityWords(permitted)} /> },
            // A shop refused has nothing to publish.
            verification.status === "rejected"
              ? null
              : {
                  label: t("verification.dossier.plans"),
                  value: <Plans file={verification} addresses={shop.branches.length} />,
                },
            note === undefined
              ? null
              : {
                  label: t("verification.dossier.note"),
                  value: <span className="kept-text">{note}</span>,
                  long: true,
                },
            { label: t("shops.page.registered"), value: when(shop.created_at) },
            { label: t("shops.page.changed"), value: when(shop.updated_at) },
            { label: t("shops.page.id"), value: <span className="reference">{shop.id}</span> },
          ]}
        />
      </section>
      {places}
      <Evidence file={verification} canRead={canRead} when={when} />
    </>
  );
}

/** Whether the shop may publish a Plan d'offre, checked apart from its approval (spec §18), and what it lacks. What one
 * of its addresses has, the shop has: each is asked again when it publishes. */
function Plans({ file, addresses }: { readonly file: VerificationBody; readonly addresses: number }) {
  const standing = plansStanding(file);
  const lacks = standing === "pending" ? plansLack(file) : [];
  return (
    <>
      <span className="block">
        {t(
          standing === "eligible" && addresses > 1
            ? "verification.plans.eligible_somewhere"
            : `verification.plans.${standing}`,
        )}
      </span>
      {lacks.length === 0 ? null : (
        <span className="secondary block">{t("verification.plans.lacks", { items: lackWords(lacks) })}</span>
      )}
    </>
  );
}

const lackWords = (lacks: readonly PlansLack[]): string =>
  LIST.format(lacks.map((one) => t(`verification.plans.lack.${one}`)));

/** Said before an approval that permits Plans d'offre: what the shop still needs to publish one, if anything. */
export function plansAfter(verification: VerificationBody): string | null {
  const lacks = plansLackAfter(verification);
  return lacks.length === 0 ? null : t("verification.plans.afterwards", { items: lackWords(lacks) });
}

/** The words for each file type the contract accepts (UploadContentType). */
const TYPE_KEY = { "application/pdf": "pdf", "image/jpeg": "jpeg", "image/png": "png" } as const;

/** The evidence: each branch's façade, whose public photos open apart (Studio's content security policy
 * loads no image from another origin, src/headers.ts), or its missing photo said (FQ19); then each
 * document, by what it proves, never its contents (T13, T14). */
function Checks({ file, canRead, when }: { readonly file: Examined; readonly canRead: boolean; readonly when: When }) {
  const { branches, documents, named } = file;
  return (
    <div className="stack">
      <ul className="checks">
        {branches.map((branch) => {
          const photos = branch.photos.filter((photo) => isHttps(photo.url));
          return (
            <li key={branch.id}>
              <h3>{t("verification.item.branch_photo")}</h3>
              {named ? <p className="secondary">{branchName(branch)}</p> : null}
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
                            {named ? `, ${branchName(branch)}` : ""} {t("verification.dossier.newWindow")}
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
            {doc.branch === undefined || !named ? null : <p className="secondary">{branchName(doc.branch)}</p>}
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
                  ...(doc.branch === undefined || !named ? [] : [branchName(doc.branch)]),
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
    </div>
  );
}

const DECIDED: readonly VerificationStatus[] = ["approved", "restricted", "rejected"];

export const isDecided = (status: VerificationStatus) => DECIDED.includes(status);

/** Studio's last step on a dossier it answered: what the decision shows. */
function answered({ status, history }: Examined): HistoryEvent | null {
  const last = lastEvent(history);
  const open = status === "submitted" || status === "draft";
  return open || last === null || last.by !== "studio" ? null : last;
}

/** Whose words Studio's are: an approval's note is the team's own; the shop reads the others (the
 * contract's Verification carries a reason with needs_information, restricted or rejected only). */
const wordsLabel = (status: VerificationStatus): StringKey =>
  status === "approved" ? "review.note" : status === "needs_information" ? "review.messageShop" : "review.reasonShop";

/** The team's own words: an approval's, or the owner's name's, whatever was decided before it. */
const isNote = (event: HistoryEvent) => event.status === "approved" || event.recorded !== undefined;

/** What a step moved: the shop's file, or the address alone. */
function stepWords(of: Judged, status: VerificationStatus): string {
  const own = of === "branch" && (status === "submitted" || status === "approved" || status === "rejected");
  return t(own ? `branchCheck.step.${status}` : `verification.dossier.step.${status}`);
}

export function VerificationHistory({ file, when }: { readonly file: Examined; readonly when: When }) {
  const shown = answered(file);
  return (
    <section className="stack" aria-labelledby="history-title">
      <h2 id="history-title">{t("verification.dossier.historyTitle")}</h2>
      <ol className="history">
        {file.history.map((event, index) => (
          // The history is kept whole and in order (ux §27); its steps have no id of their own.
          <li key={index}>
            <div className="history-head">
              <h3>{event.recorded === undefined ? stepWords(file.of, event.status) : t("verification.owner.step")}</h3>
              <p className="secondary">
                {t("verification.dossier.historyLine", {
                  who: t(`verification.dossier.by.${event.by}`),
                  time: when(event.at),
                })}
              </p>
            </div>
            {event.reason === undefined || event === shown ? null : (
              <div className={isNote(event) ? "note" : undefined}>
                {event.by === "studio" ? (
                  <p className="secondary">{t(isNote(event) ? "review.note" : wordsLabel(event.status))}</p>
                ) : null}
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
export function Answered({ file, when }: { readonly file: Examined; readonly when: When }) {
  const { of, status, requested_items: items } = file;
  const last = answered(file);
  if (status === "submitted") {
    return <p>{t(of === "branch" ? "branchCheck.decide.adminOnly" : "verification.decide.adminOnly")}</p>;
  }
  if (status === "draft") return <p>{t("verification.decide.draft")}</p>;
  const asking = status === "needs_information";
  return (
    <>
      <p className={asking ? undefined : "strong"}>
        {asking
          ? t(of === "branch" ? "branchCheck.decide.waiting" : "verification.decide.waiting")
          : stepWords(of, status)}
      </p>
      <Facts
        stacked
        facts={[
          last === null
            ? null
            : { label: t(asking ? "verification.decide.askedAt" : "review.at"), value: when(last.at) },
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

/** Dates are written against the instant the API answered. */
export const dates =
  (now: string): When =>
  (at) =>
    formatDateTime(at, { now });
