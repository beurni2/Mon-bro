// A buyer reports what a shop says about its product to Mon Bro (spec §19; ADR-092), under it in Le Prix du Jour (B11) and
// on an offer (B09): the same button, panel and thanks as a message's (src/requests/reportFlow.ts), in this page's words.
// A guest signs in first and comes back to it: the server takes it from an account alone.
import type { QueryKey } from "@tanstack/react-query";
import { useRouter } from "expo-router";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { reportBuyingPlan } from "../api/buyingPlans.ts";
import { reportShopDetails } from "../api/shopDetails.ts";
import type { Send } from "../api/session.ts";
import type { Report, ReportReason } from "../api/threads.ts";
import { tb } from "../copy/index.ts";
import type { ReportItemView } from "../screens/Report.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { detailsReportView, useReport, type DetailsReportWords } from "./reportFlow.ts";
import { useBuyerReportSend } from "./reporting.ts";

type ReportPage = { next: string; onSignIn?: () => void; onRefused: () => void };

/** The buyer's words for it. */
export const detailsReportWords = (): DetailsReportWords => ({
  label: tb("shopSays.report.action"),
  spoken: (shop) => tb("shopSays.report.actionSpoken", { shop }),
  done: tb("shopSays.report.done"),
  thanks: { title: tb("shopSays.report.done"), body: tb("shopSays.report.thanks") },
  title: tb("shopSays.report.title"),
  question: tb("shopSays.report.question"),
  reason: (reason: ReportReason) => tb(`thread.report.reasons.${reason}`),
  noteLabel: tb("thread.report.note"),
  noteHint: tb("thread.report.noteHint"),
  privacy: tb("shopSays.report.private"),
  send: tb("thread.report.send"),
  sending: tb("thread.report.sending"),
  cancel: tb("thread.report.cancel"),
});

/** The reports of some things on a buyer's page, `ids`: what each is, how it's sent, and the words. `next`: the page, where a guest comes back once signed in; `onSignIn`: what it keeps for then. `onRefused`:
 * they may have changed, or gone, meanwhile. */
export function useBuyerReport(
  what: {
    subject: QueryKey;
    ids: readonly string[];
    deliver: (send: Send, key: string, id: string, report: Report) => Promise<unknown>;
    words: DetailsReportWords;
    /** Said to whoever reports their own. */
    own: { title: string; body: string };
  },
  { next, onSignIn, onRefused }: ReportPage,
): (id: string, shop: string) => ReportItemView {
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const report = useReport(what.subject, signedIn, what.ids, (id, said, key) => what.deliver(send, key, id, said));
  const reporting = useBuyerReportSend(report, online, {
    onRefused,
    own: what.own,
  });
  return (id, shop) => {
    const view = detailsReportView(
      report,
      id,
      shop,
      what.words,
      online,
      reporting.failures,
      reporting.send,
      reporting.clear,
    );
    return signedIn
      ? view
      : {
          ...view,
          onOpen: () => {
            onSignIn?.();
            router.push({ pathname: "/connexion", params: { next } });
          },
        };
  };
}

/** The reports of what shops say on the page. */
export const useDetailsReport = (ids: readonly string[], page: ReportPage) =>
  useBuyerReport(
    {
      subject: keys.shopDetails(),
      ids,
      deliver: reportShopDetails,
      words: detailsReportWords(),
      own: { title: tb("shopSays.report.ownTitle"), body: tb("shopSays.report.ownBody") },
    },
    page,
  );

/** Reporting a Plan d'achat (B32), in its own words. */
export const buyingReportWords = (): DetailsReportWords => ({
  ...detailsReportWords(),
  spoken: () => tb("buying.report.actionSpoken"),
  done: tb("buying.report.done"),
  thanks: { title: tb("buying.report.done"), body: tb("shopSays.report.thanks") },
  title: tb("buying.report.title"),
  question: tb("buying.report.question"),
  privacy: tb("buying.report.private"),
});

/** The report of a Plan d'achat (spec §19; FQ186), on its page, in its own words. */
export const useBuyingPlanReport = (planId: string, offered: boolean, page: ReportPage) =>
  useBuyerReport(
    {
      subject: ["buying-plan-reports"],
      ids: offered ? [planId] : [],
      deliver: reportBuyingPlan,
      words: buyingReportWords(),
      own: { title: tb("buying.report.ownTitle"), body: tb("buying.report.ownBody") },
    },
    page,
  );
