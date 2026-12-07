import type { Metadata } from "next";

import { t } from "../../src/strings.ts";
import { LegalPage } from "../legal-page.tsx";

export const metadata: Metadata = { title: t("legal.privacy.title") };

export default function Page() {
  return <LegalPage titleKey="legal.privacy.title" />;
}
