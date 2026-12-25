// « Compte de versement » in its words (vous), as handoff 7's F10 draws M18 (Stage 4, slice 5;
// docs/plans/stage-4-app-payout-account.md). The screens only draw what these give.
// - The account by its network and its last two digits (T13), and when it was given, so that an owner sees a change
//   they didn't make (FQ129).
// - « Vérifié » is the partner's word alone. Until it's said, or until the 72 hours after a change have passed, one
//   sentence says what the payouts wait for.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import type { AccountView } from "../api/payoutAccount.ts";
import { tp } from "../copy/index.ts";
import type { Said } from "./counterWords.ts";

export type AccountPageView = {
  simulated: boolean;
  /** Null while the shop has given none. */
  account: {
    line: Said;
    state: string;
    /** What the payouts wait for; null when nothing holds them. */
    waits: Said | null;
    given: Said;
  } | null;
};

/** `now`: the server's time now (T1). */
export function accountPageOf({ account, simulated }: AccountView, now: string): AccountPageView {
  if (!account) return { simulated, account: null };
  const said = (key: "account.waitsUntil" | "account.notBefore" | "account.given", at: string): Said => ({
    text: tp(key, { when: formatDateTime(at, { now }) }),
    spoken: tp(key, { when: formatFullDateTime(at) }),
  });
  const same = (words: string): Said => ({ text: words, spoken: words });
  const until =
    account.waitsUntil !== null && Date.parse(account.waitsUntil) > Date.parse(now) ? account.waitsUntil : null;
  const waits = {
    checking: () => (until ? said("account.waitsUntil", until) : same(tp("account.waits"))),
    verified: () => (until ? said("account.notBefore", until) : null),
    refused: () => same(tp("account.another")),
  };
  return {
    simulated,
    account: {
      line: {
        text: tp("account.line", { network: account.network, suffix: account.suffix }),
        spoken: tp("account.lineSpoken", { network: account.network, suffix: account.suffix }),
      },
      state: tp(`account.states.${account.state}`),
      waits: waits[account.state](),
      given: said("account.given", account.givenAt),
    },
  };
}
