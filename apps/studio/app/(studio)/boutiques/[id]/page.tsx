// S03 / Boutique (studio §7.2, §7.3; spec §18, §19; ux §19, §27): one shop's page, by the shop's id
// (getStudioShop): what it says of itself, each of its branches with its public page, products and
// team, its verification as Studio examines it (getStudioVerification; ./record.tsx), and Studio's
// decision on it (./flow.tsx). Support reads it without the actions or the documents (spec §32).
// Categories are named from the catalog's list (the contract's listCategories); when it can't be read,
// their ids show, said as such. The address carries where the list was, for the way back (src/areas.ts).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session; a shop the API doesn't show answers as missing (T7).
// When the overview can't say what the viewer's roles are, the actions are offered and the API
// decides (docs/plans/stage-1-web.md, "The rail"), except writing down the owner's name when the
// answer has none: only an administrator is told whether one is missing.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  type ApiResult,
  call,
  type CategoryListBody,
  type ShopBody,
  type VerificationBody,
} from "../../../../src/api.ts";
import { isLetIn } from "../../../../src/branch-checks.ts";
import { siteUrl } from "../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { placeInShops, shopHref } from "../../../../src/shops.ts";
import { t } from "../../../../src/page-strings.ts";
import { decidable, holdsMoney } from "../../../../src/verification.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { ShopBranches } from "./branches.tsx";
import { VerificationFlow } from "./flow.tsx";
import {
  Answered,
  dates,
  isDecided,
  opensToo,
  scopeOf,
  shopFile,
  ShopHead,
  ShopRecord,
  VerificationHistory,
} from "./record.tsx";
import { idOf } from "./steps.ts";

export const metadata: Metadata = { title: t("shops.page.title") };

/** The API shows nothing at that id. */
const isMissing = (answer: ApiResult<unknown> | null): boolean =>
  answer?.ok === false && answer.kind === "error" && answer.error.code === "NOT_FOUND";

export default async function ShopPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const at = placeInShops(await searchParams);
  const shopId = idOf(id);
  const token = session.access_token;
  const mock = await mockCookie();
  const verificationOf = (verificationId: string) =>
    call<VerificationBody>("getStudioVerification", {
      method: "get",
      path: `/v1/studio/verifications/${encodeURIComponent(verificationId)}`,
      token,
      mock,
    });
  const [shown, categories, roles] = await Promise.all([
    shopId === null
      ? null
      : call<ShopBody>("getStudioShop", {
          method: "get",
          path: `/v1/studio/shops/${encodeURIComponent(shopId)}`,
          token,
          mock,
        }),
    call<CategoryListBody>("listCategories", { method: "get", path: "/v1/categories", mock }),
    viewerRoles(),
  ]);
  // An address from before a shop had a page of its own named its verification: it opens the shop's.
  const old = shopId !== null && isMissing(shown) ? await verificationOf(shopId) : null;
  if (old?.ok === true && old.data.merchant.id !== shopId) redirect(shopHref(old.data.merchant.id, at));
  // Neither a shop nor a verification: missing. A second read that failed otherwise says so.
  const found = old === null || old.ok || isMissing(old) ? shown : old;
  // Its verification, whose id the shop gives: read once the shop is, and only then.
  const result = found?.ok === true ? await verificationOf(found.data.verification.id) : found;

  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioShop" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  // An id Studio wouldn't send, or a shop the API doesn't show: missing, whichever it is (T7).
  if (found === null || result === null || isMissing(found)) {
    return (
      <PageHead title={t("shops.page.notFoundTitle")}>
        <p>{t("shops.page.notFound")}</p>
      </PageHead>
    );
  }
  if (!found.ok || !result.ok) {
    const failed = result.ok ? found : result;
    return (
      <>
        <PageHead title={t("shops.page.title")} />
        <StatusPanel tone="critical" title={t("shops.page.unavailableTitle")} role="alert">
          {!failed.ok && failed.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: failed.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={shopHref(id, at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const shop = found.data;
  const verification = shopFile(result.data);
  const when = dates(shop.server_time);
  const known = categories.ok ? new Map(categories.data.items.map((c) => [c.id, c.name])) : null;
  // The owner's name is the administration's alone, to read and to write (spec §32). The API sends it to
  // nobody else, so when the viewer's roles can't be told, a name that came says who reads; none says nothing.
  const letIn = isLetIn(verification.status);
  const ownerName = verification.verified_names?.owner ?? null;
  const naming =
    letIn && (ownerName !== null || allows(roles, "recordVerifiedOwnerName")) ? { current: ownerName } : null;
  const names = verification.merchant.category_ids.map((categoryId) =>
    known === null
      ? t("verification.dossier.categoryId", { id: categoryId })
      : (known.get(categoryId) ?? t("verification.dossier.categoryUnknown")),
  );
  return (
    <VerificationFlow
      record={{
        id: verification.id,
        version: verification.version,
        waiting: decidable(verification.status),
        decided: isDecided(verification.status),
        canDecide: roles === null || allows(roles, "decideVerification"),
        scope: scopeOf(verification),
        several: verification.branches.length > 1,
        opensToo: opensToo(result.data),
        plansChecked: verification.campaign_eligibility.status === "eligible",
        moneyWaits: holdsMoney(verification.status === "restricted", verification.permitted_activities),
        naming,
      }}
      head={<ShopHead shop={shop} verification={verification} when={when} refreshed={when(shop.server_time)} />}
      goneHead={<PageHead title={t("shops.page.title")} />}
      main={
        <ShopRecord
          shop={shop}
          verification={verification}
          categories={names}
          canRead={roles === null || allows(roles, "createDocumentReadUrl")}
          naming={naming}
          branches={
            <ShopBranches
              shop={shop.id}
              letIn={isLetIn(shop.verification.status)}
              branches={shop.branches}
              at={at}
              site={siteUrl()}
              roles={roles}
              when={when}
            />
          }
          when={when}
        />
      }
      history={<VerificationHistory file={verification} when={when} />}
      outcome={<Answered file={verification} when={when} />}
    />
  );
}
