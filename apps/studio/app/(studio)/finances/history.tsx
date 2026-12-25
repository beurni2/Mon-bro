// What happened to a payment, a refund, a payout or a difference, and its references to copy: the same on every page
// (S09 to S12; ux §19, §20; T13, T56). What Mon Bro asked, what the partner answered and what an operator did are told apart, and
// the partner's words are quoted as it gave them.
import { formatAmount } from "@monbro/domain/format";

import { t } from "../../../src/strings.ts";
import { CopyButton } from "../assistance/copy-button.tsx";
import { Facts } from "../facts.tsx";

/** A step as the history shows it; its words are the record's own. */
interface HistoryStep {
  readonly at: string;
  /** When the partner says it happened, when that isn't when it reached Mon Bro. */
  readonly effectiveAt?: string | null;
  readonly amountXof: number | null;
  /** Who took it: the operator's name, "" when the account has none; null for the server itself. */
  readonly by: string | null;
  readonly note: string | null;
}

export function MoneyHistory<T extends HistoryStep>({
  steps,
  words,
  when,
}: {
  readonly steps: readonly T[];
  readonly words: (step: T) => string;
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
            {step.effectiveAt === undefined || step.effectiveAt === null || step.effectiveAt === step.at ? null : (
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
