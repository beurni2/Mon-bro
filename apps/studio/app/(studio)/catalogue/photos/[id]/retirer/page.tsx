// S02 / Photothèque, withdrawing a photo (studio §6.4, §12; cat §4.3; ADR-046; T6, T7, T9, T72): an
// approved one, from its page's "Retirer la photo" (../page.tsx), for an administrator. The photo is
// read with getStudioCatalogImage for what the form shows (its square, the products that show it), and
// the approved ones with listStudioCatalogImages (`state=approved`, the newest 100) for the
// replacements allowed on every product (src/photos.ts replacementsFor); none are read when no product
// shows it. The steps are in ./flow.tsx. A photo not approved says so and leads to its page. An id
// Studio wouldn't send, or a photo the API doesn't show, is missing either way (T7); another role than
// an administrator's gets the refused state; a session the API no longer takes (401) is signed out at
// /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogImageBody, type CatalogImagePageBody } from "../../../../../../src/api.ts";
import { storageOrigin } from "../../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import {
  APPROVED_QUERY,
  cardEntry,
  libraryHref,
  photoHref,
  photoIdOf,
  photoPlaceOf,
  pickPhoto,
  pickPhotoPage,
  replacementsFor,
} from "../../../../../../src/photos.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { PhotoSquare } from "../../photo-square.tsx";
import { RevokeFlow, type RevokeImage } from "./flow.tsx";
import { unsent } from "./steps.ts";

export const metadata: Metadata = { title: t("photos.revoke.title") };

export default async function RevokePage({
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
  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "revokeCatalogImage"))) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="revokeCatalogImage"
          scope="page"
          roles={roles}
          {...(forbidden ? { reference: result.error.request_id } : {})}
        />
      </>
    );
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
        <Link className="link-button" href={libraryHref(place.filter, place.cursor)} prefetch={false}>
          {t("photos.image.back")}
        </Link>
      </>
    );
  }
  const storage = storageOrigin();
  const photo = result.ok ? pickPhoto(result.data, storage) : null;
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
          <Link className="link-button" href={photoHref(imageId, place, { below: "retirer" })} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // The replacements, only for an approved image that some entry shows: none otherwise.
  const listed =
    photo.state === "approved" && photo.usedBy.length > 0
      ? await call<CatalogImagePageBody>("listStudioCatalogImages", {
          method: "get",
          path: `/v1/studio/catalog-images${APPROVED_QUERY}`,
          token,
          mock,
        })
      : null;
  if (listed !== null && !listed.ok && listed.kind === "error" && listed.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const approved = listed?.ok === true ? pickPhotoPage(listed.data, storage) : null;
  const replacements = listed === null ? [] : approved === null ? null : replacementsFor(photo, approved.items);
  const entry = cardEntry(photo);
  // Only what the form shows goes to the browser (T9).
  const image: RevokeImage = {
    id: photo.id,
    version: photo.version,
    state: photo.state === "approved" ? "approved" : photo.state === "revoked" ? "revoked" : "other",
    entry: entry?.title ?? null,
    entries: photo.usedBy,
  };
  return (
    <RevokeFlow
      image={image}
      square={<PhotoSquare photo={photo} size={160} />}
      toPhoto={photoHref(photo.id, place)}
      library={libraryHref(place.filter, place.cursor)}
      replacements={replacements}
      more={(approved?.next ?? null) !== null}
      initial={unsent(photo.id)}
    />
  );
}
