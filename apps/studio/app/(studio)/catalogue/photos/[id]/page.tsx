// S02 / Approbation d'une photo: one image of the library (handoff 3's F26; handoff 4's part 7, F48 to
// F54; cat §4.1, §4.2; ADR-046; T9, T14, T71), by its state, said under the title once it isn't to
// review ("Approuvée · version 2"):
// - uploading: its file hasn't arrived ("Fichier en attente"); checking: the worker checks it; both
//   with "Actualiser" (F48). Refused: why, in Studio's words, across the page (F49).
// - to_review: "Vérifier une image": the checked original, through a short-lived URL the API issues
//   for this operator at each read (createCatalogImageReadUrl; T14): shown whole in squares on a
//   neutral ground at the app's sizes, never cached (Studio's pages are no-store) and fetched with no
//   referrer, from the storage origin alone (src/photos.ts pickReadUrl), with its expiry; "Dérivés
//   prévus · 160, 320, 640 et 1 200 px" and its dimensions. Then the decision (./decision.tsx), with
//   the variant search above it (`?variante=`, listStudioCatalog, variants only). Without the original
//   drawn by the browser (./original.tsx), no decision is offered (F54): the identity can't be checked.
// - approved, rejected, revoked (F50 to F52): the 320 px derivative once made; the record (what it
//   shows, the rights, the source, the alt text, the checksum of the checked original, the operator and
//   the time, the reason; cat §4.2); beside them how it was decided and the entries showing it; an
//   approved one, for an administrator, "Retirer l’image" (./retirer, F27; cat §4.3).
// The last refresh is the answer's `Date` header: an image carries no `server_time` (T52). Only the
// fields shown reach the page (src/photos.ts pickPhoto). A session the API no longer takes (401) is
// signed out at /deconnexion; a role the page lacks (403) shows the refused state; an image the API
// doesn't show, or an id Studio wouldn't send, is missing (T7).
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { call, type CatalogImageBody, type CatalogPageBody, type ImageReadUrlBody } from "../../../../../src/api.ts";
import { storageOrigin } from "../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  foundVariants,
  moreVariants,
  kindWords,
  photoIdOf,
  pickPhoto,
  pickReadUrl,
  refusalWords,
  rightsWords,
  stateWords,
  variantSearchQuery,
  variantWordsOf,
  type Photo,
} from "../../../../../src/photos.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { PhotoSquare } from "../photo-square.tsx";
import { PhotoDecision, type Found } from "./decision.tsx";
import { OriginalSquares, OriginalWatch } from "./original.tsx";
import { UNSENT } from "./steps.ts";

export const metadata: Metadata = { title: t("photos.image.pageTitle") };

const BACK = "/catalogue/photos";

export default async function PhotoPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const imageId = photoIdOf(id);
  const words = variantWordsOf(query["variante"]);
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, roles, badge] = await Promise.all([
    imageId === null
      ? null
      : call<CatalogImageBody>("getStudioCatalogImage", {
          method: "get",
          path: `/v1/studio/catalog-images/${encodeURIComponent(imageId)}`,
          token,
          mock,
        }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("catalog.section");
  const backLink = (
    <Link className="link-button" href={BACK} prefetch={false}>
      {t("photos.image.back")}
    </Link>
  );
  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead section={section} badge={badge} title={t("refused.title")} />
          <Refused operation="getStudioCatalogImage" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  if (
    imageId === null ||
    result === null ||
    (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")
  ) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("photos.image.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("photos.image.notFoundTitle")}>
          <p>{t("photos.image.notFound")}</p>
          {backLink}
        </StatusPanel>
      </>
    );
  }
  const storage = storageOrigin();
  const photo = result.ok ? pickPhoto(result.data, storage) : null;
  const href = `/catalogue/photos/${encodeURIComponent(imageId)}`;
  // "Actualiser" reads the page again as it is, the variant's search with it.
  const refresh = words === null ? href : `${href}?variante=${encodeURIComponent(words)}`;
  if (photo === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("photos.image.unavailableTitle")} />
        <StatusPanel tone="critical" title={t("photos.image.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <div className="actions-row">
            <Link className="link-button" href={href} prefetch={false}>
              {t("common.retry")}
            </Link>
            {backLink}
          </div>
        </StatusPanel>
      </>
    );
  }

  const admin = roles === null || allows(roles, "decideCatalogImage");
  const review = photo.state === "to_review";
  // The original, read for this operator at each read of the page, and the variant search, both only
  // while the image waits for review.
  const [read, search] = review
    ? await Promise.all([
        call<ImageReadUrlBody>("createCatalogImageReadUrl", {
          method: "post",
          path: `/v1/studio/catalog-images/${encodeURIComponent(photo.id)}/read-urls`,
          token,
          mock,
        }),
        words === null || !admin
          ? null
          : call<CatalogPageBody>("listStudioCatalog", {
              method: "get",
              path: `/v1/studio/catalog-entries${variantSearchQuery(words)}`,
              token,
              mock,
            }),
      ])
    : [null, null];
  if ([read, search].some((r) => r?.ok === false && r.kind === "error" && r.error.code === "UNAUTHENTICATED")) {
    redirect("/deconnexion?motif=session");
  }
  const original = read?.ok === true ? pickReadUrl(read.data, storage) : null;
  // This reading of the page, for what the browser says of its original (./original.tsx).
  const reading = randomUUID();
  const found: Found | null =
    words === null || search === null
      ? null
      : search.ok
        ? { q: words, variants: foundVariants(search.data), more: moreVariants(search.data) }
        : { q: words, variants: null, more: false };

  const answeredAt = result.ok ? result.answeredAt : undefined;
  const now = answeredAt ?? photo.decidedAt ?? photo.uploadedAt;
  const when = (at: string) => formatDateTime(at, { now });
  const uploaded = (
    <p className="secondary">
      {t("photos.image.uploadedBy", { who: photo.uploadedBy ?? t("photos.image.team"), when: when(photo.uploadedAt) })}
    </p>
  );
  const decided = photo.state === "approved" || photo.state === "rejected" || photo.state === "revoked";
  return (
    <>
      <PageHead
        section={section}
        badge={badge}
        title={review ? t("photos.image.reviewTitle") : t("photos.image.title", { id: photo.id })}
      >
        <p className="secondary">
          {review
            ? t("photos.image.line", { id: photo.id, number: photo.version })
            : t("photos.image.stateLine", { state: stateWords(photo.state), number: photo.version })}
        </p>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
      {photo.state === "refused" ? (
        <>
          <StatusPanel tone="critical" icon="warning" title={t("photos.image.refusedTitle")} role="status">
            <p>{photo.refusal === null ? null : refusalWords(photo.refusal)}</p>
            <Link className="secondary-button wide" href="/catalogue/photos/nouvelle" prefetch={false}>
              {t("photos.image.addAnother")}
            </Link>
          </StatusPanel>
          {uploaded}
        </>
      ) : (
        <OriginalWatch reading={reading}>
          <PhotoDecision
            key={photo.id}
            image={photo.id}
            version={photo.version}
            review={review}
            readable={original !== null}
            admin={admin}
            found={found}
            search={<VariantSearch href={href} words={words} found={found} />}
            back={BACK}
            refresh={refresh}
            banner={
              photo.state === "approved" ? (
                <StatusPanel
                  tone="confirmed"
                  icon="check"
                  title={t("photos.decision.approvedTitle")}
                  titleId="result-title"
                >
                  {photo.sizes.length === 0 && !photo.withheld ? <p>{t("photos.decision.approved")}</p> : null}
                </StatusPanel>
              ) : null
            }
            meanwhile={decided ? <DecidedCard photo={photo} when={when} titleId="decided-title" /> : null}
            aside={
              <>
                {photo.state === "rejected" || photo.state === "revoked" ? (
                  <DecidedCard photo={photo} when={when} titleId="result-title" />
                ) : null}
                {decided ? <EntriesCard photo={photo} /> : null}
                {photo.state === "approved" && (roles === null || allows(roles, "revokeCatalogImage")) ? (
                  <Link className="secondary-button" href={`${href}/retirer`} prefetch={false}>
                    {t("photos.image.revoke")}
                  </Link>
                ) : null}
                {photo.state === "uploading" || photo.state === "checking" ? (
                  <Link className="secondary-button" href={href} prefetch={false}>
                    {t("photos.image.refresh")}
                  </Link>
                ) : (
                  <Link
                    className={
                      photo.state === "rejected" || photo.state === "revoked"
                        ? "secondary-button"
                        : "link-button centred-link"
                    }
                    href={BACK}
                    prefetch={false}
                  >
                    {t("photos.image.back")}
                  </Link>
                )}
              </>
            }
            initial={UNSENT}
          >
            {photo.state === "uploading" || photo.state === "checking" ? (
              <>
                <StatusPanel tone="neutral" icon="clock" title={t(`photos.image.${photo.state}Title`)} role="status">
                  <p>{t(`photos.image.${photo.state}`)}</p>
                </StatusPanel>
                {uploaded}
              </>
            ) : null}
            {original === null ? null : (
              <section className="card stack" aria-labelledby="preview-title">
                <h2 id="preview-title" tabIndex={-1}>
                  {t("photos.image.previewTitle")}
                </h2>
                <OriginalSquares
                  reading={reading}
                  url={original.url}
                  alt={t("photos.image.originalAlt", { id: photo.id })}
                />
                <p className="secondary">{t("photos.image.planned")}</p>
                {photo.width === null || photo.height === null ? null : (
                  <p className="secondary">
                    {t("photos.image.dimensions", { width: grouped(photo.width), height: grouped(photo.height) })}
                  </p>
                )}
                <p className="secondary">
                  {t("photos.image.until", { time: formatDateTime(original.expiresAt, { now: original.serverTime }) })}
                </p>
                {uploaded}
                <Link className="link-button centred-link" href={refresh} prefetch={false}>
                  {t("photos.image.refresh")}
                </Link>
              </section>
            )}
            {decided ? (
              <>
                <div className="record-photo">
                  <PhotoSquare photo={photo} />
                </div>
                <RecordCard photo={photo} when={when} uploaded={uploaded} />
              </>
            ) : null}
          </PhotoDecision>
        </OriginalWatch>
      )}
    </>
  );
}

const decidedLine = (photo: Photo, when: (at: string) => string): string | null =>
  photo.decidedAt === null
    ? null
    : t("photos.image.decidedBy", { who: photo.decidedBy ?? t("photos.image.team"), when: when(photo.decidedAt) });

/** How the image was decided, beside its record: refused or withdrawn, with the reason (F51, F52); and
 * approved, after a decision of one's own that came too late (F53). */
function DecidedCard({
  photo,
  when,
  titleId,
}: {
  readonly photo: Photo;
  readonly when: (at: string) => string;
  readonly titleId: string;
}) {
  const line = decidedLine(photo, when);
  if (photo.state === "revoked") {
    return (
      <CircleCard id={titleId} icon="info" tone="neutral" title={stateWords("revoked")}>
        <p className="kept-text">{photo.reason}</p>
      </CircleCard>
    );
  }
  if (photo.state === "rejected") {
    return (
      <CircleCard id={titleId} icon="info" tone="neutral" title={stateWords("rejected")}>
        <p className="kept-text">{t("photos.image.reasonLine", { reason: photo.reason ?? "" })}</p>
        {line === null ? null : <p className="secondary">{line}</p>}
      </CircleCard>
    );
  }
  return (
    <CircleCard id={titleId} icon="check" tone="neutral" title={t("photos.decision.approvedTitle")}>
      {line === null ? null : <p>{line}</p>}
    </CircleCard>
  );
}

/** The entries that show the image now, each with the way to it (F50). */
function EntriesCard({ photo }: { readonly photo: Photo }) {
  return (
    <section className="card stack" aria-labelledby="used-title">
      <h2 id="used-title">{t("photos.image.usedByTitle")}</h2>
      {photo.usedBy.length === 0 ? (
        <p>{t("photos.image.usedByNone")}</p>
      ) : (
        <ul className="plain-list ruled">
          {photo.usedBy.map((used) => (
            <li key={used.id} className="cell-stack">
              <h3 id={`used-${used.id}`}>{used.title}</h3>
              <p className="secondary code">{used.id}</p>
              <Link
                id={`open-${used.id}`}
                className="link-button centred-link wide-button"
                href={`/catalogue/produits/${encodeURIComponent(used.id)}`}
                prefetch={false}
                aria-labelledby={`open-${used.id} used-${used.id}`}
              >
                {t("photos.image.openEntry")}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A number of pixels with the French narrow no-break space between thousands: "1 400". */
function grouped(value: number): string {
  return new Intl.NumberFormat("fr-FR").format(value);
}

/** A decided image's record: what it shows, the rights, the source, the alt text, the checked
 * original's checksum, who decided and when, who sent it, and the reason (cat §4.2). */
function RecordCard({
  photo,
  when,
  uploaded,
}: {
  readonly photo: Photo;
  readonly when: (at: string) => string;
  /** Who sent it, and when. */
  readonly uploaded: ReactNode;
}) {
  const rows: [string, string][] = [];
  if (photo.kind !== null) {
    rows.push([
      t("photos.image.kind"),
      photo.kind === "exact" && photo.exactFor !== null
        ? t("photos.image.kindExact", { entry: photo.exactFor.title })
        : kindWords(photo.kind),
    ]);
  }
  if (photo.rights !== null) rows.push([t("photos.image.rights"), rightsWords(photo.rights)]);
  const line = decidedLine(photo, when);
  const said = (title: string, text: string | null, className = "kept-text") =>
    text === null ? null : (
      <div>
        <h3>{title}</h3>
        <p className={className}>{text}</p>
      </div>
    );
  return (
    <section className="card stack" aria-labelledby="record-title">
      <h2 id="record-title">{t("photos.image.recordTitle")}</h2>
      {rows.length === 0 ? null : (
        <dl className="rows">
          {rows.map(([label, value]) => (
            <div key={label} className="row">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {said(t("photos.image.source"), photo.source)}
      {said(t("photos.image.alt"), photo.alt)}
      {said(t("photos.image.checksum"), photo.checksum, "code")}
      {line === null ? null : <p className="secondary">{line}</p>}
      {uploaded}
      {said(t("photos.image.reason"), photo.reason)}
    </section>
  );
}

/** The variant search, in the card where its results are chosen (./decision.tsx; part 7's R04): its
 * words in the address (`variante`). Through the page's scripts it changes the address without
 * drawing the decision's form again, so what was chosen and typed stays. */
function VariantSearch({
  href,
  words,
  found,
}: {
  readonly href: string;
  readonly words: string | null;
  readonly found: Found | null;
}) {
  return (
    <>
      <Form action={href} scroll={false} className="search-row" role="search">
        <label htmlFor="variant-q" className="field-label">
          {t("photos.decision.searchLabel")}
        </label>
        <input
          id="variant-q"
          name="variante"
          type="search"
          className="search-input"
          maxLength={100}
          defaultValue={words ?? ""}
          aria-describedby="variant-q-help variant-error"
        />
        <p id="variant-q-help" className="secondary">
          {t("photos.decision.searchHelp")}
        </p>
        <button type="submit" className="secondary-button wide">
          {t("photos.decision.search")}
        </button>
      </Form>
      {found === null ? null : found.variants === null ? (
        <p className="field-error" role="alert">
          {t("photos.decision.variantsUnavailable")}
        </p>
      ) : found.more ? (
        <p className="secondary" role="status">
          {t("photos.decision.variantsMore", { q: found.q })}
        </p>
      ) : found.variants.length === 0 ? (
        <p className="secondary" role="status">
          {t("photos.decision.variantsNone", { q: found.q })}
        </p>
      ) : null}
    </>
  );
}
