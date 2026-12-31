// « Compte de versement » as a person uses it (Stage 4, slice 5; M18; spec §18, §32; FQ129; T6, T7, T13, T14, T20, T21, T52,
// T54; docs/plans/stage-4-app-payout-account.md).
// - Whoever holds `view_settlements` at the active branch reads the account; an owner of the shop alone changes it. The
//   server refuses the others anyway.
// - The change is two steps on one page: the new account, then the code sent to the owner's own number. The code isn't
//   tied to the account typed, so going back to correct it sends no other while that one still works.
// - The number, the name and the code live in this page's state and leave with it: in no query, no storage, no message.
//   The code goes when another tab is chosen.
// - A change whose answer never came may have been made. The page then offers that same change again, under the same key
//   (T54), or the account's own page, which is read again each time it shows and says what stands: never another number
//   typed over one the server may already have.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  accountQuery,
  askAccountCode,
  changeAccount,
  type AccountChange,
  type AccountCode,
  type AccountView,
  type PayoutHolder,
  type PayoutNetwork,
} from "../api/payoutAccount.ts";
import { retryable } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { failureOf } from "../prefs/save.ts";
import { bodyMark } from "../requests/draft.ts";
import { AccountCode as CodeStep, AccountNumber, AccountPage } from "../screens/PayoutAccount.tsx";
import { installationId } from "../session/storage.ts";
import { secondsUntil, stopwatch } from "../signin/clock.ts";
import { toE164 } from "../ui/fields.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { waitText } from "../screens/failures.ts";
import { accountPageOf } from "./accountWords.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useProHeader } from "./header.tsx";
import { readsMoney, useMoney } from "./MoneyFlow.tsx";
import { useGate } from "./ProductsFlow.tsx";

export const ACCOUNT = "/pro/boutique/argent/compte";
export const CHANGE = "/pro/boutique/argent/compte/changer";

function useAccount(context: ProContextState) {
  const send = useApi();
  const branchId = context.active?.branch.id ?? "";
  const merchantId = context.active?.branch.merchant_id ?? "";
  const allowed = readsMoney(context);
  const query = useQuery({
    queryKey: keys.branch(branchId, "account"),
    queryFn: accountQuery(send, merchantId),
    enabled: allowed,
  });
  return { allowed, ...useMoney("account", query, branchId, allowed) };
}
/** Why an owner can't give an account yet: Mon Bro has verified no name for it (FQ129), or the partner pays out to no
 * network. Null when they can. */
const missingOf = (read: AccountView) =>
  read.holders.length === 0 ? tp("account.errors.shop") : read.networks.length === 0 ? tp("account.noNetwork") : null;
/** The account is the whole shop's: it's said when the person follows more than one of its branches. */
const several = ({ active, pro }: ProContextState) =>
  (pro?.branches ?? []).filter(({ branch }) => branch.merchant_id === active?.branch.merchant_id).length > 1;

/** Back to the account's page, left once: a page put in its place would stand there twice. */
function ToAccount() {
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      router.dismissTo(ACCOUNT);
    }, [router]),
  );
  return null;
}

/** M18 / Compte de versement. */
export function AccountScreen() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const { allowed, read, now, stops } = useAccount(context);
  const gate = useGate(context, "account-gate");
  if (gate) return gate;
  if (!allowed) return <Denied context={context} what="money" />;
  return (
    <AccountPage
      header={header}
      view={read ? accountPageOf(read, now) : null}
      {...stops}
      offline={!online}
      several={several(context)}
      reason={context.owner && read ? missingOf(read) : null}
      onChange={
        context.owner && read && missingOf(read) === null
          ? () => {
              router.push(CHANGE);
            }
          : null
      }
    />
  );
}

/** « Changer de numéro » or « Ajouter un numéro », an owner's alone. */
export function ChangeAccountScreen() {
  const context = useProContext();
  const header = useProHeader(context);
  const { allowed, read, stops } = useAccount(context);
  const gate = useGate(context, "account-gate");
  if (gate) return gate;
  if (!allowed || !context.active) return <Denied context={context} what="money" />;
  if (!context.owner) return <ToAccount />;
  if (!read) return <AccountPage header={header} view={null} {...stops} offline={false} onChange={null} />;
  if (missingOf(read) !== null) return <ToAccount />;
  return <Change key={context.active.branch.id} context={context} active={context.active} read={read} />;
}

type Errors = Partial<Record<"network" | "phone" | "holder" | "code", string>>;
type Request = "ask" | "change";
/** What the last request said that no field holds. */
type Said =
  | { of: Request; kind: "offline" | "unavailable" }
  | { of: Request; kind: "tooMany"; wait?: number }
  | { of: Request; kind: "refused"; words: string };

function Change({ context, active, read }: { context: ProContextState; active: BranchAccess; read: AccountView }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const client = useQueryClient();
  const command = useCommand();
  const merchantId = active.branch.merchant_id;
  const accountKey = keys.branch(active.branch.id, "account");
  const [chosen, setChosen] = useState<PayoutNetwork | null>(
    read.networks.length === 1 ? (read.networks[0] ?? null) : null,
  );
  // One the partner stopped paying out to since, or a name no longer verified, is chosen no more.
  const network = chosen && read.networks.some(({ id }) => id === chosen.id) ? chosen : null;
  const [phone, setPhone] = useState("");
  const [held, setHeld] = useState<PayoutHolder | null>(read.holders.length === 1 ? (read.holders[0] ?? null) : null);
  const holder = held && read.holders.includes(held) ? held : null;
  const [code, setCode] = useState("");
  const [asked, setAsked] = useState<{ code: AccountCode; receivedAt: number } | null>(null);
  const [step, setStep] = useState<"number" | "code">("number");
  const [errors, setErrors] = useState<Errors>({});
  /** The submits a field refused, for the focus to go to the first one (ux §03). */
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<Request | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  /** A change whose answer never came. The server may have made it, so the same one alone can be sent again, and the only
   * other way is the account's own page, which reads what stands. */
  const [lost, setLost] = useState<AccountChange | null>(null);
  const [now, setNow] = useState(stopwatch);
  const flying = useRef(false);

  const left = (at: string, when: number) =>
    asked ? secondsUntil(at, { serverTime: asked.code.serverTime, receivedAt: asked.receivedAt }, when) : 0;
  const resendIn = asked ? left(asked.code.resendAt, now) : 0;
  /** While the code sent a moment ago still works, by the server's own times, no other is sent. */
  const codeLeft = asked ? left(asked.code.expiresAt, now) : 0;
  const counting = resendIn > 0;
  useEffect(() => {
    if (!counting) return undefined;
    const timer = setInterval(() => {
      setNow(stopwatch());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [counting]);
  useEffect(() => {
    if (!asked) return undefined;
    const { serverTime, expiresAt } = asked.code;
    const life = secondsUntil(expiresAt, { serverTime, receivedAt: asked.receivedAt }, stopwatch());
    const timer = setTimeout(() => {
      setNow(stopwatch());
    }, life * 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [asked]);

  // Another tab chosen: the code goes (T13), unless a change that may have been made still needs it.
  const focused = useIsFocused();
  useEffect(() => {
    if (focused || flying.current || lost) return;
    setCode("");
  }, [focused, lost]);

  const tooMany = said?.kind === "tooMany" ? said : null;
  const wait = useWaitDown(tooMany, () => {
    setSaid(null);
  });
  const waits = (of: Request) => tooMany?.of === of && wait !== null;
  const tooManyWords = tooMany
    ? wait === null
      ? tp("account.rateLimitedLater")
      : tp("account.rateLimited", { time: waitText(wait) })
    : null;
  useAnnounce(tooMany ? "tooMany" : null, tooManyWords ?? undefined);
  /** What was said goes with the step or the field it was about; a wait runs to its end. */
  const quiet = () => {
    setSaid((were) => (were?.kind === "tooMany" ? were : null));
  };

  const toAccount = () => {
    router.dismissTo(ACCOUNT);
  };
  const back = () => {
    if (flying.current) return;
    if (lost) {
      toAccount();
      return;
    }
    setStep("number");
    quiet();
  };
  useAndroidBack(step === "code" ? back : null);

  /** One request at a time; what refused it, in this page's words. */
  async function run(of: Request, request: () => Promise<void>) {
    if (flying.current) return;
    flying.current = true;
    setBusy(of);
    setSaid((were) => (were?.kind === "tooMany" && were.of !== of ? were : null));
    try {
      await request();
    } catch (error) {
      refused(of, error);
    } finally {
      flying.current = false;
      setBusy(null);
    }
  }

  const again = () => client.invalidateQueries({ queryKey: accountKey, exact: true });
  const refuse = (which: Errors) => {
    setErrors(which);
    setAttempt((count) => count + 1);
    if (!which.code) setStep("number");
  };

  function refused(of: Request, error: unknown) {
    const failure = failureOf(error);
    if (failure.kind === "offline" || failure.kind === "unavailable") setSaid({ of, kind: failure.kind });
    else if (failure.kind === "rateLimited")
      setSaid({ of, kind: "tooMany", ...(failure.waitSeconds === null ? {} : { wait: failure.waitSeconds }) });
    else if (failure.kind === "rule" && (failure.code === "CODE_INVALID" || failure.code === "CODE_EXPIRED"))
      refuse({ code: tp("account.errors.code") });
    else if (failure.kind === "invalid" && failure.param === "network_id") {
      setChosen(null);
      void again();
      refuse({ network: tp("account.errors.networkGone") });
    } else if (failure.kind === "invalid" && failure.param === "holder") {
      setHeld(null);
      void again();
      refuse({ holder: tp("account.errors.holderGone") });
    } else if (failure.kind === "invalid" && failure.param === "phone")
      refuse({ phone: tp("account.errors.phoneRefused") });
    else if (failure.kind === "stateConflict") {
      // The shop's check was taken back: read again, the account's own page says so.
      void again();
      setSaid({ of, kind: "refused", words: tp("account.errors.shop") });
    } else {
      // The right or the shop is gone: Espace Pro is read again, and the gate shows where it stands.
      if (failure.kind === "forbidden" || failure.kind === "missing")
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      setSaid({ of, kind: "refused", words: tp("account.errors.refused") });
    }
  }

  const ask = () =>
    run("ask", async () => {
      const sent = await askAccountCode(send, merchantId, await installationId());
      const receivedAt = stopwatch();
      setNow(receivedAt);
      setAsked({ code: sent, receivedAt });
      setCode("");
      setErrors({});
      setStep("code");
    });

  const e164 = toE164(phone);

  function next() {
    const missing: Errors = {
      ...(network ? {} : { network: tp("account.errors.network") }),
      ...(e164 ? {} : { phone: tp("account.errors.phone") }),
      ...(holder ? {} : { holder: tp("account.errors.holder") }),
    };
    if (Object.keys(missing).length > 0) {
      refuse(missing);
      return;
    }
    setErrors({});
    if (asked && left(asked.code.expiresAt, stopwatch()) > 0) {
      quiet();
      setStep("code");
    } else void ask();
  }

  function confirm() {
    if (!lost) {
      if (code.length !== 6) {
        refuse({ code: tp("account.errors.codeIncomplete") });
        return;
      }
      if (!network || !holder) {
        refuse({
          ...(network ? {} : { network: tp("account.errors.networkGone") }),
          ...(holder ? {} : { holder: tp("account.errors.holderGone") }),
        });
        return;
      }
    }
    setErrors({});
    void run("change", async () => {
      const body = lost ?? {
        challenge_id: asked?.code.challengeId ?? "",
        code,
        installation_id: await installationId(),
        network_id: network?.id ?? "",
        holder: holder ?? "owner",
        phone: e164 ?? "",
      };
      try {
        // Its mark stands for what it sends beside its key: neither the number nor the code is kept there (T13).
        const answer = await changeAccount(send, command.key(bodyMark(JSON.stringify(body))), merchantId, body);
        command.settle();
        // A read begun before the change would bring the last account back.
        await client.cancelQueries({ queryKey: accountKey, exact: true });
        client.setQueryData(accountKey, answer);
        toAccount();
      } catch (error) {
        command.settle(error);
        if (retryable(error)) setLost(body);
        else if (!keepsKey(error)) setLost(null);
        throw error;
      }
    });
  }

  const shared = {
    header,
    simulated: read.simulated,
    offline: !online,
    stopped:
      said?.kind === "offline" || said?.kind === "unavailable"
        ? {
            kind: said.kind,
            retry: () => {
              if (said.of === "change") confirm();
              else void ask();
            },
          }
        : null,
    refusal: said?.kind === "refused" ? said.words : undefined,
    attempt,
  };
  const typed = (field: keyof Errors) => {
    setErrors((were) => ({ ...were, [field]: undefined }));
    quiet();
  };
  if (step === "code" && asked && chosen && held)
    return (
      <CodeStep
        {...shared}
        busy={busy === "change"}
        tooMany={tooManyWords}
        held={waits("change")}
        suffix={asked.code.suffix}
        network={chosen.name}
        phone={phone}
        holder={held}
        onEdit={back}
        lost={lost !== null}
        code={code}
        onCode={(digits) => {
          setCode(digits);
          typed("code");
        }}
        codeError={errors.code}
        resendIn={resendIn}
        resending={busy === "ask"}
        resendHeld={waits("ask")}
        onResend={() => void ask()}
        onSubmit={confirm}
      />
    );
  const coded = codeLeft > 0;
  return (
    <AccountNumber
      {...shared}
      busy={busy !== null}
      tooMany={tooMany?.of === "ask" && !coded ? tooManyWords : null}
      held={waits("ask") && !coded}
      first={read.account === null}
      networks={read.networks}
      network={network?.id ?? null}
      onNetwork={(id) => {
        setChosen(read.networks.find((one) => one.id === id) ?? null);
        typed("network");
      }}
      networkError={errors.network}
      phone={phone}
      onPhone={(digits) => {
        setPhone(digits);
        typed("phone");
      }}
      phoneError={errors.phone}
      holder={holder}
      holders={read.holders}
      onHolder={(one) => {
        setHeld(one);
        typed("holder");
      }}
      holderError={errors.holder}
      coded={coded}
      onSubmit={next}
    />
  );
}
