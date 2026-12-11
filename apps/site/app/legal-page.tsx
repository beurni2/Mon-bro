// The legal and support pages' places (docs/MILESTONES.md, Stage 0): each page's title, and no text
// until counsel's (FQ22), or for the support page until the founder names the ways to reach Mon Bro
// (which pages, and what the support page lists: FQ28).
import Link from "next/link";

import { t, type StringKey } from "../src/strings.ts";
import { SiteHeader } from "./site-header.tsx";

export function LegalPage({
  titleKey,
  pendingKey = "legal.pending",
}: {
  readonly titleKey: StringKey;
  readonly pendingKey?: StringKey;
}) {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="legal">
        <h1>{t(titleKey)}</h1>
        <p className="pending">{t(pendingKey)}</p>
        <Link href="/">{t("legal.back")}</Link>
      </main>
    </>
  );
}
