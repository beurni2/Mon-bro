// S04 / Récupération ou suppression for a lost or recycled number (handoff 3's F05, its D1: the case's
// own; spec §32): revoke the account's sessions, record the recovery (../request-page.tsx).
import type { Metadata } from "next";

import { t } from "../../../../../../src/strings.ts";
import { RequestPage } from "../request-page.tsx";

export const metadata: Metadata = { title: t("support.request.recoveryTitle") };

export default async function RecoveryPage({ params }: { readonly params: Promise<{ readonly access: string }> }) {
  const { access } = await params;
  return <RequestPage access={access} request="recovery" />;
}
