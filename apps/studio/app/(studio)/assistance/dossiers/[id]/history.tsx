// A case's history (spec §17, §32; T9): each step with who took it and when, who reads its words, and an internal note
// set apart. A text the page shows already isn't repeated. The case's page shows it whole; the decision's (./decider),
// what was written there.
import {
  eventWords,
  openedByServer,
  type CaseEvent,
  type EventKind,
  type Reader,
  type SupportCase,
} from "../../../../../src/cases.ts";
import { t } from "../../../../../src/page-strings.ts";
import { Icon } from "../../../../icons.tsx";

type When = (at: string) => string;

/** The steps a buyer takes on a case they opened: with no operator named, they're the buyer's. */
const BUYER_STEPS: ReadonlySet<EventKind> = new Set(["opened", "evidence_added", "buyer_message", "appealed"]);

/** The steps a shop takes on its side of a case: the shop's, when no operator is named. */
const SHOP_STEPS: ReadonlySet<EventKind> = new Set(["shop_answered", "shop_appealed"]);

/** Who took a step: the operator the API names; with none, the buyer or the shop for their own steps on a
 * case each reads; the partner, whose word says that money came back; the server, for a case it opens and may
 * end by itself (`openedByServer`); and someone at Mon Bro for every other, never the buyer for a step only
 * Studio takes or on a case Studio opened, which its buyer never reads. */
function eventWho(event: CaseEvent, c: Pick<SupportCase, "openedBy" | "kind">): string {
  if (event.by !== null) {
    return event.by.name === null ? t("cases.case.byTeam") : t("cases.case.by", { name: event.by.name });
  }
  if (event.kind === "money_returned") return t("cases.case.byPartner");
  if (event.kind === "resolved" && openedByServer(c)) return t("cases.case.endedAlone");
  if (event.kind === "opened" && openedByServer(c)) return t("cases.case.bySystem");
  if (SHOP_STEPS.has(event.kind) || (event.kind === "opened" && c.openedBy === "shop")) return t("cases.case.byShop");
  return c.openedBy === "buyer" && BUYER_STEPS.has(event.kind) ? t("cases.case.byBuyer") : t("cases.case.byTeam");
}

/** Who reads a step's words, when that isn't the page's reader alone. */
const TO_SHOP: ReadonlySet<EventKind> = new Set(["shop_asked", "shop_message", "shop_appeal_answered"]);
/** The steps whose words are written to whoever reads the case's decision (`readerOf`). */
const TO_READER: ReadonlySet<EventKind> = new Set(["support_message", "resolved", "appeal_answered"]);

function readerWords(event: CaseEvent, text: string | null, reader: Reader, shop: boolean): string | null {
  if (event.kind === "note") return t(shop ? "cases.case.internalBoth" : "cases.case.internal");
  if (text === null) return null;
  if (event.kind === "decision_recorded") return t("cases.case.notYetRead");
  if (TO_SHOP.has(event.kind)) return t("cases.case.toShop");
  if (!TO_READER.has(event.kind) || reader === "team") return null;
  return t(reader === "buyer" ? "cases.case.toBuyer" : "cases.case.toShop");
}

/** A step's own words, unless the page shows them already: the statement, the decision's message, the
 * appeal, and the shop's question, last answer and appeal stand above the history. A date for news is the
 * step itself. */
function eventText(
  event: CaseEvent,
  c: SupportCase,
  answer: CaseEvent | null,
  written: boolean,
  when: When,
): string | null {
  if (event.kind === "news_promised") return event.nextNewsAt === null ? null : when(event.nextNewsAt);
  const text = event.text === null || event.text.trim() === "" ? null : event.text;
  // The decision's page doesn't show the first decision's words above.
  const above = written && event.kind === "resolved" ? null : aboveOf(event, c, answer);
  return text === above ? null : text;
}

function aboveOf(event: CaseEvent, c: SupportCase, answer: CaseEvent | null): string | null | undefined {
  switch (event.kind) {
    case "opened":
      return c.statement;
    case "resolved":
    case "decision_recorded":
      return c.resolution?.message;
    case "appealed":
      return c.appeal?.statement;
    case "appeal_answered":
      return c.appeal?.answer;
    case "shop_asked":
      return c.shop?.question?.askedAt === event.at ? c.shop.question.text : null;
    case "shop_answered":
      return event === answer ? event.text : null;
    case "shop_appealed":
      return c.shop?.appeal?.statement;
    case "shop_appeal_answered":
      return c.shop?.appeal?.answer;
    default:
      return null;
  }
}

/** The case's steps, oldest first; or, for the decision's page (`written`), those with words that the page doesn't show
 * above, the first decision's to the buyer who contests it among them: nothing when there's none. */
export function History({
  c,
  answer,
  reader,
  when,
  written = false,
}: {
  readonly c: SupportCase;
  /** The shop's answer its side shows whole. */
  readonly answer: CaseEvent | null;
  readonly reader: Reader;
  readonly when: When;
  readonly written?: boolean;
}) {
  const steps = c.history
    .map((event, index) => ({ event, index, text: eventText(event, c, answer, written, when) }))
    .filter(({ event, text }) => !written || (text !== null && event.kind !== "news_promised"));
  if (steps.length === 0) return null;
  return (
    <section className="card stack" aria-labelledby="history-title">
      <h2 id="history-title">{t(written ? "cases.decide.writtenTitle" : "cases.case.historyTitle")}</h2>
      <ol className="history">
        {steps.map(({ event, index, text }) => {
          const read = readerWords(event, text, reader, c.shop !== null);
          return (
            // The history is the API's, oldest first, never reordered: its order is the key.
            <li key={index} className={event.kind === "note" ? "note" : undefined}>
              <div className="history-head">
                <h3>
                  {event.kind === "note" ? <Icon name="lock" /> : null}
                  <span>
                    {eventWords(event.kind)}
                    {read === null ? null : <span className="reader"> · {read}</span>}
                  </span>
                </h3>
                <p className="secondary">
                  {t("cases.case.eventLine", { who: eventWho(event, c), when: when(event.at) })}
                </p>
              </div>
              {text === null ? null : <p className="kept-text">{text}</p>}
              {event.photos === null || event.photos === 0 ? null : (
                <p>
                  {event.photos === 1 ? t("cases.case.photosOne") : t("cases.case.photosMany", { count: event.photos })}
                </p>
              )}
              {event.proofs === null || event.proofs === 0 ? null : (
                <p>
                  {event.proofs === 1 ? t("cases.case.proofsOne") : t("cases.case.proofsMany", { count: event.proofs })}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
