// The public site's root (docs/TECH-DESIGN.md section 5): French, the founder's tokens as CSS
// variables, Source Sans 3 served from the site itself, and nothing from another origin. Every page
// is rendered per request, so each gets the proxy's nonce (proxy.ts).
// Latin covers French, the narrow no-break space and the F CFA amounts; nothing else is served.
import "@fontsource/source-sans-3/latin-400.css";
import "@fontsource/source-sans-3/latin-600.css";
import "@fontsource/source-sans-3/latin-700.css";
import "@monbro/design-tokens/tokens.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { tokens } from "@monbro/design-tokens";

import { t } from "../src/strings.ts";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: t("app.title"), template: `%s · ${t("app.title")}` },
  description: t("app.description"),
  referrer: "no-referrer",
};

export const viewport: Viewport = { themeColor: tokens.color.forest, width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <a className="skip-link" href="#contenu">
          {t("app.skip")}
        </a>
        <header className="site-head">
          <a href="/" className="home-link">
            <img className="wordmark" src="/Mon_Bro_Wordmark_Forest.svg" alt={t("app.brand")} width={126} height={25} />
          </a>
        </header>
        {children}
        <footer className="site-foot">
          <nav aria-label={t("footer.label")}>
            <ul>
              <li>
                <a href="/conditions">{t("footer.terms")}</a>
              </li>
              <li>
                <a href="/confidentialite">{t("footer.privacy")}</a>
              </li>
              <li>
                <a href="/aide">{t("footer.help")}</a>
              </li>
            </ul>
          </nav>
        </footer>
      </body>
    </html>
  );
}
