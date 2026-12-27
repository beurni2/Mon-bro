// The buyer's case about a reservation, for the way to it from « Ma réservation » (F43, F47;
// docs/plans/stage-2-app-support.md): the one that holds it or stands about it, else the one that
// decided it. Read from the buyer's cases only when the reservation says a case is behind it (held, or
// resolved by one), memory only (T14). A plan's reservation is helped through its payment (Stage 6), so its
// case is found by that payment.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import type { TheirPayment } from "../api/payments.ts";
import { caseAbout, myCasesQuery } from "../api/support.ts";
import { startAnother } from "./CaseFormFlow.tsx";
import type { Said } from "./matchWords.ts";
import { caseLineOf } from "./supportWords.ts";

/** « Obtenir de l’aide » for one a plan made: through its payment, its case or the form about it. A case about the shop
 * holds the sale: one that stands beside a sale to collect or collected is about something else, and the shop can still
 * be reported beside it (FQ130). */
export function useHelpWithPayment(paymentId: string, paid: TheirPayment | null): () => void {
  const router = useRouter();
  const client = useQueryClient();
  return () => {
    if (paid?.caseId && paid.problems.length === 0)
      router.push({ pathname: "/assistance/[id]", params: { id: paid.caseId } });
    else {
      if (paid?.caseId) startAnother(client, paymentId, paid.problems);
      router.push({ pathname: "/assistance/nouveau", params: { paiement: paymentId } });
    }
  };
}

export type FollowCase = { line: Said; onPress: () => void };

export function useCaseAbout(aboutId: string, behind: boolean, now: number): FollowCase | null {
  const router = useRouter();
  const send = useApi();
  const cases = useQuery({
    queryKey: keys.supportCases(),
    queryFn: myCasesQuery(send),
    enabled: behind && aboutId !== "",
  });
  const one = behind && cases.data ? caseAbout(cases.data.data, aboutId) : null;
  return one
    ? {
        line: caseLineOf(one, now),
        onPress: () => {
          router.push({ pathname: "/assistance/[id]", params: { id: one.id } });
        },
      }
    : null;
}
