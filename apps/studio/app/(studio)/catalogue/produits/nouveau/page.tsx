// S02's "Ajouter un produit" (studio §6.3; cat §2.1, §2.2, §3.2; ADR-083): the whole of it on one page
// (./add-product.tsx). The address keeps its category (`?categorie=`), whose fields come from Studio's list
// (listStudioCategories) and whose general products are all read (listStudioCatalog `kind=family`), the archived ones
// left out; the general product it was opened from (`?famille=`); and the shop's proposal it's made for
// (`?proposition=`, slice 4c; getStudioCatalogProposal), which chooses the category and starts the form
// (src/entry-form.ts proposalValues), its description beside it (./proposal.tsx). A proposal Studio can't read, or one
// the API doesn't show, is missing (T7); one decided or withdrawn has nothing to prepare. A category Studio doesn't
// have is chosen again. Creating is an administrator's (cat §13.1): another role gets the refused state; a session the
// API no longer takes (401) is signed out.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  call,
  type ApiErrorBody,
  type ApiResult,
  type CatalogEntryBody,
  type CatalogPageBody,
  type ProposalBody,
  type StudioCategoryListBody,
} from "../../../../../src/api.ts";
import { idOf } from "../../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { entryIdOf, imagesOf, titleOf } from "../../../../../src/entries.ts";
import { proposalValues, schemaOf } from "../../../../../src/entry-form.ts";
import type { OfferedFamily } from "../../../../../src/new-product.ts";
import { t } from "../../../../../src/page-strings.ts";
import { pickProposal } from "../../../../../src/proposal-pick.ts";
import { allows, type StudioOperation } from "../../../../../src/roles.ts";
import { categoryOptions, readyBelow } from "../../../../../src/schemas.ts";
import { describedNow, statusWord } from "../../../../../src/submissions.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import type { Auth } from "../../../signed-step.ts";
import { StatusPanel } from "../../../status.tsx";
import { newProductHref, proposalHref } from "../links.ts";
import { AddProduct } from "./add-product.tsx";
import { preparable, ShopDescription } from "./proposal.tsx";

export const metadata: Metadata = { title: t("catalog.entries.add.title") };

const errorOf = (result: ApiResult<unknown> | null): ApiErrorBody | null =>
  result !== null && !result.ok && result.kind === "error" ? result.error : null;

/** The most pages of a category's general products read, 100 on each. */
const PAGES = 5;

/** The general products of a category and of those under it: all of them, or the first 500. */
async function familiesOf(
  category: string,
  { token, mock }: Auth,
): Promise<ApiResult<{ readonly items: readonly CatalogEntryBody[]; readonly more: boolean }>> {
  const items: CatalogEntryBody[] = [];
  let cursor: string | undefined;
  for (let page = 1; ; page += 1) {
    const query = new URLSearchParams({ kind: "family", category_id: category, limit: "100" });
    if (cursor !== undefined) query.set("cursor", cursor);
    const path = `/v1/studio/catalog-entries?${query.toString()}`;
    const result = await call<CatalogPageBody>("listStudioCatalog", { method: "get", path, token, mock });
    if (!result.ok) return result;
    items.push(...result.data.items);
    cursor = result.data.next_cursor;
    if (cursor === undefined || page === PAGES) return { ...result, data: { items, more: cursor !== undefined } };
  }
}

export default async function NewProductPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { categorie, famille, proposition } = await searchParams;
  const auth: Auth = { token: session.access_token, mock: await mockCookie() };
  const { token, mock } = auth;
  const title = t("catalog.entries.add.title");
  const here = newProductHref({
    category: entryIdOf(categorie),
    family: entryIdOf(famille),
    proposal: idOf(proposition),
  });

  // The proposal, when the address names one; null for an id Studio wouldn't send.
  const proposalId = proposition === undefined ? undefined : idOf(proposition);
  const [read, categories, roles] = await Promise.all([
    typeof proposalId === "string"
      ? call<ProposalBody>("getStudioCatalogProposal", {
          method: "get",
          path: `/v1/studio/catalog-proposals/${encodeURIComponent(proposalId)}`,
          token,
          mock,
        })
      : null,
    call<StudioCategoryListBody>("listStudioCategories", { method: "get", path: "/v1/studio/categories", token, mock }),
    viewerRoles(),
  ]);
  const refused = (operation: StudioOperation, error: ApiErrorBody | null) => (
    <>
      <PageHead title={t("refused.title")} />
      <Refused
        operation={operation}
        scope="page"
        roles={roles}
        {...(error === null ? {} : { reference: error.request_id })}
      />
    </>
  );
  const unavailable = (heading: string, error: ApiErrorBody | null) => (
    <>
      <PageHead title={title} />
      <StatusPanel tone="critical" title={heading} role="alert">
        {error === null ? (
          <p>{t("common.unavailable")}</p>
        ) : (
          <>
            <p>{t("common.refusedRequest")}</p>
            <p className="secondary">{t("common.reference", { reference: error.request_id })}</p>
          </>
        )}
        <p className="secondary">{t("common.help")}</p>
        <Link className="link-button" href={here} prefetch={false}>
          {t("common.retry")}
        </Link>
      </StatusPanel>
    </>
  );
  const nothing = (heading: string, body: string, href: string, label: string) => (
    <>
      <PageHead title={heading} />
      <p>{body}</p>
      <Link className="link-button" href={href} prefetch={false}>
        {label}
      </Link>
    </>
  );
  const [unread, unlisted] = [errorOf(read), errorOf(categories)];
  if (unread?.code === "UNAUTHENTICATED" || unlisted?.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (unread?.code === "FORBIDDEN") return refused("getStudioCatalogProposal", unread);
  if (unlisted?.code === "FORBIDDEN") return refused("listStudioCategories", unlisted);
  if (roles !== null && !allows(roles, "createCatalogVariant")) return refused("createCatalogVariant", null);

  let proposal: ProposalBody | null = null;
  if (proposalId !== undefined) {
    if (read === null || unread?.code === "NOT_FOUND") {
      const alone = newProductHref({ category: entryIdOf(categorie), family: entryIdOf(famille) });
      return nothing(
        t("catalog.proposal.notFoundTitle"),
        t("catalog.proposal.notFound"),
        alone,
        t("catalog.entries.create.withoutProposal"),
      );
    }
    if (!read.ok) return unavailable(t("catalog.entries.entry.unavailableTitle"), unread);
    // Only the fields the contract names go on (T9).
    proposal = pickProposal(read.data);
    if (!preparable(proposal.status)) {
      return nothing(
        t("catalog.entries.create.proposalClosedTitle"),
        t("catalog.entries.create.proposalClosed", { status: statusWord(proposal.status) }),
        proposalHref(proposal.id),
        t("catalog.entries.proposal.back"),
      );
    }
  }
  if (!categories.ok) return unavailable(t("catalog.entries.create.categoriesUnavailableTitle"), unlisted);
  const { items } = categories.data;
  if (items.length === 0) {
    return nothing(
      title,
      t("catalog.entries.create.noCategories"),
      "/catalogue/produits",
      t("catalog.entries.entry.back"),
    );
  }

  const described = proposal === null ? null : describedNow(proposal);
  const wanted = categorie === undefined ? (described?.category_id ?? null) : entryIdOf(categorie);
  const category = items.find((one) => one.id === wanted)?.id ?? null;
  const listed = category === null ? null : await familiesOf(category, auth);
  if (listed !== null && !listed.ok) {
    const error = errorOf(listed);
    if (error?.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (error?.code === "FORBIDDEN") return refused("listStudioCatalog", error);
    return unavailable(t("catalog.entries.unavailableTitle"), error);
  }
  const schema = category === null ? [] : schemaOf(items, category);
  const families = (listed?.data.items ?? [])
    .filter((family) => family.kind === "family" && family.state !== "archived")
    .map((family): OfferedFamily => {
      const version = family.published ?? family.draft;
      return {
        id: family.id,
        title: titleOf(family),
        attributes: version?.attributes ?? [],
        required: version?.required_attribute_keys ?? [],
        aliases: version?.aliases ?? [],
        draft: family.published === undefined ? family.version : null,
        pictured: version !== undefined && imagesOf(version).length > 0,
        ...(family.category_id === category ? {} : { schema: schemaOf(items, family.category_id) }),
      };
    });
  const start = proposal === null || described === null ? null : proposalValues(described, proposal.condition, schema);
  return (
    <>
      <PageHead title={title}>{proposal === null ? null : <p>{t("catalog.entries.create.prefilled")}</p>}</PageHead>
      <AddProduct
        categories={categoryOptions(items)}
        category={category}
        schema={items.find((one) => one.id === category)?.schema === undefined ? null : schema}
        narrower={category === null ? null : readyBelow(items, category)}
        families={families}
        more={listed?.data.more === true}
        family={entryIdOf(famille)}
        proposal={
          proposal === null || described === null || start === null
            ? null
            : { id: proposal.id, start: start.values, attributes: described.attributes ?? [] }
        }
        aside={
          proposal === null || described === null || start === null ? null : (
            <ShopDescription
              proposal={proposal}
              category={items.find((one) => one.id === described.category_id)?.name ?? described.category_id}
              start={start}
            />
          )
        }
      />
    </>
  );
}
