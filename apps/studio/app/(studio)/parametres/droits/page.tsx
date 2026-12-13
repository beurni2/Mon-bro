// S14 / Droits (handoff 1's F55; spec §19, §32; T13): Studio's operators, masked: the name, the
// number's last two digits, the roles, whether the second factor is enrolled, and the last
// sign-in. Read-only: roles are granted and withdrawn by the repository's `ops` workflow for now,
// so F55's edit controls ("Enregistrer les droits", "Retirer l'accès"), its "Portée" column, its
// checklist of an operator's rights and its "Accès financiers" panel have no data in the contract
// and are left out (docs/plans/stage-1-web.md, slice 4's known differences).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// (403) shows the refused state and keeps the session (F47).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type StaffListBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { roleNames } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { maskedPhone } from "../../../../src/verification.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";

export const metadata: Metadata = { title: t("team.title") };

export default async function TeamPage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<StaffListBody>("listStudioStaff", { method: "get", path: "/v1/studio/staff", token, mock }),
    viewerRoles(),
  ]);
  const badge = await environmentBadge();

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={t("team.section")} badge={badge} title={t("refused.title")} />
        <Refused operation="listStudioStaff" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead section={t("team.section")} badge={badge} title={t("team.title")} />
        <StatusPanel tone="critical" title={t("team.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href="/parametres/droits" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const answeredAt = result.answeredAt;
  const { items } = result.data;
  return (
    <>
      <PageHead section={t("team.section")} badge={badge} title={t("team.title")}>
        <p className="secondary">{t("team.subtitle")}</p>
        {answeredAt === undefined ? null : (
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}
          </p>
        )}
      </PageHead>
      {items.length === 0 ? (
        <p className="card">{t("team.empty")}</p>
      ) : (
        <table className="datatable team" role="table">
          <caption className="visually-hidden">{t("team.caption")}</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("team.person")}
              </th>
              <th scope="col" role="columnheader">
                {t("team.phone")}
              </th>
              <th scope="col" role="columnheader">
                {t("team.roles")}
              </th>
              <th scope="col" role="columnheader">
                {t("team.secondFactor")}
              </th>
              <th scope="col" role="columnheader">
                {t("team.lastSignIn")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {/* Keyed by place, not by the operator's account id, which would reach the browser in the
                page's React payload (T9): the list is read once and never reordered here. */}
            {items.map((member, place) => (
              <tr key={place} role="row">
                <th scope="row" role="rowheader">
                  {member.display_name ?? t("team.unnamed")}
                </th>
                <td role="cell" data-label={t("team.phone")}>
                  {maskedPhone(member.phone_suffix)}
                </td>
                <td role="cell" data-label={t("team.roles")}>
                  {roleNames(member.roles)}
                </td>
                <td role="cell" data-label={t("team.secondFactor")}>
                  {t(member.second_factor_enrolled ? "team.enrolled" : "team.notEnrolled")}
                </td>
                <td role="cell" data-label={t("team.lastSignIn")}>
                  {member.last_signed_in_at === undefined
                    ? t("team.never")
                    : formatDateTime(member.last_signed_in_at, { now: answeredAt ?? member.last_signed_in_at })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <section className="card" aria-labelledby="granted">
        <h2 id="granted">{t("team.grantedTitle")}</h2>
        <p>{t("team.granted")}</p>
        <p className="secondary">{t("team.masked")}</p>
      </section>
    </>
  );
}
