// The legal and support pages' places (docs/MILESTONES.md, Stage 0): each page's title, and no text
// until counsel's (FQ22; which pages, FQ28).
import { t, type StringKey } from "../src/strings.ts";

export function LegalPage({ titleKey }: { readonly titleKey: StringKey }) {
  return (
    <main id="contenu" className="legal">
      <h1>{t(titleKey)}</h1>
      <p className="pending">{t("legal.pending")}</p>
      <a href="/">{t("legal.back")}</a>
    </main>
  );
}
