// S02 / Types de boutique, a type's form (studio §6.4; cat §2.1, §3.1): its name, its categories and
// its families (../../type-form.tsx). A family is found by its name or alias (`?famille=`,
// listStudioCatalog for families) and ticked in the form; the search changes the address without
// drawing the form again, so what was ticked stays.
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { call, type CatalogPageBody } from "../../../../../../src/api.ts";
import { wordsOf } from "../../../../../../src/entries.ts";
import { categoryChoices } from "../../../../../../src/schemas.ts";
import { familySearchQuery, foundFamilies } from "../../../../../../src/shop-types.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { editTypeHref } from "../../links.ts";
import { readType, Unread } from "../../read.tsx";
import { EditTypeForm, type FoundFamilies } from "../../type-form.tsx";

export const metadata: Metadata = { title: t("catalog.shopTypes.edit") };

export default async function EditShopTypePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const words = wordsOf(query["famille"]);
  const here = editTypeHref(id, words);
  const read = await readType(id, here, "updateShopType");
  if ("instead" in read) return read.instead;
  const { type, categories, token, mock } = read;
  // The form ticks its categories by name: without them, it could drop one unseen.
  if (!categories.ok) return <Unread result={categories} retry={here} />;
  const search =
    words === null
      ? null
      : await call<CatalogPageBody>("listStudioCatalog", {
          method: "get",
          path: `/v1/studio/catalog-entries${familySearchQuery(words)}`,
          token,
          mock,
        });
  if (search?.ok === false && search.kind === "error" && search.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const found: FoundFamilies | null =
    words === null || search === null ? null : { q: words, families: search.ok ? foundFamilies(search.data) : null };
  return (
    <EditTypeForm
      key={`${type.id}:${String(type.version)}`}
      type={type}
      categories={categoryChoices(categories.data.items)}
      found={found}
      initial={{ view: "form" }}
      permalink={here}
    />
  );
}
