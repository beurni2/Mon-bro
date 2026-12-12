// What S04's account pages read (./page.tsx, ./recuperation/page.tsx, ./suppression/page.tsx): the
// account opened through the operator's own access (getStudioAccount), its fields picked
// (src/support.ts pickAccount, T9), or why it can't be shown: an access that ended (STATE_CONFLICT)
// says to open the account again from the search, with a reason; an access the API doesn't show, or
// an id Studio wouldn't send, answers as missing (T7); a role the page lacks (403) shows the refused
// state and keeps the session; a session the API no longer takes (401) is signed out at /deconnexion.
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type AccountViewBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { t } from "../../../../../src/strings.ts";
import { pickAccount, type OpenedAccount } from "../../../../../src/support.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { accessIdOf } from "./steps.ts";

/** What an account's pages read: the account opened, or why it can't be shown. */
export type AccountRead =
  | { readonly kind: "ok"; readonly opened: OpenedAccount }
  | { readonly kind: "ended" }
  | { readonly kind: "missing" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "unavailable"; readonly reference: string | null };

/** Reads the account through the access `id`, for this page and its request pages. */
export async function readAccount(id: string): Promise<AccountRead> {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const accessId = accessIdOf(id);
  if (accessId === null) return { kind: "missing" };
  const result = await call<AccountViewBody>("getStudioAccount", {
    method: "get",
    path: `/v1/studio/account-accesses/${encodeURIComponent(accessId)}`,
    token: session.access_token,
    mock: await mockCookie(),
  });
  if (result.ok) {
    const opened = pickAccount(result.data);
    return opened === null ? { kind: "unavailable", reference: null } : { kind: "ok", opened };
  }
  if (result.kind === "unreachable") return { kind: "unavailable", reference: null };
  if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
  switch (result.error.code) {
    case "FORBIDDEN":
      return { kind: "refused", reference: result.error.request_id };
    case "STATE_CONFLICT":
      return { kind: "ended" };
    case "NOT_FOUND":
      return { kind: "missing" };
    default:
      return { kind: "unavailable", reference: result.error.request_id };
  }
}

/** The page an account's read gives when it isn't the account: ended, missing, refused or unavailable. */
export async function NotShown({
  read,
  retry,
}: {
  readonly read: Exclude<AccountRead, { readonly kind: "ok" }>;
  readonly retry: string;
}) {
  const section = t("support.section");
  const [roles, badge] = await Promise.all([viewerRoles(), environmentBadge()]);
  const back = (
    <Link className="link-button" href="/litiges" prefetch={false}>
      {t("support.account.back")}
    </Link>
  );
  switch (read.kind) {
    case "refused":
      return (
        <>
          <PageHead section={section} badge={badge} title={t("refused.title")} />
          <Refused operation="getStudioAccount" scope="page" roles={roles} reference={read.reference} />
        </>
      );
    case "ended":
      return (
        <>
          <PageHead section={section} badge={badge} title={t("support.account.endedTitle")} />
          <StatusPanel tone="neutral" title={t("support.account.endedTitle")}>
            <p>{t("support.account.ended")}</p>
            {back}
          </StatusPanel>
        </>
      );
    case "missing":
      return (
        <>
          <PageHead section={section} badge={badge} title={t("support.account.notFoundTitle")} />
          <StatusPanel tone="neutral" title={t("support.account.notFoundTitle")}>
            <p>{t("support.account.notFound")}</p>
            {back}
          </StatusPanel>
        </>
      );
    case "unavailable":
      return (
        <>
          <PageHead section={section} badge={badge} title={t("support.account.unavailableTitle")} />
          <StatusPanel tone="critical" title={t("support.account.unavailableTitle")} role="alert">
            {read.reference === null ? (
              <p>{t("common.unavailable")}</p>
            ) : (
              <>
                <p>{t("common.refusedRequest")}</p>
                <p className="secondary">{t("common.reference", { reference: read.reference })}</p>
              </>
            )}
            <p className="secondary">{t("common.help")}</p>
            <div className="actions-row">
              <Link className="link-button" href={retry} prefetch={false}>
                {t("common.retry")}
              </Link>
              {back}
            </div>
          </StatusPanel>
        </>
      );
  }
}
