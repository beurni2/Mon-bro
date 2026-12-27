// S02 / Photothèque, one photo (studio §4.4, §6.4; cat §4.1, §4.2; ADR-046; T9, T14, T71), by its state:
// - uploading or checking: its file hasn't arrived, or the worker checks it; "Actualiser" reads again.
//   Refused: why, and the way to send another.
// - to_review: the checked original, through a short-lived URL the API issues for this operator at each
//   read (createCatalogImageReadUrl; T14), whole in a square and at the app's list sizes, never cached
//   (Studio's pages are no-store) and fetched with no referrer, from the storage origin alone
//   (src/photos.ts pickReadUrl); beside it "Approuver" and "Refuser" (./decision.tsx), for an
//   administrator, with the search for the product an exact photo shows (`?variante=`,
//   listStudioCatalog, variants only). Without the original drawn (./original.tsx), no decision is
//   offered: the identity can't be checked.
// - approved, rejected, revoked: the public photo while approved, what it shows, its rights, its source,
//   its description, the products that show it, the checked file's checksum; then who sent it and who
//   decided, with the reason (cat §4.2). An approved one, for an administrator, can be withdrawn
//   (./retirer; cat §4.3).
// Only the fields shown reach the page (src/photos.ts pickPhoto). A session the API no longer takes
// (401) is signed out at /deconnexion; a role the page lacks (403) shows the refused state; a photo the
// API doesn't show, or an id Studio wouldn't send, is missing (T7).
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogImageBody, type CatalogPageBody, type ImageReadUrlBody } from "../../../../../src/api.ts";
import { storageOrigin } from "../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import {
  cardEntry,
  foundVariants,
  libraryHref,
  moreVariants,
  photoHref,
  photoIdOf,
  photoPlaceOf,
  pickPhoto,
  pickReadUrl,
  placeQuery,
  refusalWords,
  rightsWords,
  stateWords,
  variantSearchQuery,
  variantWordsOf,
  type Photo,
} from "../../../../../src/photos.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Facts, Lines, type Fact } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { PhotoSquare } from "../photo-square.tsx";
import { PhotoRecord, type Found } from "./decision.tsx";
import { OriginalSquares, OriginalWatch } from "./original.tsx";
import { UNSENT } from "./steps.ts";

export const metadata: Metadata = { title: t("photos.image.pageTitle") };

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
  const place = photoPlaceOf(query);
  const back = libraryHref(place.filter, place.cursor);
  const words = variantWordsOf(query["variante"]);
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    imageId === null
      ? null
      : call<CatalogImageBody>("getStudioCatalogImage", {
          method: "get",
          path: `/v1/studio/catalog-images/${encodeURIComponent(imageId)}`,
          token,
          mock,
        }),
    viewerRoles(),
  ]);
  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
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
        <PageHead title={t("photos.image.notFoundTitle")} />
        <p>{t("photos.image.notFound")}</p>
        <Link className="link-button" href={back} prefetch={false}>
          {t("photos.image.back")}
        </Link>
      </>
    );
  }
  const storage = storageOrigin();
  const photo = result.ok ? pickPhoto(result.data, storage) : null;
  // Read again as it is, the product's search with it.
  const refresh = photoHref(imageId, place, { words });
  if (photo === null) {
    return (
      <>
        <PageHead title={t("photos.image.unavailableTitle")} />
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
          <Link className="link-button" href={refresh} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const admin = roles === null || allows(roles, "decideCatalogImage");
  const review = photo.state === "to_review";
  // The original, read for this operator at each read of the page, and the product's search, both only
  // while the photo waits for review.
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
  const now = (result.ok ? result.answeredAt : undefined) ?? photo.decidedAt ?? photo.uploadedAt;
  const when = (at: string) => formatDateTime(at, { now });
  const product = cardEntry(photo);
  return (
    <>
      <PageHead
        title={product === null ? t("photos.image.titleNone") : t("photos.image.title", { product: product.title })}
      >
        <p className="head-line">
          <span className="badge">{stateWords(photo.state)}</span>
        </p>
      </PageHead>
      <OriginalWatch reading={reading}>
        <PhotoRecord
          key={photo.id}
          image={photo.id}
          version={photo.version}
          review={review}
          readable={original !== null}
          admin={admin}
          found={found}
          place={placeQuery(place)}
          search={`/catalogue/photos/${encodeURIComponent(photo.id)}`}
          back={back}
          refresh={refresh}
          picture={
            original !== null ? (
              <>
                <OriginalSquares reading={reading} url={original.url} alt={t("photos.image.originalAlt")} />
                <p className="secondary">{t("photos.image.until", { time: when(original.expiresAt) })}</p>
              </>
            ) : photo.state === "approved" ? (
              <PhotoSquare photo={photo} size={320} />
            ) : photo.state === "uploading" || photo.state === "checking" ? (
              <p>{t(`photos.image.${photo.state}`)}</p>
            ) : photo.refusal === null ? null : (
              <p>{refusalWords(photo.refusal)}</p>
            )
          }
          facts={<Facts facts={factsOf(photo)} />}
          history={<History photo={photo} when={when} />}
          initial={UNSENT}
        >
          {photo.state === "uploading" || photo.state === "checking" ? (
            <Link className="secondary-button" href={refresh} prefetch={false}>
              {t("photos.image.refresh")}
            </Link>
          ) : photo.state === "refused" && (roles === null || allows(roles, "createStudioCatalogUpload")) ? (
            <Link className="secondary-button" href="/catalogue/photos/nouvelle" prefetch={false}>
              {t("photos.image.addAnother")}
            </Link>
          ) : photo.state === "approved" && (roles === null || allows(roles, "revokeCatalogImage")) ? (
            <Link className="secondary-button" href={photoHref(photo.id, place, { below: "retirer" })} prefetch={false}>
              {t("photos.image.revoke")}
            </Link>
          ) : null}
        </PhotoRecord>
      </OriginalWatch>
    </>
  );
}

/** A number of pixels with the French narrow no-break space between thousands: "1 400". */
const grouped = (value: number): string => new Intl.NumberFormat("fr-FR").format(value);

/** What is known of the photo: what it shows and why Mon Bro may show it, once an approval said so (cat
 * §4.2); its size and the checked file's checksum; and its id. */
function factsOf(photo: Photo): readonly (Fact | null)[] {
  const decided = photo.state === "approved" || photo.state === "rejected" || photo.state === "revoked";
  return [
    photo.kind === null
      ? null
      : {
          label: t("photos.image.kind"),
          value:
            photo.kind === "exact" && photo.exactFor !== null
              ? t("photos.image.kindExact", { entry: photo.exactFor.title })
              : t("photos.image.kindRepresentative"),
        },
    photo.rights === null ? null : { label: t("photos.image.rights"), value: rightsWords(photo.rights) },
    photo.source === null ? null : { label: t("photos.image.source"), value: photo.source, long: true },
    photo.alt === null ? null : { label: t("photos.image.alt"), value: photo.alt, long: true },
    photo.state !== "approved"
      ? null
      : {
          label: t("photos.image.usedBy"),
          value:
            photo.usedBy.length === 0
              ? t("photos.image.usedByNone")
              : photo.usedBy.map((used) => (
                  <Link
                    key={used.id}
                    className="link-button block"
                    href={`/catalogue/produits/${encodeURIComponent(used.id)}`}
                    prefetch={false}
                  >
                    {used.title}
                  </Link>
                )),
        },
    photo.width === null || photo.height === null
      ? null
      : {
          label: t("photos.image.dimensions"),
          value: t("photos.image.pixels", { width: grouped(photo.width), height: grouped(photo.height) }),
        },
    { label: t("photos.image.id"), value: <span className="reference">{photo.id}</span> },
    photo.checksum === null || !decided
      ? null
      : { label: t("photos.image.checksum"), value: <span className="reference">{photo.checksum}</span>, long: true },
  ];
}

/** Who sent it, then who decided, with the reason. */
function History({ photo, when }: { readonly photo: Photo; readonly when: (at: string) => string }) {
  const by = (name: string | null, at: string) =>
    t("photos.image.byWhen", { who: name ?? t("photos.image.team"), when: when(at) });
  return (
    <section className="record-history stack" aria-labelledby="history-title">
      <h2 id="history-title">{t("photos.image.historyTitle")}</h2>
      <Facts
        facts={[
          { label: t("photos.image.sent"), value: by(photo.uploadedBy, photo.uploadedAt) },
          photo.decidedAt === null
            ? null
            : {
                label: stateWords(photo.state),
                value: (
                  <Lines
                    lines={[
                      by(photo.decidedBy, photo.decidedAt),
                      ...(photo.reason === null ? [] : [t("photos.image.reason", { reason: photo.reason })]),
                    ]}
                  />
                ),
              },
        ]}
      />
    </section>
  );
}
