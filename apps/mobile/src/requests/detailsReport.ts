// A buyer reports what a shop says about its product to Mon Bro (spec §19; ADR-092), under it in Le Prix du Jour (B11) and
// on an offer (B09): the same button, panel and thanks as a message's (src/requests/reportFlow.ts), in this page's words.
// A guest signs in first and comes back to it: the server takes it from an account alone.
import { useRouter } from "expo-router";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { reportShopDetails } from "../api/shopDetails.ts";
import type { ReportReason } from "../api/threads.ts";
import { tb } from "../copy/index.ts";
import type { ReportItemView } from "../screens/Report.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { detailsReportView, useReport, type DetailsReportWords } from "./reportFlow.ts";
import { useBuyerReportSend } from "./reporting.ts";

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

/** The reports of the details on the page, `ids`. `next`: the page, where a guest comes back once signed in; `onSignIn`: what it keeps for then. `onRefused`:
 * they may have changed, or gone, meanwhile. */
export function useDetailsReport(
  ids: readonly string[],
  { next, onSignIn, onRefused }: { next: string; onSignIn?: () => void; onRefused: () => void },
): (id: string, shop: string) => ReportItemView {
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const report = useReport(keys.shopDetails(), signedIn, ids, (id, said, key) =>
    reportShopDetails(send, key, id, said),
  );
  const reporting = useBuyerReportSend(report, online, {
    onRefused,
    own: { title: tb("shopSays.report.ownTitle"), body: tb("shopSays.report.ownBody") },
  });
  return (id, shop) => {
    const view = detailsReportView(
      report,
      id,
      shop,
      detailsReportWords(),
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
