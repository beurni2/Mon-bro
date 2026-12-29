// S02 / Variante and S02 / Famille, changed (studio §6.3, §12 FS-04; cat §2.1, §2.2, §8.2; T64; FQ53): the fields of
// a product's next version, for an administrator, on a page of their own (./flow.tsx), opened from the product's page.
// They come from its category's published schema, and a variant's from its family's values too, as its family states
// them; without either, the page says so and offers to read them again. Its photo is changed on a page of its own
// (../photo/page.tsx), first when the one it had was withdrawn. An entry missing, unreadable or refused says so as its
// own page does.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody, type StudioCategoryListBody } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { entryHref, entryIdOf, entryPlaceOf, kindWords, latest, titleOf } from "../../../../../../src/entries.ts";
import { fixedOf, schemaOf, startOf } from "../../../../../../src/entry-form.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { newProductHref } from "../../links.ts";
import { readPhoto } from "../read-photo.ts";
import { EditorFlow } from "./flow.tsx";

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
  // A photo withdrawn since the version named it: the API refuses a draft that keeps it (cat §4.3).
  const photo = archived || version.image === undefined ? null : await readPhoto(version.image.id, { token, mock });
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
      withdrawn={photo !== null && photo.state !== "approved"}
      head={head}
      place={place}
      another={
        entry.kind === "family"
          ? newProductHref({ category: entry.category_id })
          : entry.family === undefined
            ? null
            : newProductHref({ category: entry.category_id, family: entry.family.id })
      }
    />
  );
}
