// S02's new variant (cat §2.2; FQ53; T64), built from handoff 3's F18 (no frame draws a new entry):
// in the family the address names (`?famille=`), from F17's "Ajouter une variante" or F18's "Créer
// une autre entrée". The family is read (getStudioCatalogEntry) for its category and the values every
// variant states, shown read; the fields come from the category's published schema
// (../creation-flow.tsx). No family, an id Studio wouldn't send, an entry that isn't a family or one
// the API doesn't show, each says so with the way back; an archived family takes no new variant.
// Creating is an administrator's (cat §13.1): another role gets the refused state; a session the API
// no longer takes (401) is signed out.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody, type StudioCategoryListBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { entryIdOf, titleOf } from "../../../../../src/entries.ts";
import { schemaOf } from "../../../../../src/entry-form.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { createStateOf } from "../creation.ts";
import { CreationFlow } from "../creation-flow.tsx";

export const metadata: Metadata = { title: t("catalog.entries.create.pageVariant") };

const HERE = "/catalogue/produits/nouvelle-variante";
const BACK = "/catalogue/produits";

export default async function NewVariantPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { famille } = await searchParams;
  const familyId = entryIdOf(famille);
  const mock = await mockCookie();
  const [family, categories, roles, badge] = await Promise.all([
    familyId === null
      ? null
      : call<CatalogEntryBody>("getStudioCatalogEntry", {
          method: "get",
          path: `/v1/studio/catalog-entries/${encodeURIComponent(familyId)}`,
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
    environmentBadge(),
  ]);
  const section = t("catalog.section");
  const title = t("catalog.entries.create.titleVariant");
  const errorOf = (result: typeof family | typeof categories) =>
    result !== null && !result.ok && result.kind === "error" ? result.error : null;
  const error = errorOf(family) ?? errorOf(categories);
  if (error?.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
  if (error?.code === "FORBIDDEN" || (roles !== null && !allows(roles, "createCatalogVariant"))) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused
          operation={error?.code === "FORBIDDEN" ? "getStudioCatalogEntry" : "createCatalogVariant"}
          scope="page"
          roles={roles}
          {...(error === null ? {} : { reference: error.request_id })}
        />
      </>
    );
  }

  const gone = (heading: string, body: string) => (
    <>
      <PageHead section={section} badge={badge} title={heading} />
      <StatusPanel tone="neutral" title={heading}>
        <p>{body}</p>
        <Link className="link-button" href={BACK} prefetch={false}>
          {t("catalog.entries.entry.back")}
        </Link>
      </StatusPanel>
    </>
  );
  if (famille === undefined)
    return gone(t("catalog.entries.create.noFamilyTitle"), t("catalog.entries.create.noFamily"));
  if (family === null || error?.code === "NOT_FOUND" || (family.ok && family.data.kind !== "family")) {
    return gone(t("catalog.entries.create.familyMissingTitle"), t("catalog.entries.create.familyMissing"));
  }
  if (!family.ok || !categories.ok) {
    return (
      <>
        <PageHead section={section} badge={badge} title={title} />
        <StatusPanel tone="critical" title={t("catalog.entries.entry.unavailableTitle")} role="alert">
          {error === null ? (
            <p>{t("common.unavailable")}</p>
          ) : (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: error.request_id })}</p>
            </>
          )}
          <p className="secondary">{t("common.help")}</p>
          <div className="actions-row">
            <Link
              className="link-button"
              href={`${HERE}?famille=${encodeURIComponent(familyId ?? "")}`}
              prefetch={false}
            >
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
  const entry = family.data;
  if (entry.state === "archived") {
    return gone(t("catalog.entries.create.familyMissingTitle"), t("catalog.entries.create.familyArchived"));
  }
  const stated = entry.published ?? entry.draft;
  return (
    <CreationFlow
      kind="variant"
      parent={entry.id}
      schema={schemaOf(categories.data.items, entry.category_id)}
      locked={stated?.attributes ?? []}
      line={t("catalog.entries.create.inFamily", { title: titleOf(entry), id: entry.id })}
      badge={badge}
      category=""
      here={`${HERE}?famille=${encodeURIComponent(entry.id)}`}
      initial={createStateOf(null)}
    />
  );
}
