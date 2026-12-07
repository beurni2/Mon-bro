// The signed-in frame, as handoff 1's F47 draws it: the rail of ux §01's Studio destinations (FQ8's
// default: Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges, Paramètres), each
// with its pictogram, then the page. Stage 0 builds only the overview, under Marchés; the others
// are listed under a visible "Pas encore disponibles", in words rather than a dimmer colour, and
// never as dead links (T49). "Se déconnecter" stays at the rail's foot, which F47 leaves out.
import Link from "next/link";
import type { ReactNode } from "react";

import { t, type StringKey } from "../../src/strings.ts";
import { Icon, type IconName } from "../icons.tsx";
import { Wordmark } from "../wordmark.tsx";
import { signOut } from "./actions.ts";
import { NarrowMenu } from "./menu.tsx";

const LATER: readonly (readonly [StringKey, IconName])[] = [
  ["nav.catalog", "catalog"],
  ["nav.shops", "shops"],
  ["nav.requests", "requests"],
  ["nav.finance", "finance"],
  ["nav.disputes", "disputes"],
  ["nav.settings", "settings"],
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
                <Link href="/" prefetch={false} aria-current="page" className="rail-item">
                  <Icon name="markets" />
                  {t("nav.markets")}
                </Link>
              </li>
            </ul>
            <p id="rail-later" className="rail-later">
              {t("nav.laterTitle")}
            </p>
            <ul aria-labelledby="rail-later">
              {LATER.map(([key, icon]) => (
                <li key={key} className="rail-item later">
                  <Icon name={icon} />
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
