// S02 / Approbation d'une photo: one image of the library (F26; cat §4.1, §4.2; ADR-046; T9, T14,
// T71), by its state:
// - uploading: its file hasn't arrived ("Fichier en attente"); checking: the worker checks it; both
//   with "Actualiser". Refused: why, in Studio's words.
// - to_review: "Vérifier une image": the checked original, through a short-lived URL the API issues
//   for this operator at each read (createCatalogImageReadUrl; T14): shown whole in squares on a
//   neutral ground at the app's sizes, never cached (Studio's pages are no-store) and fetched with no
//   referrer, from the storage origin alone (src/photos.ts pickReadUrl), with its expiry; "Dérivés
//   prévus · 160, 320, 640 et 1 200 px" and its dimensions. Then the decision (./decision.tsx), with
//   the variant search above it (`?variante=`, listStudioCatalog, variants only). Without the original
//   drawn by the browser (./original.tsx), no decision is offered: the identity can't be checked.
// - approved, rejected, revoked: the record (what it shows, the rights, the source, the alt text, the
//   checksum of the checked original, the operator and the time, the reason; cat §4.2), the 320 px
//   derivative once made, and the entries showing it; an approved one, for an administrator, "Retirer
//   l’image" (./retirer, F27; cat §4.3).
// The last refresh is the answer's `Date` header: an image carries no `server_time` (T52). Only the
// fields shown reach the page (src/photos.ts pickPhoto). A session the API no longer takes (401) is
// signed out at /deconnexion; a role the page lacks (403) shows the refused state; an image the API
// doesn't show, or an id Studio wouldn't send, is missing (T7).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";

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
  type ReadUrl,
} from "../../../../../src/photos.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { Icon } from "../../../../icons.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { CatalogSections } from "../../sections.tsx";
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
  const found: Found | null =
    words === null || search === null
      ? null
      : search.ok
        ? { q: words, variants: foundVariants(search.data), more: moreVariants(search.data) }
        : { q: words, variants: null, more: false };

  const answeredAt = result.ok ? result.answeredAt : undefined;
  const now = answeredAt ?? photo.decidedAt ?? photo.uploadedAt;
  const when = (at: string) => formatDateTime(at, { now });
  const entry = photo.exactFor ?? photo.usedBy[0] ?? null;
  const line =
    entry === null
      ? t("photos.image.line", { id: photo.id, number: photo.version })
      : t("photos.image.lineEntry", { id: photo.id, number: photo.version, entry: entry.title });
  return (
    <>
      <PageHead
        section={section}
        badge={badge}
        title={review ? t("photos.image.reviewTitle") : t("photos.image.title", { id: photo.id })}
      >
        <p className="secondary">{line}</p>
        <p>
          <span className="badge">{stateWords(photo.state)}</span>
        </p>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
      <CatalogSections current="photos" />
      <OriginalWatch>
        <div className="recordgrid">
          <div className="stack">
            <StateCard photo={photo} original={original} href={refresh} when={when} />
            {photo.state === "approved" || photo.state === "rejected" || photo.state === "revoked" ? (
              <RecordCard photo={photo} when={when} />
            ) : null}
          </div>
          <div className="stack">
            <PhotoDecision
              key={photo.id}
              image={photo.id}
              version={photo.version}
              open={review && original !== null}
              admin={admin}
              found={found}
              search={<VariantSearch href={href} words={words} found={found} />}
              back={BACK}
              initial={UNSENT}
            />
            {photo.state === "approved" && (roles === null || allows(roles, "revokeCatalogImage")) ? (
              <section className="card stack" aria-labelledby="revoke-title">
                <h2 id="revoke-title" className="card-lead">
                  {t("photos.image.revokeTitle")}
                </h2>
                <p>{t("photos.image.revokeLead")}</p>
                <Link className="secondary-button" href={`${href}/retirer`} prefetch={false}>
                  {t("photos.image.revoke")}
                </Link>
              </section>
            ) : null}
            {backLink}
          </div>
        </div>
      </OriginalWatch>
    </>
  );
}

/** What the image's state shows on the left: its file on its way or checked, why it was refused, the
 * original to review, or its square once decided. */
function StateCard({
  photo,
  original,
  href,
  when,
}: {
  readonly photo: Photo;
  readonly original: ReadUrl | null;
  readonly href: string;
  readonly when: (at: string) => string;
}) {
  const refreshLink = (
    <Link className="link-button" href={href} prefetch={false}>
      {t("photos.image.refresh")}
    </Link>
  );
  const uploaded = (
    <p className="secondary">
      {t("photos.image.uploadedBy", { who: photo.uploadedBy ?? t("photos.image.team"), when: when(photo.uploadedAt) })}
    </p>
  );
  switch (photo.state) {
    case "uploading":
    case "checking":
      return (
        <StatusPanel tone="neutral" title={t(`photos.image.${photo.state}Title`)} role="status">
          <p>{t(`photos.image.${photo.state}`)}</p>
          {uploaded}
          {refreshLink}
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel tone="critical" title={t("photos.image.refusedTitle")} role="status">
          <p>{photo.refusal === null ? null : refusalWords(photo.refusal)}</p>
          {uploaded}
          <Link className="secondary-button" href="/catalogue/photos/nouvelle" prefetch={false}>
            {t("photos.image.addAnother")}
          </Link>
        </StatusPanel>
      );
    case "to_review":
      return original === null ? (
        <StatusPanel tone="critical" title={t("photos.image.originalUnavailableTitle")} role="alert">
          <p>{t("photos.image.originalUnavailable")}</p>
          <p className="secondary">{t("common.help")}</p>
          {refreshLink}
        </StatusPanel>
      ) : (
        <section className="card stack" aria-labelledby="preview-title">
          <h2 id="preview-title" className="card-lead">
            {t("photos.image.previewTitle")}
          </h2>
          <OriginalSquares url={original.url} alt={t("photos.image.originalAlt", { id: photo.id })} />
          {photo.width === null || photo.height === null ? null : (
            <p className="secondary">
              {t("photos.image.dimensions", { width: grouped(photo.width), height: grouped(photo.height) })}
            </p>
          )}
          <p className="secondary">{t("photos.image.planned")}</p>
          <p className="secondary">
            {t("photos.image.until", { time: formatDateTime(original.expiresAt, { now: original.serverTime }) })}
          </p>
          {uploaded}
          {refreshLink}
        </section>
      );
    case "approved":
    case "rejected":
    case "revoked":
      return <PhotoSquare photo={photo} />;
  }
}

/** A number of pixels with the French narrow no-break space between thousands: "1 400". */
function grouped(value: number): string {
  return new Intl.NumberFormat("fr-FR").format(value);
}

/** A decided image's record: what it shows, the rights, the source, the alt text, who decided and
 * when, the reason, and the entries showing it. */
function RecordCard({ photo, when }: { readonly photo: Photo; readonly when: (at: string) => string }) {
  const rows: [string, string, string?][] = [];
  if (photo.kind !== null) {
    rows.push([
      t("photos.image.kind"),
      photo.kind === "exact" && photo.exactFor !== null
        ? t("photos.image.kindExact", { entry: photo.exactFor.title })
        : kindWords(photo.kind),
    ]);
  }
  if (photo.rights !== null) rows.push([t("photos.image.rights"), rightsWords(photo.rights)]);
  if (photo.source !== null) rows.push([t("photos.image.source"), photo.source]);
  if (photo.alt !== null) rows.push([t("photos.image.alt"), photo.alt]);
  if (photo.checksum !== null) rows.push([t("photos.image.checksum"), photo.checksum, "code"]);
  return (
    <>
      <section className="card stack" aria-labelledby="record-title">
        <h2 id="record-title" className="card-lead">
          {t("photos.image.recordTitle")}
        </h2>
        {rows.length === 0 ? null : (
          <dl className="rows">
            {rows.map(([label, value, className]) => (
              <div key={label} className="row">
                <dt>{label}</dt>
                <dd className={className}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {photo.reason === null ? null : (
          <div>
            <h3>{t("photos.image.reason")}</h3>
            <p className="kept-text">{photo.reason}</p>
          </div>
        )}
        {photo.decidedAt === null ? null : (
          <p className="secondary">
            {t("photos.image.decidedBy", {
              who: photo.decidedBy ?? t("photos.image.team"),
              when: when(photo.decidedAt),
            })}
          </p>
        )}
        <p className="secondary">
          {t("photos.image.uploadedBy", {
            who: photo.uploadedBy ?? t("photos.image.team"),
            when: when(photo.uploadedAt),
          })}
        </p>
      </section>
      <section className="card stack" aria-labelledby="used-title">
        <h2 id="used-title" className="card-lead">
          {t("photos.image.usedByTitle")}
        </h2>
        {photo.usedBy.length === 0 ? (
          <p className="secondary">{t("photos.image.usedByNone")}</p>
        ) : (
          <ul className="plain-list">
            {photo.usedBy.map((used) => (
              <li key={used.id}>
                <Link
                  className="link-button"
                  href={`/catalogue/produits/${encodeURIComponent(used.id)}`}
                  prefetch={false}
                >
                  {used.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** The variant search: its words in the address (`variante`). Through the page's scripts it changes
 * the address without drawing the decision's form again, so what was chosen and typed stays. */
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
    <section className="card" aria-labelledby="search-title">
      <h2 id="search-title" className="card-lead">
        {t("photos.decision.searchTitle")}
      </h2>
      <Form action={href} scroll={false} className="search-row" role="search">
        <label htmlFor="variant-q">{t("photos.decision.searchLabel")}</label>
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
        <button type="submit" className="secondary-button">
          <Icon name="search" />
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
    </section>
  );
}
