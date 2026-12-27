// One plan read for its page and for the page of each act on it (S06; spec §19, §32; T6, T7, T9): the plan, or what
// stands in its place. A session the API no longer takes (401) is signed out at /deconnexion; a role it refuses gets
// the refused state; a plan it doesn't show, or an id Studio wouldn't send, is missing.
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { call, type PlanBody } from "../../../../../../src/api.ts";
import { pickPlan, type Plan } from "../../../../../../src/plans.ts";
import { idOf } from "../../../../../../src/reading.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";

type Read =
  | { readonly plan: Plan }
  /** `down`: the plan may well be there, but no answer Studio can show came. */
  | { readonly plan: null; readonly down: boolean; readonly view: ReactNode };

export async function readPlan(
  id: string,
  {
    token,
    mock,
    roles,
    retry,
  }: {
    readonly token: string;
    readonly mock: string | undefined;
    readonly roles: readonly StudioRole[] | null;
    /** The page that reads it, to try again. */
    readonly retry: string;
  },
): Promise<Read> {
  const planId = idOf(id);
  const result =
    planId === null
      ? null
      : await call<PlanBody>("getStudioCampaign", {
          method: "get",
          path: `/v1/studio/campaigns/${encodeURIComponent(planId)}`,
          token,
          mock,
        });
  const refusal = result !== null && !result.ok && result.kind === "error" ? result.error : null;
  if (refusal?.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
  if (refusal?.code === "FORBIDDEN") {
    const view = (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="getStudioCampaign" scope="page" roles={roles} reference={refusal.request_id} />
      </>
    );
    return { plan: null, down: false, view };
  }
  if (result === null || refusal?.code === "NOT_FOUND") {
    const view = (
      <PageHead title={t("plans.page.notFoundTitle")}>
        <p>{t("plans.page.notFound")}</p>
      </PageHead>
    );
    return { plan: null, down: false, view };
  }
  const plan = result.ok ? pickPlan(result.data) : null;
  if (plan !== null) return { plan };
  const view = (
    <>
      <PageHead title={t("plans.page.pageTitle")} />
      <StatusPanel tone="critical" title={t("plans.page.unavailableTitle")} role="alert">
        {refusal === null ? (
          <p>{t("common.unavailable")}</p>
        ) : (
          <>
            <p>{t("common.refusedRequest")}</p>
            <p className="secondary">{t("common.reference", { reference: refusal.request_id })}</p>
          </>
        )}
        <p className="secondary">{t("common.help")}</p>
        <Link className="link-button" href={retry} prefetch={false}>
          {t("common.retry")}
        </Link>
      </StatusPanel>
    </>
  );
  return { plan: null, down: true, view };
}
