// S02's new family (studio §6.3; cat §2.1; T64): its fields, from the published schema of the category
// its address names (`?categorie=`; ../creation-flow.tsx). Without one, the category is chosen first
// (../nouveau/page.tsx); one Studio doesn't have says so there. `?proposition=` is a shop's proposal
// the family is made for (slice 4c): the form says so and carries it, so the family opens with the
// way to its variant. Creating is an administrator's (cat §13.1): another role gets the refused
// state; a session the API no longer takes (401) is signed out.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioCategoryListBody } from "../../../../../src/api.ts";
import { idOf } from "../../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { entryIdOf } from "../../../../../src/entries.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { createStateOf } from "../creation.ts";
import { CreationFlow } from "../creation-flow.tsx";
import { newFamilyHref, newProductHref } from "../links.ts";

export const metadata: Metadata = { title: t("catalog.entries.create.pageFamily") };

export default async function NewFamilyPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { categorie, proposition } = await searchParams;
  const proposal = idOf(proposition);
  const mock = await mockCookie();
  const [categories, roles] = await Promise.all([
    call<StudioCategoryListBody>("listStudioCategories", {
      method: "get",
      path: "/v1/studio/categories",
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);
  if (!categories.ok && categories.kind === "error" && categories.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = !categories.ok && categories.kind === "error" && categories.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "createCatalogFamily"))) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation={forbidden ? "listStudioCategories" : "createCatalogFamily"}
          scope="page"
          roles={roles}
          {...(!categories.ok && categories.kind === "error" ? { reference: categories.error.request_id } : {})}
        />
      </>
    );
  }
  if (!categories.ok) {
    return (
      <>
        <PageHead title={t("catalog.entries.create.titleFamily")} />
        <StatusPanel tone="critical" title={t("catalog.entries.create.categoriesUnavailableTitle")} role="alert">
          <p>{t("catalog.entries.create.categoriesUnavailable")}</p>
          {categories.kind === "error" ? (
            <p className="secondary">{t("common.reference", { reference: categories.error.request_id })}</p>
          ) : null}
          <p className="secondary">{t("common.help")}</p>
          <Link
            className="link-button"
            href={newFamilyHref(typeof categorie === "string" ? categorie : "", proposal)}
            prefetch={false}
          >
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  const asked = entryIdOf(categorie);
  const category = asked === null ? undefined : categories.data.items.find((c) => c.id === asked);
  // Which category comes first; an unknown one says so where it's chosen.
  if (category === undefined) redirect(newProductHref(typeof categorie === "string" ? categorie : null));
  return (
    <CreationFlow
      kind="family"
      parent={category.id}
      schema={category.schema?.attributes ?? []}
      locked={[]}
      line={t("catalog.entries.create.inCategory", { name: category.name })}
      here={newFamilyHref(category.id, proposal)}
      initial={createStateOf(null)}
      {...(proposal === null
        ? { cancel: newProductHref(category.id) }
        : {
            proposal,
            notice: t("catalog.entries.create.familyForProposal", { id: proposal }),
            cancel: `/catalogue/${encodeURIComponent(proposal)}`,
          })}
    />
  );
}
