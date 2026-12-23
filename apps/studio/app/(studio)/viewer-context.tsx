"use client";
// Who is looking at Studio, for what the frame and the pages say of them (the menu, ./menu.tsx; an
// area's pages, ./wayfinding.tsx; their name and roles, ./viewer-access.tsx), given by the layout as a
// promise it doesn't wait for: each is drawn once the overview has answered (src/viewer.ts). Without
// a layout (a page drawn alone), nobody is known: every page shows, and no name does.
// The frame stays while its pages change, so an overview that didn't answer would leave it nameless,
// without the environment, until the browser reloads: meanwhile each link loads its page whole, and
// the frame asks again.
import { createContext, useEffect, type ReactNode } from "react";

import type { OverviewBody } from "../../src/api.ts";
import type { StudioRole } from "../../src/roles.ts";

export interface Viewer {
  /** The operator's own name; null while their account has none, or when the overview didn't answer. */
  readonly name: string | null;
  /** The roles Studio knows among theirs; null when the overview didn't answer. */
  readonly roles: readonly StudioRole[] | null;
  /** The API's environment; null when the overview didn't answer. */
  readonly environment: OverviewBody["environment"] | null;
}

export const ViewerContext = createContext<Promise<Viewer>>(
  Promise.resolve({ name: null, roles: null, environment: null }),
);

/** While nobody is known, a link to a page of Studio's loads it whole, the frame with it. */
function useWholeLoads(viewer: Promise<Viewer>): void {
  useEffect(() => {
    let unknown = false;
    let shown = true;
    void viewer.then(({ roles }) => {
      if (shown) unknown = roles === null;
    });
    const press = (event: MouseEvent) => {
      if (!unknown || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      // The skip link stays on its page, and a link elsewhere is the browser's own.
      if (link === null || link.origin !== window.location.origin || link.hash !== "" || link.target !== "") return;
      event.preventDefault();
      window.location.assign(link.href);
    };
    document.addEventListener("click", press, true);
    return () => {
      shown = false;
      document.removeEventListener("click", press, true);
    };
  }, [viewer]);
}

export function ViewerProvider({
  viewer,
  children,
}: {
  readonly viewer: Promise<Viewer>;
  readonly children: ReactNode;
}) {
  useWholeLoads(viewer);
  return <ViewerContext value={viewer}>{children}</ViewerContext>;
}
