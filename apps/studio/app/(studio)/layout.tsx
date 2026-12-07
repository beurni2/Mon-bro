// The signed-in frame: the rail of ux §01's Studio destinations (FQ8's default: Marchés, Catalogue,
// Boutiques, Demandes et offres, Finances, Litiges, Paramètres) and the page. Stage 0 builds only
// the overview, under Marchés; the others are listed under a visible "Pas encore disponibles", in
// words rather than a dimmer colour, and never as dead links (T49).
import Link from "next/link";
import type { ReactNode } from "react";

import { t, type StringKey } from "../../src/strings.ts";
import { Wordmark } from "../wordmark.tsx";
import { signOut } from "./actions.ts";
import { NarrowMenu } from "./menu.tsx";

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
      <header className="frame">
        <NarrowMenu brand={<Wordmark />} label={t("nav.menu")}>
          <div className="rail-brand">
            <Wordmark tone="cream" />
            <p className="rail-product">{t("app.name")}</p>
          </div>
          <nav aria-label={t("nav.label")}>
            <ul>
              <li>
                <Link href="/" prefetch={false} aria-current="page">
                  {t("nav.markets")}
                </Link>
              </li>
            </ul>
            <p id="rail-later" className="rail-later">
              {t("nav.laterTitle")}
            </p>
            <ul aria-labelledby="rail-later">
              {LATER.map((key) => (
                <li key={key} className="later">
                  {t(key)}
                </li>
              ))}
            </ul>
          </nav>
          <form action={signOut} className="rail-foot">
            <button type="submit" className="text-button">
              {t("nav.signOut")}
            </button>
          </form>
        </NarrowMenu>
      </header>
      <main id="contenu" className="content">
        {children}
      </main>
    </div>
  );
}
