"use client";
// Who is looking at Studio, for what every page says of them (the destinations' tabs,
// ./destination-tabs.tsx; their access and their name, ./viewer-access.tsx), given by the layout as a
// promise it doesn't wait for: each is drawn once the overview has answered (src/viewer.ts). Without
// a layout (a page drawn alone), nobody is known: every page shows, and no name does.
import { createContext, type ReactNode } from "react";

import type { StudioRole } from "../../src/roles.ts";

export interface Viewer {
  /** The operator's own name; null while their account has none, or when the overview didn't answer. */
  readonly name: string | null;
  /** The roles Studio knows among theirs; null when the overview didn't answer. */
  readonly roles: readonly StudioRole[] | null;
}

export const ViewerContext = createContext<Promise<Viewer>>(Promise.resolve({ name: null, roles: null }));

export function ViewerProvider({
  viewer,
  children,
}: {
  readonly viewer: Promise<Viewer>;
  readonly children: ReactNode;
}) {
  return <ViewerContext value={viewer}>{children}</ViewerContext>;
}
