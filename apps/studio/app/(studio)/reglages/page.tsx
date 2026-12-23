// Réglages' own address opens the first of its pages the operator's roles can read, as the menu does
// (src/areas.ts); a role that reads none gets the first page's refusal (T6).
import { redirect } from "next/navigation";

import { areaHref, areaOf } from "../../../src/areas.ts";
import { viewerRoles } from "../../../src/viewer.ts";

export default async function SettingsPage() {
  const settings = areaOf("settings");
  redirect(areaHref(settings, await viewerRoles()) ?? "/reglages/localites");
}
