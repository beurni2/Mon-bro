// Reading the shop types (listStudioShopTypes), for the pages that show them: the list, a type, and its
// form. The types are an administrator's (cat §13.1): another role gets the refused state. A session
// the API no longer takes (401) is signed out at /deconnexion.
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { call, type ApiResult, type StudioCategoryListBody, type StudioShopTypeListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows, type StudioOperation, type StudioRole } from "../../../../src/roles.ts";
import { categoryIdOf } from "../../../../src/schemas.ts";
import { pickedShopTypes, type PickedShopType } from "../../../../src/shop-types.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { TYPES } from "./links.ts";

export interface TypesRead {
  readonly types: readonly PickedShopType[];
  /** The categories, by name and path, as they were answered. */
  readonly categories: ApiResult<StudioCategoryListBody>;
  readonly answeredAt: string | undefined;
  readonly roles: readonly StudioRole[] | null;
  readonly token: string;
  readonly mock: string | undefined;
}

/** What says an answer didn't come, or the service refused it. */
export function Unread({
  result,
  title = t("catalog.shopTypes.unavailableTitle"),
  retry,
}: {
  readonly result: ApiResult<unknown>;
  readonly title?: string;
  /** The address the retry reads again. */
  readonly retry: string;
}) {
  return (
    <>
      <PageHead title={title} />
      <StatusPanel tone="critical" title={title} role="alert">
        {!result.ok && result.kind === "error" ? (
          <>
            <p>{t("common.refusedRequest")}</p>
            <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
          </>
        ) : (
          <p>{t("common.unavailable")}</p>
        )}
        <p className="secondary">{t("common.help")}</p>
        <Link className="link-button" href={retry} prefetch={false}>
          {t("common.retry")}
        </Link>
      </StatusPanel>
    </>
  );
}

/** The types, or the page that says why they aren't shown. `operation`: what the page is for, when a
 * role that may read them couldn't do it. */
export async function readTypes(
  retry: string,
  operation: StudioOperation = "listStudioShopTypes",
): Promise<TypesRead | { readonly instead: ReactNode }> {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  const token = session.access_token;
  const [listed, categories, roles] = await Promise.all([
    call<StudioShopTypeListBody>("listStudioShopTypes", { method: "get", path: "/v1/studio/shop-types", token, mock }),
    call<StudioCategoryListBody>("listStudioCategories", { method: "get", path: "/v1/studio/categories", token, mock }),
    viewerRoles(),
  ]);
  const codes = [listed, categories].map((result) =>
    !result.ok && result.kind === "error" ? result.error.code : null,
  );
  if (codes.includes("UNAUTHENTICATED")) redirect("/deconnexion?motif=session");
  const forbidden = !listed.ok && listed.kind === "error" && listed.error.code === "FORBIDDEN";
  if (forbidden || (roles !== null && !allows(roles, operation))) {
    return {
      instead: (
        <>
          <PageHead title={t("refused.title")} />
          <Refused
            operation={operation}
            scope="page"
            roles={roles}
            {...(forbidden ? { reference: listed.error.request_id } : {})}
          />
        </>
      ),
    };
  }
  const types = listed.ok ? pickedShopTypes(listed.data) : null;
  if (!listed.ok || types === null) return { instead: <Unread result={listed} retry={retry} /> };
  return {
    types,
    categories,
    answeredAt: listed.answeredAt,
    roles,
    token,
    mock,
  };
}

/** One type, with the types it was read among; or the page that says it isn't there (T7), or why it
 * can't be shown. */
export async function readType(
  id: string,
  retry: string,
  operation?: StudioOperation,
): Promise<(TypesRead & { readonly type: PickedShopType }) | { readonly instead: ReactNode }> {
  const read = await readTypes(retry, operation);
  if ("instead" in read) return read;
  const asked = categoryIdOf(id);
  const type = asked === null ? undefined : read.types.find((one) => one.id === asked);
  if (type !== undefined) return { ...read, type };
  return {
    instead: (
      <>
        <PageHead title={t("catalog.shopTypes.goneTitle")} />
        <p>{t("catalog.shopTypes.gone")}</p>
        <Link className="link-button" href={TYPES} prefetch={false}>
          {t("catalog.shopTypes.back")}
        </Link>
      </>
    ),
  };
}
