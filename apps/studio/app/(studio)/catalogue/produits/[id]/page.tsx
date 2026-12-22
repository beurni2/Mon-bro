// S02 / Famille and S02 / Variante, read (handoff 3's F17 and F18; cat §2, §3.2, §11; T64; FQ53):
// one catalog entry as Studio manages it, with the steps on its draft (./flow.tsx): check it before
// publishing (F19, F20), publish it (F21), or discard it. The entry is read with the contract's
// getStudioCatalogEntry; a family's category is named from Studio's list (listStudioCategories) and
// its variants, drafts included, from listStudioCatalog with `family_id` (F17's "Variantes de cette
// famille"). An administrator edits the entry there (slice 2b: F17's and F18's fields, from its
// category's published schema, a variant's family values as its family states them, read too; the
// entry read, with a word, when either can't be read; slice 3b: the image, from the newest 100
// approved images of the library allowed on the entry, listStudioCatalogImages `state=approved`, and
// on `dev` the labelled placeholder; the version's own image read with getStudioCatalogImage when
// they don't hold it, to say when it was withdrawn); anyone else reads it. `?cree=1` says the entry was just created;
// `?proposition=<id>` is a shop's proposal it was made for (slice 4c), whose way back the page shows
// ("Proposition d’une boutique", ./flow.tsx ProposalCard). An
// id Studio wouldn't send, or an entry the API doesn't show, is missing either way (T7); another role
// than an administrator's gets the refused state (cat §13.1); a session the API no longer takes (401)
// is signed out at /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  call,
  type CatalogEntryBody,
  type CatalogImageBody,
  type CatalogImagePageBody,
  type CatalogPageBody,
  type StudioCategoryListBody,
} from "../../../../../src/api.ts";
import { idOf } from "../../../../../src/catalog.ts";
import { storageOrigin } from "../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { entryIdOf } from "../../../../../src/entries.ts";
import { schemaOf } from "../../../../../src/entry-form.ts";
import { APPROVED_QUERY, choicesFor, currentImageOf, pickPhoto, pickPhotoPage } from "../../../../../src/photos.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, environmentOf, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { EntryFlow, type Editor, type EditorImages, type Variants } from "./flow.tsx";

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
  const { cree, proposition } = await searchParams;
  const entryId = entryIdOf(id);
  const section = t("catalog.section");
  const back = "/catalogue/produits";
  const mock = await mockCookie();
  const [result, categories, roles, badge] = await Promise.all([
    entryId === null
      ? null
      : call<CatalogEntryBody>("getStudioCatalogEntry", {
          method: "get",
          path: `/v1/studio/catalog-entries/${encodeURIComponent(entryId)}`,
          token: session.access_token,
          mock,
        }),
    call<StudioCategoryListBody>("listStudioCategories", {
      method: "get",
      path: "/v1/studio/categories",
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
    environmentBadge(),
  ]);

  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="getStudioCatalogEntry" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("catalog.entries.entry.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("catalog.entries.entry.notFoundTitle")}>
          <p>{t("catalog.entries.entry.notFound")}</p>
          <Link className="link-button" href={back} prefetch={false}>
            {t("catalog.entries.entry.back")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("catalog.entries.entry.unavailableTitle")} />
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
          <div className="actions-row">
            <Link className="link-button" href={`${back}/${encodeURIComponent(id)}`} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={back} prefetch={false}>
              {t("catalog.entries.entry.back")}
            </Link>
          </div>
        </StatusPanel>
      </>
    );
  }

  const entry = result.data;
  let variants: Variants = null;
  if (entry.kind === "family") {
    const listed = await call<CatalogPageBody>("listStudioCatalog", {
      method: "get",
      path: `/v1/studio/catalog-entries?kind=variant&family_id=${encodeURIComponent(entry.id)}`,
      token: session.access_token,
      mock,
    });
    variants = listed.ok ? { items: listed.data.items, more: listed.data.next_cursor !== undefined } : "unavailable";
  }
  // The editor needs the category's schema and, for a variant, its family's values, as Studio reads
  // them: without them it can't say which fields to show, so the entry is read instead.
  let family: Editor["family"] | null = [];
  if (entry.kind === "variant" && entry.family !== undefined) {
    const parent = await call<CatalogEntryBody>("getStudioCatalogEntry", {
      method: "get",
      path: `/v1/studio/catalog-entries/${encodeURIComponent(entry.family.id)}`,
      token: session.access_token,
      mock,
    });
    family =
      parent.ok && parent.data.kind === "family"
        ? ((parent.data.published ?? parent.data.draft)?.attributes ?? [])
        : null;
  }
  // The images the editor offers, only to an administrator who edits it (the library is theirs alone).
  const canEdit = roles === null || allows(roles, "saveCatalogVersion");
  let images: EditorImages = { choices: null, more: false, placeholder: false, withdrawn: false, current: null };
  if (canEdit && entry.state !== "archived") {
    const [listed, environment] = await Promise.all([
      call<CatalogImagePageBody>("listStudioCatalogImages", {
        method: "get",
        path: `/v1/studio/catalog-images${APPROVED_QUERY}`,
        token: session.access_token,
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
    const current = (entry.draft ?? entry.published)?.image?.id;
    let shown = approved?.items.find((photo) => photo.id === current) ?? null;
    if (current !== undefined && shown === null) {
      const read = await call<CatalogImageBody>("getStudioCatalogImage", {
        method: "get",
        path: `/v1/studio/catalog-images/${encodeURIComponent(current)}`,
        token: session.access_token,
        mock,
      });
      const photo = read.ok ? pickPhoto(read.data, storageOrigin()) : null;
      if (photo?.id === current) shown = photo;
    }
    images = {
      choices: approved === null ? null : choicesFor(entry.id, approved.items),
      more: (approved?.next ?? null) !== null,
      placeholder: environment === "dev",
      withdrawn: shown !== null && shown.state !== "approved",
      current: shown === null ? null : currentImageOf(shown),
    };
  }
  const known = categories.ok ? categories.data.items : null;
  const category =
    known === null
      ? entry.category_id
      : (known.find((c) => c.id === entry.category_id)?.name ?? t("catalog.entries.entry.categoryUnknown"));
  return (
    <EntryFlow
      entry={entry}
      category={category}
      variants={variants}
      badge={badge}
      now={result.answeredAt ?? null}
      canPublish={roles === null || allows(roles, "publishCatalogEntry")}
      canDiscard={roles === null || allows(roles, "discardCatalogDraft")}
      canArchive={roles === null || allows(roles, "archiveCatalogEntry")}
      canEdit={canEdit}
      canIndex={roles === null || allows(roles, "listStudioIndexingJobs")}
      editor={known === null || family === null ? null : { schema: schemaOf(known, entry.category_id), family, images }}
      created={cree === "1"}
      proposal={idOf(proposition)}
    />
  );
}
