// The signed-in frame, as handoff 1's F47 draws it: the rail of ux §01's Studio destinations (FQ8's
// default: Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges, Paramètres), each
// with its pictogram, then the page. Stage 0 builds only the overview, under Marchés; the others
// are listed under a visible "Pas encore disponibles", in words rather than a dimmer colour, and
// never as dead links (T49). Who is signed in stands at the rail's foot, as every frame draws it,
// over "Se déconnecter", which they leave out; below 960 points, at the page's foot (./viewer-access.tsx).
// Stage 1 adds Catalogue, Boutiques and Paramètres (./rail.tsx), Stage 2 Demandes et offres (S05's
// reported requests) and Litiges (S04), each for the roles that may read it. A destination's own
// pages are tabs above each page's title (./destination-tabs.tsx; handoff 4's part 2 notes), not
// links under the rail. The roles come from the overview (src/viewer.ts), asked once; the rail and
// the tabs wait for them on their own, so the page and its skeleton never do.
import { Suspense, type ReactNode } from "react";

import { settingsPage } from "../../src/destinations.ts";
import { allows, knownRoles } from "../../src/roles.ts";
import { t, type StringKey } from "../../src/strings.ts";
import { viewerName, viewerRoles } from "../../src/viewer.ts";
import { Icon, type IconName } from "../icons.tsx";
import { Wordmark } from "../wordmark.tsx";
import { signOut } from "./actions.ts";
import { NarrowMenu } from "./menu.tsx";
import { RailLinks } from "./rail.tsx";
import { ViewerName } from "./viewer-access.tsx";
import { ViewerProvider, type Viewer } from "./viewer-context.tsx";

const LATER: readonly (readonly [StringKey, IconName])[] = [["nav.finance", "finance"]];

/** The built destinations, once the viewer's roles are known. */
async function KnownRailLinks({ viewer }: { readonly viewer: Promise<Viewer> }) {
  // Roles the overview couldn't give show every built destination: each page's own answer decides
  // (docs/plans/stage-1-web.md, "The rail"). Paramètres opens the first of its pages the roles may
  // read, and isn't shown to a role that reads none.
  const { roles } = await viewer;
  return (
    <RailLinks
      catalog={roles === null || allows(roles, "listStudioCatalogSubmissions")}
      shops={roles === null || allows(roles, "listStudioVerifications")}
      requests={roles === null || allows(roles, "listStudioIntentReports")}
      support={roles === null || allows(roles, "searchStudioAccounts")}
      settings={settingsPage(roles)}
    />
  );
}

/** Who is looking, as the overview names them: their own name, and the roles Studio knows. */
async function viewerOf(): Promise<Viewer> {
  const [name, roles] = await Promise.all([viewerName(), viewerRoles()]);
  return { name, roles: roles === null ? null : knownRoles(roles) };
}

export default function StudioLayout({ children }: { readonly children: ReactNode }) {
  const viewer = viewerOf();
  return (
    <ViewerProvider viewer={viewer}>
      <div className="studio">
        <header className="frame">
          <NarrowMenu brand={<Wordmark />} label={t("nav.menu")}>
            <div className="rail-brand">
              <Wordmark tone="cream" />
              <p className="rail-product">{t("app.name")}</p>
            </div>
            <nav aria-label={t("nav.label")}>
              <Suspense
                fallback={<RailLinks catalog={false} shops={false} requests={false} support={false} settings={null} />}
              >
                <KnownRailLinks viewer={viewer} />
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
            <div className="rail-foot">
              <ViewerName className="rail-viewer" />
              <form action={signOut} className="rail-leave">
                <button type="submit" className="text-button">
                  {t("nav.signOut")}
                </button>
              </form>
            </div>
          </NarrowMenu>
        </header>
        <main id="contenu" className="content">
          {children}
          <ViewerName className="viewer-foot" />
        </main>
      </div>
    </ViewerProvider>
  );
}
