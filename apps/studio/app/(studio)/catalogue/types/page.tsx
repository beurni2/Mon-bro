// S02 / Types de boutique (handoff 3's F24; cat §2.1, §3.1, §5.2): the types a merchant may choose
// (listStudioShopTypes), each a link (`?type=`) that shows its form (./type-form.tsx), and what a
// shop of that type browses first in Mes produits (previewShopType: its offered categories and the
// published families and variants it shows, counted; F24's sample entries are a known difference,
// as the contract gives counts). A family is found by its name or alias (`?famille=`, listStudioCatalog
// for families) and ticked in the form. A type filters the first catalog a shop sees and nothing else:
// it registers no product and opens no demand (T65), which the page says. A new type is ./nouveau.
// The types are an administrator's (cat §13.1): another role gets the refused state; a session the
// API no longer takes (401) is signed out at /deconnexion.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  call,
  type CatalogPageBody,
  type ShopTypePreviewBody,
  type StudioCategoryListBody,
  type StudioShopTypeListBody,
} from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { wordsOf } from "../../../../src/entries.ts";
import { allows } from "../../../../src/roles.ts";
import { categoryChoices, categoryIdOf } from "../../../../src/schemas.ts";
import {
  byPath,
  familySearchQuery,
  foundFamilies,
  pickedPreview,
  pickedShopTypes,
  type PickedPreview,
  type PickedShopType,
} from "../../../../src/shop-types.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Icon } from "../../../icons.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { ForgetDone } from "../schemas/[id]/forget-done.tsx";
import { EditTypeForm, type FoundFamilies } from "./type-form.tsx";
import { TypeNote } from "./type-note.tsx";

export const metadata: Metadata = { title: t("catalog.shopTypes.title") };

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** A type's address, with the family searched if any. */
const typeHref = (typeId: string, words: string | null) =>
  `/catalogue/types?${new URLSearchParams({ type: typeId, ...(words === null ? {} : { famille: words }) }).toString()}`;

const counted = (count: number, none: StringKey, one: StringKey, many: StringKey) =>
  count === 0 ? t(none) : count === 1 ? t(one) : t(many, { count });

/** "2 catégories · 1 famille": what a type holds, under its name. */
function typeMeta(type: PickedShopType): string {
  return [
    counted(
      type.categoryIds.length,
      "catalog.shopTypes.metaCategoriesNone",
      "catalog.shopTypes.metaCategoriesOne",
      "catalog.shopTypes.metaCategoriesMany",
    ),
    counted(
      type.families.length,
      "catalog.shopTypes.metaFamiliesNone",
      "catalog.shopTypes.metaFamiliesOne",
      "catalog.shopTypes.metaFamiliesMany",
    ),
  ].join(" · ");
}

/** F24's "Types disponibles": each type a link to its form, the one shown marked by a forest circle
 * with a check and `aria-current`, so it reads by shape and not only by colour. */
function TypeList({ types, current }: { readonly types: readonly PickedShopType[]; readonly current: string | null }) {
  return (
    <section className="card" aria-labelledby="types-title">
      <h2 id="types-title" className="card-lead">
        {t("catalog.shopTypes.listTitle")}
      </h2>
      <nav className="tree" aria-labelledby="types-title">
        <ul>
          {types.map((type) => {
            const here = type.id === current;
            return (
              <li key={type.id}>
                <Link
                  href={`/catalogue/types?type=${encodeURIComponent(type.id)}`}
                  prefetch={false}
                  aria-current={here ? "page" : undefined}
                >
                  <span className={here ? "tick" : "tick none"}>{here ? <Icon name="check" /> : null}</span>
                  <span className="tree-text">
                    <span className="tree-name">{type.name}</span>
                    <span className="tree-meta">{typeMeta(type)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </section>
  );
}

/** F24's "Aperçu pour une boutique …": the categories offered and the published families and
 * variants the type shows, as saved. */
function PreviewCard({ type, preview }: { readonly type: PickedShopType; readonly preview: PickedPreview | null }) {
  return (
    <section className="card stack" aria-labelledby="preview-title">
      <h2 id="preview-title">{t("catalog.shopTypes.previewTitle", { name: type.name })}</h2>
      {preview === null ? (
        <p className="notice">{t("catalog.shopTypes.previewUnavailable")}</p>
      ) : (
        <>
          <h3 className="card-lead">{t("catalog.shopTypes.previewCategories")}</h3>
          {preview.categories.length === 0 ? (
            <p className="secondary">{t("catalog.shopTypes.previewNoCategory")}</p>
          ) : (
            <ul className="plain-list">
              {preview.categories.map((category) => (
                <li key={category.id}>{category.name}</li>
              ))}
            </ul>
          )}
          <p className="strong">
            {counted(
              preview.families,
              "catalog.shopTypes.previewFamiliesNone",
              "catalog.shopTypes.previewFamiliesOne",
              "catalog.shopTypes.previewFamiliesMany",
            )}
            {" · "}
            {counted(
              preview.variants,
              "catalog.shopTypes.previewVariantsNone",
              "catalog.shopTypes.previewVariantsOne",
              "catalog.shopTypes.previewVariantsMany",
            )}
          </p>
          <p className="secondary">{t("catalog.shopTypes.previewNote")}</p>
        </>
      )}
    </section>
  );
}

/** The family search: its words in the address (`famille`), with the type shown. Through the page's
 * scripts it changes the address without drawing the form again, so what was ticked stays. */
function FamilySearch({ type, words }: { readonly type: PickedShopType; readonly words: string | null }) {
  return (
    <section className="card" aria-labelledby="search-title">
      <h2 id="search-title" className="card-lead">
        {t("catalog.shopTypes.searchTitle")}
      </h2>
      <Form action="/catalogue/types" scroll={false} className="search-row" role="search">
        <input type="hidden" name="type" value={type.id} />
        <label htmlFor="family-q">{t("catalog.shopTypes.searchLabel")}</label>
        <input
          id="family-q"
          name="famille"
          type="search"
          className="search-input"
          maxLength={100}
          defaultValue={words ?? ""}
          aria-describedby="family-q-help"
        />
        <p id="family-q-help" className="secondary">
          {t("catalog.shopTypes.searchHelp")}
        </p>
        <button type="submit" className="secondary-button">
          {t("catalog.shopTypes.search")}
        </button>
      </Form>
    </section>
  );
}

function Unavailable({
  result,
  retry = "/catalogue/types",
}: {
  readonly result: { readonly kind: string; readonly request_id?: string };
  /** The address the retry reads again. */
  readonly retry?: string;
}) {
  return (
    <StatusPanel tone="critical" title={t("catalog.shopTypes.unavailableTitle")} role="alert">
      {result.request_id === undefined ? (
        <p>{t("common.unavailable")}</p>
      ) : (
        <>
          <p>{t("common.refusedRequest")}</p>
          <p className="secondary">{t("common.reference", { reference: result.request_id })}</p>
        </>
      )}
      <p className="secondary">{t("common.help")}</p>
      <Link className="link-button" href={retry} prefetch={false}>
        {t("common.retry")}
      </Link>
    </StatusPanel>
  );
}

export default async function ShopTypesPage({ searchParams }: { readonly searchParams: Promise<Params> }) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const chosen = categoryIdOf(params["type"]);
  const words = wordsOf(params["famille"]);
  const mock = await mockCookie();
  const token = session.access_token;
  const [listed, categories, roles, badge] = await Promise.all([
    call<StudioShopTypeListBody>("listStudioShopTypes", { method: "get", path: "/v1/studio/shop-types", token, mock }),
    call<StudioCategoryListBody>("listStudioCategories", { method: "get", path: "/v1/studio/categories", token, mock }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("catalog.section");
  if (
    [listed, categories].some(
      (result) => !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED",
    )
  ) {
    redirect("/deconnexion?motif=session");
  }
  if (!listed.ok && listed.kind === "error" && listed.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="listStudioShopTypes" scope="page" roles={roles} reference={listed.error.request_id} />
      </>
    );
  }
  // "Dernière actualisation" from the answer read (T52), once there's one to show.
  const head = (answeredAt?: string) => (
    <PageHead section={section} badge={badge} title={t("catalog.shopTypes.title")}>
      <p className="secondary">{t("catalog.shopTypes.sub")}</p>
      {answeredAt === undefined ? null : (
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}</p>
      )}
    </PageHead>
  );
  const types = listed.ok ? pickedShopTypes(listed.data) : null;
  if (types === null) {
    return (
      <>
        {head()}
        <Unavailable
          result={
            !listed.ok && listed.kind === "error"
              ? { kind: "error", request_id: listed.error.request_id }
              : { kind: "unreachable" }
          }
        />
      </>
    );
  }
  const canCreate = roles === null || allows(roles, "createShopType");
  const create = canCreate ? (
    <Link className="secondary-button" href="/catalogue/types/nouveau" prefetch={false}>
      {t("catalog.shopTypes.create")}
    </Link>
  ) : null;
  const note = <TypeNote />;
  if (types.length === 0) {
    return (
      <>
        {head(listed.ok ? listed.answeredAt : undefined)}
        <StatusPanel tone="neutral" title={t("catalog.shopTypes.listTitle")}>
          <p>{t("catalog.shopTypes.empty")}</p>
          {create}
        </StatusPanel>
        {note}
      </>
    );
  }
  const type = chosen === null ? null : (types.find((candidate) => candidate.id === chosen) ?? null);
  const [preview, search] =
    type === null
      ? [null, null]
      : await Promise.all([
          call<ShopTypePreviewBody>("previewShopType", {
            method: "get",
            path: `/v1/studio/shop-types/${encodeURIComponent(type.id)}/preview`,
            token,
            mock,
          }),
          words === null
            ? null
            : call<CatalogPageBody>("listStudioCatalog", {
                method: "get",
                path: `/v1/studio/catalog-entries${familySearchQuery(words)}`,
                token,
                mock,
              }),
        ]);
  if (
    [preview, search].some(
      (result) => result?.ok === false && result.kind === "error" && result.error.code === "UNAUTHENTICATED",
    )
  ) {
    redirect("/deconnexion?motif=session");
  }
  const found: FoundFamilies | null =
    words === null || search === null ? null : { q: words, families: search.ok ? foundFamilies(search.data) : null };
  // Said once (../schemas/[id]/forget-done.tsx), and only when the type reads so: a new type is at
  // version 1, a saved one past it.
  const done =
    type === null
      ? null
      : params["cree"] === "1" && type.version === 1
        ? "created"
        : params["enregistre"] === "1" && type.version > 1
          ? "saved"
          : null;
  return (
    <>
      {head(listed.ok ? listed.answeredAt : undefined)}
      {done === null || type === null ? null : (
        <div role="status">
          <ForgetDone href={typeHref(type.id, null)} />
          <CircleCard id="done-title" icon="check" tone="confirmed" title={t(`catalog.shopTypes.${done}Title`)}>
            <p>{t(`catalog.shopTypes.${done}`)}</p>
          </CircleCard>
        </div>
      )}
      {create}
      <div className="recordgrid">
        <div className="stack">
          <TypeList types={types} current={type?.id ?? null} />
          {type === null ? null : (
            <>
              <FamilySearch type={type} words={words} />
              {categories.ok ? (
                <EditTypeForm
                  key={`${type.id}:${String(type.version)}`}
                  type={type}
                  categories={byPath(categoryChoices(categories.data.items))}
                  found={found}
                  initial={{ view: "form" }}
                  permalink={typeHref(type.id, words)}
                />
              ) : (
                <Unavailable
                  result={
                    categories.kind === "error"
                      ? { kind: "error", request_id: categories.error.request_id }
                      : { kind: "unreachable" }
                  }
                  retry={typeHref(type.id, words)}
                />
              )}
            </>
          )}
        </div>
        <div className="stack">
          {type !== null ? (
            <PreviewCard type={type} preview={preview?.ok === true ? pickedPreview(preview.data, type.id) : null} />
          ) : chosen !== null ? (
            <StatusPanel tone="critical" title={t("catalog.shopTypes.missingTitle")} role="alert">
              <p>{t("catalog.shopTypes.missing")}</p>
            </StatusPanel>
          ) : (
            <p className="notice">{t("catalog.shopTypes.choose")}</p>
          )}
          {note}
        </div>
      </div>
    </>
  );
}
