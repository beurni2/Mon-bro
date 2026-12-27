// What becomes of a payout the partner says it never had (S11; spec §17; T41, T42): the very same one leaves once more by
// itself; or something keeps it here, each reason with the way to where it's settled; or it leaves no more. Said by its
// page, or by the answer to « Vérifier le statut », in the browser too.
import type { Payout } from "../../../../../src/payouts.ts";
import { t } from "../../../../../src/strings.ts";
import { Why } from "../why.tsx";

export function WhatNext({
  next,
  keptBy,
  when,
}: Pick<Payout, "next" | "keptBy"> & { readonly when: (at: string) => string }) {
  if (next === null) return null;
  if (next === "again") return <p>{t("payouts.check.again")}</p>;
  return (
    <>
      <p>{t(`payouts.check.${next}`)}</p>
      {next === "kept" && keptBy.length === 0 ? <p>{t("payouts.check.waits")}</p> : null}
      {keptBy.length === 0 ? null : (
        <ul className="plain-list">
          {keptBy.map((hold, index) => (
            // One reason may keep it twice, in two records: their order is the key.
            <li key={index}>
              <Why hold={hold} of="payout" when={when} />
            </li>
          ))}
        </ul>
      )}
      <p>{t("payouts.check.closes")}</p>
    </>
  );
}
