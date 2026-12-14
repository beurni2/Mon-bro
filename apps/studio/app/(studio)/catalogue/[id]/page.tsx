// S02 / Proposition (handoff 3's F30; handoff 2's F33, F34; cat §6.1, §6.2; spec §6, §19; ux §01,
// §19, §27): one shop's proposed product as Studio examines it, read with getStudioCatalogProposal
// so a link opens it directly with its queue behind it (ux §01), then its steps (./flow.tsx). Its
// category is named from the catalog's list (the contract's listCategories); when it can't be read,
// the proposal shows its id under a notice saying why. `?file=<state>&source=<source>` are the
// queue's filters the proposal was opened from, which "Revenir à la file" keeps (ux §19;
// src/submissions.ts `submissionHref`). `?approuver=<variant>` is the catalog's editor coming back
// with the variant it prepared for this proposal (slice 4c): while the proposal waits for Studio,
// with its version, and the viewer may decide, the page reads that variant (getStudioCatalogEntry)
// and opens the approval with it chosen when it's a published variant of the proposal's category
// (or one of its subcategories), or saying why it can't be (./steps.ts preparedOf, preparedForm); a
// proposal that doesn't wait for Studio says the variant stays in the catalog, unless its decision
// names that variant. The browser then drops `?approuver=` from the address (./flow.tsx), so a
// reload opens the proposal as it is.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session; a proposal the API doesn't show answers as missing
// (T7). When the overview can't say what the viewer's roles are, the actions are offered and the API
// decides (docs/plans/stage-1-web.md, "The rail").
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogEntryBody, type CategoryListBody, type ProposalBody } from "../../../../src/api.ts";
import { decidable, idOf, withinCategory } from "../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { pickProposal } from "../../../../src/proposal-pick.ts";
import { allows } from "../../../../src/roles.ts";
import { describedNow, filtersOf, queueHref, submissionHref } from "../../../../src/submissions.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { ProposalFlow } from "./flow.tsx";
import { preparedForm, preparedOf, type ProposalState } from "./steps.ts";

export const metadata: Metadata = { title: t("catalog.proposal.pageTitle") };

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
  const filters = filtersOf(query, "file");
  const preparedId = idOf(query["approuver"]);
  const back = queueHref(filters);
  const section = t("catalog.section");
  const proposalId = idOf(id);
  const mock = await mockCookie();
  const [result, categories, roles, badge] = await Promise.all([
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
    environmentBadge(),
  ]);

  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (result !== null && !result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="getStudioCatalogProposal" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  // An id Studio wouldn't send, or a proposal the API doesn't show: missing, whichever it is (T7).
  if (result === null || (!result.ok && result.kind === "error" && result.error.code === "NOT_FOUND")) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("catalog.proposal.notFoundTitle")} />
        <StatusPanel tone="neutral" title={t("catalog.proposal.notFoundTitle")}>
          <p>{t("catalog.proposal.notFound")}</p>
          <Link className="link-button" href={back} prefetch={false}>
            {t("catalog.proposal.back")}
          </Link>
        </StatusPanel>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("catalog.proposal.unavailableTitle")} />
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
          <div className="actions-row">
            <Link className="link-button" href={submissionHref({ source: "shop", id }, filters)} prefetch={false}>
              {t("common.retry")}
            </Link>
            <Link className="link-button" href={back} prefetch={false}>
              {t("catalog.proposal.back")}
            </Link>
          </div>
        </StatusPanel>
      </>
    );
  }

  // The proposal goes to its steps in the browser with the contract's fields alone (T9).
  const proposal = pickProposal(result.data);
  const canDecide = roles === null || allows(roles, "decideCatalogSubmission");
  let initial: ProposalState | undefined;
  let preparedLeft: string | undefined;
  if (preparedId !== null && !decidable(proposal.status)) {
    // A decision that names the variant says it already; another says it stays in the catalog.
    if (proposal.variant?.id !== preparedId) preparedLeft = preparedId;
  } else if (preparedId !== null && proposal.version !== undefined && canDecide) {
    const read = await call<CatalogEntryBody>("getStudioCatalogEntry", {
      method: "get",
      path: `/v1/studio/catalog-entries/${encodeURIComponent(preparedId)}`,
      token: session.access_token,
      mock,
    });
    const tree = categories.ok ? categories.data.items : null;
    const root = describedNow(proposal).category_id;
    const prepared = preparedOf(preparedId, read, (category) => withinCategory(tree, root, category));
    if (prepared === "ended") redirect("/deconnexion?motif=session");
    if ("refused" in prepared) {
      return (
        <>
          <PageHead section={section} badge={badge} title={t("refused.title")} />
          <Refused operation="getStudioCatalogEntry" scope="page" roles={roles} reference={prepared.refused} />
        </>
      );
    }
    initial = preparedForm(proposal.id, proposal.version, prepared);
  }
  const known = categories.ok ? new Map(categories.data.items.map((c) => [c.id, c.name])) : null;
  const category =
    known === null
      ? proposal.proposed.category_id
      : (known.get(proposal.proposed.category_id) ?? t("catalog.proposal.categoryUnknown"));
  return (
    <ProposalFlow
      proposal={proposal}
      category={category}
      categoriesAvailable={known !== null}
      badge={badge}
      roles={roles}
      now={result.answeredAt ?? null}
      back={back}
      filters={filters}
      canDecide={canDecide}
      initial={initial}
      preparedLeft={preparedLeft}
    />
  );
}
