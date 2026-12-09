// Paramètres (ux §01): the rail's section link opens its first page, S14's switches; Accès de
// l'équipe is beside it in the rail. Each page answers for its own roles (T6).
import { redirect } from "next/navigation";

export default function SettingsPage() {
  redirect("/parametres/interrupteurs");
}
