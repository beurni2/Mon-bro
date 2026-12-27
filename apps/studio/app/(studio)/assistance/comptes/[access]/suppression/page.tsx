// S04 / Récupération ou suppression for a deletion request (spec §32): record the request; processing
// it comes with Stage 8 (../request-page.tsx).
import type { Metadata } from "next";

import { t } from "../../../../../../src/page-strings.ts";
import { RequestPage } from "../request-page.tsx";

export const metadata: Metadata = { title: t("support.request.deletionTitle") };

export default async function DeletionPage({ params }: { readonly params: Promise<{ readonly access: string }> }) {
  const { access } = await params;
  return <RequestPage access={access} request="deletion" />;
}
