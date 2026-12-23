// A short list of pages that share a tab (studio §6.4, §10.4; docs/plans/studio-redesign.md, section
// 4): Catalogue's "Recherche et indexation" and Réglages' "IA et opérations", each page with what it
// holds. Only the pages the operator's roles can read; the only one opens at once, and a role that
// reads none is refused as on any page (T6: each page still answers for its own roles).
import Link from "next/link";
import { redirect } from "next/navigation";

import { groupPages, type Group } from "../../src/areas.ts";
import { t } from "../../src/strings.ts";
import { viewerRoles } from "../../src/viewer.ts";
import { PageHead } from "./head.tsx";
import { Refused } from "./refused.tsx";

export async function ShortList({ group }: { readonly group: Group }) {
  const roles = await viewerRoles();
  const pages = groupPages(group, roles);
  const [only, ...others] = pages;
  if (only !== undefined && others.length === 0) redirect(only.href);
  if (only === undefined) {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation={group.pages.map((page) => page.operation)} scope="page" roles={roles} />
      </>
    );
  }
  return (
    <>
      <PageHead title={t(group.label)} />
      <ul className="short-list">
        {pages.map((page) => (
          <li key={page.key}>
            <Link className="link-button" href={page.href} prefetch={false}>
              {t(page.label)}
            </Link>
            {page.about === undefined ? null : <p>{t(page.about)}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}
