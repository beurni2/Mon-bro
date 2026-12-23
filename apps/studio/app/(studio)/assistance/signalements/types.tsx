"use client";
// The choice of type above the reports' lists (studio §8.4: "List “Signalements” by type"): the
// types the operator's roles can read, the one shown marked. Three lists, not one: the API keeps
// three queues, each with its own states.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use } from "react";

import { groupPages, REPORT_PAGES } from "../../../../src/areas.ts";
import { t } from "../../../../src/strings.ts";
import { ViewerContext } from "../../viewer-context.tsx";

function Types() {
  const pathname = usePathname();
  const pages = groupPages(REPORT_PAGES, use(use(ViewerContext)).roles);
  return pages.length < 2 ? null : (
    <nav className="types" aria-labelledby="report-types">
      <p id="report-types" className="secondary">
        {t("nav.reported.label")}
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

export function ReportTypes() {
  return (
    <Suspense fallback={null}>
      <Types />
    </Suspense>
  );
}
