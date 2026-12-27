// What happened to a payment, a refund, a payout or a difference, and its references to copy: the same on every page
// (S09 to S12; ux §19, §20; T13, T56). What Mon Bro asked, what the partner answered and what an operator did are told apart, and
// the partner's words are quoted as it gave them. What Mon Bro held on the partner's word, recorded with it, doesn't repeat its
// sum or its time; each word of the partner's own keeps them. That time is given only where it doesn't read as ours.
import { formatAmount } from "@monbro/domain/format";

import { t } from "../../../src/page-strings.ts";
import { CopyButton } from "../assistance/copy-button.tsx";
import { Facts } from "../facts.tsx";

/** The partner's own words: two movements it names in one answer are told apart by their sums, and a word without one says so. */
const PARTNERS: readonly string[] = ["heard", "answered"];

/** A step as the history shows it; its words are the record's own. */
interface HistoryStep {
  readonly kind: string;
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
        {steps.map((step, index) => {
          const { kind, at, effectiveAt = null, amountXof, by, note } = step;
          const last = steps[index - 1];
          const before = last?.at === at && !PARTNERS.includes(kind) ? last : undefined;
          const partners = effectiveAt === null ? null : when(effectiveAt);
          return (
            // Two steps may be recorded at one instant: their order is the key.
            <li key={index}>
              <div className="history-head">
                <h3>{words(step)}</h3>
                <p className="secondary">
                  {by === null
                    ? when(at)
                    : `${by === "" ? t("payments.page.byTeam") : t("payments.page.by", { name: by })} · ${when(at)}`}
                </p>
              </div>
              {amountXof === null || amountXof === before?.amountXof ? null : (
                <p className="figure">{formatAmount(amountXof)}</p>
              )}
              {partners === null || partners === when(at) || effectiveAt === before?.effectiveAt ? null : (
                <p className="secondary">{t("payments.page.effective", { when: partners })}</p>
              )}
              {note === null ? null : <p className="kept-text note">{note}</p>}
            </li>
          );
        })}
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
