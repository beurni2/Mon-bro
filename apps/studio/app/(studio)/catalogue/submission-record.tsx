// A shop's proposal or a buyer's suggestion as Studio reads it (studio §6.2, §12 FS-02; cat §6.1 to
// §6.3; T9, T13, T14, T71), on the server: its title, its reference and its state; the product as it
// stands after its sender's latest answer, each thing said of it a fact; the shop's photos, links to
// private evidence that never becomes an image of the catalog; the catalog's products close to it
// and the other submissions of the same product, when there are any; Studio's questions and the
// answers to them, oldest first; and the decision, once there is one. A buyer is never named.
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";

import type { ProposalBody, SuggestionBody } from "../../../src/api.ts";
import { capitalised, packText } from "../../../src/catalog.ts";
import { t } from "../../../src/page-strings.ts";
import {
  attributeFacts,
  conditionWord,
  describedNow,
  isDecided,
  isHttps,
  placeWords,
  registrationWords,
  statusWord,
  submissionHref,
  suggestedLine,
  type Place,
  type QueuePlace,
  type Source,
  type SubmissionStatus,
} from "../../../src/submissions.ts";
import { Icon } from "../../icons.tsx";
import { Facts, type Fact } from "../facts.tsx";
import { PageHead } from "../head.tsx";
import { productLine } from "./described.tsx";

type When = (at: string) => string;

/** Each source's own words. */
const WORDS = { shop: "proposal", buyer: "suggestion" } as const;

/** Dates are written against the instant the API answered, or the submission's own last one. */
export function dates(now: string | null, record: { readonly decided_at?: string; readonly created_at: string }): When {
  const against = now ?? record.decided_at ?? record.created_at;
  return (at) => formatDateTime(at, { now: against });
}

export function SubmissionHead({
  source,
  status,
  shop,
  refreshed,
}: {
  readonly source: Source;
  /** None once the submission is gone: nothing else of it stays on the page (T7). */
  readonly status?: SubmissionStatus;
  readonly shop?: string;
  readonly refreshed?: string | null;
}) {
  const from = source === "buyer" ? t("catalog.suggestion.from") : shop;
  return (
    <PageHead title={t(`catalog.${WORDS[source]}.title`)}>
      {status === undefined ? null : (
        <div className="head-line">
          <p className="badge">{statusWord(status)}</p>
        </div>
      )}
      {status === undefined || from === undefined ? null : <p>{from}</p>}
      {refreshed == null ? null : <p className="secondary">{t("common.refreshed", { time: refreshed })}</p>}
    </PageHead>
  );
}

/** A shop's proposal: the product it describes and everything said of it. */
export function ProposalRecord({
  proposal,
  category,
  at,
  when,
}: {
  readonly proposal: ProposalBody;
  /** The category, by name. */
  readonly category: string;
  /** Where the list was, which a link to another submission carries on. */
  readonly at: QueuePlace;
  readonly when: When;
}) {
  const now = describedNow(proposal);
  const consent = proposal.consented_at;
  return (
    <>
      <section className="stack" aria-labelledby="product-title">
        <h2 id="product-title">{now.product_name}</h2>
        <Facts
          facts={[
            { label: t("catalog.proposal.category"), value: category },
            now.brand === undefined ? null : { label: t("catalog.proposal.brand"), value: now.brand },
            now.grade === undefined ? null : { label: t("catalog.proposal.grade"), value: now.grade },
            now.model === undefined ? null : { label: t("catalog.proposal.model"), value: now.model },
            ...attributeFacts(now.attributes),
            ...now.specs,
            { label: t("catalog.proposal.pack"), value: capitalised(packText(now.pack)) },
            now.gtin === undefined
              ? null
              : { label: t("catalog.proposal.gtin"), value: <span className="reference">{now.gtin}</span> },
            proposal.condition === undefined
              ? null
              : { label: t("catalog.proposal.condition"), value: conditionWord(proposal.condition) },
            { label: t("catalog.proposal.received"), value: when(proposal.created_at) },
            {
              label: t("catalog.proposal.consentTitle"),
              value:
                consent === undefined
                  ? t("catalog.proposal.noConsent")
                  : t("catalog.proposal.consentGiven", { date: when(consent) }),
            },
            proposal.note === undefined
              ? null
              : {
                  label: t("catalog.proposal.noteTitle"),
                  value: <span className="kept-text">{proposal.note}</span>,
                  long: true,
                },
            proposal.current === undefined
              ? null
              : { label: t("catalog.proposal.asSentTitle"), value: productLine(proposal.proposed), long: true },
            { label: t("catalog.proposal.id"), value: <span className="reference">{proposal.id}</span> },
          ]}
        />
      </section>
      {/* Private evidence, for the decision alone: decided or withdrawn, no link to it is made. */}
      {isDecided(proposal.status) || proposal.status === "withdrawn" ? null : <Photos proposal={proposal} />}
      <Near near={proposal.possible_duplicates} />
      <Others group={proposal.duplicates ?? []} at={at} />
      <Exchanges source="shop" exchanges={proposal.exchanges ?? []} when={when} corrected={productLine} />
    </>
  );
}

/** A buyer's suggestion: what they look for, in their words. */
export function SuggestionRecord({
  suggestion,
  category,
  at,
  when,
}: {
  readonly suggestion: SuggestionBody;
  readonly category: string;
  readonly at: QueuePlace;
  readonly when: When;
}) {
  const now = suggestion.current ?? suggestion.suggested;
  return (
    <>
      <section className="stack" aria-labelledby="product-title">
        <h2 id="product-title">{now.product_name}</h2>
        <Facts
          facts={[
            { label: t("catalog.suggestion.category"), value: category },
            now.brand === undefined ? null : { label: t("catalog.suggestion.brand"), value: now.brand },
            ...attributeFacts(now.attributes),
            now.details === undefined
              ? null
              : {
                  label: t("catalog.suggestion.details"),
                  value: <span className="kept-text">{now.details}</span>,
                  long: true,
                },
            // Said only of Le Prix du Jour, where the product must then be followed to be compared.
            suggestion.feature === "daily_prices"
              ? { label: t("catalog.suggestion.madeIn"), value: t("catalog.suggestion.madeInDailyPrices") }
              : null,
            { label: t("catalog.suggestion.received"), value: when(suggestion.created_at) },
            suggestion.current === undefined
              ? null
              : {
                  label: t("catalog.suggestion.asSentTitle"),
                  value: suggestedLine(suggestion.suggested),
                  long: true,
                },
            { label: t("catalog.suggestion.id"), value: <span className="reference">{suggestion.id}</span> },
          ]}
        />
      </section>
      <Others group={suggestion.duplicates} at={at} />
      <Exchanges source="buyer" exchanges={suggestion.exchanges} when={when} corrected={suggestedLine} />
    </>
  );
}

/** Each photo's short-lived address, opened apart (Studio's content security policy loads no image
 * from another origin); without one, the missing photo said (FQ19). */
function Photos({ proposal }: { readonly proposal: ProposalBody }) {
  const photos = proposal.photos.filter((photo) => isHttps(photo.url));
  return (
    <section className="stack" aria-labelledby="photos-title">
      <h2 id="photos-title">{t("catalog.proposal.photosTitle")}</h2>
      {photos.length === 0 ? (
        <p>{t("catalog.proposal.photoMissing")}</p>
      ) : (
        <ul className="evidence">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <a className="link-button" href={photo.url} target="_blank" rel="noopener noreferrer">
                <Icon name="photo" />
                <span>
                  {t("catalog.proposal.photoOpen", { n: index + 1 })}
                  <span className="visually-hidden"> {t("catalog.proposal.newWindow")}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The catalog's variants the API finds close, to compare before deciding. */
function Near({ near }: { readonly near: ProposalBody["possible_duplicates"] }) {
  if (near.length === 0) return null;
  return (
    <section className="stack" aria-labelledby="near-title">
      <h2 id="near-title">{t("catalog.proposal.near")}</h2>
      <ul className="evidence">
        {near.map((variant) => (
          <li key={variant.id}>
            <Link
              className="link-button"
              href={`/catalogue/produits/${encodeURIComponent(variant.id)}`}
              prefetch={false}
            >
              {variant.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The other waiting submissions of the same product (cat §6.2: Studio's alone): a shop's by its
 * branch, a buyer's by its reference alone (T13). */
function Others({
  group,
  at,
}: {
  readonly group: readonly { readonly id: string; readonly source: Source; readonly branch?: Place }[];
  readonly at: QueuePlace;
}) {
  if (group.length === 0) return null;
  return (
    <section className="stack" aria-labelledby="group-title">
      <h2 id="group-title">{t("catalog.proposal.group")}</h2>
      <ul className="evidence">
        {group.map((other) => (
          <li key={`${other.source}:${other.id}`}>
            <Link className="link-button" href={submissionHref(other, at)} prefetch={false}>
              {other.source === "buyer"
                ? t("catalog.proposal.groupBuyer", { id: other.id })
                : t("catalog.proposal.groupShop", {
                    shop: other.branch === undefined ? other.id : placeWords(other.branch),
                  })}
            </Link>
          </li>
        ))}
      </ul>
      <p className="secondary">{t("catalog.proposal.groupNote")}</p>
    </section>
  );
}

interface Exchange<C> {
  readonly kind: "request" | "answer";
  readonly message: string;
  readonly reason?: string;
  readonly by?: { readonly display_name?: string };
  readonly corrected?: C;
  readonly at: string;
}

function Exchanges<C>({
  source,
  exchanges,
  when,
  corrected,
}: {
  readonly source: Source;
  readonly exchanges: readonly Exchange<C>[];
  readonly when: When;
  /** The description an answer corrected, in one line. */
  readonly corrected: (described: C) => string;
}) {
  if (exchanges.length === 0) return null;
  const words = WORDS[source];
  return (
    <section className="stack" aria-labelledby="exchanges-title">
      <h2 id="exchanges-title">{t(`catalog.${words}.exchangesTitle`)}</h2>
      <ol className="history">
        {exchanges.map((exchange, index) => {
          const name = exchange.by?.display_name;
          return (
            // The API's order, oldest first, never changed: it is the key.
            <li key={index}>
              <div className="history-head">
                <h3>{t(`catalog.${words}.${exchange.kind}`)}</h3>
                <p className="secondary">
                  {name === undefined ? when(exchange.at) : `${name}\u00A0· ${when(exchange.at)}`}
                </p>
              </div>
              <p className="kept-text">{exchange.message}</p>
              {exchange.reason === undefined ? null : (
                <div className="note">
                  <p className="secondary">{t(`catalog.${words}.internalNote`)}</p>
                  <p className="kept-text">{exchange.reason}</p>
                </div>
              )}
              {exchange.corrected === undefined ? null : (
                <p>
                  <span className="secondary">{t("catalog.proposal.correctedTitle")}</span>
                  {`\u00A0· ${corrected(exchange.corrected)}`}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The product a decision names, which opens in the catalog. */
const productLink = (id: string, title: string) => (
  <Link href={`/catalogue/produits/${encodeURIComponent(id)}`} prefetch={false}>
    {title}
  </Link>
);

/** The decision as the API recorded it: its result, the product it names, whether Studio found it as
 * described (FQ79), what it did at the branch exactly as the API answered it (cat §6.2), who recorded
 * it and when, and its reason. */
export function Decided({
  source,
  record,
  when,
}: {
  readonly source: Source;
  readonly record: Pick<ProposalBody, "variant" | "as_described" | "registration" | "reason" | "decided_at"> & {
    readonly status: SubmissionStatus;
    readonly entry?: SuggestionBody["entry"];
    readonly decided_by?: { readonly display_name?: string };
  };
  readonly when: When;
}) {
  const by = record.decided_by?.display_name;
  const refused = record.status === "rejected";
  const facts: readonly (Fact | null)[] = [
    record.variant === undefined
      ? null
      : { label: t("catalog.decide.chosen"), value: productLink(record.variant.id, record.variant.label) },
    record.entry === undefined
      ? null
      : { label: t("catalog.decide.chosen"), value: productLink(record.entry.id, record.entry.title) },
    record.as_described === undefined
      ? null
      : {
          label: t("catalog.decide.sameAs"),
          value: t(record.as_described ? "catalog.decide.yes" : "catalog.decide.no"),
        },
    record.registration === undefined
      ? null
      : { label: t("catalog.decide.registration"), value: registrationWords(record.registration) },
    by === undefined ? null : { label: t("catalog.decide.by"), value: by },
    record.decided_at === undefined ? null : { label: t("review.at"), value: when(record.decided_at) },
    record.reason === undefined
      ? null
      : {
          label: refused ? t(source === "shop" ? "review.reasonShop" : "catalog.decide.reasonBuyer") : t("review.note"),
          value: <span className="kept-text">{record.reason}</span>,
        },
  ];
  return (
    <>
      <p className="strong">{statusWord(record.status)}</p>
      <Facts stacked facts={facts} />
    </>
  );
}
