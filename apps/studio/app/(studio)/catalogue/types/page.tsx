// S02 / Types de boutique (studio §6.4; cat §2.1, §3.1, §5.2; T65, T66): the types a shop chooses
// from (listStudioShopTypes), each with the categories and families it presents. A type filters the
// first catalog a shop sees and nothing else: it registers no product and opens no demand, which the
// page says. A type is ./[id], a new one ./nouveau; an address of the page as it was (`?type=`)
// opens the type's own, or its form with a family search (`&famille=`).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { wordsOf } from "../../../../src/entries.ts";
import { allows } from "../../../../src/roles.ts";
import { categoryChoices, categoryIdOf } from "../../../../src/schemas.ts";
import type { PickedShopType } from "../../../../src/shop-types.ts";
import { t } from "../../../../src/page-strings.ts";
import { Empty } from "../../empty.tsx";
import { Lines } from "../../facts.tsx";
import { PageHead } from "../../head.tsx";
import { editTypeHref, typeHref, TYPES } from "./links.ts";
import { readTypes } from "./read.tsx";

export const metadata: Metadata = { title: t("catalog.shopTypes.title") };

export default async function ShopTypesPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const query = await searchParams;
  const asked = categoryIdOf(query["type"]);
  if (asked !== null) {
    const words = wordsOf(query["famille"]);
    redirect(words === null ? typeHref(asked) : editTypeHref(asked, words));
  }
  const read = await readTypes(TYPES);
  if ("instead" in read) return read.instead;
  const { types, categories, answeredAt, roles } = read;
  const paths = categories.ok
    ? new Map(categoryChoices(categories.data.items).map(({ id, path }) => [id, path]))
    : null;
  return (
    <>
      <PageHead title={t("catalog.shopTypes.title")}>
        {/* "Dernière actualisation" from the answer read (T52). */}
        {answeredAt === undefined ? null : (
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}
          </p>
        )}
        {roles === null || allows(roles, "createShopType") ? (
          <Link className="secondary-button head-action" href={`${TYPES}/nouveau`} prefetch={false}>
            {t("catalog.shopTypes.create")}
          </Link>
        ) : null}
      </PageHead>
      <p>{t("catalog.shopTypes.about")}</p>
      {types.length === 0 ? (
        <Empty title={t("catalog.shopTypes.emptyTitle")} words={t("catalog.shopTypes.empty")} />
      ) : (
        <Types types={types} paths={paths} />
      )}
    </>
  );
}

function Types({
  types,
  paths,
}: {
  readonly types: readonly PickedShopType[];
  /** Each category as it's named, or null when the categories couldn't be read. */
  readonly paths: ReadonlyMap<string, string> | null;
}) {
  const none = [t("catalog.shopTypes.none")];
  return (
    <table className="datatable worklist" aria-label={t("catalog.shopTypes.list")}>
      <thead>
        <tr>
          <th scope="col">{t("catalog.shopTypes.colType")}</th>
          <th scope="col">{t("catalog.shopTypes.colCategories")}</th>
          <th scope="col">{t("catalog.shopTypes.colFamilies")}</th>
          <th scope="col">
            <span className="visually-hidden">{t("catalog.shopTypes.colAction")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {types.map((type) => (
          <tr key={type.id}>
            <th scope="row">
              <span className="strong">{type.name}</span>
            </th>
            <td data-label={t("catalog.shopTypes.colCategories")}>
              <Lines
                lines={
                  type.categoryIds.length === 0
                    ? none
                    : paths === null
                      ? [t("catalog.shopTypes.categoriesUnread")]
                      : type.categoryIds.map((id) => paths.get(id) ?? id)
                }
              />
            </td>
            <td data-label={t("catalog.shopTypes.colFamilies")}>
              <Lines
                lines={
                  type.families.length === 0
                    ? [t("catalog.shopTypes.noneFamily")]
                    : type.families.map((family) => family.title)
                }
              />
            </td>
            <td className="open">
              <Link className="link-button" href={typeHref(type.id)} prefetch={false}>
                <span>
                  {t("catalog.shopTypes.open")}
                  <span className="visually-hidden"> {type.name}</span>
                </span>
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
