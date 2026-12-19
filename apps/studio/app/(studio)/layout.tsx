// The signed-in frame, as handoff 1's F47 draws it: the rail of ux §01's Studio destinations (FQ8's
// default: Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges, Paramètres), each
// with its pictogram, then the page. Stage 0 builds only the overview, under Marchés; the others
// are listed under a visible "Pas encore disponibles", in words rather than a dimmer colour, and
// never as dead links (T49). "Se déconnecter" stays at the rail's foot, which F47 leaves out.
// Stage 1 adds Géographie under Marchés, Catalogue, Boutiques and Paramètres (./rail.tsx), Stage 2
// Demandes et offres (S05's reported requests) and Litiges (S04), and Stage 2A S13's pages under
// Marchés and S14's AI pages under Paramètres, for the roles that may read them: the roles come from
// the overview (src/viewer.ts), which the rail waits for on its own, so the page and its skeleton
// never wait for the rail.
import { Suspense, type ReactNode } from "react";

import { allows, settingsPage } from "../../src/roles.ts";
import { t, type StringKey } from "../../src/strings.ts";
import { viewerRoles } from "../../src/viewer.ts";
import { Icon, type IconName } from "../icons.tsx";
import { Wordmark } from "../wordmark.tsx";
import { signOut } from "./actions.ts";
import { NarrowMenu } from "./menu.tsx";
import { RailLinks } from "./rail.tsx";

const LATER: readonly (readonly [StringKey, IconName])[] = [["nav.finance", "finance"]];

/** The built destinations, once the viewer's roles are known. */
async function KnownRailLinks() {
  // Roles the overview couldn't give show every built destination: each page's own answer decides
  // (docs/plans/stage-1-web.md, "The rail").
  const roles = await viewerRoles();
  return (
    <RailLinks
      geography={roles === null || allows(roles, "listStudioLocalities")}
      aiUsage={roles === null || allows(roles, "getStudioAiUsage")}
      unmet={roles === null || allows(roles, "listStudioUnmetSearches")}
      measures={roles === null || allows(roles, "getStudioCatalogMeasures")}
      catalog={roles === null || allows(roles, "listStudioCatalogSubmissions")}
      shops={roles === null || allows(roles, "listStudioVerifications")}
      requests={roles === null || allows(roles, "listStudioIntentReports")}
      support={roles === null || allows(roles, "searchStudioAccounts")}
      switches={roles === null || allows(roles, "listFeatureSwitches")}
      aiModels={roles === null || allows(roles, "getStudioAiModels")}
      aiBudget={roles === null || allows(roles, "getStudioAiBudget")}
      team={roles === null || allows(roles, "listStudioStaff")}
      settings={settingsPage(roles)}
    />
  );
}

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
            <Suspense
              fallback={
                <RailLinks
                  geography={false}
                  aiUsage={false}
                  unmet={false}
                  measures={false}
                  catalog={false}
                  shops={false}
                  requests={false}
                  support={false}
                  switches={false}
                  aiModels={false}
                  aiBudget={false}
                  team={false}
                  settings="/parametres"
                />
              }
            >
              <KnownRailLinks />
            </Suspense>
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
