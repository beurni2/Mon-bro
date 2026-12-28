// S07 / Décider: an administrator decides a case about what a shop supplied (spec §17, §32; ux §19; studio §8.2;
// FQ71, FQ125, FQ128; T6, T7, T9, T14, T38), from the case's page. The case is read (getStudioSupportCase), then, while
// a decision is open, the preview of what each end would move is asked for here, since it changes nothing
// (previewStudioCaseDecision); the choices and the steps are in ./flow.tsx. Beside them, what each side wrote:
// neither reads the other's, and the decision is made on both.
// A session the API no longer takes (401) is signed out at /deconnexion; another role gets the refused state; a case
// the API doesn't show, or an id Studio wouldn't send, is missing (T7).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CaseDecisionPreviewBody, type SupportCaseBody } from "../../../../../../src/api.ts";
import { offersOf, pickPreview, type Preview } from "../../../../../../src/case-decision.ts";
import {
  pickCase,
  readerOf,
  shopAnswer,
  simulatedCase,
  waitingDecision,
  type SupportCase,
} from "../../../../../../src/cases.ts";
import { secondsLeft } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { idOf } from "../../../../../../src/reading.ts";
import { allows } from "../../../../../../src/roles.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import { Facts } from "../../../../facts.tsx";
import { Simulation } from "../../../../finances/simulation.tsx";
import { PageHead } from "../../../../head.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { caseHref, cursorOf, decideHref, filterOf } from "../../filter.ts";
import { History } from "../history.tsx";
import { counterFact, ProofsSection, ShopSection, shopSays } from "../money.tsx";
import { Appeal, Statement } from "../said.tsx";
import { CaseOfYours } from "../yours.tsx";
import { DecideFlow, type Asked, type Closed } from "./flow.tsx";

export const metadata: Metadata = { title: t("cases.decide.pageTitle") };

type When = (at: string) => string;

/** The page refused, for want of the role. */
async function refusedPage(reference?: string) {
  return (
    <>
      <PageHead title={t("refused.title")} />
      <Refused
        operation="previewStudioCaseDecision"
        scope="page"
        roles={await viewerRoles()}
        {...(reference === undefined ? {} : { reference })}
      />
    </>
  );
}

const NotFound = () => (
  <PageHead title={t("cases.case.notFoundTitle")}>
    <p>{t("cases.case.notFound")}</p>
  </PageHead>
);

export default async function DecidePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query, mock, roles] = await Promise.all([params, searchParams, mockCookie(), viewerRoles()]);
  const token = session.access_token;
  const caseId = idOf(id);
  if (roles !== null && !allows(roles, "previewStudioCaseDecision")) return refusedPage();
  if (caseId === null) return <NotFound />;
  const path = `/v1/studio/support-cases/${encodeURIComponent(caseId)}`;
  const result = await call<SupportCaseBody>("getStudioSupportCase", { method: "get", path, token, mock });
  if (!result.ok && result.kind === "error") {
    const { code, request_id: reference } = result.error;
    if (code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (code === "FORBIDDEN") return refusedPage(reference);
    if (code === "NOT_FOUND") return <NotFound />;
  }
  const c = result.ok ? pickCase(result.data) : null;
  const place = [filterOf(query), cursorOf(query)] as const;
  const goneHead = <PageHead title={t("cases.decide.pageTitle")} />;
  const back = caseHref(caseId, ...place);
  if (c === null) {
    return (
      <DecideFlow
        // The same place as below: a decision just made is still said, whatever the case's new read gives.
        key={caseId}
        caseId={caseId}
        version={1}
        handedOver={false}
        uncollected={false}
        back={back}
        head={goneHead}
        goneHead={goneHead}
        record={null}
        asked={null}
        closed={null}
        unavailable={
          <>
            <PageHead title={t("cases.decide.pageTitle")} />
            <StatusPanel tone="critical" title={t("cases.case.unavailableTitle")} role="alert" titleId="result-title">
              {!result.ok && result.kind === "error" ? (
                <>
                  <p>{t("common.refusedRequest")}</p>
                  <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
                </>
              ) : (
                <p>{t("common.unavailable")}</p>
              )}
              <p className="secondary">{t("common.help")}</p>
              <Link className="link-button" href={decideHref(caseId, ...place)} prefetch={false}>
                {t("common.retry")}
              </Link>
            </StatusPanel>
          </>
        }
      />
    );
  }
  const when: When = (at) => formatDateTime(at, { now: c.serverTime });
  let preview: Preview | null = null;
  let closed: Closed | null = closedBy(c);
  // What was decided is read by everyone; what's still to decide is another person's (FQ150), and isn't even asked for.
  if (closed === null && c.yourPart !== null)
    return <CaseOfYours title={t("cases.decide.pageTitle")} part={c.yourPart} back={back} />;
  if (closed === null) {
    const asked = await call<CaseDecisionPreviewBody>("previewStudioCaseDecision", {
      method: "post",
      path: `${path}/decision-previews`,
      token,
      mock,
    });
    if (asked.ok) preview = pickPreview(asked.data, c.id);
    else if (asked.kind === "error") {
      const { code, request_id: reference } = asked.error;
      if (code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
      if (code === "FORBIDDEN") return refusedPage(reference);
      if (code === "NOT_FOUND") return <NotFound />;
      // Decided between the two reads, or another case's to decide.
      closed = code === "STATE_CONFLICT" ? { kind: "nothing" } : { kind: "unread", reference };
    }
    if (preview === null && closed === null) closed = { kind: "unread", reference: null };
  }
  const contested = c.state === "appealed";
  const asked = preview === null ? null : askedOf(preview, c, contested, when);
  // Nothing to choose until the shop was asked and had its time (FQ135).
  if (asked !== null && asked.offers.length === 0) {
    closed = asked.notYet === null ? { kind: "nothing" } : { kind: "notYet", words: asked.notYet };
  }
  return (
    <DecideFlow
      // Another case's page starts anew: the state of one never stands on another.
      key={caseId}
      caseId={c.id}
      version={c.version}
      handedOver={c.money?.sale?.collectedAt != null}
      uncollected={uncollectedOf(c)}
      back={back}
      asked={asked}
      closed={closed}
      goneHead={goneHead}
      head={
        <PageHead title={t("cases.decide.pageTitle")}>
          <div className="head-line">
            <p className="reference">{t("cases.case.title", { reference: c.reference })}</p>
            <Simulation on={simulatedCase(c)} />
          </div>
          <p className="secondary">{t("common.refreshed", { time: when(c.serverTime) })}</p>
        </PageHead>
      }
      record={<Sides c={c} contested={contested} when={when} />}
    />
  );
}

/** Whether it's about a purchase nobody collected (FQ135): its money goes back or nothing is decided, and its buyer isn't
 * written to. */
const uncollectedOf = (c: SupportCase): boolean => c.kind === "purchase_not_collected";

/** Why the case has nothing to decide now; null while it has. */
function closedBy(c: SupportCase): Closed | null {
  if (c.canDecide) return null;
  if (waitingDecision(c) !== null) return { kind: "waits" };
  // One that ended by itself has no decision to read.
  return { kind: c.state === "resolved" && c.resolution !== null ? "decided" : "nothing" };
}

function askedOf(preview: Preview, c: SupportCase, contested: boolean, when: When): Asked {
  const question = c.shop?.question ?? null;
  const answerBy = question?.answerBy ?? null;
  const uncollected = uncollectedOf(c);
  const its = uncollected ? "cases.decide.uncollected" : "cases.decide";
  return {
    id: preview.id,
    offers: offersOf(
      preview,
      { sale: c.money?.sale ?? null, holdsShare: c.money?.holdsShare ?? null },
      contested,
      uncollected,
    ),
    notYet:
      preview.givenBackWaitsFor === null
        ? null
        : preview.givenBackWaitsFor === "shop_question"
          ? t(question === null ? `${its}.askFirst` : `${its}.askAgain`)
          : answerBy === null
            ? t(`${its}.waitForShop`)
            : t(`${its}.waitForShopUntil`, { when: when(answerBy) }),
    seconds: secondsLeft({ expires_at: preview.expiresAt, server_time: preview.serverTime }),
  };
}

/** What the decision is made on: the product, what the buyer reports and wrote, what the shop answered, and whatever
 * else was written in the case, each side's later words and the team's notes among it. */
function Sides({ c, contested, when }: { readonly c: SupportCase; readonly contested: boolean; readonly when: When }) {
  const { money, shop, appeal } = c;
  const sale = money?.sale ?? null;
  const problem = money?.problem ?? null;
  const answer = shop === null ? null : shopAnswer(shop, c.history);
  return (
    <>
      <Facts
        facts={[
          problem === null
            ? null
            : {
                label: t("cases.money.problem"),
                value: <span className="strong">{t(`cases.problem.${problem}`)}</span>,
              },
          sale === null ? null : { label: t("payments.page.product"), value: sale.product },
          sale === null ? null : { label: t("payments.page.shop"), value: `${sale.place.shop} · ${sale.place.zone}` },
          sale?.collectedAt == null ? null : { label: t("payments.page.collected"), value: when(sale.collectedAt) },
          money === null ? null : counterFact(money),
        ]}
      />
      {c.statement === null ? null : <Statement c={c} statement={c.statement} when={when} />}
      {contested && appeal !== null ? (
        <Appeal
          title={t("cases.case.appealTitle")}
          id="appeal-title"
          appeal={appeal}
          changed={false}
          // Its answer is what's being written here: nobody else is waited for.
          answered
          when={when}
        />
      ) : null}
      {shop === null || !shopSays(shop) ? null : <ShopSection shop={shop} answer={answer} when={when} />}
      {c.proofs.length === 0 ? null : <ProofsSection proofs={c.proofs} attachHref={null} when={when} />}
      <History c={c} answer={answer} reader={readerOf(c)} when={when} written />
    </>
  );
}
