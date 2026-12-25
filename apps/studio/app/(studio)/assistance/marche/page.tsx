// Activité du marché's own address opens the first of its lists the operator's roles can read, as its tab
// does (src/areas.ts); a role that reads none gets that list's refusal (T6).
import { redirect } from "next/navigation";

import { groupPages, MARKET_PAGES } from "../../../../src/areas.ts";
import { CHECKS } from "../../../../src/price-checks.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

export default async function MarketPage() {
  const [first] = groupPages(MARKET_PAGES, await viewerRoles());
  redirect(first?.href ?? CHECKS);
}
