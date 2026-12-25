// « Simulation — aucun argent réel » (T44; ADR-009; ux §01): beside every sum of the simulated partner's, on
// each page of Finances and in À traiter's group. The API says so of each record; nothing here decides it.
import { t } from "../../../src/strings.ts";

export function Simulation({ on }: { readonly on: boolean }) {
  return on ? (
    <p className="badge">
      <span>{t("payments.simulation")}</span>
    </p>
  ) : null;
}
