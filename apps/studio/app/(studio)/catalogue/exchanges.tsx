// Studio's requests for information and the submitter's answers (cat §6.1), as a shop's proposal and
// a buyer's suggestion both show them, oldest first, as handoff 4's part 7 draws them (F01, R03): the
// section's title over them, then each request and each answer a card of its own whose head opens
// and closes it (its author, or the operator by name alone, src/operators.ts, and its date), so the
// operator can fold one without changing their order; what the submitter read and answered; Studio's
// own note on a request in an inset of its own, with its padlock and the words that the submitter
// never reads it; and the description an answer corrected, under its title, in one line. No state:
// it renders on the server for a suggestion's page and inside a proposal's steps alike.
import { formatDateTime } from "@monbro/domain/format";

import { t } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";

export interface ExchangeShown<C> {
  readonly kind: "request" | "answer";
  readonly message: string;
  readonly reason?: string;
  readonly by?: { readonly display_name?: string };
  readonly corrected?: C;
  readonly at: string;
}

export function ExchangesCard<C>({
  exchanges,
  today,
  title,
  answer,
  internalNote,
  correctedLine,
}: {
  readonly exchanges: readonly ExchangeShown<C>[];
  /** The instant dates are written against. */
  readonly today: string;
  readonly title: string;
  /** "Réponse de la boutique · {date}" or the buyer's. */
  readonly answer: (date: string) => string;
  /** "Note interne · jamais lue par la boutique" or by the buyer. */
  readonly internalNote: string;
  /** The corrected description in one line. */
  readonly correctedLine: (corrected: C) => string;
}) {
  if (exchanges.length === 0) return null;
  const when = (at: string) => formatDateTime(at, { now: today });
  return (
    <section className="exchanges-section" aria-labelledby="exchanges">
      <h2 id="exchanges">{title}</h2>
      <ol className="plain-list exchanges">
        {exchanges.map((exchange, index) => {
          const name = exchange.by?.display_name;
          return (
            <li key={`${exchange.kind}:${String(index)}`}>
              <details className="card exchange" open>
                <summary>
                  <h3>
                    {exchange.kind === "answer"
                      ? answer(when(exchange.at))
                      : name === undefined
                        ? t("catalog.proposal.request", { date: when(exchange.at) })
                        : t("catalog.proposal.requestBy", { name, date: when(exchange.at) })}
                  </h3>
                </summary>
                <p className="kept-text">{exchange.message}</p>
                {exchange.kind === "request" && exchange.reason !== undefined ? (
                  <div className="inset-note">
                    <p className="inset-title">
                      <Icon name="lock" />
                      <span>{internalNote}</span>
                    </p>
                    <p className="kept-text">{exchange.reason}</p>
                  </div>
                ) : null}
                {exchange.corrected === undefined ? null : (
                  <>
                    <h4>{t("catalog.proposal.correctedTitle")}</h4>
                    <p>{correctedLine(exchange.corrected)}</p>
                  </>
                )}
              </details>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
