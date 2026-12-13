// S02's new family (cat §2.1; T64), built from handoff 3's F17 (no frame draws a new entry): first
// its category, chosen from Studio's list (listStudioCategories), then its fields from that
// category's published schema (../creation-flow.tsx). The category is in the address
// (`?categorie=`), so "Créer une autre entrée" from a family opens its category's form at once. An
// unknown category says so and offers the choice again. `?proposition=` is a shop's proposal the
// family is made for (slice 4c, "Créer une famille dans cette catégorie"): the form says so and
// carries it, so the family opens with the way to its variant. Creating is an administrator's (cat §13.1):
// another role gets the refused state; a session the API no longer takes (401) is signed out.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioCategoryListBody } from "../../../../../src/api.ts";
import { idOf } from "../../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { entryIdOf } from "../../../../../src/entries.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { createStateOf } from "../creation.ts";
import { CreationFlow } from "../creation-flow.tsx";

export const metadata: Metadata = { title: t("catalog.entries.create.pageFamily") };

const HERE = "/catalogue/produits/nouvelle-famille";
const BACK = "/catalogue/produits";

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
  const [categories, roles, badge] = await Promise.all([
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
  const title = t("catalog.entries.create.titleFamily");
  if (!categories.ok && categories.kind === "error" && categories.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  const forbidden = !categories.ok && categories.kind === "error" && categories.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, "createCatalogFamily"))) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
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
        <PageHead section={section} badge={badge} title={title} />
        <StatusPanel tone="critical" title={t("catalog.entries.create.categoriesUnavailableTitle")} role="alert">
          <p>{t("catalog.entries.create.categoriesUnavailable")}</p>
          {categories.kind === "error" ? (
            <p className="secondary">{t("common.reference", { reference: categories.error.request_id })}</p>
          ) : null}
          <p className="secondary">{t("common.help")}</p>
          <div className="actions-row">
            <Link className="link-button" href={HERE} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={BACK} prefetch={false}>
              {t("catalog.entries.entry.back")}
            </Link>
          </div>
        </StatusPanel>
      </>
    );
  }
  const items = categories.data.items;
  const asked = categorie === undefined ? null : entryIdOf(categorie);
  const chosen = asked === null ? undefined : items.find((c) => c.id === asked);
  if (chosen !== undefined) {
    return (
      <CreationFlow
        kind="family"
        parent={chosen.id}
        schema={chosen.schema?.attributes ?? []}
        locked={[]}
        line={t("catalog.entries.create.inCategory", { name: chosen.name })}
        badge={badge}
        category={chosen.name}
        here={`${HERE}?${new URLSearchParams({ categorie: chosen.id, ...(proposal === null ? {} : { proposition: proposal }) }).toString()}`}
        initial={createStateOf(null)}
        {...(proposal === null
          ? {}
          : {
              proposal,
              notice: t("catalog.entries.create.familyForProposal", { id: proposal }),
              cancel: `/catalogue/${encodeURIComponent(proposal)}`,
            })}
      />
    );
  }
  return (
    <>
      <PageHead section={section} badge={badge} title={title} />
      {categorie === undefined ? null : (
        <StatusPanel tone="neutral" role="status" title={t("catalog.entries.create.categoryMissingTitle")}>
          <p>{t("catalog.entries.create.categoryMissing")}</p>
        </StatusPanel>
      )}
      <section className="card narrow-card" aria-labelledby="choose">
        <h2 id="choose">{t("catalog.entries.create.chooseTitle")}</h2>
        {items.length === 0 ? (
          <p>{t("catalog.entries.create.noCategories")}</p>
        ) : (
          <form method="get" action={HERE} className="new-switch">
            <div className="field">
              <label htmlFor="field-categorie" className="field-label">
                {t("catalog.entries.create.chooseLabel")}
              </label>
              <select id="field-categorie" name="categorie" className="select-input" aria-describedby="choose-help">
                {items.map((category) => (
                  <option key={category.id} value={category.id}>
                    {" ".repeat(category.depth - 1)}
                    {category.name}
                  </option>
                ))}
              </select>
              <p id="choose-help" className="secondary">
                {t("catalog.entries.create.chooseHelp")}
              </p>
            </div>
            <button type="submit" className="secondary-button">
              {t("catalog.entries.create.continue")}
            </button>
          </form>
        )}
        <Link className="link-button" href={BACK} prefetch={false}>
          {t("catalog.entries.entry.back")}
        </Link>
      </section>
    </>
  );
}
