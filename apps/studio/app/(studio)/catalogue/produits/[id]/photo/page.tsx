// S02 / Les photos d'un produit (cat §3.2, §4.1; ADR-082, ADR-084; T6, T7, T9, T71): from its page's « Ajouter des
// photos » or « Modifier les photos », for an administrator. It reads the product (getStudioCatalogEntry), for its name
// and the photos it shows now, and the approved photos (listStudioCatalogImages, the newest 100) for those it may take.
// The steps are in ./flow.tsx. An id Studio wouldn't send, a product the API doesn't show, or an archived one leads to the product's
// own page, which says so; a session the API no longer takes (401) is signed out at /deconnexion.
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody, type CatalogImagePageBody } from "../../../../../../src/api.ts";
import { storageOrigin } from "../../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import {
  entryHref,
  entryIdOf,
  entryPlaceOf,
  imagesOf,
  latest,
  titleOf,
  type EntryVersion,
} from "../../../../../../src/entries.ts";
import { photoAlone } from "../../../../../../src/entry-changes.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { APPROVED_QUERY, choicesFor, pickPhotoPage, sameOrder, shownPhoto } from "../../../../../../src/photos.ts";
import { allows } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import type { KeptPhoto } from "../../../photo-list.tsx";
import { readPhoto } from "../read-photo.ts";
import { PhotoFlow } from "./flow.tsx";

export const metadata: Metadata = { title: t("catalog.entries.entry.photos") };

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
  const [result, listed, roles] = await Promise.all([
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
  const version = latest(entry);
  const approved = listed.ok ? pickPhotoPage(listed.data, storageOrigin()) : null;
  // The photos its latest version shows, each among those approved, or read on its own. One that couldn't be read is
  // still there, as far as Studio knows: its line says it isn't available.
  const own = await Promise.all(
    (version === undefined ? [] : imagesOf(version)).map(async ({ id: one, kind }): Promise<KeptPhoto> => {
      const photo = approved?.items.find((item) => item.id === one) ?? (await readPhoto(one, { token, mock }));
      return {
        id: one,
        kind,
        alt: photo?.alt ?? titleOf(entry),
        thumb: photo?.sizes[0]?.url ?? null,
        preparing: photo !== null && shownPhoto(photo).preparing,
      };
    }),
  );
  const idsIn = (one: EntryVersion) => imagesOf(one).map((image) => image.id);
  const alone = published !== undefined && (draft === undefined || photoAlone(published, draft));
  const heading = t(own.length === 0 ? "photos.fields.addTitle" : "photos.fields.changeTitle");
  return (
    <>
      {head(heading)}
      <PhotoFlow
        heading={heading}
        entryId={entry.id}
        family={entry.kind === "family"}
        titles={{ own: titleOf(entry), like: entry.kind === "family" ? titleOf(entry) : (entry.family?.title ?? "") }}
        place={place}
        own={own}
        draft={draft !== undefined}
        apart={
          own.length > 0 && published !== undefined && draft !== undefined && !sameOrder(idsIn(published), idsIn(draft))
        }
        choices={approved === null ? null : choicesFor(entry.id, approved.items)}
        more={(approved?.next ?? null) !== null}
        note={t(alone ? "photos.fields.noteNow" : "photos.fields.noteDraft")}
      />
    </>
  );
}
