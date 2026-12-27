// S03 / Nouvelle adresse (spec §18, §19; ux §19; FQ146): an address its shop added once its file was sent,
// as Studio examines it (getStudioBranchCheck): its shop, with where that file stands, what the shop says of
// the address, its photos and documents, the history; and Studio's decision on it alone, taken as a shop's
// is (../../[id]/flow.tsx, ../../[id]/record.tsx), without a restriction. An address judged with its shop's
// file, or not sent yet, answers as missing, as one the API doesn't show (T7). Support reads it without
// the actions or the documents (spec §32).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session. When the overview can't say what the viewer's roles are,
// the actions are offered and the API decides (docs/plans/stage-1-web.md, "The rail").
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type BranchCheckBody } from "../../../../../src/api.ts";
import { checkHref, placeInChecks } from "../../../../../src/branch-checks.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { branchName, EVERY_SHOP, shopHref } from "../../../../../src/shops.ts";
import { t } from "../../../../../src/page-strings.ts";
import { decidable, maskedPhone, submittedAt } from "../../../../../src/verification.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Facts, Lines } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Hours } from "../../../hours.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { VerificationFlow } from "../../[id]/flow.tsx";
import { Answered, branchFile, dates, Evidence, isDecided, VerificationHistory } from "../../[id]/record.tsx";
import { idOf } from "../../[id]/steps.ts";

export const metadata: Metadata = { title: t("branchCheck.page.title") };

export default async function BranchCheckPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly branch: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const { branch: named } = await params;
  const at = placeInChecks(await searchParams);
  const id = idOf(named);
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    id === null
      ? null
      : call<BranchCheckBody>("getStudioBranchCheck", {
          method: "get",
          path: `/v1/studio/branch-checks/${encodeURIComponent(id)}`,
          token: session.access_token,
          mock,
        }),
    viewerRoles(),
  ]);
  const error = result?.ok === false && result.kind === "error" ? result.error : null;
  if (error?.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
  if (error?.code === "FORBIDDEN") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="getStudioBranchCheck" scope="page" roles={roles} reference={error.request_id} />
      </>
    );
  }
  // An id Studio wouldn't send, or an address the API doesn't show: missing, whichever it is (T7).
  if (result === null || error?.code === "NOT_FOUND") {
    return (
      <PageHead title={t("branchCheck.page.notFoundTitle")}>
        <p>{t("branchCheck.page.notFound")}</p>
      </PageHead>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={t("branchCheck.page.title")} />
        <StatusPanel tone="critical" title={t("branchCheck.page.unavailableTitle")} role="alert">
          {error === null ? (
            <p>{t("common.unavailable")}</p>
          ) : (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: error.request_id })}</p>
            </>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={checkHref(named, at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const check = result.data;
  const { branch, merchant, note, requested_items: asked } = check;
  const file = branchFile(check);
  const when = dates(check.server_time);
  const waiting = decidable(file.status);
  const sent = submittedAt(check.history);
  return (
    <VerificationFlow
      record={{
        id: branch.id,
        version: check.version,
        branch: { shop: merchant.verification_status },
        waiting,
        decided: isDecided(file.status),
        canDecide: roles === null || allows(roles, "decideBranchCheck"),
        scope: branchName(branch),
        several: false,
        plansChecked: true,
        moneyWaits: false,
        naming: null,
      }}
      head={
        <PageHead title={branchName(branch)}>
          <div className="head-line">
            <p className="badge">{t(`verification.status.${file.status}`)}</p>
          </div>
          {isDecided(file.status) || sent === null ? null : <p>{t("branchCheck.page.sentOn", { time: when(sent) })}</p>}
          <p className="secondary">{t("common.refreshed", { time: when(check.server_time) })}</p>
        </PageHead>
      }
      goneHead={<PageHead title={t("branchCheck.page.title")} />}
      main={
        <>
          <section className="stack" aria-labelledby="info-title">
            <h2 id="info-title">{t("branchCheck.page.infoTitle")}</h2>
            <Facts
              facts={[
                {
                  label: t("branchCheck.page.shop"),
                  value: (
                    <Link href={shopHref(merchant.id, EVERY_SHOP)} prefetch={false}>
                      {merchant.business_name}
                    </Link>
                  ),
                },
                {
                  label: t("branchCheck.page.shopFile"),
                  value: t(`verification.status.${merchant.verification_status}`),
                },
                { label: t("verification.dossier.phone"), value: maskedPhone(merchant.business_phone_suffix) },
                { label: t("shops.page.locality"), value: branch.locality.name },
                { label: t("verification.dossier.address"), value: branch.address },
                branch.landmark === undefined
                  ? null
                  : { label: t("verification.dossier.landmark"), value: branch.landmark },
                { label: t("verification.dossier.hours"), value: <Hours hours={branch.hours} /> },
                // Sent again: what Studio had asked for, to look at first.
                waiting && asked.length > 0
                  ? {
                      label: t("verification.decide.asked"),
                      value: <Lines lines={asked.map((item) => t(`verification.item.${item}`))} />,
                    }
                  : null,
                note === undefined
                  ? null
                  : {
                      label: t("verification.dossier.note"),
                      value: <span className="kept-text">{note}</span>,
                      long: true,
                    },
                { label: t("shops.page.id"), value: <span className="reference">{branch.id}</span> },
              ]}
            />
          </section>
          <Evidence file={file} canRead={roles === null || allows(roles, "createDocumentReadUrl")} when={when} />
        </>
      }
      history={<VerificationHistory file={file} when={when} />}
      outcome={<Answered file={file} when={when} />}
    />
  );
}
