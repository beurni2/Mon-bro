// S02 / La photo d'un produit (cat §3.2, §4.1; ADR-082; T6, T7, T9, T71): from its page's « Ajouter une photo » or
// « Changer la photo », for an administrator. It reads the product (getStudioCatalogEntry), for its name and the photo
// it names now, and the approved photos (listStudioCatalogImages, the newest 100) for those it may take. The steps are
// in ./flow.tsx. An id Studio wouldn't send, a product the API doesn't show, or an archived one leads to the product's
// own page, which says so; a session the API no longer takes (401) is signed out at /deconnexion.
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody, type CatalogImagePageBody } from "../../../../../../src/api.ts";
import { storageOrigin } from "../../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { entryHref, entryIdOf, entryPlaceOf, latest, photoAlone, titleOf } from "../../../../../../src/entries.ts";
import { t } from "../../../../../../src/page-strings.ts";
import {
  APPROVED_QUERY,
  choicesFor,
  pickPhotoPage,
  shownPhoto,
  type ShownPhoto,
} from "../../../../../../src/photos.ts";
import { allows } from "../../../../../../src/roles.ts";
import { environmentOf, viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { readPhoto } from "../read-photo.ts";
import { PhotoFlow } from "./flow.tsx";

export const metadata: Metadata = { title: t("catalog.entries.entry.photo") };

export default async function ProductPhotoPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const place = entryPlaceOf(await searchParams);
  const token = session.access_token;
  const mock = await mockCookie();
  const entryId = entryIdOf(id);
  const [result, listed, roles, environment] = await Promise.all([
    entryId === null
      ? null
      : call<CatalogEntryBody>("getStudioCatalogEntry", {
          method: "get",
          path: `/v1/studio/catalog-entries/${encodeURIComponent(entryId)}`,
          token,
          mock,
        }),
    call<CatalogImagePageBody>("listStudioCatalogImages", {
      method: "get",
      path: `/v1/studio/catalog-images${APPROVED_QUERY}`,
      token,
      mock,
    }),
    viewerRoles(),
    environmentOf(),
  ]);
  if ([result, listed].some((one) => one?.ok === false && one.kind === "error" && one.error.code === "UNAUTHENTICATED"))
    redirect("/deconnexion?motif=session");
  // Its own page says what's wrong: missing, not for this role, not answered, archived.
  if (result?.ok !== true || result.data.state === "archived") redirect(entryHref(id, place));
  const entry = result.data;
  const head = (title: string) => (
    <PageHead title={title}>
      <p>{titleOf(entry)}</p>
    </PageHead>
  );
  if (roles !== null && !allows(roles, "decideCatalogImage")) {
    return (
      <>
        {head(t("refused.title"))}
        <Refused operation="decideCatalogImage" scope="page" roles={roles} />
      </>
    );
  }
  const { draft, published } = entry;
  // The photo its latest version names, which the press replaces, and the one buyers see.
  const version = latest(entry);
  const named = version?.image?.id ?? null;
  const seen = (published ?? version)?.image?.id ?? null;
  const approved = listed.ok ? pickPhotoPage(listed.data, storageOrigin()) : null;
  // Each among those approved, or read on its own. One withdrawn since is no photo any more; one that couldn't be read
  // is still there, as far as Studio knows: its box says it isn't available.
  const read = async (one: string | null): Promise<ShownPhoto | null> => {
    if (one === null) return null;
    const photo = approved?.items.find((item) => item.id === one) ?? (await readPhoto(one, { token, mock }));
    if (photo === null) return { square: null, preparing: false };
    return photo.state === "approved" ? shownPhoto(photo) : null;
  };
  const [shown, next] = await Promise.all([read(seen), named === seen ? null : read(named)]);
  const adds = shown === null && next === null;
  const alone = published !== undefined && (draft === undefined || photoAlone(published, draft));
  const heading = t(adds ? "photos.fields.addTitle" : "photos.fields.changeTitle");
  return (
    <>
      {head(heading)}
      <PhotoFlow
        heading={heading}
        entryId={entry.id}
        family={entry.kind === "family"}
        title={titleOf(entry)}
        place={place}
        named={named}
        photo={shown}
        latest={named === seen ? shown : next}
        choices={
          approved === null ? null : choicesFor(entry.id, approved.items).filter((choice) => choice.id !== named)
        }
        more={(approved?.next ?? null) !== null}
        placeholder={environment === "dev" && version?.placeholder !== true}
        note={t(
          alone ? (shown === null ? "photos.fields.noteAdd" : "photos.fields.noteChange") : "photos.fields.noteDraft",
        )}
      />
    </>
  );
}
