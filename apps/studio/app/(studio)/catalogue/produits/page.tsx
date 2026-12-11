// S02 / Catalogue (handoff 3's F16; cat §2, §3.1; ux §19, §27; T64): the catalog's families and
// variants as Studio manages them, drafts and archived ones included, searched by words (titles,
// brands, models, barcodes and aliases) and filtered by category and state, as the contract's
// listStudioCatalog takes them. Each row names its latest version (the draft when there is one) with
// its photograph's label, its kind and version, its states (a published entry's pending draft
// included) and when it last changed, and opens the entry (./[id]/). The two empty states are told
// apart (spec §22; handoff 3's check, D1, draws them side by side): an empty catalog, and no result
// for the filters with "Effacer les filtres". The filters and the API's cursor are in the address
// (ux §19); the time shown is the answer's Date header (T52). Categories are named from Studio's own
// list (listStudioCategories); when it can't be read, the filter offers none. The photograph itself
// waits for the storage host in Studio's content security policy (slice 3): its box says
// "Visuel non disponible", as F16 draws it. The catalog is an administrator's (cat §13.1): another
// role gets the refused state. A session the API no longer takes (401) is signed out at /deconnexion.
// An administrator creates a family from here ("Créer une famille", ./nouvelle-famille; built from
// components, no frame draws it); a variant is created from its family's page.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogPageBody, type StudioCategoryListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  catalogHref,
  catalogQuery,
  codeLine,
  cursorOf,
  filtered,
  filtersOf,
  kindWords,
  latest,
  NO_FILTERS,
  photoKind,
  photoLine,
  STATES,
  stateWords,
  titleOf,
} from "../../../../src/entries.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Icon } from "../../../icons.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { StatusPanel } from "../../status.tsx";
import { CatalogSections } from "../sections.tsx";

export const metadata: Metadata = { title: t("catalog.entries.listTitle") };

export default async function CatalogListPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filters = filtersOf(params);
  const cursor = cursorOf(params["curseur"]);
  const mock = await mockCookie();
  const [result, categories, roles, badge] = await Promise.all([
    call<CatalogPageBody>("listStudioCatalog", {
      method: "get",
      path: `/v1/studio/catalog-entries${catalogQuery(filters, cursor)}`,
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
  const section = t("catalog.section");
  const title = t("catalog.entries.listTitle");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="listStudioCatalog" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead section={section} badge={badge} title={title} />
        <CatalogSections current="references" />
        <StatusPanel tone="critical" title={t("catalog.entries.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={catalogHref(filters, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const answeredAt = result.answeredAt;
  const when = (at: string) => formatDateTime(at, { now: answeredAt ?? at });
  const sub =
    answeredAt === undefined
      ? t("catalog.entries.listSubPlain")
      : t("catalog.entries.listSub", { time: when(answeredAt) });
  const { items, next_cursor: next } = result.data;
  const known = categories.ok ? categories.data.items : null;
  const any = filtered(filters);
  return (
    <>
      <PageHead section={section} badge={badge} title={title}>
        <p className="secondary">{sub}</p>
      </PageHead>
      <CatalogSections current="references" />
      {roles === null || allows(roles, "createCatalogFamily") ? (
        <Link className="secondary-button" href="/catalogue/produits/nouvelle-famille" prefetch={false}>
          {t("catalog.entries.create.newFamily")}
        </Link>
      ) : null}
      <div role="search" aria-label={t("catalog.entries.search")}>
        <form method="get" action="/catalogue/produits" className="catalog-filters">
          <div className="search-field">
            <Icon name="search" />
            <label htmlFor="filter-q" className="visually-hidden">
              {t("catalog.entries.search")}
            </label>
            <input
              id="filter-q"
              name="q"
              type="search"
              maxLength={100}
              placeholder={t("catalog.entries.q")}
              defaultValue={filters.q ?? ""}
            />
          </div>
          {known === null || known.length === 0 ? null : (
            <select
              name="categorie"
              className="select-input"
              aria-label={t("catalog.entries.category")}
              defaultValue={filters.category ?? ""}
            >
              <option value="">{t("catalog.entries.categoryAll")}</option>
              {known.map((category) => (
                <option key={category.id} value={category.id}>
                  {"\u2003".repeat(category.depth - 1)}
                  {category.name}
                </option>
              ))}
            </select>
          )}
          <select
            name="statut"
            className="select-input"
            aria-label={t("catalog.entries.state")}
            defaultValue={filters.state ?? ""}
          >
            <option value="">{t("catalog.entries.stateAll")}</option>
            {STATES.map((state) => (
              <option key={state} value={state}>
                {t(`catalog.entries.stateWord.${state}`)}
              </option>
            ))}
          </select>
          <button type="submit" className="secondary-button">
            {t("catalog.entries.submit")}
          </button>
          {any ? (
            <Link className="link-button" href={catalogHref(NO_FILTERS)} prefetch={false}>
              {t("catalog.entries.clear")}
            </Link>
          ) : null}
        </form>
      </div>
      {items.length === 0 ? (
        any ? (
          <CircleCard id="empty" icon="filter" tone="neutral" title={t("catalog.entries.filteredTitle")}>
            <p>{t("catalog.entries.filtered")}</p>
            <Link className="link-button" href={catalogHref(NO_FILTERS)} prefetch={false}>
              {t("catalog.entries.clear")}
              <Icon name="chevron" />
            </Link>
          </CircleCard>
        ) : (
          <CircleCard id="empty" icon="catalog" tone="neutral" title={t("catalog.entries.emptyTitle")}>
            <p>{t("catalog.entries.empty")}</p>
            <Link className="link-button" href={catalogHref(NO_FILTERS)} prefetch={false}>
              {t("catalog.entries.refresh")}
              <Icon name="chevron" />
            </Link>
          </CircleCard>
        )
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points (globals.css).
        <table className="datatable entries" role="table">
          <caption className="visually-hidden">
            {any ? t("catalog.entries.captionFiltered") : t("catalog.entries.caption")}
          </caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("catalog.entries.colEntry")}
              </th>
              <th scope="col" role="columnheader">
                {t("catalog.entries.colType")}
              </th>
              <th scope="col" role="columnheader">
                {t("catalog.entries.colState")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {items.map((entry) => {
              const version = latest(entry);
              const href = `/catalogue/produits/${encodeURIComponent(entry.id)}`;
              return (
                <tr key={entry.id} role="row">
                  <th scope="row" role="rowheader">
                    <span className="entry-title">{titleOf(entry)}</span>
                    {version === undefined ? null : (
                      <span className="tinyphoto">
                        <span className="thumb">
                          <Icon name="photo" />
                        </span>
                        <span className="cell-stack">
                          <span className="secondary">{photoLine(version)}</span>
                          {photoKind(version) === null ? null : (
                            <span className="secondary">{t("catalog.entries.photo.missing")}</span>
                          )}
                        </span>
                      </span>
                    )}
                  </th>
                  <td role="cell" data-label={t("catalog.entries.colType")}>
                    <span className="cell-stack">
                      <span>{kindWords(entry.kind, version)}</span>
                      <span className="secondary">{codeLine(entry)}</span>
                    </span>
                  </td>
                  <td role="cell" data-label={t("catalog.entries.colState")}>
                    <span className="cell-stack">
                      <span className="badges">
                        {stateWords(entry).map((word) => (
                          <span key={word} className="badge">
                            {word}
                          </span>
                        ))}
                      </span>
                      <span className="secondary">{when(entry.updated_at)}</span>
                      <Link className="link-button" href={href} prefetch={false}>
                        {t(`catalog.entries.open.${entry.kind}`)}
                        <span className="visually-hidden"> · {titleOf(entry)}</span>
                        <Icon name="chevron" />
                      </Link>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {next === undefined && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("catalog.entries.pages")}>
          {next === undefined ? null : (
            <Link className="link-button" href={catalogHref(filters, next)} prefetch={false}>
              {t("catalog.entries.next")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={catalogHref(filters)} prefetch={false}>
              {t("catalog.entries.first")}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
