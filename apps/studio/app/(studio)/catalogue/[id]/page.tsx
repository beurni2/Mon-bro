// S02 / Variantes manquantes (handoff 1's F50; handoff 2's F33, F34; spec §6, §19; ux §01, §19, §27):
// one proposed product as Studio examines it, read with getStudioCatalogProposal so a link opens it
// directly with its queue behind it (ux §01), then its steps (./flow.tsx): accept it as a new
// variant, match it to an existing one, or reject it with the reason the shop reads (FQ33), and the
// decision recorded. Its category is named from the catalog's list (the contract's listCategories);
// when it can't be read, the proposal shows its id under a notice saying why. `?file=<status>` is
// the queue's filter the proposal was opened from, which "Revenir à la file" keeps (ux §19).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session; a proposal the API doesn't show answers as missing
// (T7). When the overview can't say what the viewer's roles are, the actions are offered and the API
// decides (docs/plans/stage-1-web.md, "The rail").
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CategoryListBody, type ProposalBody } from "../../../../src/api.ts";
import { idOf, statusOf } from "../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { ProposalFlow } from "./flow.tsx";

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
  const filter = statusOf((await searchParams)["file"]);
  const back = filter === null ? "/catalogue" : `/catalogue?statut=${filter}`;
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
            <Link
              className="link-button"
              href={`/catalogue/${encodeURIComponent(id)}${filter === null ? "" : `?file=${filter}`}`}
              prefetch={false}
            >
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

  const proposal = result.data;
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
      canDecide={roles === null || allows(roles, "decideCatalogProposal")}
    />
  );
}
