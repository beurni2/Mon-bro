// Archiving a published product of the catalog (studio §6.3; cat §2.3, §11.1; T1, T54, T59, T72),
// from its page. The product is read (getStudioCatalogEntry), and the first preview of what archiving
// touches is run here, since it changes nothing (the contract's previewCatalogArchive); the steps
// after it are in ./flow.tsx. One already archived, or never published (its draft is given up
// instead, from its page), says so and leads back. An id Studio wouldn't send, or a product the API
// doesn't show, is missing either way (T7); another role than an administrator's gets the refused
// state; a session the API no longer takes (401) is signed out at /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { entryHref, entryIdOf, entryPlaceOf, titleOf } from "../../../../../../src/entries.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { ArchiveFlow } from "./flow.tsx";
import { archiveEntryOf, previewArchive } from "./steps.ts";

export const metadata: Metadata = { title: t("catalog.entries.archive.pageTitle") };

export default async function ArchivePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const entryId = entryIdOf(id);
  const place = entryPlaceOf(await searchParams);
  const mock = await mockCookie();
  const token = session.access_token;
  const [result, roles] = await Promise.all([
    entryId === null
      ? null
      : call<CatalogEntryBody>("getStudioCatalogEntry", {
          method: "get",
          path: `/v1/studio/catalog-entries/${encodeURIComponent(entryId)}`,
          token,
          mock,
        }),
    viewerRoles(),
  ]);

  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "previewCatalogArchive"))) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="previewCatalogArchive"
          scope="page"
          roles={roles}
          {...(forbidden ? { reference: result.error.request_id } : {})}
        />
      </>
    );
  }
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <>
        <PageHead title={t("catalog.entries.entry.notFoundTitle")} />
        <p>{t("catalog.entries.entry.notFound")}</p>
        <Link className="secondary-button" href="/catalogue/produits" prefetch={false}>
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
          <Link className="link-button" href={entryHref(entryId ?? "", place, "archiver")} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const entry = result.data;
  // Only what the page shows goes to the browser (T9); none for a product never published.
  const card = archiveEntryOf(entry);
  // Archived already, or never published: nothing to archive from here.
  if (entry.state === "archived" || card === null) {
    return (
      <>
        <PageHead title={t("catalog.entries.archive.decidedTitle")}>
          <p>{titleOf(entry)}</p>
        </PageHead>
        <p>
          {t(
            entry.state !== "archived"
              ? "catalog.entries.archive.unpublished"
              : entry.kind === "family"
                ? "catalog.entries.archive.alreadyFamily"
                : "catalog.entries.archive.already",
          )}
        </p>
        <Link className="secondary-button" href={entryHref(entry.id, place)} prefetch={false}>
          {t("catalog.entries.archive.toEntry")}
        </Link>
      </>
    );
  }
  const outcome = await previewArchive({ view: "start", entryId: entry.id }, entry.id, "", token, mock);
  if (outcome.ended) redirect("/deconnexion?motif=session");
  // The page's own preview refused: the page is refused, as for a role that lacks it.
  if (outcome.state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="previewCatalogArchive"
          scope="page"
          roles={outcome.state.roles}
          reference={outcome.state.reference}
        />
      </>
    );
  }
  return <ArchiveFlow entry={card} place={place} initial={outcome.state} />;
}
