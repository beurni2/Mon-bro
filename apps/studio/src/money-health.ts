// Spec §33's measures of the money (getStudioMoneyHealth; T6, T9, T34, T38), each said on the page where someone acts
// on it: the payments whose outcome isn't settled and the partner's messages not handled yet on Paiements, the refunds
// not finished on Remboursements (but those that wait for a shop's money), the payouts not confirmed and the shops'
// money held on Versements. The last statement and the days missing are in Relevés' own list, the oldest difference
// first in Différences'. Counts and times alone: no sum, no name. An answer Studio can't read whole is refused, never
// read as nothing waiting.
import { formatDateTime } from "@monbro/domain/format";

import { paymentHref } from "./payments.ts";
import { payoutHref } from "./payouts.ts";
import { count, flag, idOf, instant, may, must, record, whole } from "./reading.ts";
import { refundHref } from "./refunds.ts";
import { t } from "./page-strings.ts";

/** The oldest of what waits, and since when. */
interface Oldest {
  readonly id: string;
  readonly since: string;
}
/** How many wait, and the oldest; null when none does. */
interface Waiting {
  readonly n: number;
  readonly oldest: Oldest;
}
export interface MoneyHealth {
  readonly payments: Waiting | null;
  readonly messages: { readonly n: number; readonly since: string } | null;
  /** The partner's messages of the last 30 days that Mon Bro didn't understand, and when the last came. */
  readonly unread: { readonly n: number; readonly last: string } | null;
  readonly refunds: Waiting | null;
  readonly payouts: Waiting | null;
  /** The purchases whose shop's share is held (S11). */
  readonly held: number;
  /** The money is the simulated partner's (T44). */
  readonly simulated: boolean;
  readonly serverTime: string;
}
/** One thing that waits, in words, with the way to it when it has one. */
export interface WaitingLine {
  readonly words: string;
  readonly link: { readonly href: string; readonly label: string } | null;
}

/** The count and its oldest say the same thing, or the answer can't be read. */
function waiting(n: number, value: unknown): Waiting | null {
  if (n === 0) return null;
  const oldest = record(value);
  return { n, oldest: { id: must(oldest["id"], idOf), since: must(oldest["since"], instant) } };
}

/** What Studio shows of the measures, or null when the answer isn't one it can read whole. */
export const pickMoneyHealth = (raw: unknown): MoneyHealth | null =>
  whole(() => {
    const health = record(raw);
    const messages = must(health["waiting_messages"], count);
    const since = may(health["oldest_waiting_message_at"], instant);
    const unread = may(health["unread_messages"], count) ?? 0;
    const last = may(health["last_unread_message_at"], instant);
    const unsettled = must(health["unanswered_payouts"], count) + must(health["payouts_to_check"], count);
    return {
      payments: waiting(must(health["unresolved_payments"], count), health["oldest_unresolved_payment"]),
      messages: messages === 0 ? null : { n: messages, since: must(since, instant) },
      unread: unread === 0 ? null : { n: unread, last: must(last, instant) },
      refunds: waiting(must(health["open_refunds"], count), health["oldest_open_refund"]),
      payouts: waiting(unsettled, health["oldest_unsettled_payout"]),
      held: must(health["held_sales"], count),
      simulated: must(health["simulated"], flag),
      serverTime: must(health["server_time"], instant),
    };
  });

/** The pages that say what waits. */
export type MoneyPage = "payments" | "refunds" | "payouts";
const HREF = { payments: paymentHref, refunds: refundHref, payouts: payoutHref } as const;

/** What a page says of what waits: nothing when nothing does. */
export function waitingLines(health: MoneyHealth, page: MoneyPage): readonly WaitingLine[] {
  const when = (at: string) => formatDateTime(at, { now: health.serverTime });
  const lines: WaitingLine[] = [];
  const main = health[page];
  if (main !== null) {
    const words = { n: String(main.n), when: when(main.oldest.since) };
    lines.push({
      words: main.n === 1 ? t(`waiting.${page}.one`, words) : t(`waiting.${page}.many`, words),
      link: {
        href: HREF[page](main.oldest.id),
        label: main.n === 1 ? t(`waiting.${page}.see`) : t("waiting.seeOldest"),
      },
    });
  }
  if (page === "payments" && health.messages !== null) {
    const words = { n: String(health.messages.n), when: when(health.messages.since) };
    lines.push({
      words: health.messages.n === 1 ? t("waiting.messages.one", words) : t("waiting.messages.many", words),
      link: null,
    });
  }
  if (page === "payments" && health.unread !== null) {
    const words = { n: String(health.unread.n), when: when(health.unread.last) };
    lines.push({
      words: health.unread.n === 1 ? t("waiting.unread.one", words) : t("waiting.unread.many", words),
      link: null,
    });
  }
  if (page === "payouts" && health.held > 0) {
    const words = { n: String(health.held) };
    lines.push({
      words: health.held === 1 ? t("waiting.held.one") : t("waiting.held.many", words),
      link: null,
    });
  }
  return lines;
}

/** Whether what a page says of what waits is the simulated partner's, so that the page says so too (T44). */
export const waitsSimulated = (health: MoneyHealth | null, page: MoneyPage): boolean =>
  health !== null && health.simulated && waitingLines(health, page).length > 0;
