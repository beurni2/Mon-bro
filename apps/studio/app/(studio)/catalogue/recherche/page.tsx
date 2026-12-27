// Catalogue → Recherches (studio §6.4; ADR-073): the pages behind the tab (../../short-list.tsx).
import type { Metadata } from "next";

import { SEARCH_PAGES } from "../../../../src/areas.ts";
import { t } from "../../../../src/page-strings.ts";
import { ShortList } from "../../short-list.tsx";

export const metadata: Metadata = { title: t(SEARCH_PAGES.label) };

export default function SearchPagesPage() {
  return <ShortList group={SEARCH_PAGES} />;
}
