// S02's "Ajouter un produit" (studio §6.3: "category → family or variant → attributes"; cat §2.1,
// §2.2): where a new product goes, before its fields. First its category, from Studio's list
// (listStudioCategories), kept in the address (`?categorie=`); then a family of it to add a variant to
// (listStudioCatalog `kind=family`, ../family-choice.tsx), or a new family. A category Studio doesn't
// have says so, and is chosen again. Creating is an administrator's (cat §13.1): another role gets the
// refused state; a session the API no longer takes (401) is signed out.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  call,
  type ApiErrorBody,
  type ApiResult,
  type CatalogPageBody,
  type StudioCategoryListBody,
} from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { entryIdOf } from "../../../../../src/entries.ts";
import { allows } from "../../../../../src/roles.ts";
import { categoryOptions } from "../../../../../src/schemas.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { FamilyChoice, familyQueryOf } from "../family-choice.tsx";
import { NEW_PRODUCT, newFamilyHref, newProductHref, newVariantHref } from "../links.ts";

export const metadata: Metadata = { title: t("catalog.entries.add.title") };

const errorOf = (result: ApiResult<unknown>): ApiErrorBody | null =>
  !result.ok && result.kind === "error" ? result.error : null;

export default async function NewProductPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { categorie, q } = await searchParams;
  const asked = entryIdOf(categorie);
  const words = familyQueryOf(q);
  const mock = await mockCookie();
  const token = session.access_token;
  const query = new URLSearchParams({
    kind: "family",
    ...(asked === null ? {} : { category_id: asked }),
    ...(words === null ? {} : { q: words }),
  });
  const [categories, listed, roles] = await Promise.all([
    call<StudioCategoryListBody>("listStudioCategories", { method: "get", path: "/v1/studio/categories", token, mock }),
    asked === null
      ? null
      : call<CatalogPageBody>("listStudioCatalog", {
          method: "get",
          path: `/v1/studio/catalog-entries?${query.toString()}`,
          token,
          mock,
        }),
    viewerRoles(),
  ]);
  const title = t("catalog.entries.add.title");
  const failed = errorOf(categories) ?? (listed === null ? null : errorOf(listed));
  if (failed?.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
  if (failed?.code === "FORBIDDEN" || (roles !== null && !allows(roles, "createCatalogVariant"))) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation="createCatalogVariant"
          scope="page"
          roles={roles}
          {...(failed === null ? {} : { reference: failed.request_id })}
        />
      </>
    );
  }
  const unavailable = (heading: string) => (
    <>
      <PageHead title={title} />
      <StatusPanel tone="critical" title={heading} role="alert">
        {failed === null ? (
          <p>{t("common.unavailable")}</p>
        ) : (
          <>
            <p>{t("common.refusedRequest")}</p>
            <p className="secondary">{t("common.reference", { reference: failed.request_id })}</p>
          </>
        )}
        <p className="secondary">{t("common.help")}</p>
        <Link className="link-button" href={newProductHref(asked)} prefetch={false}>
          {t("common.retry")}
        </Link>
      </StatusPanel>
    </>
  );
  if (!categories.ok) return unavailable(t("catalog.entries.create.categoriesUnavailableTitle"));
  const { items } = categories.data;
  const category = items.find((one) => one.id === asked);
  if (category === undefined || listed === null) {
    return (
      <>
        <PageHead title={title} />
        {categorie === undefined ? null : (
          <StatusPanel tone="neutral" role="status" title={t("catalog.entries.create.categoryMissingTitle")}>
            <p>{t("catalog.entries.create.categoryMissing")}</p>
          </StatusPanel>
        )}
        {items.length === 0 ? (
          <p>{t("catalog.entries.create.noCategories")}</p>
        ) : (
          <form method="get" action={NEW_PRODUCT} className="filters">
            <label className="filter">
              <span className="secondary">{t("catalog.entries.add.category")}</span>
              <select name="categorie" className="select-input">
                {categoryOptions(items).map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="primary">
              {t("catalog.entries.create.continue")}
            </button>
          </form>
        )}
      </>
    );
  }
  if (!listed.ok) return unavailable(t("catalog.entries.unavailableTitle"));
  return (
    <>
      <PageHead title={title}>
        <div className="head-line">
          <p>{t("catalog.entries.add.inCategory", { name: category.name })}</p>
          <Link className="link-button" href={newProductHref()} prefetch={false}>
            {t("catalog.entries.add.change")}
          </Link>
        </div>
      </PageHead>
      <section className="stack" aria-labelledby="families">
        <h2 id="families">{t("catalog.entries.add.familiesTitle")}</h2>
        <p>{t("catalog.entries.add.familiesHelp")}</p>
        <FamilyChoice
          families={listed.data.items}
          more={listed.data.next_cursor !== undefined}
          q={words}
          here={{ path: NEW_PRODUCT, kept: { categorie: category.id } }}
          add={t("catalog.entries.entry.addVariant")}
          addHref={(family) => newVariantHref(family)}
          newFamily={newFamilyHref(category.id)}
        />
      </section>
    </>
  );
}
