// S02 / Types de boutique, one type (studio §4.4, §6.4; cat §2.1, §3.1; T65): the categories and
// families it presents, and how many published products a shop of that type has to browse
// (previewShopType counts them as Mes produits does, T9). "Modifier" opens its form (./modifier). The
// page says what was just done (`?enregistre=`, `?cree=`) only when the type reads so: a new type is at
// version 1, a saved one past it.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type ShopTypePreviewBody } from "../../../../../src/api.ts";
import { allows } from "../../../../../src/roles.ts";
import { categoryChoices } from "../../../../../src/schemas.ts";
import { pickedPreview, type PickedPreview } from "../../../../../src/shop-types.ts";
import { t } from "../../../../../src/page-strings.ts";
import { Facts, Lines } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { SaidOnce } from "../../../said-once.tsx";
import { editTypeHref, typeHref } from "../links.ts";
import { readType } from "../read.tsx";

export const metadata: Metadata = { title: t("catalog.shopTypes.title") };

/** What a shop of that type has to browse: its published families and variants, counted. */
function seen(preview: PickedPreview | null): readonly string[] {
  if (preview === null) return [t("catalog.shopTypes.seenUnavailable")];
  const { families, variants } = preview;
  return [
    families === 0
      ? t("catalog.shopTypes.seenFamiliesNone")
      : families === 1
        ? t("catalog.shopTypes.seenFamiliesOne")
        : t("catalog.shopTypes.seenFamiliesMany", { count: families }),
    variants === 0
      ? t("catalog.shopTypes.seenVariantsNone")
      : variants === 1
        ? t("catalog.shopTypes.seenVariantsOne")
        : t("catalog.shopTypes.seenVariantsMany", { count: variants }),
  ];
}

export default async function ShopTypePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const read = await readType(id, typeHref(id));
  if ("instead" in read) return read.instead;
  const { type, categories, roles, token, mock } = read;
  const answer = await call<ShopTypePreviewBody>("previewShopType", {
    method: "get",
    path: `/v1/studio/shop-types/${encodeURIComponent(type.id)}/preview`,
    token,
    mock,
  });
  if (!answer.ok && answer.kind === "error" && answer.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const preview = answer.ok ? pickedPreview(answer.data, type.id) : null;
  const paths = new Map(
    categories.ok ? categoryChoices(categories.data.items).map((category) => [category.id, category.path]) : [],
  );
  // A category no longer open to shops stays the type's, and shows them nothing.
  const offered = new Set(preview?.categories.map((category) => category.id));
  const chosen = type.categoryIds.map((category) => {
    const path = paths.get(category) ?? category;
    return preview === null || offered.has(category) ? path : t("catalog.shopTypes.notOffered", { path });
  });
  const none = [t("catalog.shopTypes.none")];
  const done =
    query["cree"] === "1" && type.version === 1
      ? "created"
      : query["enregistre"] === "1" && type.version > 1
        ? "saved"
        : null;
  return (
    <>
      <PageHead title={type.name} />
      <div className="record">
        <section className="record-main" aria-labelledby="what-title">
          <h2 id="what-title">{t("catalog.shopTypes.what")}</h2>
          <Facts
            facts={[
              {
                label: t("catalog.shopTypes.colCategories"),
                value: (
                  <Lines
                    lines={
                      chosen.length === 0 ? none : categories.ok ? chosen : [t("catalog.shopTypes.categoriesUnread")]
                    }
                  />
                ),
              },
              {
                label: t("catalog.shopTypes.families"),
                value: (
                  <Lines
                    lines={
                      type.families.length === 0
                        ? [t("catalog.shopTypes.noneFamily")]
                        : type.families.map(({ title }) => title)
                    }
                  />
                ),
              },
              { label: t("catalog.shopTypes.seen"), value: <Lines lines={seen(preview)} /> },
              { label: t("catalog.shopTypes.id"), value: <span className="reference">{type.id}</span> },
            ]}
          />
        </section>
        {done === null && roles !== null && !allows(roles, "updateShopType") ? null : (
          <section className="record-actions" aria-labelledby="actions-title">
            <h2 id="actions-title">{t("review.actions")}</h2>
            {done === null ? null : (
              <SaidOnce href={typeHref(type.id)} title={t(`catalog.shopTypes.${done}Title`)}>
                <p>{t(`catalog.shopTypes.${done}`)}</p>
              </SaidOnce>
            )}
            {roles === null || allows(roles, "updateShopType") ? (
              <Link className="primary" href={editTypeHref(type.id)} prefetch={false}>
                {t("catalog.shopTypes.edit")}
              </Link>
            ) : null}
          </section>
        )}
      </div>
    </>
  );
}
