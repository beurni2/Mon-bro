// The placeholder home (docs/MILESTONES.md, Stage 0): the wordmark and Mon Bro's line, until the
// public pages of Stage 7 (W01, W04). It names no shop, price or plan, and links to no store.
import { t } from "../src/strings.ts";
import { SiteHeader } from "./site-header.tsx";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="home">
        <h1 className="visually-hidden">{t("app.brand")}</h1>
        <p className="tagline">{t("home.tagline")}</p>
        <p className="place">{t("home.place")}</p>
      </main>
    </>
  );
}
