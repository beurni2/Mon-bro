// Paramètres (ux §01): opens the first of its pages the viewer may read, as the rail's section link
// does: S14's switches, then Modèles et consignes, then Budget IA (finance reads the budget alone),
// then Accès de l'équipe. Unknown roles open the switches. Each page answers for its own roles (T6).
import { redirect } from "next/navigation";

import { allows } from "../../../src/roles.ts";
import { viewerRoles } from "../../../src/viewer.ts";

export default async function SettingsPage() {
  const roles = await viewerRoles();
  if (roles === null || allows(roles, "listFeatureSwitches")) redirect("/parametres/interrupteurs");
  if (allows(roles, "getStudioAiModels")) redirect("/parametres/ia/modeles");
  if (allows(roles, "getStudioAiBudget")) redirect("/parametres/ia/budget");
  redirect("/parametres/droits");
}
