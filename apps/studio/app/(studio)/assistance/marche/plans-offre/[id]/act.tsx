// The page of one act on a plan (S06; spec §12, §19; ux §20; studio §14.1; FQ143; A14; T1, T6, T7, T34, T35, T36, T38),
// from the plan's page: the plan is read, what the act does is said, from that read, and the reason and its button are
// in ./flow.tsx. A plan that no longer takes the act says why and leads back. Another role than an administrator's
// gets the refused state.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import {
  actsOf,
  isBeforeEnd,
  isRunning,
  keptKey,
  planActHref,
  planHref,
  planListOf,
  type Plan,
  type PlanAct,
} from "../../../../../../src/plans.ts";
import { cursorIn } from "../../../../../../src/review-reports.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t, type StringKey } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { AnotherPerson } from "../../../../another-person.tsx";
import { Facts } from "../../../../facts.tsx";
import { Simulation } from "../../../../finances/simulation.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { ActFlow, StillClosed } from "./flow.tsx";
import { readPlan } from "./read.tsx";

export interface ActPageProps {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

export async function ActPage({ act, params, searchParams }: ActPageProps & { readonly act: PlanAct }) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query, mock, roles] = await Promise.all([params, searchParams, mockCookie(), viewerRoles()]);
  if (roles !== null && !allows(roles, "decideStudioCampaign")) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="decideStudioCampaign" scope="page" roles={roles} />
      </>
    );
  }
  const place = [planListOf(query), cursorIn(query)] as const;
  const read = await readPlan(id, {
    token: session.access_token,
    mock,
    roles,
    retry: planActHref(id, act, ...place),
  });
  if (read.plan === null && !read.down) return read.view;
  const back = planHref(id, ...place);
  if (read.plan === null) {
    // The same place as below: an act just recorded is still said when the plan's new read gets no answer. Once the
    // plan is gone, or the role, the page says that alone (above; T6, T7).
    return (
      <ActFlow
        key={id}
        act={act}
        planId={id}
        product={null}
        back={back}
        seen={null}
        effects={null}
        instead={read.view}
      />
    );
  }
  const { plan } = read;
  const product = (
    <>
      <div className="head-line">
        <p>{plan.title}</p>
        <Simulation on={plan.simulated} />
      </div>
      <p>{t("plans.page.shop", { shop: plan.shop, zone: plan.zone })}</p>
    </>
  );
  const possible = actsOf(plan).includes(act);
  // The API refuses it to whoever works at that shop or has a place in the plan (FQ150).
  const yours = possible ? plan.yourPart : null;
  return (
    <ActFlow
      key={id}
      act={act}
      planId={plan.id}
      product={product}
      back={back}
      seen={act === "cancel" ? plan.ifCancelled : null}
      effects={possible && yours === null ? <Effects act={act} plan={plan} /> : null}
      instead={
        possible && yours === null ? null : (
          <>
            <PageHead title={t(`plans.acts.${act}.title`)}>{product}</PageHead>
            {yours === null ? <p>{t(notNow(act, plan))}</p> : <AnotherPerson to="plan" part={yours} />}
          </>
        )
      }
    />
  );
}

/** Why the plan, as read, doesn't take the act. */
function notNow(act: PlanAct, { state }: Plan): StringKey {
  if (state === "cancelled") return "plans.acts.cancelled";
  if (!isRunning(state)) return "plans.acts.decided";
  if (!isBeforeEnd(state)) return "plans.acts.closed";
  return act === "stop" ? "plans.acts.stop.already" : "plans.acts.resume.already";
}

function Effects({ act, plan }: { readonly act: PlanAct; readonly plan: Plan }) {
  const when = (at: string) => formatDateTime(at, { now: plan.serverTime });
  const { state, confirmed, free, closesAt, opensAt, ifCancelled, payment } = plan;
  if (act === "resume") {
    const others = plan.stops.filter((stop) => stop !== "stopped");
    if (others.length > 0) return <StillClosed stops={others} />;
    return (
      <What
        lines={[
          free === 0 ? t("plans.acts.resume.full") : null,
          state === "scheduled"
            ? t("plans.acts.resume.scheduled", { when: when(opensAt) })
            : t("plans.acts.resume.open", { when: when(closesAt) }),
        ]}
      />
    );
  }
  if (act === "stop") {
    return (
      <What
        lines={[
          t(state === "scheduled" ? "plans.acts.stop.nobodyAtOpening" : "plans.acts.stop.nobody"),
          state === "scheduled" ? null : t("plans.acts.stop.paying"),
          confirmed === 0 ? null : t(keptKey(plan)),
          t("plans.acts.stop.again", { when: when(closesAt) }),
        ]}
      />
    );
  }
  const { buyers, pieces, backXof } = ifCancelled ?? { buyers: 0, pieces: 0, backXof: 0 };
  // Those whose payment the partner gave back after the close: they count for the price, and bring nothing more.
  const givenBack = confirmed - pieces;
  return (
    <What
      lines={[
        t("plans.acts.cancel.final"),
        confirmed === 0 ? t("plans.acts.cancel.nobody") : null,
        givenBack === 0
          ? null
          : givenBack === 1
            ? t("plans.acts.cancel.givenBackOne")
            : t("plans.acts.cancel.givenBackMany", { count: String(givenBack) }),
        buyers === 0 ? null : t(givenBack === 0 ? "plans.acts.cancel.back" : "plans.acts.cancel.backOthers"),
        buyers === 0 || payment.feesXof === 0 ? null : t("plans.acts.cancel.fees"),
        // Even when nobody is seen paying: one whose time ran out may still be taken by the partner (T35).
        state === "scheduled" ? null : t("plans.acts.cancel.paying"),
        t("plans.acts.cancel.pieces"),
      ]}
    >
      {confirmed === 0 ? null : (
        <Facts
          facts={[
            { label: t("plans.acts.cancel.buyers"), value: String(buyers), figure: true },
            plan.maxEach === 1 ? null : { label: t("plans.acts.cancel.bought"), value: String(pieces), figure: true },
            { label: t("plans.page.back"), value: formatAmount(backXof), figure: true },
          ]}
        />
      )}
    </What>
  );
}

function What({ lines, children }: { readonly lines: readonly (string | null)[]; readonly children?: ReactNode }) {
  return (
    <section className="stack" aria-labelledby="what-title">
      <h2 id="what-title">{t("plans.acts.what")}</h2>
      {children}
      <ul className="plain-list">{lines.map((line) => (line === null ? null : <li key={line}>{line}</li>))}</ul>
    </section>
  );
}
