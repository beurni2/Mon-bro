// S02 / Catalogue: "Produits" (studio §6.3, §14.3; cat §2, §3.1; T64): the catalog's families and
// variants as Studio manages them, drafts and archived ones included, searched by words (titles,
// brands, models, barcodes and aliases) and filtered by category, state and follow in Le Prix du Jour,
// as the contract's listStudioCatalog takes them. A product a line: its name with what tells it from the next one, its
// type, its category, its state (a published one's next version in draft included), when it last
// changed, and one link, to its page (./[id]/). An empty catalog and filters nothing answers are two
// different states (studio §14.2). The search, the filters and the API's cursor are in the address,
// and each product's address carries them for the way back; a cursor the API no longer takes, or a
// page that has emptied, opens the first one. The time shown is the answer's Date header (T52).
// Categories are named from Studio's own list (listStudioCategories); when it can't be read, the
// filter offers only the one the address names, and a product's is its reference. The catalog is an administrator's (cat §13.1):
// another role gets the refused state. A session the API no longer takes (401) is signed out at
// /deconnexion. "Ajouter un produit" (./nouveau) is for whoever may create one.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogPageBody, type StudioCategoryListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  catalogHref,
  catalogQuery,
  entryHref,
  entryPlaceOf,
  filtered,
  FOLLOWED,
  kindWords,
  latest,
  listLine,
  NO_FILTERS,
  STATES,
  stateWords,
  titleOf,
} from "../../../../src/entries.ts";
import { allows } from "../../../../src/roles.ts";
import { categoryOptions } from "../../../../src/schemas.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Empty } from "../../empty.tsx";
import { Filters } from "../../filters.tsx";
import { PageHead } from "../../head.tsx";
import { PagesOfList } from "../../pages-of-list.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";

export const metadata: Metadata = { title: t("catalog.entries.listTitle") };

export default async function CatalogListPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const place = { ...entryPlaceOf(await searchParams), proposal: null };
  const { filters, cursor } = place;
  const mock = await mockCookie();
  const [result, categories, roles] = await Promise.all([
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
  ]);
  const title = t("catalog.entries.listTitle");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  // A page's cursor the API no longer takes (an old link): the first page, with the same filters.
  if (
    cursor !== null &&
    !result.ok &&
    result.kind === "error" &&
    result.error.code === "INVALID_REQUEST" &&
    result.error.param === "cursor"
  ) {
    redirect(catalogHref(filters));
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="listStudioCatalog" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const list = catalogHref(NO_FILTERS);
  const known = categories.ok ? categories.data.items : [];
  const names = new Map(known.map((category) => [category.id, category.name]));
  // It stays over a list that couldn't be read, with what's being typed.
  const search = (none: boolean, failed = false) => (
    <Filters
      list={list}
      none={none}
      failed={failed}
      search={{ name: "q", label: t("catalog.entries.q"), value: filters.q ?? "", maxLength: 100 }}
      filters={[
        ...(known.length === 0 && filters.category === null
          ? []
          : [
              {
                name: "categorie",
                label: t("catalog.entries.category"),
                value: filters.category ?? "",
                choices: [
                  { value: "", label: t("catalog.entries.categoryAll") },
                  ...categoryOptions(known).map(({ id, label }) => ({ value: id, label })),
                  // The one the list is filtered by, still shown and cleared when it can't be named.
                  ...(filters.category === null || names.has(filters.category)
                    ? []
                    : [{ value: filters.category, label: filters.category }]),
                ],
              },
            ]),
        {
          name: "statut",
          label: t("catalog.entries.state"),
          value: filters.state ?? "",
          choices: [
            { value: "", label: t("catalog.entries.stateAll") },
            ...STATES.map((state) => ({ value: state, label: t(`catalog.entries.stateWord.${state}`) })),
          ],
        },
        {
          name: "prix",
          label: t("catalog.entries.daily.fact"),
          value: filters.followed === null ? "" : FOLLOWED[filters.followed ? "yes" : "no"],
          choices: [
            { value: "", label: t("catalog.entries.daily.all") },
            { value: FOLLOWED.yes, label: t("catalog.entries.daily.yes") },
            { value: FOLLOWED.no, label: t("catalog.entries.daily.no") },
          ],
        },
      ]}
    />
  );
  if (!result.ok) {
    return (
      <>
        <PageHead title={title} />
        {search(false, true)}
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

  const { items, next_cursor: next } = result.data;
  if (cursor !== null && items.length === 0) redirect(catalogHref(filters));
  const { answeredAt } = result;
  const when = (at: string) => formatDateTime(at, { now: answeredAt ?? at });
  const any = filtered(filters);
  // No product followed at all, apart from none that the other choices leave.
  const onlyFollowed = filters.followed === true && !filtered({ ...filters, followed: null });
  return (
    <>
      <PageHead title={title}>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
        {roles === null || allows(roles, "createCatalogFamily") ? (
          <Link className="secondary-button head-action" href="/catalogue/produits/nouveau" prefetch={false}>
            {t("catalog.entries.add.open")}
          </Link>
        ) : null}
      </PageHead>
      {search(items.length === 0)}
      {items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(any ? "catalog.entries.captionFiltered" : "catalog.entries.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("catalog.entries.colEntry")}</th>
              <th scope="col">{t("catalog.entries.colType")}</th>
              <th scope="col">{t("catalog.entries.category")}</th>
              <th scope="col">{t("catalog.entries.state")}</th>
              <th scope="col">{t("catalog.entries.colChanged")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("catalog.entries.colAction")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((entry) => {
              const line = listLine(entry);
              return (
                <tr key={entry.id}>
                  <th scope="row">
                    <span className="strong block">{titleOf(entry)}</span>
                    {line === "" ? null : <span className="cell-line secondary">{line}</span>}
                  </th>
                  <td data-label={t("catalog.entries.colType")}>{kindWords(entry.kind, latest(entry))}</td>
                  <td data-label={t("catalog.entries.category")}>
                    {names.get(entry.category_id) ?? entry.category_id}
                  </td>
                  <td data-label={t("catalog.entries.state")}>
                    {stateWords(entry).map((word) => (
                      <span key={word} className="block">
                        {word}
                      </span>
                    ))}
                  </td>
                  <td className="when" data-label={t("catalog.entries.colChanged")}>
                    {when(entry.updated_at)}
                  </td>
                  <td className="open">
                    <Link className="link-button" href={entryHref(entry.id, place)} prefetch={false}>
                      {/* Two products may bear one name: the hidden words tell the links apart. */}
                      <span>
                        {t("catalog.entries.open")}
                        <span className="visually-hidden">
                          {" "}
                          {t("catalog.entries.which", { title: titleOf(entry), id: entry.id })}
                        </span>
                      </span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : onlyFollowed ? (
        <Empty title={t("catalog.entries.daily.noneTitle")} words={t("catalog.entries.daily.none")} clear={list} />
      ) : any ? (
        <Empty title={t("catalog.entries.filteredTitle")} words={t("catalog.entries.filtered")} clear={list} />
      ) : (
        <Empty title={t("catalog.entries.emptyTitle")} words={t("catalog.entries.empty")} />
      )}
      <PagesOfList
        next={next === undefined ? null : catalogHref(filters, next)}
        first={cursor === null ? null : catalogHref(filters)}
      />
    </>
  );
}
