// What Mon Bro should have done by itself and hasn't (getStudioServiceHealth; spec §33; T1, T9, T13), said by what a
// buyer or a shop misses, never by a task's name. An answer Studio can't read whole is refused, never read as nothing
// waiting; work this Studio has no words for yet is still shown.
import { formatDateTime } from "@monbro/domain/format";

import type { ServiceHealthBody } from "./api.ts";
import { t } from "./page-strings.ts";
import { amount, each, instant, must, record, text, whole } from "./reading.ts";
import { whole as written } from "./usage.ts";

type Work = ServiceHealthBody["late"][number]["work"];

const WORDS = {
  photos: "service.work.photos",
  search: "service.work.search",
  alerts: "service.work.alerts",
  price_checks: "service.work.price_checks",
  reservations: "service.work.reservations",
  payments: "service.work.payments",
  refunds: "service.work.refunds",
  payouts: "service.work.payouts",
  statements: "service.work.statements",
  plans: "service.work.plans",
  cleanup: "service.work.cleanup",
} as const satisfies Readonly<Record<Work, string>>;
const isWork = (work: string): work is Work => Object.hasOwn(WORDS, work);

export interface LateLine {
  readonly label: string;
  readonly value: string;
}
export interface ServiceHealth {
  /** What waits, the oldest first; empty when all goes on. */
  readonly late: readonly LateLine[];
  readonly serverTime: string;
}

/** What the page shows of the answer, or null when it isn't one Studio can read whole. */
export const pickServiceHealth = (raw: unknown): ServiceHealth | null =>
  whole(() => {
    const health = record(raw);
    const serverTime = must(health["server_time"], instant);
    const late = each(health["late"], (one) => {
      const its = record(one);
      const work = must(its["work"], text);
      const waiting = must(its["waiting"], amount);
      const since = must(its["since"], instant);
      return {
        label: t(isWork(work) ? WORDS[work] : "service.work.other"),
        value: t("service.waiting", { count: written(waiting), time: formatDateTime(since, { now: serverTime }) }),
      };
    });
    return { late, serverTime };
  });

/** À traiter's line once something is late; null with none, and for a time the contract doesn't allow. */
export function lateLine(since: unknown, now: string): string | null {
  const at = instant(since);
  return at === null ? null : t("service.line.title", { time: formatDateTime(at, { now }) });
}
