// B08's commands (docs/plans/stage-2-app-requests.md, part 4e; src/screens/Manage.tsx draws them):
// "Prolonger ma recherche", "Fermer ma recherche" and "Rouvrir ma recherche" (`renewIntent`,
// `closeIntent`), each under its key (T54) and `If-Match` with the version shown, so a command never
// applies to a request that changed since it was read; and "Ajouter des zones à cette recherche"
// (`updateIntent` with `extra_zone_ids` alone, T17), on its own screen.
// - A try with no answer is held as it was sent, its key and its version: "Réessayer", or the same
//   command pressed again, sends exactly that, whatever has been read since, and the server answers
//   the command it made or VERSION_CONFLICT, never a second change (T54). Offline, nothing goes, and
//   a try with no answer stays "Action non confirmée" until a read shows the request moved on.
// - A question (closing, reopening a fulfilled request) sends the version it was asked about: a
//   request changed meanwhile answers VERSION_CONFLICT, never a change the buyer didn't see.
// - A request changed meanwhile (VERSION_CONFLICT, STATE_CONFLICT) is read again and said "Ta
//   recherche a changé"; nothing is sent again by itself.
// - The answer is the request now: a read still out is cancelled first, so it can't draw the request
//   as it was over the answer; it replaces the one in memory (never on the phone's storage: it holds
//   the budget, T8), and Recherches is read again. Each result is said to a screen reader.
// - Adding zones takes no key (the operation has none): `If-Match` makes a second try of one that went
//   through a VERSION_CONFLICT, and the request read again says whether it did.
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, newCommand } from "../api/commands.ts";
import { addIntentZones, closeIntent, intentQuery, renewIntent, stateNow, type Zone } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { zonesQuery } from "../api/profile.ts";
import { retryable, type Fetched } from "../api/query.ts";
import type { IntentBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { AddZones, noticeWords, type ManageBusy, type ManageNotice } from "../screens/Manage.tsx";
import { RequestWaiting, type RequestStopped } from "../screens/Request.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { MOST_EXTRA_ZONES } from "./draft.ts";

const LIST = "/recherches";

export type ManageAction = "extend" | "close" | "reopen";

/** What a command is about: the request, the version shown, and its state then. */
type Target = { id: string; version: number; was: IntentBody["state"] };
/** A try with no answer, as it was sent. */
type Held = { action: ManageAction; target: Target; key: string };
/** A notice as given: the request's version it speaks of, and its turn, so a second one is said. */
type Said = { notice: ManageNotice; version: number; turn: number };

const targetOf = (intent: IntentBody): Target => ({
  id: intent.id,
  version: intent.version,
  was: stateNow({ state: intent.state, expiresAt: intent.expires_at }, intent.server_time),
});

/** A notice said while a try with no answer is still held (lost, or too many tries after it): a read
 * of the request then says what that try did. */
const holdsTry = (notice: ManageNotice) =>
  notice.kind === "lost" || (notice.kind === "rateLimited" && notice.held === true);

/** The way a failed command is said, and whether the request is read again. */
function noticeOf(error: unknown): { notice: ManageNotice; readAgain: boolean } {
  const failure = failureOf(error);
  if (failure.kind === "versionConflict" || failure.kind === "stateConflict" || failure.kind === "missing")
    return { notice: { kind: "changed" }, readAgain: true };
  if (failure.kind === "rateLimited")
    return { notice: { kind: "rateLimited", wait: failure.waitSeconds }, readAgain: false };
  if (failure.kind === "intentLimit") return { notice: { kind: "openLimit" }, readAgain: false };
  if (failure.kind === "invalid" && failure.param === "extra_zone_ids")
    return { notice: { kind: "tooMany" }, readAgain: false };
  if (failure.kind === "rule" && failure.code === "NO_ELIGIBLE_BRANCH")
    return { notice: { kind: "noneNow" }, readAgain: false };
  if (failure.kind === "rule" && failure.code === "INTENT_EXPIRED")
    return { notice: { kind: "expired" }, readAgain: true };
  if (failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE")
    return { notice: { kind: "zoneClosed" }, readAgain: false };
  return { notice: { kind: "failed" }, readAgain: false };
}

/** The request as a command answered it, unless a read already has a later version (part 4f's edit
 * keeps its answer the same way). */
export async function keepAnswer(client: QueryClient, answer: Fetched<IntentBody>) {
  const key = keys.intent(answer.data.id);
  // A read still out would draw the request as it was over the answer.
  await client.cancelQueries({ queryKey: key });
  const held = client.getQueryData<Fetched<IntentBody | null>>(key)?.data;
  // A later read stays, with the time it was read at, from which the server's time goes on (T1; `changeKept`).
  if (!held || held.version <= answer.data.version)
    client.setQueryData<Fetched<IntentBody | null>>(key, { data: answer.data, at: answer.at });
  void client.invalidateQueries({ queryKey: keys.myIntents() });
}

/** A notice's words for a screen reader, said once as it appears (its key changes). */
function useSayNotice(key: string | null, notice: ManageNotice | null, category: string | null) {
  const words = notice ? noticeWords(notice, category) : null;
  useAnnounce(key, words ? `${words.title}. ${words.body}` : "");
}

function useMounted() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}

/** The questions whose command is sent from their screen, never from the detail's "Réessayer". */
const asks = (held: Held) => held.action === "close" || (held.action === "reopen" && held.target.was === "fulfilled");

/** The detail's commands: what's under way, what the last one did, and the question before closing
 * or reopening a fulfilled request; `found` is the request as last read. */
export function useManage(found: IntentBody | null | undefined) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const mounted = useMounted();
  // The command under way, if any: a second press while it's out sends nothing.
  const sending = useRef(false);
  // A try with no answer, as it went (the ref for the command, the state for the screen).
  const held = useRef<Held | null>(null);
  const [heldNow, setHeldNow] = useState<Held | null>(null);
  const hold = (next: Held | null) => {
    held.current = next;
    setHeldNow(next);
  };
  const turn = useRef(0);
  const [busy, setBusy] = useState<ManageBusy>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [ask, setAsk] = useState<{ which: "close" | "reopen"; target: Target } | null>(null);
  // The last command that went nowhere (offline, or refused on its merits), for its "Réessayer".
  const [last, setLast] = useState<{ action: ManageAction; target: Target } | null>(null);
  // F25: when a fulfilled request opened again, by the answer, while the request reads at that version.
  const [reopened, setReopened] = useState<{ at: string; version: number } | null>(null);

  const say = useCallback((notice: ManageNotice | null, version = 0) => {
    turn.current += 1;
    setSaid(notice ? { notice, version, turn: turn.current } : null);
  }, []);

  const go = async (action: ManageAction, target: Target) => {
    if (sending.current) return;
    // The same command as a try with no answer: exactly that again, its key and version (T54).
    const h = held.current;
    const again = h && h.action === action && h.target.id === target.id ? h : null;
    const sent = again?.target ?? target;
    setLast({ action, target: sent });
    if (!online) {
      say({ kind: again ? "lost" : "offline" }, sent.version);
      return;
    }
    sending.current = true;
    setBusy(action);
    say(null);
    const key = again?.key ?? newCommand().key;
    try {
      const answer =
        action === "close"
          ? await closeIntent(send, key, sent.id, sent.version)
          : await renewIntent(send, key, sent.id, sent.version);
      hold(null);
      await keepAnswer(client, answer);
      if (!mounted.current) return;
      setAsk(null);
      setLast(null);
      if (action === "extend") say({ kind: "extended" }, answer.data.version);
      else if (action === "reopen" && sent.was === "fulfilled")
        setReopened({ at: answer.data.updated_at, version: answer.data.version });
      else if (action === "reopen") say({ kind: "reopened" }, answer.data.version);
    } catch (error) {
      if (retryable(error)) {
        hold({ action, target: sent, key });
        if (mounted.current) say({ kind: "lost" }, sent.version);
        return;
      }
      // A refusal that judged nothing (too many tries, an ended session) leaves a try with no answer
      // held: its key may have been applied, and the next press sends it again (T54).
      if (!keepsKey(error)) hold(null);
      const failed = noticeOf(error);
      if (failed.readAgain) void client.invalidateQueries({ queryKey: keys.intent(sent.id) });
      if (!mounted.current) return;
      say(
        failed.notice.kind === "rateLimited" && again ? { ...failed.notice, held: true } : failed.notice,
        sent.version,
      );
      // The question no longer fits a request that changed, that no shop can answer now, or that has no room to open.
      if (failed.readAgain || failed.notice.kind === "noneNow" || failed.notice.kind === "openLimit") setAsk(null);
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  // Closing the question: "Garder ma recherche", "Ne pas rouvrir", its chevron or Android's Back.
  // Nothing while its command is out. A try with no answer stays said on the detail, and the
  // request is read again to show what it is now.
  const dismiss = useCallback(() => {
    if (sending.current) return;
    if (ask && held.current?.target.id === ask.target.id)
      void client.invalidateQueries({ queryKey: keys.intent(ask.target.id) });
    setAsk(null);
    setSaid((was) => (was && holdsTry(was.notice) ? was : null));
  }, [ask, client]);

  // What the detail shows of the last command, as the request now reads: a result only while the
  // request is at the version it made; a try with no answer, once a read shows the request moved
  // on, is what that read says.
  const version = found?.version ?? null;
  const moved = said !== null && version !== null && version !== said.version;
  const notice: ManageNotice | null =
    said === null
      ? null
      : moved && holdsTry(said.notice)
        ? { kind: "changed" }
        : moved && (said.notice.kind === "extended" || said.notice.kind === "reopened")
          ? null
          : said.notice;
  const shownReopened = reopened && version === reopened.version ? reopened : null;
  const asking = ask !== null && Boolean(found);
  const shown = asking ? (said?.notice ?? null) : notice;
  useSayNotice(shown && said ? `${shown.kind}:${String(said.turn)}` : null, shown, found?.category?.name ?? null);
  useAnnounce(
    shownReopened ? `reopened:${String(shownReopened.version)}` : null,
    `${tb("manage.reopenedTitle")}. ${tb("manage.reopenedBody")}`,
  );

  const h = heldNow;
  const retry =
    notice?.kind === "lost" && h && !asks(h)
      ? () => void go(h.action, h.target)
      : (notice?.kind === "offline" || notice?.kind === "failed") && last
        ? () => void go(last.action, last.target)
        : undefined;
  const askRetry =
    ask && (said?.notice.kind === "lost" || said?.notice.kind === "offline" || said?.notice.kind === "failed")
      ? () => void go(ask.which, ask.target)
      : undefined;

  return {
    busy,
    /** The last command's result or failure on the detail, and its "Réessayer". */
    notice,
    retry,
    /** The question showing, with its own notice and "Réessayer". */
    ask: asking ? ask : null,
    askNotice: said?.notice ?? null,
    askRetry,
    /** The command of a try with no answer still held for the request shown: its button sends that
     * try again (part 4's F20). */
    heldAction: h && found && h.target.id === found.id ? h.action : null,
    reopenedAt: shownReopened?.at ?? null,
    /** A command pressed on the detail, about the request as shown. */
    run: (action: ManageAction) => {
      if (found) void go(action, targetOf(found));
    },
    /** Opens a question about the request as shown now. */
    open: (which: "close" | "reopen") => {
      if (sending.current || !found) return;
      setAsk({ which, target: targetOf(found) });
      say(null);
    },
    /** The question answered yes: its command, at the version it was asked about. */
    confirm: () => {
      if (ask) void go(ask.which, ask.target);
    },
    dismiss,
  };
}

/** B08 · Ajouter des zones. */
export function AddZonesScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const scope = useBuyerScope();
  const mounted = useMounted();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const intentId = typeof id === "string" ? id : "";
  const intent = useQuery({
    queryKey: keys.intent(intentId),
    queryFn: intentQuery(send, intentId),
    enabled: intentId !== "",
  });
  // The city's zones: the buyer's city now (a zone carries no locality; the pilot has one city).
  const city = scope.me?.locality ?? null;
  const zones = useQuery({
    queryKey: keys.zones(city?.id ?? ""),
    queryFn: zonesQuery(send, city?.id ?? ""),
    enabled: city !== null,
  });
  const [picked, setPicked] = useState<readonly Zone[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ notice: ManageNotice; turn: number } | null>(null);
  const [done, setDone] = useState<readonly string[] | null>(null);
  const sending = useRef(false);
  // The body of a try with no answer: offline, it stays "Action non confirmée".
  const lost = useRef<string | null>(null);
  const turn = useRef(0);
  const say = (notice: ManageNotice | null) => {
    turn.current += 1;
    setSaid(notice ? { notice, turn: turn.current } : null);
  };

  const found = intent.data?.data;
  const own = found?.zones.map((zone) => ({ id: zone.id, name: zone.name })) ?? [];
  // Zones ticked that a read shows the request now holds: a try with no answer added them.
  const pending = picked.filter((zone) => !own.some((one) => one.id === zone.id));
  const addedSince = said !== null && holdsTry(said.notice) && picked.length > 0 && pending.length === 0;
  const shownDone = done ?? (addedSince && found ? found.zones.map((zone) => zone.name) : null);
  const now = useServerNow(found?.server_time, intent.dataUpdatedAt, found ? [found.expires_at] : []);
  const state = found
    ? stateNow({ state: found.state, expiresAt: found.expires_at }, new Date(now).toISOString())
    : null;
  // Only an active request takes zones: an expired one says so, any other no longer takes them.
  const blocked: ManageNotice | null =
    state === null || state === "active" ? null : state === "expired" ? { kind: "expiredNow" } : { kind: "noZones" };
  const notice = shownDone ? null : (said?.notice ?? blocked);
  const category = found?.category?.name ?? null;
  useSayNotice(notice ? `${notice.kind}:${String(said?.turn ?? 0)}` : null, notice, category);
  useSayNotice(shownDone ? "done" : null, shownDone ? { kind: "zonesAdded" } : null, category);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.navigate({ pathname: "/recherches/[id]", params: { id: intentId } });
  };
  if (intentId === "" || found === null || !found) {
    const stopped: RequestStopped =
      intentId === "" || found === null
        ? { kind: "gone" }
        : intent.fetchStatus === "paused" || (intent.error !== null && failureOf(intent.error).kind === "offline")
          ? { kind: "offline" }
          : intent.error && intent.fetchStatus !== "fetching"
            ? { kind: "failed" }
            : { kind: "loading" };
    return (
      <RequestWaiting
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.navigate(LIST);
        }}
        onList={() => {
          router.navigate(LIST);
        }}
        stopped={stopped}
        onRetry={() => void intent.refetch()}
      />
    );
  }

  const others = zones.data
    ? zones.data.data.items
        .filter((zone) => !own.some((one) => one.id === zone.id))
        .map((zone) => ({ id: zone.id, name: zone.name }))
    : null;
  const toggle = (zone: Zone) => {
    setPicked((was) =>
      was.some((one) => one.id === zone.id)
        ? was.filter((one) => one.id !== zone.id)
        : was.length >= MOST_EXTRA_ZONES
          ? was
          : [...was, zone],
    );
  };
  const holdsAll = (holder: IntentBody, ids: readonly string[]) =>
    ids.every((zoneId) => holder.zones.some((zone) => zone.id === zoneId));

  const add = async () => {
    if (sending.current || pending.length === 0) return;
    const ids = pending.map((zone) => zone.id);
    const body = `${String(found.version)}:${[...ids].sort().join(",")}`;
    // The request over meanwhile: a try with no answer is still asked about, as it may have added them.
    if (blocked && lost.current !== body) return;
    if (!online) {
      say({ kind: lost.current === body ? "lost" : "offline" });
      return;
    }
    sending.current = true;
    setBusy(true);
    say(null);
    try {
      const answer = await addIntentZones(send, found.id, found.version, ids);
      lost.current = null;
      const now = answer.data.intent;
      await keepAnswer(client, { data: now, at: answer.at });
      if (mounted.current) setDone(now.zones.map((zone) => zone.name));
    } catch (error) {
      if (retryable(error)) {
        lost.current = body;
        if (mounted.current) say({ kind: "lost" });
        return;
      }
      const tried = lost.current === body;
      const failure = failureOf(error);
      if (tried && failure.kind === "versionConflict") {
        // The try with no answer may have added them: the request as it is now says.
        await client.cancelQueries({ queryKey: keys.intent(found.id) });
        const fresh = await client
          .query({
            queryKey: keys.intent(found.id),
            queryFn: intentQuery(send, found.id),
            networkMode: "always",
            retry: false,
            staleTime: 0,
          })
          .catch(() => null);
        if (fresh?.data && holdsAll(fresh.data, ids)) {
          lost.current = null;
          void client.invalidateQueries({ queryKey: keys.myIntents() });
          if (mounted.current) setDone(fresh.data.zones.map((zone) => zone.name));
          return;
        }
        // Read, it changed otherwise; not read, it's still not known.
        if (fresh) lost.current = null;
        if (mounted.current) say({ kind: fresh ? "changed" : "lost" });
        return;
      }
      // As for the commands: too many tries or an ended session leave a try with no answer held.
      if (!keepsKey(error)) lost.current = null;
      const failed = noticeOf(error);
      if (failed.readAgain) void client.invalidateQueries({ queryKey: keys.intent(found.id) });
      // A zone closed meanwhile: the city's zones read again, so it's no longer offered.
      if (failed.notice.kind === "zoneClosed") void client.invalidateQueries({ queryKey: keys.zones(city?.id ?? "") });
      if (mounted.current)
        say(failed.notice.kind === "rateLimited" && tried ? { ...failed.notice, held: true } : failed.notice);
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <AddZones
      onBack={back}
      title={found.product.title}
      category={category}
      zones={own}
      picked={pending}
      others={others}
      othersStopped={zones.error !== null && zones.fetchStatus !== "fetching"}
      onToggle={toggle}
      search={search}
      onSearch={setSearch}
      onSend={() => void add()}
      busy={busy}
      blocked={blocked !== null}
      notice={notice}
      onRetry={
        notice?.kind === "lost" || notice?.kind === "offline" || notice?.kind === "failed"
          ? () => void add()
          : undefined
      }
      done={shownDone ? { zones: shownDone } : undefined}
    />
  );
}
