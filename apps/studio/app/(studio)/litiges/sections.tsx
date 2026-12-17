// Litiges's pages, one link each (ux §01: a destination groups its work): the buyers' accounts
// (slice 6a), the support cases (slice 6b), the reported reviews (slice 6c) and messages (slice 8). The page shown is marked, so a deep link keeps its
// place in Litiges.
import Link from "next/link";

import { t } from "../../../src/strings.ts";

export function SupportSections({ current }: { readonly current: "accounts" | "cases" | "reviews" | "messages" }) {
  const links = [
    { key: "accounts", href: "/litiges", label: t("cases.accounts") },
    { key: "cases", href: "/litiges/dossiers", label: t("cases.cases") },
    { key: "reviews", href: "/litiges/avis", label: t("cases.reviews") },
    { key: "messages", href: "/litiges/messages", label: t("cases.messages") },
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
