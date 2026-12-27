import Link from "next/link";

import { t } from "../src/page-strings.ts";
import { Wordmark } from "./wordmark.tsx";

export default function NotFound() {
  return (
    <main id="contenu" className="lost">
      <div className="card">
        <Wordmark />
        <h1>{t("notFound.title")}</h1>
        <Link className="link-button" href="/a-traiter" prefetch={false}>
          {t("notFound.back")}
        </Link>
      </div>
    </main>
  );
}
