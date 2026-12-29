// S02 / Famille and S02 / Variante (studio §6.3; cat §2, §3.2, §11; T64; FQ53): one product of the
// catalog, read, with the steps on it beside it (./record.tsx, ./flow.tsx). The entry is read with
// the contract's getStudioCatalogEntry; its category is named from Studio's list
// (listStudioCategories), a family's variants, drafts included, from listStudioCatalog with
// `family_id`, and the photos it shows and its draft does (getStudioCatalogImage). The address carries the list it was opened from, for the way back, and a
// shop's proposal it's prepared for (`?proposition=`, slice 4c); `?cree=1`, `?publie=1`,
// `?enregistre=1` and `?photo=1` say once that it was just added, kept or to be published, that its draft was saved, or
// its photos put on it. An id Studio wouldn't send, or
// an entry the API doesn't show, is missing either way (T7); another role than an administrator's
// gets the refused state (cat §13.1); a session the API no longer takes (401) is signed out at
// /deconnexion.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  call,
  type CatalogEntryBody,
  type CatalogPageBody,
  type StudioCategoryListBody,
} from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { comparable } from "../../../../../src/daily-pack.ts";
import {
  catalogHref,
  entryHref,
  entryIdOf,
  entryPlaceOf,
  imagesOf,
  latest,
  titleOf,
} from "../../../../../src/entries.ts";
import { allows, type StudioOperation } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { EntryFlow } from "./flow.tsx";
import { readPhoto } from "./read-photo.ts";
import { changesIn, EntryHead, EntryHistory, EntryRecord, type Variants } from "./record.tsx";

export const metadata: Metadata = { title: t("catalog.entries.entry.pageTitle") };

export default async function EntryPage({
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
  const said = (["cree", "publie", "enregistre", "photo"] as const).find((one) => query[one] === "1") ?? null;
  const entryId = entryIdOf(id);
  const back = catalogHref(place.filters, place.cursor);
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, categories, roles] = await Promise.all([
    entryId === null
      ? null
      : call<CatalogEntryBody>("getStudioCatalogEntry", {
          method: "get",
          path: `/v1/studio/catalog-entries/${encodeURIComponent(entryId)}`,
          token,
          mock,
        }),
    call<StudioCategoryListBody>("listStudioCategories", { method: "get", path: "/v1/studio/categories", token, mock }),
    viewerRoles(),
  ]);

  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="getStudioCatalogEntry" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <>
        <PageHead title={t("catalog.entries.entry.notFoundTitle")} />
        <p>{t("catalog.entries.entry.notFound")}</p>
        <Link className="link-button" href={back} prefetch={false}>
          {t("catalog.entries.entry.back")}
        </Link>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={t("catalog.entries.entry.unavailableTitle")} />
        <StatusPanel tone="critical" title={t("catalog.entries.entry.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={entryHref(id, place, null, said)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const entry = result.data;
  // The photos Mon Bro shows, and those its draft does, once they were changed there.
  const version = latest(entry);
  const shown = [entry.published, version].flatMap((one) => (one === undefined ? [] : imagesOf(one)));
  const [listed, read] = await Promise.all([
    entry.kind === "family"
      ? call<CatalogPageBody>("listStudioCatalog", {
          method: "get",
          path: `/v1/studio/catalog-entries?kind=variant&family_id=${encodeURIComponent(entry.id)}`,
          token,
          mock,
        })
      : null,
    Promise.all([...new Set(shown.map((one) => one.id))].map((one) => readPhoto(one, { token, mock }))),
  ]);
  const variants: Variants =
    listed === null
      ? null
      : listed.ok
        ? { items: listed.data.items, more: listed.data.next_cursor !== undefined }
        : "unavailable";
  const photos = new Map(read.flatMap((photo) => (photo === null ? [] : [[photo.id, photo] as const])));
  const category = categories.ok
    ? (categories.data.items.find((c) => c.id === entry.category_id)?.name ??
      t("catalog.entries.entry.categoryUnknown"))
    : entry.category_id;
  const changes = changesIn(entry);
  const when = (at: string) => formatDateTime(at, { now: result.answeredAt ?? entry.updated_at });
  const may = (operation: StudioOperation) => roles === null || allows(roles, operation);
  return (
    <EntryFlow
      // Only what the steps need: the page's own words are made here, on the server.
      record={{
        id: entry.id,
        version: entry.version,
        kind: entry.kind,
        title: titleOf(entry),
        category: entry.category_id,
        generic: latest(entry)?.generic === true,
        archived: entry.state === "archived",
        draft: entry.draft?.number ?? null,
        published: entry.published?.number ?? null,
        needsPhoto: version === undefined || (imagesOf(version).length === 0 && version.placeholder !== true),
        followed: comparable(entry) ? entry.daily_pack?.followed === true : null,
      }}
      place={place}
      head={<EntryHead entry={entry} />}
      main={
        <EntryRecord
          entry={entry}
          category={category}
          photos={photos}
          variants={variants}
          changes={changes}
          place={place}
          canChange={may("decideCatalogImage")}
          when={when}
        />
      }
      history={<EntryHistory entry={entry} when={when} place={place} canIndex={may("listStudioIndexingJobs")} />}
      changes={changes}
      can={{
        edit: may("saveCatalogVersion"),
        publish: may("publishCatalogEntry"),
        discard: may("discardCatalogDraft"),
        archive: may("archiveCatalogEntry"),
        add: may("createCatalogVariant"),
        merge: may("mergeVariants"),
        follow: may("followDailyPack"),
      }}
      said={said}
      now={result.answeredAt ?? entry.updated_at}
    />
  );
}
