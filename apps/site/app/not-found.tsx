import Link from "next/link";

import { t } from "../src/strings.ts";

export default function NotFound() {
  return (
    <main id="contenu" className="legal">
      <h1>{t("notFound.title")}</h1>
      <Link href="/">{t("notFound.back")}</Link>
    </main>
  );
}
