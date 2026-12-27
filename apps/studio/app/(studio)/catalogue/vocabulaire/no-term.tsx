// A word the API doesn't find, or an address no word can have: one page for both (T7), for the word's
// page and its form.
import Link from "next/link";

import { t } from "../../../../src/page-strings.ts";
import { PageHead } from "../../head.tsx";

export function NoTerm() {
  return (
    <>
      <PageHead title={t("vocabulary.term.notFoundTitle")} />
      <p>{t("vocabulary.term.notFound")}</p>
      <Link className="secondary-button" href="/catalogue/vocabulaire" prefetch={false}>
        {t("vocabulary.term.back")}
      </Link>
    </>
  );
}
