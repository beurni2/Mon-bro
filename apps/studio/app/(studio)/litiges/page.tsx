// S04 / Assistance acheteurs (handoff 3's F01 to F03; spec §19, §24, §32; ux §19; T13): find a
// buyer's account by its number's last digits or a reference, masked, then say which case and why
// before it opens (./flow.tsx, ./steps.ts). Litiges is ux §01's destination for it, built for support
// and admin, the roles searchStudioAccounts names. Another role gets the refused state, which the
// API's FORBIDDEN gives too when Studio couldn't tell the roles; a session ended is signed out by the
// search itself.
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { sessionState } from "../../../src/cookies.ts";
import { allows } from "../../../src/roles.ts";
import { t } from "../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../src/viewer.ts";
import { PageHead } from "../head.tsx";
import { Refused } from "../refused.tsx";
import { SupportFlow } from "./flow.tsx";

export const metadata: Metadata = { title: t("support.search.pageTitle") };

export default async function SupportPage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [roles, badge] = await Promise.all([viewerRoles(), environmentBadge()]);
  if (roles !== null && !allows(roles, "searchStudioAccounts")) {
    return (
      <>
        <PageHead section={t("support.section")} badge={badge} title={t("refused.title")} />
        <Refused operation="searchStudioAccounts" scope="page" roles={roles} />
      </>
    );
  }
  return <SupportFlow badge={badge} />;
}
