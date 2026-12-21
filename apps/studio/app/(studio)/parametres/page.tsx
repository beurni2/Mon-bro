// Paramètres (ux §01): opens the first of its pages the viewer may read, as the rail's link does
// (src/destinations.ts settingsPage); a role that reads none of them opens the switches, whose page
// refuses it. Each page answers for its own roles (T6).
import { redirect } from "next/navigation";

import { settingsPage } from "../../../src/destinations.ts";
import { viewerRoles } from "../../../src/viewer.ts";

export default async function SettingsPage() {
  redirect(settingsPage(await viewerRoles()) ?? "/parametres/interrupteurs");
}
