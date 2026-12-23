// Signalements' own address opens the first type of report the operator's roles can read, as its tab
// does (src/areas.ts); a role that reads none gets the first list's refusal (T6).
import { redirect } from "next/navigation";

import { groupPages, REPORT_PAGES } from "../../../../src/areas.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

export default async function ReportsPage() {
  const [first] = groupPages(REPORT_PAGES, await viewerRoles());
  redirect(first?.href ?? "/assistance/signalements/demandes");
}
