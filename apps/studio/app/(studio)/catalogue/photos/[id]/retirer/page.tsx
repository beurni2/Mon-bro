// S02 / Photo retirée (handoff 3's F27; cat §4.3; ADR-046; T6, T7, T9, T72): revoking an approved
// image, from its page's "Retirer l’image" (../page.tsx), for an administrator. The image is read with
// getStudioCatalogImage for what the form shows (its square, its line, the entries that show it), and
// the approved images with listStudioCatalogImages (`state=approved`, the newest 100) for the
// replacements allowed on every entry (src/photos.ts replacementsFor); none are read when no entry
// shows it. The steps are in ./flow.tsx. An image not approved says so and leads to its record. An id
// Studio wouldn't send, or an image the API doesn't show, is missing either way (T7); another role
// than an administrator's gets the refused state; a session the API no longer takes (401) is signed
// out at /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogImageBody, type CatalogImagePageBody } from "../../../../../../src/api.ts";
import { storageOrigin } from "../../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import {
  APPROVED_QUERY,
  cardEntry,
  photoIdOf,
  pickPhoto,
  pickPhotoPage,
  replacementsFor,
} from "../../../../../../src/photos.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { PhotoSquare } from "../../photo-square.tsx";
import { RevokeFlow, type RevokeImage } from "./flow.tsx";
import { unsent } from "./steps.ts";

export const metadata: Metadata = { title: t("photos.revoke.pageTitle") };

const BACK = "/catalogue/photos";

export default async function RevokePage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const imageId = photoIdOf(id);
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
  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "revokeCatalogImage"))) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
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
        <PageHead section={section} badge={badge} title={t("photos.image.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("photos.image.notFoundTitle")}>
          <p>{t("photos.image.notFound")}</p>
          <Link className="link-button" href={BACK} prefetch={false}>
            {t("photos.image.back")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  const storage = storageOrigin();
  const photo = result.ok ? pickPhoto(result.data, storage) : null;
  const here = `${BACK}/${encodeURIComponent(imageId)}`;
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
            <Link className="link-button" href={`${here}/retirer`} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={here} prefetch={false}>
              {t("photos.revoke.toImage")}
            </Link>
          </div>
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
    kind: photo.kind,
    line:
      entry === null
        ? t("photos.image.line", { id: photo.id, number: photo.version })
        : t("photos.image.lineEntry", { id: photo.id, number: photo.version, entry: entry.title }),
    entries: photo.usedBy,
  };
  return (
    <RevokeFlow
      image={image}
      square={<PhotoSquare photo={photo} />}
      replacements={replacements}
      more={(approved?.next ?? null) !== null}
      badge={badge}
      roles={roles}
      initial={unsent(photo.id)}
    />
  );
}
