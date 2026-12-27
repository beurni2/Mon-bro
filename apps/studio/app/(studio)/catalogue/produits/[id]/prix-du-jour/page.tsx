// Following a product in Le Prix du Jour, or stopping (S02; ux §27; cat §9.1, §9.3; T1, T54, T65, T72),
// from its page. The product is read (getStudioCatalogEntry), and the page opens on the one thing that
// fits it now: what its record lacks to be compared shop to shop, with its category's words for each
// attribute (listStudioCategories); following it; or stopping, whose first preview is run here, since it
// changes nothing (previewDailyPackStop). The steps after that are in ./flow.tsx. A family is never
// compared (cat §2.2). An id Studio wouldn't send, or a product the API doesn't show, is missing either
// way (T7); another role than an administrator's gets the refused state; a session the API no longer
// takes (401) is signed out at /deconnexion.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody, type StudioCategoryListBody } from "../../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { gapLines, lacksWhatIsFixed } from "../../../../../../src/daily-pack.ts";
import { entryHref, entryIdOf, entryPlaceOf, titleOf } from "../../../../../../src/entries.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { Facts } from "../../../../facts.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { comparedFacts } from "../record.tsx";
import { DailyFlow } from "./flow.tsx";
import { followOf, previewStop } from "./steps.ts";

export const metadata: Metadata = { title: t("catalog.entries.daily.pageTitle") };

export default async function DailyPage({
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
  const forbidden = result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "followDailyPack"))) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="followDailyPack"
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
          <Link className="link-button" href={entryHref(entryId ?? "", place, "prix-du-jour")} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const entry = result.data;
  const { daily_pack: pack, published } = entry;
  // The published version is what Le Prix du Jour compares; a draft's name isn't public yet (T64).
  const title = published?.title ?? titleOf(entry);
  const back = entryHref(entry.id, place);
  if (pack?.followed === true) {
    const outcome = await previewStop({ view: "start", entryId: entry.id }, entry.id, "", token, mock);
    if (outcome.ended) redirect("/deconnexion?motif=session");
    return <DailyFlow entry={{ id: entry.id, title }} back={back} initial={outcome.state} />;
  }
  if (entry.kind === "variant" && pack !== undefined && pack.gaps.length === 0 && published !== undefined) {
    return (
      <DailyFlow
        entry={{ id: entry.id, title }}
        back={back}
        initial={followOf(entry.id, entry.version)}
        compared={<Facts facts={comparedFacts(published)} />}
      />
    );
  }
  const category = categories.ok ? categories.data.items.find((c) => c.id === entry.category_id) : undefined;
  const labels = new Map((category?.schema?.attributes ?? []).map((attribute) => [attribute.key, attribute.label]));
  return (
    <>
      <PageHead title={t("catalog.entries.daily.follow")}>
        <p>{title}</p>
      </PageHead>
      {entry.kind === "family" || pack === undefined || pack.gaps.some((gap) => gap.kind === "unpublished") ? (
        <p>{t("catalog.entries.daily.notComparable")}</p>
      ) : (
        <section className="stack" aria-labelledby="gaps">
          <h2 id="gaps">{t("catalog.entries.daily.gapsTitle")}</h2>
          <p>{t("catalog.entries.daily.gapsLead")}</p>
          <ul className="plain-list">
            {gapLines(pack.gaps, labels).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>
            {t(lacksWhatIsFixed(pack.gaps) ? "catalog.entries.daily.gapsFixed" : "catalog.entries.daily.gapsComplete")}
          </p>
        </section>
      )}
      <Link className="secondary-button" href={back} prefetch={false}>
        {t("catalog.entries.archive.toEntry")}
      </Link>
    </>
  );
}
