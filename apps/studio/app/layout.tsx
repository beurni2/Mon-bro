// Founder Studio's root: French, the founder's tokens as CSS variables, and Source Sans 3 served
// from Studio itself (docs/TECH-DESIGN.md section 5). Every page is rendered per request, with
// the proxy's nonce on Next's scripts (proxy.ts), and kept out of search engines.
// Latin covers French, the narrow no-break space and the F CFA amounts; nothing else is served.
import "@fontsource/source-sans-3/latin-400.css";
import "@fontsource/source-sans-3/latin-600.css";
import "@fontsource/source-sans-3/latin-700.css";
import "@monbro/design-tokens/tokens.css";
import "./frame.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { tokens } from "@monbro/design-tokens";

import { t } from "../src/page-strings.ts";

// Rendered per request, so each page gets the proxy's nonce (Next applies nonces only when rendering).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: t("app.title"), template: `%s · ${t("app.title")}` },
  robots: { index: false, follow: false },
  referrer: "same-origin",
};

export const viewport: Viewport = { themeColor: tokens.color.forest, width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <a className="skip-link" href="#contenu">
          {t("app.skip")}
        </a>
        {children}
      </body>
    </html>
  );
}
