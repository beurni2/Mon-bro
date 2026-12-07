import { t } from "../src/strings.ts";

export default function NotFound() {
  return (
    <main id="contenu" className="signin">
      <div className="signin-panel">
        <h1>{t("notFound.title")}</h1>
        <a href="/">{t("notFound.back")}</a>
      </div>
    </main>
  );
}
