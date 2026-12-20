// S02's pages, one link each (ux §01: a destination groups its work): the proposals' queue (Stage 1),
// the catalog's references, the category schemas, the shop types and the photo library (Stage 2,
// cat §3.1, §4), the local vocabulary and the index's jobs (Stage 2A, ai §17; handoff 4's F18 and F23),
// each shown to the roles that may read it, or to all when the overview didn't give the roles, the API
// deciding (T6). The page shown is marked, so a deep link keeps its place in Catalogue.
import Link from "next/link";

import { allows } from "../../../src/roles.ts";
import { t } from "../../../src/strings.ts";
import { viewerRoles } from "../../../src/viewer.ts";

export async function CatalogSections({
  current,
}: {
  readonly current: "proposals" | "references" | "schemas" | "types" | "photos" | "vocabulary" | "indexing";
}) {
  const roles = await viewerRoles();
  const vocabulary = roles === null || allows(roles, "listStudioVocabulary");
  const indexing = roles === null || allows(roles, "listStudioIndexingJobs");
  const links = [
    { key: "proposals", href: "/catalogue", label: t("catalog.entries.proposals") },
    { key: "references", href: "/catalogue/produits", label: t("catalog.entries.references") },
    { key: "schemas", href: "/catalogue/schemas", label: t("catalog.entries.schemasLink") },
    { key: "types", href: "/catalogue/types", label: t("catalog.entries.typesLink") },
    { key: "photos", href: "/catalogue/photos", label: t("photos.link") },
    ...(vocabulary
      ? [{ key: "vocabulary", href: "/catalogue/vocabulaire", label: t("catalog.entries.vocabularyLink") }]
      : []),
    ...(indexing ? [{ key: "indexing", href: "/catalogue/indexation", label: t("catalog.entries.indexingLink") }] : []),
  ] as const;
  return (
    <nav aria-label={t("catalog.entries.sections")}>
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
