"use client";
// The choice of list above the lists one page of the menu holds (studio §8.4, §8.5): those the operator's
// roles can read, the one shown marked; nothing when they can read a single one. « Signalements » is three
// lists by type, since the API keeps three queues, each with its own states; « Activité du marché » is the
// prices to check and the Plans d'offre.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use } from "react";

import { groupPages, MARKET_PAGES, REPORT_PAGES } from "../../src/areas.ts";
import { t } from "../../src/strings.ts";
import { ViewerContext } from "./viewer-context.tsx";

const GROUPS = {
  reports: { group: REPORT_PAGES, label: "nav.reported.label" },
  market: { group: MARKET_PAGES, label: "nav.marketLists" },
} as const;

function Lists({ of }: { readonly of: keyof typeof GROUPS }) {
  const pathname = usePathname();
  const { group, label } = GROUPS[of];
  const pages = groupPages(group, use(use(ViewerContext)).roles);
  return pages.length < 2 ? null : (
    <nav className="types" aria-labelledby="lists-of">
      <p id="lists-of" className="secondary">
        {t(label)}
      </p>
      <ul>
        {pages.map((page) => (
          <li key={page.key}>
            <Link
              className="tab"
              href={page.href}
              prefetch={false}
              aria-current={pathname === page.href ? "page" : undefined}
            >
              {t(page.label)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function ListsOf({ of }: { readonly of: keyof typeof GROUPS }) {
  return (
    <Suspense fallback={null}>
      <Lists of={of} />
    </Suspense>
  );
}
