// S02 / Choisir la cible, then S02 / Fusion and its outcomes (handoff 2's F32, F35, F36; handoff 1's
// F51; spec §19, §24, §26; ux §27): merging a duplicate variant into the one kept. The choice lives
// in the page's address, so each step can be opened again and every way back is a link: `?q=` the
// words searched with the catalog's public search (the contract's searchVariants), `?doublon=` the
// duplicate chosen, then `?cible=` the variant kept, each read with getVariant. The preview and the
// merge are steps on the page (./flow.tsx, ./actions.ts). Merging is an administrator's (spec §32):
// a viewer whose roles are known and don't include it is refused before choosing anything; the API
// still decides at the preview (T6).
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { call, type VariantBody, type VariantPageBody } from "../../../../src/api.ts";
import { idOf } from "../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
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

async function find(q: string | null, mock: string | undefined): Promise<Found | null> {
  if (q === null) return null;
  const result = await call<VariantPageBody>("searchVariants", {
    method: "get",
    path: `/v1/catalog/variants?${new URLSearchParams({ q }).toString()}`,
    mock,
  });
  return { q, results: result.ok ? result.data.items.filter((variant) => variant.status === "active") : null };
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
  const [roles, badge, source, target, found] = await Promise.all([
    viewerRoles(),
    environmentBadge(),
    load(sourceId, mock),
    load(targetId, mock),
    find(q, mock),
  ]);
  if (roles !== null && !allows(roles, "previewVariantMerge")) {
    return (
      <>
        <PageHead section={t("catalog.section")} badge={badge} title={t("refused.title")} />
        <Refused operation="previewVariantMerge" scope="page" roles={roles} />
      </>
    );
  }
  return <MergeFlow badge={badge} roles={roles} source={source} target={target} found={found} />;
}
