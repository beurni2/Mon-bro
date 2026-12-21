// S02 / Archivage (handoff 3's F22; cat §2.3, §11.1; T1, T54, T59, T72): archiving a published
// catalog entry, from its page's "Archiver l'entrée". The entry is read with getStudioCatalogEntry
// for the card F22 draws; the first preview of what archiving touches is run here, since it changes
// nothing (the contract's previewCatalogArchive), and the steps after it in ./flow.tsx. An entry
// already archived, or never published (its draft is discarded instead, from its page), says so
// and leads back ("Archivage impossible", part 7's F35 and R13). An id Studio wouldn't send, or an entry the API doesn't show, is missing either
// way (T7); another role than an administrator's gets the refused state; a session the API no
// longer takes (401) is signed out at /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { entryIdOf, titleOf } from "../../../../../../src/entries.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../../src/viewer.ts";
import { CircleCard } from "../../../../circle-card.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { ArchiveFlow } from "./flow.tsx";
import { archiveEntryOf, previewArchive } from "./steps.ts";

export const metadata: Metadata = { title: t("catalog.entries.archive.pageTitle") };

export default async function ArchivePage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const entryId = entryIdOf(id);
  const section = t("catalog.section");
  const back = "/catalogue/produits";
  const mock = await mockCookie();
  const token = session.access_token;
  const [result, roles, badge] = await Promise.all([
    entryId === null
      ? null
      : call<CatalogEntryBody>("getStudioCatalogEntry", {
          method: "get",
          path: `/v1/studio/catalog-entries/${encodeURIComponent(entryId)}`,
          token,
          mock,
        }),
    viewerRoles(),
    environmentBadge(),
  ]);

  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "previewCatalogArchive"))) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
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
  const here = `${back}/${encodeURIComponent(id)}`;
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
            <Link className="link-button" href={`${here}/archiver`} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={here} prefetch={false}>
              {t("catalog.entries.archive.toEntry")}
            </Link>
          </div>
        </StatusPanel>
      </>
    );
  }

  const entry = result.data;
  // Only what F22's card shows goes to the browser (T9); none for an entry never published.
  const card = archiveEntryOf(entry);
  // Archived already, or never published: nothing to archive from here.
  // Part 7's F35 and R13: "Archivage impossible", and why in a card; the way back beside an entry
  // archived already, in the card of one never published.
  if (entry.state === "archived" || card === null) {
    const archived = entry.state === "archived";
    const toEntry = (
      <Link className="secondary-button" href={here} prefetch={false}>
        {t("catalog.entries.archive.toEntry")}
      </Link>
    );
    return (
      <>
        <PageHead section={section} badge={badge} title={t("catalog.entries.archive.decidedTitle")}>
          <p className="secondary">{t("catalog.entries.archive.line", { id: entry.id, title: titleOf(entry) })}</p>
        </PageHead>
        {archived ? (
          <div className="recordgrid">
            <div className="stack">
              <CircleCard id="decided" icon="lock" tone="neutral" title={t("catalog.entries.archive.alreadyTitle")}>
                <p>{t("catalog.entries.archive.already")}</p>
              </CircleCard>
            </div>
            <div className="stack">{toEntry}</div>
          </div>
        ) : (
          <CircleCard id="decided" icon="info" tone="neutral" title={t("catalog.entries.archive.unpublishedTitle")}>
            <p>{t("catalog.entries.archive.unpublished")}</p>
            {toEntry}
          </CircleCard>
        )}
      </>
    );
  }
  const outcome = await previewArchive({ view: "start", entryId: entry.id }, entry.id, "", token, mock);
  if (outcome.ended) redirect("/deconnexion?motif=session");
  // The page's own preview refused: the page is refused, as for a role that lacks it.
  if (outcome.state.view === "refused") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused
          operation="previewCatalogArchive"
          scope="page"
          roles={outcome.state.roles}
          reference={outcome.state.reference}
        />
      </>
    );
  }
  return <ArchiveFlow entry={card} badge={badge} roles={roles} initial={outcome.state} />;
}
