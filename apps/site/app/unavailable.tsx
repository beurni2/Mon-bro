// « Service indisponible » (handoff 6's F49), in place of a shop's or a plan's page when the API gives no
// usable answer: never the missing page, which would say the link is wrong.
import { t } from "../src/strings.ts";
import { StatusCard } from "./status-card.tsx";

export function Unavailable({ href }: { readonly href: string }) {
  return (
    <main id="contenu" className="page">
      <StatusCard icon="info" title={t("unavailable.title")}>
        <p>{t("unavailable.body")}</p>
        {/* A plain link: it reloads the page without JavaScript. */}
        <a className="secondary-button" href={href}>
          {t("unavailable.retry")}
        </a>
      </StatusCard>
    </main>
  );
}
