// S02 / Proposition (studio §6.2, §12 FS-02; cat §6.1, §6.2; spec §6, §19): one shop's proposed product
// as Studio examines it, read with getStudioCatalogProposal so a link opens it directly with its list
// behind it (ux §01), and the decision on it (../submission-flow.tsx). Its category is named from the
// catalog's list (the contract's listCategories), or by its id when that can't be read.
// `?statut=&source=&curseur=` are where the list was, which the way back returns to (src/areas.ts).
// `?approuver=<variant>` is the catalog's editor coming back with the variant it prepared for this
// proposal: while the proposal waits for Studio, with its version, the page reads that variant
// (getStudioCatalogEntry) and opens the approval with it chosen when it's a published variant of the
// proposal's category (or one of its subcategories), or saying why it can't be
// (../submission-steps.ts preparedOf); a proposal that doesn't wait for Studio says the variant stays in
// the catalog, unless its decision names that variant. The browser then drops `?approuver=` from the
// address (../prepared-once.tsx), so a reload opens the proposal as it is.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session; a proposal the API doesn't show answers as missing
// (T7).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody, type CategoryListBody, type ProposalBody } from "../../../../src/api.ts";
import { idOf, withinCategory } from "../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { pickProposal } from "../../../../src/proposal-pick.ts";
import { waitsForStudio } from "../../../../src/submission-decision.ts";
import { describedNow, isDecided, placeInQueue, shopWords, submissionHref } from "../../../../src/submissions.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { PreparedOnce } from "../prepared-once.tsx";
import { SubmissionFlow } from "../submission-flow.tsx";
import { RECORD } from "../submission-form.ts";
import { dates, Decided, ProposalRecord, SubmissionHead } from "../submission-record.tsx";
import { preparedForm, preparedOf, type Prepared } from "../submission-steps.ts";

export const metadata: Metadata = { title: t("catalog.proposal.title") };

export default async function ProposalPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { id } = await params;
  const query = await searchParams;
  const at = placeInQueue(query);
  const preparedId = idOf(query["approuver"]);
  const proposalId = idOf(id);
  const mock = await mockCookie();
  const [result, categories, roles] = await Promise.all([
    proposalId === null
      ? null
      : call<ProposalBody>("getStudioCatalogProposal", {
          method: "get",
          path: `/v1/studio/catalog-proposals/${encodeURIComponent(proposalId)}`,
          token: session.access_token,
          mock,
        }),
    call<CategoryListBody>("listCategories", { method: "get", path: "/v1/categories", mock }),
    viewerRoles(),
  ]);

  if (result !== null && !result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused
            operation="getStudioCatalogProposal"
            scope="page"
            roles={roles}
            reference={result.error.request_id}
          />
        </>
      );
    }
  }
  // An id Studio wouldn't send, or a proposal the API doesn't show: missing, whichever it is (T7).
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <PageHead title={t("catalog.proposal.notFoundTitle")}>
        <p>{t("catalog.proposal.notFound")}</p>
      </PageHead>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={t("catalog.proposal.title")} />
        <StatusPanel tone="critical" title={t("catalog.proposal.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={submissionHref({ source: "shop", id }, at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  // The proposal with the contract's fields alone (T9).
  const proposal = pickProposal(result.data);
  const waiting = waitsForStudio(proposal.status);
  let prepared: Prepared | null = null;
  if (preparedId !== null && waiting && proposal.version !== undefined) {
    const read = await call<CatalogEntryBody>("getStudioCatalogEntry", {
      method: "get",
      path: `/v1/studio/catalog-entries/${encodeURIComponent(preparedId)}`,
      token: session.access_token,
      mock,
    });
    const tree = categories.ok ? categories.data.items : null;
    const root = describedNow(proposal).category_id;
    const variant = preparedOf(preparedId, read, (category) => withinCategory(tree, root, category));
    if (variant === "ended") redirect("/deconnexion?motif=session");
    if ("refused" in variant) {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioCatalogEntry" scope="page" roles={roles} reference={variant.refused} />
        </>
      );
    }
    prepared = variant;
  }
  const when = dates(result.answeredAt ?? null, proposal);
  const categoryId = describedNow(proposal).category_id;
  const category = categories.ok
    ? (categories.data.items.find((c) => c.id === categoryId)?.name ?? t("catalog.proposal.categoryUnknown"))
    : t("catalog.proposal.categoryId", { id: categoryId });
  const shop = shopWords(proposal.merchant.business_name, proposal.branch);
  const decided = isDecided(proposal.status);
  return (
    <>
      <PreparedOnce />
      <SubmissionFlow
        record={{
          source: "shop",
          id: proposal.id,
          version: proposal.version,
          waiting,
          decided,
          product: describedNow(proposal).product_name,
          shop,
          consented: proposal.consented_at !== undefined,
          near: proposal.possible_duplicates.map((variant, _, all) => ({
            ...variant,
            // Two products of one name are told apart by their reference.
            line: all.some((other) => other.id !== variant.id && other.label === variant.label) ? variant.id : "",
          })),
          prepared,
        }}
        initial={prepared === null ? RECORD : preparedForm(proposal.id, prepared)}
        head={
          <SubmissionHead
            source="shop"
            status={proposal.status}
            shop={shop}
            refreshed={result.answeredAt === undefined ? null : when(result.answeredAt)}
          />
        }
        goneHead={<SubmissionHead source="shop" />}
        main={<ProposalRecord proposal={proposal} category={category} at={at} when={when} />}
        notice={
          // Back from the editor with a variant, to a proposal that doesn't wait for Studio now, and
          // whose decision doesn't name it.
          preparedId === null || waiting || proposal.variant?.id === preparedId ? null : (
            <>
              <p role="status">{t("catalog.proposal.preparedLeft")}</p>
              <p>
                <Link href={`/catalogue/produits/${encodeURIComponent(preparedId)}`} prefetch={false}>
                  {t("catalog.decide.openPrepared")}
                </Link>
              </p>
            </>
          )
        }
        outcome={
          decided ? (
            <Decided source="shop" record={proposal} when={when} />
          ) : (
            <p>
              {t(
                proposal.status === "withdrawn"
                  ? "catalog.proposal.withdrawn"
                  : proposal.status === "needs_information"
                    ? "catalog.proposal.waiting"
                    : "catalog.proposal.noVersion",
              )}
            </p>
          )
        }
      />
    </>
  );
}
