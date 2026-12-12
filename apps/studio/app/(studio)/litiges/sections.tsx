// Litiges's pages, one link each (ux §01: a destination groups its work): the buyers' accounts
// (slice 6a) and the support cases (slice 6b). The page shown is marked, so a deep link keeps its
// place in Litiges.
import Link from "next/link";

import { t } from "../../../src/strings.ts";

export function SupportSections({ current }: { readonly current: "accounts" | "cases" }) {
  const links = [
    { key: "accounts", href: "/litiges", label: t("cases.accounts") },
    { key: "cases", href: "/litiges/dossiers", label: t("cases.cases") },
  ] as const;
  return (
    <nav aria-label={t("cases.sections")}>
      <ul className="chips">
        {links.map((link) => (
          <li key={link.key}>
            <Link
              className="chip"
              href={link.href}
              prefetch={false}
              aria-current={link.key === current ? "page" : undefined}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
