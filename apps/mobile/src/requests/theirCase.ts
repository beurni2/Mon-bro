// The buyer's case about a reservation, for the way to it from « Ma réservation » (F43, F47;
// docs/plans/stage-2-app-support.md): the one that holds it or stands about it, else the one that
// decided it. Read from the buyer's cases only when the reservation says a case is behind it (held, or
// resolved by one), memory only (T14). A plan's reservation is helped through its payment (Stage 6), so its
// case is found by that payment.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { caseAbout, myCasesQuery } from "../api/support.ts";
import type { Said } from "./matchWords.ts";
import { caseLineOf } from "./supportWords.ts";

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
