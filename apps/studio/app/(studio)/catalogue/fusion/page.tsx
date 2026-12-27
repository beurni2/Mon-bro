// Merging a duplicate variant into the one kept, and its outcomes (studio §6.3; spec §19, §24, §26;
// ux §27). The choice lives in the page's address, so each step can be opened again and every way
// back is a link: `?doublon=` the duplicate, named by the page it was started from or chosen here,
// `?q=` the words searched among the published variants of Studio's own list (listStudioCatalog), then
// `?cible=` the variant kept, each read with getVariant. The preview and the merge are steps on the
// page (./flow.tsx, ./actions.ts). Merging is an administrator's (spec §32): a viewer whose roles are
// known and don't include it is refused before choosing anything; the API still decides at the
// preview (T6).
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { call, type CatalogPageBody, type VariantBody } from "../../../../src/api.ts";
import { idOf } from "../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { detailLine } from "../../../../src/entries.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { MergeFlow, type Found, type Loaded } from "./flow.tsx";

export const metadata: Metadata = { title: t("catalog.merge.pageTitle") };

/** The contract's search words: 1 to 100 characters, trimmed; anything else searches nothing. */
function queryOf(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  const q = value.trim();
  return q.length >= 1 && q.length <= 100 ? q : null;
}

async function load(id: string | null, mock: string | undefined): Promise<Loaded | null> {
  if (id === null) return null;
  const result = await call<VariantBody>("getVariant", {
    method: "get",
    path: `/v1/catalog/variants/${encodeURIComponent(id)}`,
    mock,
  });
  if (result.ok) return { kind: "ok", variant: result.data };
  return result.kind === "error" && result.error.code === "NOT_FOUND" ? { kind: "missing" } : { kind: "unavailable" };
}

/** The most a search shows, the contract's own limit for a page. */
const FOUND_MAX = "100";

/** What a search found; or, when the API refused it, the session's end or the refusal's reference. */
async function find(
  q: string | null,
  token: string,
  mock: string | undefined,
): Promise<Found | null | { readonly refused: "session" } | { readonly refused: "role"; readonly reference: string }> {
  if (q === null) return null;
  const result = await call<CatalogPageBody>("listStudioCatalog", {
    method: "get",
    path: `/v1/studio/catalog-entries?${new URLSearchParams({ q, kind: "variant", state: "published", limit: FOUND_MAX }).toString()}`,
    token,
    mock,
  });
  if (!result.ok) {
    const code = result.kind === "error" ? result.error.code : null;
    if (code === "UNAUTHENTICATED") return { refused: "session" };
    if (code === "FORBIDDEN" && result.kind === "error") return { refused: "role", reference: result.error.request_id };
    return { q, results: null, more: false };
  }
  // The published version's name and pack: a draft's may still change (T64).
  const results = result.data.items.flatMap(({ id, published }) =>
    published === undefined ? [] : [{ id, label: published.title, line: detailLine(published) }],
  );
  return { q, results, more: result.data.next_cursor !== undefined };
}

export default async function MergePage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const sourceId = idOf(params["doublon"]);
  const targetId = idOf(params["cible"]);
  const q = queryOf(params["q"]);
  const mock = await mockCookie();
  const [roles, source, target, found] = await Promise.all([
    viewerRoles(),
    load(sourceId, mock),
    load(targetId, mock),
    find(q, session.access_token, mock),
  ]);
  if (roles !== null && !allows(roles, "previewVariantMerge")) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="previewVariantMerge" scope="page" roles={roles} />
      </>
    );
  }
  if (found !== null && "refused" in found) {
    if (found.refused === "session") redirect("/deconnexion?motif=session");
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="listStudioCatalog" scope="page" roles={roles} reference={found.reference} />
      </>
    );
  }
  return <MergeFlow source={source} target={target} found={found} />;
}
