// S02 / Variante and S02 / Famille, changed (studio §6.3, §12 FS-04; cat §2.1, §2.2, §4.1, §8.2; T64,
// T71; FQ53, FQ56): the fields of a product's next version, for an administrator, on a page of their
// own (./flow.tsx), opened from the product's page. They come from its category's published schema,
// and a variant's from its family's values too, as its family states them; without either, the page
// says so and offers to read them again. The images offered are the newest 100 approved ones of the
// library allowed on the entry (listStudioCatalogImages `state=approved`), and on `dev` the labelled
// placeholder; the version's own is read with getStudioCatalogImage when they don't hold it, to say
// when it was withdrawn. An entry missing, unreadable or refused says so as its own page does.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  call,
  type CatalogEntryBody,
  type CatalogImageBody,
  type CatalogImagePageBody,
  type StudioCategoryListBody,
} from "../../../../../../src/api.ts";
import { storageOrigin } from "../../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { entryHref, entryIdOf, entryPlaceOf, kindWords, latest, titleOf } from "../../../../../../src/entries.ts";
import { fixedOf, schemaOf, startOf } from "../../../../../../src/entry-form.ts";
import { APPROVED_QUERY, choicesFor, currentImageOf, pickPhoto, pickPhotoPage } from "../../../../../../src/photos.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { environmentOf, viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { newFamilyHref, newVariantHref } from "../../links.ts";
import { EditorFlow } from "./flow.tsx";
import type { EditorImages } from "./image-field.tsx";

export const metadata: Metadata = { title: t("catalog.entries.edit.titleNew") };

export default async function EditEntryPage({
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
  const entryId = entryIdOf(id);
  const mock = await mockCookie();
  const token = session.access_token;
  const readEntry = (entry: string) =>
    call<CatalogEntryBody>("getStudioCatalogEntry", {
      method: "get",
      path: `/v1/studio/catalog-entries/${encodeURIComponent(entry)}`,
      token,
      mock,
    });
  const [result, categories, roles] = await Promise.all([
    entryId === null ? null : readEntry(entryId),
    call<StudioCategoryListBody>("listStudioCategories", { method: "get", path: "/v1/studio/categories", token, mock }),
    viewerRoles(),
  ]);
  const error = result !== null && !result.ok && result.kind === "error" ? result.error : null;
  if (error?.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
  if (error?.code === "FORBIDDEN" || (roles !== null && !allows(roles, "saveCatalogVersion"))) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="saveCatalogVersion"
          scope="page"
          roles={roles}
          {...(error === null ? {} : { reference: error.request_id })}
        />
      </>
    );
  }
  // Missing or unreadable, the product's own page says it (T7).
  if (result === null || !result.ok) redirect(entryHref(id, place));

  const entry = result.data;
  const version = latest(entry);
  const start = startOf(entry);
  const back = entryHref(entry.id, place);
  const head = (
    <PageHead
      title={t(entry.draft === undefined ? "catalog.entries.edit.titleNew" : "catalog.entries.edit.titleDraft")}
    >
      <p>{t("catalog.entries.edit.line", { title: titleOf(entry), kind: kindWords(entry.kind, version) })}</p>
    </PageHead>
  );
  const parent = entry.kind === "variant" && entry.family !== undefined ? await readEntry(entry.family.id) : null;
  const family =
    parent === null
      ? []
      : parent.ok && parent.data.kind === "family"
        ? ((parent.data.published ?? parent.data.draft)?.attributes ?? [])
        : null;
  if (version === undefined || start === null || !categories.ok || family === null) {
    return (
      <>
        {head}
        <StatusPanel tone="critical" role="alert" title={t("catalog.entries.edit.unreadTitle")}>
          <p>{t("catalog.entries.edit.unread")}</p>
          <div className="actions-row">
            <Link className="link-button" href={entryHref(entry.id, place, "modifier")} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={back} prefetch={false}>
              {t("catalog.entries.preview.back")}
            </Link>
          </div>
        </StatusPanel>
      </>
    );
  }
  const schema = schemaOf(categories.data.items, entry.category_id);
  const listed = new Set(schema.map((attribute) => attribute.key));
  const archived = entry.state === "archived";
  return (
    <EditorFlow
      // Only what the form is made from: nothing else of the entry, its operators least of all.
      record={{
        id: entry.id,
        version: entry.version,
        kind: entry.kind,
        generic: version.generic === true,
        archived,
        next: entry.draft === undefined ? (entry.published?.number ?? 0) + 1 : null,
        start,
        fixed: fixedOf(entry),
        stated: version.attributes,
        kept: version.attributes.filter((attribute) => !listed.has(attribute.key)),
      }}
      schema={schema}
      family={family}
      image={version.image ?? null}
      images={archived ? NO_IMAGES : await imagesFor(entry, token, mock)}
      head={head}
      place={place}
      another={
        entry.kind === "family"
          ? newFamilyHref(entry.category_id)
          : entry.family === undefined
            ? null
            : newVariantHref(entry.family.id)
      }
    />
  );
}

const NO_IMAGES: EditorImages = { choices: null, more: false, placeholder: false, withdrawn: false, current: null };

async function imagesFor(entry: CatalogEntryBody, token: string, mock: string | undefined): Promise<EditorImages> {
  const [listed, environment] = await Promise.all([
    call<CatalogImagePageBody>("listStudioCatalogImages", {
      method: "get",
      path: `/v1/studio/catalog-images${APPROVED_QUERY}`,
      token,
      mock,
    }),
    environmentOf(),
  ]);
  if (!listed.ok && listed.kind === "error" && listed.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const approved = listed.ok ? pickPhotoPage(listed.data, storageOrigin()) : null;
  // The image the version names, when the approved images don't hold it: read on its own, as it may
  // have been withdrawn since (a version keeps it, T64), and the API then refuses a draft that keeps it.
  const current = latest(entry)?.image?.id;
  let shown = approved?.items.find((photo) => photo.id === current) ?? null;
  if (current !== undefined && shown === null) {
    const read = await call<CatalogImageBody>("getStudioCatalogImage", {
      method: "get",
      path: `/v1/studio/catalog-images/${encodeURIComponent(current)}`,
      token,
      mock,
    });
    const photo = read.ok ? pickPhoto(read.data, storageOrigin()) : null;
    if (photo?.id === current) shown = photo;
  }
  return {
    choices: approved === null ? null : choicesFor(entry.id, approved.items),
    more: (approved?.next ?? null) !== null,
    placeholder: environment === "dev",
    withdrawn: shown !== null && shown.state !== "approved",
    current: shown === null ? null : currentImageOf(shown),
  };
}
