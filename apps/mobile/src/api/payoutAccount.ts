// « Compte de versement » (Stage 4, slice 5; M18; spec §32; FQ129; T7, T9, T13, T14, T21, T54;
// docs/plans/stage-4-app-payout-account.md): the mobile money account that receives a shop's payouts, as its owner and
// its finance role read it, and its change by an owner alone, with a code sent to their own number.
// - The answer has the account's network, its last two digits and whose it is, nothing more of it. The whole number
//   leaves in one request and is kept nowhere: no query holds it, no error and no log. Nobody types a name: the account is
//   the owner's or the shop's, and the server knows the one Mon Bro verified.
// - Read under the active branch, so that it goes with the right to read it (src/api/cache.ts `NEEDS`), and in memory
//   only (T14): its key isn't one of PERSISTED's shapes (src/api/keys.ts).
import { commandHeaders } from "./commands.ts";
import { fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isPayoutAccountCode,
  isPayoutAccountView,
  PAYOUT_ACCOUNT_STATES,
  PAYOUT_HOLDERS,
  type PayoutAccountChangeBody,
  type PayoutAccountCodeBody,
  type PayoutAccountViewBody,
} from "./shapes.ts";

export type PayoutNetwork = { id: string; name: string };
export type PayoutHolder = (typeof PAYOUT_HOLDERS)[number];
export type PayoutAccount = {
  network: string;
  suffix: string;
  /** One a later version adds reads as being checked, never as verified. */
  state: (typeof PAYOUT_ACCOUNT_STATES)[number];
  givenAt: string;
  /** No payout goes to it before, checked or not (FQ129). */
  waitsUntil: string | null;
};
export type AccountView = {
  /** Null while the shop has given none. */
  account: PayoutAccount | null;
  /** Those a new one may be on, in the order to show them. */
  networks: PayoutNetwork[];
  /** The names Mon Bro has verified for this shop: none before its check, and then no account can be given. */
  holders: PayoutHolder[];
  simulated: boolean;
  serverTime: string;
};
export type AccountCode = {
  challengeId: string;
  /** Of the owner's own number, which the code went to. */
  suffix: string;
  expiresAt: string;
  resendAt: string;
  serverTime: string;
};
export type AccountChange = PayoutAccountChangeBody;

const viewOf = ({ account, networks, holders, simulated, server_time }: PayoutAccountViewBody): AccountView => ({
  account: account
    ? {
        network: account.network,
        suffix: account.number_suffix,
        state: PAYOUT_ACCOUNT_STATES.find((one) => one === account.state) ?? "checking",
        givenAt: account.changed_at,
        waitsUntil: account.payouts_wait_until ?? null,
      }
    : null,
  networks: networks.map(({ id, name }) => ({ id, name })),
  holders: PAYOUT_HOLDERS.filter((one) => holders.includes(one)),
  simulated,
  serverTime: server_time,
});

export const accountQuery = (send: Send, merchantId: string) => async (): Promise<Fetched<AccountView>> => {
  const answer = await fetched(
    send,
    { method: "GET", path: "/v1/merchants/{merchant_id}/payout-account", params: { merchant_id: merchantId } },
    isPayoutAccountView,
  );
  return { data: viewOf(answer.data), at: answer.at };
};

const codeOf = (body: PayoutAccountCodeBody): AccountCode => ({
  challengeId: body.challenge_id,
  suffix: body.phone_suffix,
  expiresAt: body.expires_at,
  resendAt: body.resend_available_at,
  serverTime: body.server_time,
});

/** Sends a code to the owner's own number. The contract gives it no key: another press asks for another code, which the
 * server limits (T21). */
export const askAccountCode = async (send: Send, merchantId: string, installation: string): Promise<AccountCode> =>
  codeOf(
    (
      await fetched(
        send,
        {
          method: "POST",
          path: "/v1/merchants/{merchant_id}/payout-account/codes",
          params: { merchant_id: merchantId },
          body: { installation_id: installation },
        },
        isPayoutAccountCode,
      )
    ).data,
  );

/** Gives the account, or another in its place. Its key goes with every retry (T54). */
export const changeAccount = async (
  send: Send,
  key: string,
  merchantId: string,
  body: AccountChange,
): Promise<Fetched<AccountView>> => {
  const answer = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/merchants/{merchant_id}/payout-account/changes",
      params: { merchant_id: merchantId },
      body,
      headers: commandHeaders(key),
    },
    isPayoutAccountView,
  );
  return { data: viewOf(answer.data), at: answer.at };
};
