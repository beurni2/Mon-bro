// S02 / Retirer la photo d'un produit (studio §12; cat §4.3; ADR-046, ADR-082; T6, T7, T9, T72): from its page's
// « Retirer de Mon Bro », for an administrator. It reads the product (getStudioCatalogEntry), then the photo named by its
// address (`?photo=`; the main one is named when none is) (getStudioCatalogImage), with every product that shows it,
// since a photo withdrawn leaves each of them. The steps are in ./flow.tsx. A product the API doesn't show, or one with
// no photo, leads to its own page, which says so; another role than an administrator's gets the refused state; a session
// the API no longer takes (401) is signed out at /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody } from "../../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../../src/cookies.ts";
import {
  entryHref,
  entryIdOf,
  entryPlaceOf,
  imagesOf,
  latest,
  removalHref,
  titleOf,
} from "../../../../../../../src/entries.ts";
import { t } from "../../../../../../../src/page-strings.ts";
import { photoIdOf, shownPhoto } from "../../../../../../../src/photos.ts";
import { allows } from "../../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../../src/viewer.ts";
import { PageHead } from "../../../../../head.tsx";
import { Refused } from "../../../../../refused.tsx";
import { StatusPanel } from "../../../../../status.tsx";
import { ProductPhoto } from "../../../../photo-square.tsx";
import { readPhoto } from "../../read-photo.ts";
import { RevokeFlow } from "./flow.tsx";
import { unsent } from "./steps.ts";

export const metadata: Metadata = { title: t("photos.revoke.title") };

/** Whether these are that photo alone. */
const only = (ids: readonly string[] | undefined, id: string): boolean => ids?.length === 1 && ids[0] === id;

export default async function RemovePhotoPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const query = await searchParams;
  const place = entryPlaceOf(query);
  const auth = { token: session.access_token, mock: await mockCookie() };
  const entryId = entryIdOf(id);
  const [result, roles] = await Promise.all([
    entryId === null
      ? null
      : call<CatalogEntryBody>("getStudioCatalogEntry", {
          method: "get",
          path: `/v1/studio/catalog-entries/${encodeURIComponent(entryId)}`,
          ...auth,
        }),
    viewerRoles(),
  ]);
  if (result?.ok === false && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const back = entryHref(id, place);
  // Its own page says what's wrong: missing, not for this role, not answered, or without a photo.
  if (result?.ok !== true) redirect(back);
  const entry = result.data;
  const [now, last] = [entry.published ?? latest(entry), latest(entry)].map((version) =>
    version === undefined ? [] : imagesOf(version).map((image) => image.id),
  );
  const named = photoIdOf(query["photo"]);
  // Its address names the photo from now on: once that one is withdrawn, this page read again is still about it.
  if (named === null) redirect(now?.[0] === undefined ? back : removalHref(id, place, now[0]));
  if (roles !== null && !allows(roles, "revokeCatalogImage")) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="revokeCatalogImage" scope="page" roles={roles} />
      </>
    );
  }
  const photo = await readPhoto(named, auth);
  if (photo === null) {
    return (
      <>
        <PageHead title={t("photos.revoke.title")} />
        <StatusPanel tone="critical" title={t("photos.revoke.unreadTitle")} role="alert">
          <p>{t("common.noAnswer")}</p>
          <p className="secondary">{t("common.help")}</p>
          <div className="actions-row">
            <Link className="link-button" href={removalHref(id, place, named)} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={back} prefetch={false}>
              {t("photos.fields.toProduct")}
            </Link>
          </div>
        </StatusPanel>
      </>
    );
  }
  return (
    <RevokeFlow
      // Only what the form shows goes to the browser (T9).
      image={{
        id: photo.id,
        version: photo.version,
        state: photo.state === "approved" ? "approved" : photo.state === "revoked" ? "revoked" : "other",
        others: photo.usedBy.filter((one) => one.id !== entry.id),
      }}
      product={{
        id: entry.id,
        title: titleOf(entry),
        shows: [...(now ?? []), ...(last ?? [])].includes(photo.id),
        leaves: entry.published !== undefined && only(now, photo.id),
        needs: only(last, photo.id),
      }}
      square={<ProductPhoto photo={shownPhoto(photo)} />}
      place={place}
      initial={unsent(photo.id)}
    />
  );
}
