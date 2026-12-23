// The signed-in frame (studio §4.2, §4.3; docs/plans/studio-redesign.md, section 3): the menu's areas
// at the left, over everything the operator's roles can open (./menu.tsx); a header with the
// environment, who is signed in and the way out; then where the page stands in its area
// (./wayfinding.tsx) and the page. From 768 points the menu always shows; below, "Menu" in the header
// opens the same areas over the page. The roles and the name come from the overview (src/viewer.ts),
// asked once; what depends on them waits on its own, so the page and its skeleton never do.
import { Suspense, type ReactNode } from "react";

import { knownRoles } from "../../src/roles.ts";
import { t } from "../../src/strings.ts";
import { environmentOf, viewerName, viewerRoles } from "../../src/viewer.ts";
import { Wordmark } from "../wordmark.tsx";
import { signOut } from "./actions.ts";
import { Drawer } from "./drawer.tsx";
import { Menu, MenuStart } from "./menu.tsx";
import { Environment, ViewerName } from "./viewer-access.tsx";
import { ViewerProvider, type Viewer } from "./viewer-context.tsx";
import { Wayfinding } from "./wayfinding.tsx";

/** Who is looking, as the overview names them: their own name, the roles Studio knows, and where. */
async function viewerOf(): Promise<Viewer> {
  const [name, roles, environment] = await Promise.all([viewerName(), viewerRoles(), environmentOf()]);
  return { name, roles: roles === null ? null : knownRoles(roles), environment };
}

function Brand() {
  return (
    <div className="brand">
      <Wordmark />
      <p className="secondary">{t("app.name")}</p>
    </div>
  );
}

function Areas() {
  return (
    <nav className="menu" aria-label={t("nav.label")}>
      <Suspense fallback={<MenuStart />}>
        <Menu />
      </Suspense>
    </nav>
  );
}

function SignOut() {
  return (
    <form action={signOut}>
      <button type="submit" className="text-button">
        {t("nav.signOut")}
      </button>
    </form>
  );
}

export default function StudioLayout({ children }: { readonly children: ReactNode }) {
  return (
    <ViewerProvider viewer={viewerOf()}>
      <div className="studio">
        <div className="side">
          <div className="side-stays">
            <Brand />
            <Areas />
          </div>
        </div>
        <div className="work">
          <header className="bar">
            <div className="bar-brand">
              <Wordmark />
            </div>
            <Environment />
            <div className="bar-viewer">
              <ViewerName />
              <SignOut />
            </div>
            <Drawer label={t("nav.menu")} close={t("nav.close")}>
              <Brand />
              <Areas />
              <div className="drawer-viewer">
                <ViewerName />
                <SignOut />
              </div>
            </Drawer>
          </header>
          <div className="page">
            <Suspense fallback={null}>
              <Wayfinding />
            </Suspense>
            <main id="contenu" className="content">
              {children}
            </main>
          </div>
        </div>
      </div>
    </ViewerProvider>
  );
}
