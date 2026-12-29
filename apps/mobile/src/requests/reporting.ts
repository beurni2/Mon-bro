// A buyer's report to Mon Bro as it's sent (spec §19; T52, T54): one of the branch's messages (B09,
// src/requests/ThreadFlow.tsx), or what a shop says about its product (src/requests/detailsReport.ts; ADR-092). What
// became of it shows in part 3's notice (F38); the shop's own is src/pro/reporting.ts.
import { useState } from "react";

import { keepsKey } from "../api/commands.ts";
import { retryable } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { tooManyTitle } from "../screens/failures.ts";
import type { NoticeView } from "../screens/Report.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";

/** Whether a command is in doubt after `error`: no answer, or one that judged nothing while it was
 * in doubt already (src/api/commands.ts `keepsKey`: too many tries, a session that ended). */
const doubtAfter = (error: unknown, before: boolean) => retryable(error) || (before && keepsKey(error));

/** What a report's failure says: a report nobody knows the end of may have arrived, and « Réessayer »
 * sends it again under the same key (T54), as it still does after too many tries while in doubt; any
 * other failure says it wasn't sent. */
type Notice = Pick<NoticeView, "kind" | "title" | "body"> & {
  retry: boolean;
  /** Too many tries while in doubt: the server's wait, counted down with « Réessayer » held. */
  wait?: number | undefined;
};
const reportLost = (): Notice => ({
  kind: "lost",
  title: tb("thread.report.lostTitle"),
  body: tb("thread.report.lostBody"),
  retry: true,
});
function reportNotice(error: unknown, doubt: boolean, own?: { title: string; body: string }): Notice {
  const failure = failureOf(error);
  switch (failure.kind) {
    case "forbidden":
      // What's reported is the account's own shop's (FORBIDDEN): it can change it.
      if (own) return { kind: "refused", ...own, retry: false };
      return notSent(doubt);
    case "offline":
    case "unavailable":
      return reportLost();
    case "rateLimited":
      return doubt
        ? {
            ...reportLost(),
            kind: "wait",
            title: tooManyTitle(failure.waitSeconds),
            wait: failure.waitSeconds ?? undefined,
          }
        : {
            kind: "wait",
            title: tooManyTitle(failure.waitSeconds),
            body: tb("thread.report.rateLimitedBody"),
            retry: false,
          };
    default:
      return notSent(doubt);
  }
}
const notSent = (doubt: boolean): Notice =>
  doubt
    ? reportLost()
    : {
        kind: "refused",
        title: tb("thread.report.refusedTitle"),
        body: tb("thread.report.refusedBody"),
        retry: false,
      };

/** Sends the report the flow holds (`useReport`), and says what stopped it. `onRefused` after every refusal that judged
 * it: what's reported may have changed. `own`: what's said to staff who report their own shop. */
export function useBuyerReportSend(
  report: { locked: boolean; submit: () => Promise<unknown> },
  online: boolean,
  { onRefused, own }: { onRefused: () => void; own?: { title: string; body: string } },
) {
  const [reported, setReported] = useState<Notice | null>(null);
  const [turns, setTurns] = useState(0);
  // Too many tries while in doubt: counted down, then « Réessayer » again (F38).
  const wait = useWaitDown(reported, (ended) => {
    setTurns((count) => count + 1);
    setReported((now) => (now === ended ? reportLost() : now));
  });
  useAnnounce(reported ? `report:${String(turns)}` : null, reported ? `${reported.title}. ${reported.body}` : "");

  async function send() {
    // Never queued offline (T52): « Réessayer » waits for the connection as the send does.
    if (!online) return;
    setReported(null);
    const before = report.locked;
    const error = await report.submit();
    if (error === null) return;
    setTurns((count) => count + 1);
    setReported(reportNotice(error, doubtAfter(error, before), own));
    const { kind } = failureOf(error);
    if (kind !== "offline" && kind !== "unavailable" && kind !== "rateLimited") onRefused();
  }

  const notice: NoticeView | null = reported && {
    kind: reported.kind,
    title: wait === null ? reported.title : tooManyTitle(wait),
    body: reported.body,
    retry: reported.retry
      ? {
          label: tb("thread.retry"),
          onPress: () => void send(),
          disabled: !online || (wait !== null && wait > 0),
        }
      : undefined,
  };
  return {
    send: () => void send(),
    clear: () => {
      setReported(null);
    },
    failures: { notice },
  };
}
