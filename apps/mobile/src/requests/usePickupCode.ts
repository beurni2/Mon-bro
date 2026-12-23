// The pickup code on « Ma réservation » (B23; docs/plans/simple-reservation.md; src/screens/Pickup.tsx
// draws it): T13 and FQ50's rules, in one place.
// The code is read only once the buyer ticked the check of the product and the amount and chose
// « Afficher mon code » (handoff 3's D1), never at the page's opening; held by its own query in memory
// while the page is open, offline too, and removed as soon as the page closes (`gcTime: 0`), when the
// check is unticked, and once the reservation reads otherwise than ready (expired at its deadline,
// collected, held by a case). STATE_CONFLICT on its read means the reservation changed: it's read
// again. Never in the persisted cache (src/api/keys.ts), a log or another screen.
// « Obtenir un nouveau code »: asked first, then `reissuePickupCode` under one key for every retry
// (T54); the old code is hidden at once (handoff 4's part 5: the old value masked as soon as it's
// sent), and the new one read once answered. With no answer back the code stays hidden and isn't
// read (F08): a read alone can't tell whether the replacement went, so « Réessayer » sends it again
// under its key, replaced once, and only then reads the code.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { BackHandler, type Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { pickupCodeQuery, reissuePickupCode } from "../api/reservations.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import type { CodeProps } from "../screens/Pickup.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { codeSpoken } from "./pickupWords.ts";

export function usePickupCode({
  reservationId,
  token,
  ready,
  online,
  readAgain,
}: {
  reservationId: string;
  /** The reservation as it reads now, in one word (its state, its hold, its deadline): « Afficher mon
   * code » holds for the one it was chosen for. Once it reads otherwise (held, then released by its case
   * with a new deadline, say), the buyer chooses again. */
  token: string;
  /** To collect as of now (T1). */
  ready: boolean;
  online: boolean;
  /** Reads the reservation again (its query's own `refetch`, the same at every render). */
  readAgain: () => Promise<unknown>;
}): { code: CodeProps; openerRef: RefObject<ComponentRef<typeof Pressable> | null> } {
  const send = useApi();
  const client = useQueryClient();
  const [checked, setChecked] = useState(false);
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const revealed = revealedFor === token && token !== "";
  const usable = ready && checked && revealed;
  // A replacement sent with no answer back (F08): the code is hidden and not read until it's settled.
  // `lost` counts the tries with no answer, so a second one lost is said again.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [lost, setLost] = useState(0);
  const code = useQuery({
    queryKey: keys.pickupCode(reservationId),
    queryFn: pickupCodeQuery(send, reservationId),
    enabled: reservationId !== "" && usable && !unconfirmed,
    gcTime: 0,
  });

  const shown = usable && code.data ? code.data.data : null;
  // Whether the code may be read, as of the latest render: a reissue answered once it may not (past
  // the deadline, the reservation read otherwise) doesn't read the new code.
  const usableNow = useRef(usable);
  useEffect(() => {
    usableNow.current = usable;
  }, [usable]);
  // The page closed: a reissue answered after it reads no code.
  useEffect(
    () => () => {
      usableNow.current = false;
    },
    [],
  );

  // The code goes as soon as it can't be used: unticked, past the deadline, or the reservation read
  // otherwise. The query is removed, so nothing holds it.
  useEffect(() => {
    if (!usable) client.removeQueries({ queryKey: keys.pickupCode(reservationId), exact: true });
  }, [usable, client, reservationId]);

  // STATE_CONFLICT or NOT_FOUND on the code: the reservation changed (handed over, cancelled
  // elsewhere, held, or gone): read it again, and the buyer's list with it. The code's query keeps its
  // refusal, so it isn't read again until the buyer chooses to.
  const codeFailed = code.error ? failureOf(code.error) : null;
  const codeFailure = codeFailed?.kind ?? null;
  const codeWait = codeFailed?.kind === "rateLimited" ? codeFailed.waitSeconds : undefined;
  useEffect(() => {
    if (codeFailure !== "stateConflict" && codeFailure !== "missing") return;
    void readAgain();
    void client.invalidateQueries({ queryKey: keys.myReservations() });
  }, [codeFailure, client, readAgain]);

  const command = useCommand();
  const flying = useRef(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; done: boolean } | null>(null);
  // The question closes by itself once the code can't be used here: held by a case, handed over, expired.
  const open = asking && usable;
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useFocusOnClose(open, opener);
  useAnnounce(open ? "ask" : null, `${tb("pickup.reissueTitle")} ${tb("pickup.reissueBody")}`);
  useAnnounce(notice ? `notice:${notice.text}` : null, notice?.text ?? "");
  useAnnounce(unconfirmed ? `unconfirmed:${String(lost)}` : null, tb("pickup.reissueUnconfirmed"));
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setAsking(false);
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [open]);

  async function reissue() {
    if (flying.current || !online || !ready) return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await reissuePickupCode(send, command.key(`reissue ${reservationId}`), reservationId);
      command.settle();
      setAsking(false);
      setUnconfirmed(false);
      // The old code no longer works: nothing shows it while the new one is read, and only while it may
      // be read here (`usableNow`: open, the reservation as chosen, before its deadline). A refetch
      // ignores `enabled`, so that's the only gate here.
      client.removeQueries({ queryKey: keys.pickupCode(reservationId), exact: true });
      const read = usableNow.current ? await code.refetch() : null;
      setNotice(
        read?.status === "success" && usableNow.current
          ? { text: tb("pickup.reissued"), done: true }
          : { text: tb("pickup.reissuedHidden"), done: false },
      );
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        // The server may have made a new code: the one shown may no longer work, and a read can't say
        // whether it went. It stays hidden, unread, until « Réessayer » sends the same key, so the code
        // is replaced once (F08).
        setAsking(false);
        setUnconfirmed(true);
        setLost((tries) => tries + 1);
        client.removeQueries({ queryKey: keys.pickupCode(reservationId), exact: true });
      } else if (failure.kind === "stateConflict" || failure.kind === "missing") {
        setAsking(false);
        setUnconfirmed(false);
        setNotice({ text: tb("pickup.reissueEnded"), done: false });
        void readAgain();
      } else {
        // Judged on its merits under the key, or limited before it was (the API's promise: a key it
        // committed replays, never limited): no code was made by this key, so the one there works.
        // After a try with no answer, it's read again (F08 ends).
        setUnconfirmed(false);
        setNotice({
          text: failure.kind === "rateLimited" ? tooManyTitle(failure.waitSeconds) : tb("pickup.reissueFailed"),
          done: false,
        });
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  return {
    openerRef: opener,
    code: {
      checked,
      onCheck: () => {
        // Unticked, the code is hidden, and ticked again it waits for « Afficher mon code ».
        setChecked((was) => !was);
        setRevealedFor(null);
        setNotice(null);
      },
      onShow: () => {
        if (!checked || !online) return;
        if (revealed) void code.refetch();
        else setRevealedFor(token);
      },
      shown: shown ? { digits: shown.code, spoken: codeSpoken(shown.code) } : null,
      loading: usable && code.data === undefined && code.fetchStatus === "fetching",
      failed:
        usable &&
        code.data === undefined &&
        code.fetchStatus === "idle" &&
        code.error &&
        codeFailure !== "stateConflict" &&
        codeFailure !== "missing"
          ? {
              // Too many reads: the server's wait, never « check your connection ».
              body: codeWait !== undefined ? tooManyTitle(codeWait) : tb("pickup.codeFailedBody"),
              retry: () => {
                void code.refetch();
              },
            }
          : null,
      offline: !online,
      reissue: {
        asking: open,
        busy,
        unconfirmed,
        notice,
        onAsk: () => {
          setNotice(null);
          setAsking(true);
        },
        onConfirm: () => {
          void reissue();
        },
        onKeep: () => {
          setAsking(false);
        },
        onRetry: () => {
          void reissue();
        },
      },
    },
  };
}
