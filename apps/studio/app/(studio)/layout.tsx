// The signed-in frame: the rail of ux §01's Studio destinations (FQ8's default: Marchés, Catalogue,
// Boutiques, Demandes et offres, Finances, Litiges, Paramètres) and the page. Stage 0 builds only
// the overview, under Marchés; the others are listed as not yet available, never as dead links.
import type { ReactNode } from "react";

import { t, type StringKey } from "../../src/strings.ts";
import { Wordmark } from "../wordmark.tsx";
import { signOut } from "./actions.ts";

const LATER: readonly StringKey[] = [
  "nav.catalog",
  "nav.shops",
  "nav.requests",
  "nav.finance",
  "nav.disputes",
  "nav.settings",
];

export default function StudioLayout({ children }: { readonly children: ReactNode }) {
  return (
    <div className="studio">
      <header className="rail">
        <div>
          <Wordmark tone="cream" />
          <p className="rail-product">{t("app.name")}</p>
        </div>
        <nav aria-label={t("nav.label")}>
          <ul>
            <li>
              <a href="/" aria-current="page">
                {t("nav.markets")}
              </a>
            </li>
            {LATER.map((key) => (
              <li key={key}>
                <span className="later">
                  {t(key)}
                  <span className="visually-hidden">{`, ${t("nav.later")}`}</span>
                </span>
              </li>
            ))}
          </ul>
        </nav>
        <form action={signOut} className="rail-foot">
          <button type="submit" className="text-button">
            {t("nav.signOut")}
          </button>
        </form>
      </header>
      <main id="contenu" className="content">
        {children}
      </main>
    </div>
  );
}
