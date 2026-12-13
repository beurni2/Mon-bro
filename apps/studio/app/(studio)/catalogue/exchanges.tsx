// Studio's requests for information and the submitter's answers (cat §6.1), as a shop's proposal and
// a buyer's suggestion both show them, oldest first: what the submitter read and answered, Studio's
// own note on a request, marked as one the submitter never reads, the operator by name alone
// (src/operators.ts) and the description an answer corrected, in one line. No state: it renders on
// the server for a suggestion's page and inside a proposal's steps alike.
import { formatDateTime } from "@monbro/domain/format";

import { t } from "../../../src/strings.ts";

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
    <section className="card" aria-labelledby="exchanges">
      <h2 id="exchanges">{title}</h2>
      <ol className="plain-list exchanges">
        {exchanges.map((exchange, index) => {
          const name = exchange.by?.display_name;
          return (
            <li key={`${exchange.kind}:${String(index)}`} className="said">
              <h3>
                {exchange.kind === "answer"
                  ? answer(when(exchange.at))
                  : name === undefined
                    ? t("catalog.proposal.request", { date: when(exchange.at) })
                    : t("catalog.proposal.requestBy", { name, date: when(exchange.at) })}
              </h3>
              <p className="kept-text">{exchange.message}</p>
              {exchange.kind === "request" && exchange.reason !== undefined ? (
                <p className="secondary">{`${internalNote}\u00A0· ${exchange.reason}`}</p>
              ) : null}
              {exchange.corrected === undefined ? null : (
                <p className="secondary">
                  {`${t("catalog.proposal.correctedTitle")}\u00A0· ${correctedLine(exchange.corrected)}`}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
