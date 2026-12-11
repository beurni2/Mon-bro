// The site's one missing page (F14), at every address that doesn't exist: an unknown, an unpublished
// and a malformed storefront link included, which read exactly as any other (T7, T16). Status 404,
// never indexed; the wordmark leads home.
import type { Metadata } from "next";

import { t } from "../src/strings.ts";
import { SiteHeader } from "./site-header.tsx";
import { StatusCard } from "./status-card.tsx";

export const metadata: Metadata = { title: t("notFound.title"), robots: { index: false, follow: false } };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="page">
        <StatusCard icon="search" title={t("notFound.title")} level={1}>
          <p>{t("notFound.body")}</p>
        </StatusCard>
      </main>
    </>
  );
}
