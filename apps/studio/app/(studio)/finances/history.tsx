// What happened to a payment or a refund, and its references to copy: the same on both pages (S09, S10; ux §19,
// §20; T13, T56). What Mon Bro asked, what the partner answered and what an operator did are told apart, and
// the partner's words are quoted as it gave them.
import { formatAmount } from "@monbro/domain/format";

import type { Step } from "../../../src/payments.ts";
import { t } from "../../../src/strings.ts";
import { CopyButton } from "../assistance/copy-button.tsx";
import { Facts } from "../facts.tsx";

export function MoneyHistory({
  steps,
  words,
  when,
}: {
  readonly steps: readonly Step[];
  readonly words: (step: Step) => string;
  readonly when: (at: string) => string;
}) {
  return (
    <section className="card stack" aria-labelledby="history-title">
      <h2 id="history-title">{t("payments.page.historyTitle")}</h2>
      <ol className="history">
        {steps.map((step, index) => (
          // Two steps may be recorded at one instant: their order is the key.
          <li key={index}>
            <div className="history-head">
              <h3>{words(step)}</h3>
              <p className="secondary">
                {step.by === null
                  ? when(step.at)
                  : `${step.by === "" ? t("payments.page.byTeam") : t("payments.page.by", { name: step.by })} · ${when(step.at)}`}
              </p>
            </div>
            {step.amountXof === null ? null : <p className="figure">{formatAmount(step.amountXof)}</p>}
            {step.effectiveAt === null || step.effectiveAt === step.at ? null : (
              <p className="secondary">{t("payments.page.effective", { when: when(step.effectiveAt) })}</p>
            )}
            {step.note === null ? null : <p className="kept-text note">{step.note}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function MoneyReferences({
  references,
}: {
  readonly references: readonly { readonly label: string; readonly reference: string | null }[];
}) {
  return (
    <section className="card stack" aria-labelledby="references-title">
      <h2 id="references-title">{t("payments.page.referencesTitle")}</h2>
      <Facts
        facts={references.map(({ label, reference }) =>
          reference === null
            ? null
            : {
                label,
                value: (
                  <>
                    <span className="reference">{reference}</span>
                    <CopyButton reference={reference} />
                  </>
                ),
              },
        )}
      />
    </section>
  );
}
