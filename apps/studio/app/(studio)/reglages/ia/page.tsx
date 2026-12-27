// Réglages → Technique (studio §10.4; ADR-073): the pages behind the tab (../../short-list.tsx).
import type { Metadata } from "next";

import { AI_PAGES } from "../../../../src/areas.ts";
import { t } from "../../../../src/page-strings.ts";
import { ShortList } from "../../short-list.tsx";

export const metadata: Metadata = { title: t(AI_PAGES.label) };

export default function AiPagesPage() {
  return <ShortList group={AI_PAGES} />;
}
