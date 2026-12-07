import type { Metadata } from "next";

import { t } from "../../src/strings.ts";
import { LegalPage } from "../legal-page.tsx";

export const metadata: Metadata = { title: t("legal.help.title") };

export default function Page() {
  return <LegalPage titleKey="legal.help.title" pendingKey="legal.help.pending" />;
}
