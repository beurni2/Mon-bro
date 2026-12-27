// S03 / Produits d'une boutique (studio §7.3; cat §5.1, §5.3, §8.1; T9): the products one branch of a
// shop registers, as listStudioBranchProducts gives them: each product with the condition it's sold in,
// whether its registration is active, what the branch says of its stock and when it last confirmed it.
// Never a price, a quantity or an offer: those belong to their own services. A product archived in the
// catalog says so, since it brings the branch nothing. Opened from the shop's page, which names the
// branch (getStudioShop): a branch that isn't the shop's is missing, as one the API doesn't show (T7).
// The state chosen and the API's cursor are in the address (`?etat=&page=`), with where the list of
// shops was. A product opens in the catalog for a role that reads it there.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// gets the refused state.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type BranchProductPageBody, type ShopBody } from "../../../../../../src/api.ts";
import { idOf } from "../../../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { entryHref } from "../../../../../../src/entries.ts";
import { allows } from "../../../../../../src/roles.ts";
import {
  branchName,
  EVERY_PRODUCT,
  placeInProducts,
  placeInShops,
  productsHref,
  productsPath,
  REGISTRATIONS,
} from "../../../../../../src/shops.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { Empty } from "../../../../empty.tsx";
import { Lines } from "../../../../facts.tsx";
import { Filters } from "../../../../filters.tsx";
import { PageHead } from "../../../../head.tsx";
import { PagesOfList } from "../../../../pages-of-list.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";

export const metadata: Metadata = { title: t("shops.products.pageTitle") };

export default async function BranchProductsPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string; readonly branch: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id, branch: named } = await params;
  const query = await searchParams;
  const shops = placeInShops(query);
  const at = placeInProducts(query);
  const [shopId, branchId] = [idOf(id), idOf(named)];
  const token = session.access_token;
  const mock = await mockCookie();
  const [shop, products, roles] = await Promise.all([
    shopId === null
      ? null
      : call<ShopBody>("getStudioShop", {
          method: "get",
          path: `/v1/studio/shops/${encodeURIComponent(shopId)}`,
          token,
          mock,
        }),
    shopId === null || branchId === null
      ? null
      : call<BranchProductPageBody>("listStudioBranchProducts", {
          method: "get",
          path: productsPath(branchId, at),
          token,
          mock,
        }),
    viewerRoles(),
  ]);
  const entry = shop?.ok === true ? shop.data.branches.find(({ branch }) => branch.id === branchId) : undefined;
  const errors = [shop, products].flatMap((answer) =>
    answer !== null && !answer.ok && answer.kind === "error" ? [answer.error] : [],
  );
  if (errors.some(({ code }) => code === "UNAUTHENTICATED")) redirect("/deconnexion?motif=session");
  const forbidden = errors.find(({ code }) => code === "FORBIDDEN");
  if (forbidden !== undefined) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="listStudioBranchProducts" scope="page" roles={roles} reference={forbidden.request_id} />
      </>
    );
  }
  const missing = errors.some(({ code }) => code === "NOT_FOUND");
  if (shop === null || products === null || missing || (shop.ok && entry === undefined)) {
    return (
      <PageHead title={t("shops.page.notFoundTitle")}>
        <p>{t("shops.page.notFound")}</p>
      </PageHead>
    );
  }
  const start = { ...at, cursor: null };
  const list = (place: typeof at) => productsHref(id, named, place, shops);
  // A page's cursor the API no longer takes (an old link): the first page, with the same state.
  if (
    at.cursor !== null &&
    !products.ok &&
    products.kind === "error" &&
    products.error.code === "INVALID_REQUEST" &&
    products.error.param === "cursor"
  ) {
    redirect(list(start));
  }
  if (!shop.ok || !products.ok || entry === undefined) {
    const [error] = errors;
    return (
      <>
        <PageHead title={t("shops.products.pageTitle")} />
        <StatusPanel tone="critical" title={t("shops.products.unavailableTitle")} role="alert">
          {error === undefined ? (
            <p>{t("common.unavailable")}</p>
          ) : (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: error.request_id })}</p>
            </>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={list(at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const { items, next_cursor: next } = products.data;
  if (at.cursor !== null && items.length === 0) redirect(list(start));
  const now = shop.data.server_time;
  const when = (time: string) => formatDateTime(time, { now });
  const filtered = at.state !== null;
  const opens = roles === null || allows(roles, "getStudioCatalogEntry");
  return (
    <>
      <PageHead title={t("shops.products.title", { branch: branchName(entry.branch) })}>
        <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
      </PageHead>
      <Filters
        list={list(EVERY_PRODUCT)}
        none={items.length === 0}
        filters={[
          {
            name: "etat",
            label: t("shops.products.state"),
            value: at.state ?? "",
            choices: [
              { value: "", label: t("shops.products.stateAll") },
              ...REGISTRATIONS.map((state) => ({ value: state, label: t(`shops.products.states.${state}`) })),
            ],
          },
        ]}
      />
      {items.length > 0 ? (
        <table
          className="datatable worklist"
          aria-label={t(filtered ? "shops.products.captionFiltered" : "shops.products.caption")}
        >
          <thead>
            <tr>
              <th scope="col">{t("shops.products.product")}</th>
              <th scope="col">{t("shops.products.condition")}</th>
              <th scope="col">{t("shops.products.state")}</th>
              <th scope="col">{t("shops.products.availability")}</th>
              <th scope="col">{t("shops.products.confirmed")}</th>
              {opens ? (
                <th scope="col">
                  <span className="visually-hidden">{t("shops.products.action")}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((product) => (
              <tr key={product.id}>
                <th scope="row">
                  <span className="strong">{product.variant.title}</span>
                </th>
                <td data-label={t("shops.products.condition")}>
                  {t(`shops.products.conditions.${product.condition}`)}
                </td>
                <td data-label={t("shops.products.state")}>
                  <Lines
                    lines={[
                      t(`shops.products.states.${product.state}`),
                      ...(product.variant_status === "archived" ? [t("shops.products.archived")] : []),
                    ]}
                  />
                </td>
                <td data-label={t("shops.products.availability")}>
                  {t(`shops.products.availabilities.${product.availability}`)}
                </td>
                <td className="when" data-label={t("shops.products.confirmed")}>
                  {when(product.confirmed_at)}
                </td>
                {opens ? (
                  <td className="open">
                    <Link className="link-button" href={entryHref(product.variant.id)} prefetch={false}>
                      <span>
                        {t("shops.products.open")}
                        <span className="visually-hidden">
                          {" "}
                          {t("shops.products.which", { title: product.variant.title, id: product.variant.id })}
                        </span>
                      </span>
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : filtered ? (
        <Empty
          title={t("shops.products.filteredTitle")}
          words={t("shops.products.filtered")}
          clear={list(EVERY_PRODUCT)}
        />
      ) : (
        <Empty title={t("shops.products.emptyTitle")} words={t("shops.products.empty")} />
      )}
      <PagesOfList
        next={next === undefined ? null : list({ ...at, cursor: next })}
        first={at.cursor === null ? null : list(start)}
      />
    </>
  );
}
