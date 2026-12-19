// Paramètres (ux §01): opens the first of its pages the viewer may read, as the rail's section link
// does (src/roles.ts settingsPage). Each page answers for its own roles (T6).
import { redirect } from "next/navigation";

import { settingsPage } from "../../../src/roles.ts";
import { viewerRoles } from "../../../src/viewer.ts";

export default async function SettingsPage() {
  redirect(settingsPage(await viewerRoles()));
}
