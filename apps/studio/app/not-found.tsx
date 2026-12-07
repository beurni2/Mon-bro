import Link from "next/link";

import { t } from "../src/strings.ts";
import { Wordmark } from "./wordmark.tsx";

export default function NotFound() {
  return (
    <main id="contenu" className="signin">
      <div className="signin-panel">
        <Wordmark />
        <h1>{t("notFound.title")}</h1>
        <Link href="/" prefetch={false}>
          {t("notFound.back")}
        </Link>
      </div>
    </main>
  );
}
