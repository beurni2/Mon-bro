"use client";
// The viewer's roles for the destinations' tabs (./destination-tabs.tsx), given by the layout as a
// promise it doesn't wait for: a tab is drawn once the overview has answered (src/viewer.ts). Without
// a layout (a page drawn alone), the roles are unknown, and every page shows.
import { createContext, type ReactNode } from "react";

import type { StudioRole } from "../../src/roles.ts";

export const NavRoles = createContext<Promise<readonly StudioRole[] | null>>(Promise.resolve(null));

export function NavRolesProvider({
  roles,
  children,
}: {
  readonly roles: Promise<readonly StudioRole[] | null>;
  readonly children: ReactNode;
}) {
  return <NavRoles value={roles}>{children}</NavRoles>;
}
