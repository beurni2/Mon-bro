// S02 / Catégories et attributs, the list (studio §6.4; cat §3.1; T66): every category after its
// parent, how many products it holds, and whether its attributes are published or a draft waits
// (listStudioCategories). "Créer une catégorie" is an administrator's (./nouvelle), as the pages are
// (cat §13.1): another role gets the refused state. A session the API no longer takes (401) is signed
// out at /deconnexion.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StudioCategoryListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { categoryRows, stateWords, type CategoryRow } from "../../../../src/schemas.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Empty } from "../../empty.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";

export const metadata: Metadata = { title: t("catalog.schemas.title") };

export default async function SchemasPage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [result, roles] = await Promise.all([
    call<StudioCategoryListBody>("listStudioCategories", {
      method: "get",
      path: "/v1/studio/categories",
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("catalog.schemas.title");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="listStudioCategories" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={title} />
        <StatusPanel tone="critical" title={t("catalog.schemas.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href="/catalogue/schemas" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  const { answeredAt } = result;
  const rows = categoryRows(result.data.items);
  return (
    <>
      <PageHead title={title}>
        {/* "Dernière actualisation" from the answer read (T52). */}
        {answeredAt === undefined ? null : (
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}
          </p>
        )}
        {roles === null || allows(roles, "createStudioCategory") ? (
          <Link className="secondary-button head-action" href="/catalogue/schemas/nouvelle" prefetch={false}>
            {t("catalog.schemas.create")}
          </Link>
        ) : null}
      </PageHead>
      {rows.length === 0 ? (
        <Empty title={t("catalog.schemas.emptyTitle")} words={t("catalog.schemas.empty")} />
      ) : (
        <Categories rows={rows} />
      )}
    </>
  );
}

function Categories({ rows }: { readonly rows: readonly CategoryRow[] }) {
  return (
    <table className="datatable worklist" aria-label={t("catalog.schemas.list")}>
      <thead>
        <tr>
          <th scope="col">{t("catalog.schemas.colCategory")}</th>
          <th scope="col">{t("catalog.schemas.colProducts")}</th>
          <th scope="col">{t("catalog.schemas.colState")}</th>
          <th scope="col">
            <span className="visually-hidden">{t("catalog.schemas.colAction")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            {/* Set in under its parent, which its line names too: the place never reads by the indent alone. */}
            <th scope="row" className={`level-${String(row.depth)}`}>
              <span className="strong block">{row.name}</span>
              {row.parent === null ? null : (
                <span className="cell-line secondary">{t("catalog.schemas.within", { name: row.parent })}</span>
              )}
            </th>
            <td className="figure" data-label={t("catalog.schemas.colProducts")}>
              {row.products}
            </td>
            <td data-label={t("catalog.schemas.colState")}>
              {stateWords(row).map((word) => (
                <span key={word} className="block">
                  {word}
                </span>
              ))}
            </td>
            <td className="open">
              <Link className="link-button" href={`/catalogue/schemas/${encodeURIComponent(row.id)}`} prefetch={false}>
                <span>
                  {t("catalog.schemas.open")}
                  <span className="visually-hidden"> {row.name}</span>
                </span>
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
