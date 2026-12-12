// B08's commands (docs/plans/stage-2-app-requests.md, part 4e; src/screens/Manage.tsx draws them):
// "Prolonger ma recherche", "Fermer ma recherche" and "Rouvrir ma recherche" (`renewIntent`,
// `closeIntent`), each under its key (T54) and `If-Match` with the version shown, so a command never
// applies to a request that changed since it was read; and "Ajouter des zones à cette recherche"
// (`updateIntent` with `extra_zone_ids` alone, T17), on its own screen.
// - A try with no answer keeps its key: "Réessayer" sends the same command, and the server answers the
//   one it made, never a second (T54). Offline, nothing goes, and a try that got no answer stays
//   "Action non confirmée".
// - A request changed meanwhile (VERSION_CONFLICT, STATE_CONFLICT) is read again and said "Ta recherche
//   a changé"; nothing is sent again by itself.
// - The answer is the request now: it replaces the one in memory (never on the phone's storage: it
//   holds the budget, T8), and Recherches is read again.
// - Adding zones takes no key (the operation has none): `If-Match` makes a second try of one that went
//   through a VERSION_CONFLICT, and the request read again says whether it did.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { addIntentZones, closeIntent, intentQuery, renewIntent, stateNow, type Zone } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { zonesQuery } from "../api/profile.ts";
import { retryable } from "../api/query.ts";
import type { IntentBody } from "../api/shapes.ts";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { AddZones, type ManageBusy, type ManageNotice } from "../screens/Manage.tsx";
import { RequestWaiting, type RequestStopped } from "../screens/Request.tsx";
import { MOST_EXTRA_ZONES } from "./draft.ts";

const LIST = "/recherches";

export type ManageAction = "extend" | "close" | "reopen";

/** The way a failed command is said, and whether the request is read again. */
function noticeOf(error: unknown): { notice: ManageNotice; readAgain: boolean } {
  const failure = failureOf(error);
  if (failure.kind === "versionConflict" || failure.kind === "stateConflict")
    return { notice: { kind: "changed" }, readAgain: true };
  if (failure.kind === "missing") return { notice: { kind: "changed" }, readAgain: true };
  if (failure.kind === "rule" && failure.code === "NO_ELIGIBLE_BRANCH")
    return { notice: { kind: "noneNow" }, readAgain: false };
  if (failure.kind === "rule" && failure.code === "INTENT_EXPIRED")
    return { notice: { kind: "expired" }, readAgain: true };
  if (failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE")
    return { notice: { kind: "zoneClosed" }, readAgain: false };
  return { notice: { kind: "failed" }, readAgain: false };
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

/** The detail's commands: what's under way, what the last one did, and the question before closing
 * or reopening a fulfilled request. */
export function useManage() {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const mounted = useMounted();
  // The command under way, if any: a second press while it's out sends nothing.
  const sending = useRef(false);
  // The command of a try that got no answer, by its body: offline, it stays "Action non confirmée".
  const lost = useRef<string | null>(null);
  const [busy, setBusy] = useState<ManageBusy>(null);
  const [notice, setNotice] = useState<ManageNotice | null>(null);
  const [ask, setAsk] = useState<"close" | "reopen" | null>(null);
  const [last, setLast] = useState<ManageAction | null>(null);
  // F25: when a fulfilled request opened again, by the answer, for as long as the detail is open.
  const [reopenedAt, setReopenedAt] = useState<string | null>(null);

  const run = async (action: ManageAction, intent: IntentBody) => {
    if (sending.current) return;
    setLast(action);
    const body = `${action}:${intent.id}:${String(intent.version)}`;
    if (!online) {
      setNotice({ kind: lost.current === body ? "lost" : "offline" });
      return;
    }
    const was = stateNow({ state: intent.state, expiresAt: intent.expires_at }, intent.server_time);
    sending.current = true;
    setBusy(action);
    setNotice(null);
    const key = command.key(body);
    try {
      const answer =
        action === "close"
          ? await closeIntent(send, key, intent.id, intent.version)
          : await renewIntent(send, key, intent.id, intent.version);
      command.settle();
      lost.current = null;
      client.setQueryData(keys.intent(intent.id), { data: answer.data, at: answer.at });
      void client.invalidateQueries({ queryKey: keys.myIntents() });
      if (!mounted.current) return;
      setAsk(null);
      if (action === "extend") setNotice({ kind: "extended" });
      else if (action === "reopen" && was === "fulfilled") setReopenedAt(answer.data.updated_at);
      else if (action === "reopen") setNotice({ kind: "reopened" });
    } catch (error) {
      command.settle(error);
      if (retryable(error)) {
        lost.current = body;
        if (mounted.current) setNotice({ kind: "lost" });
        return;
      }
      lost.current = null;
      const said = noticeOf(error);
      if (said.readAgain) void client.invalidateQueries({ queryKey: keys.intent(intent.id) });
      if (!mounted.current) return;
      setNotice(said.notice);
      // The question no longer fits a request that changed, or that no shop can answer now.
      if (said.readAgain || said.notice.kind === "noneNow") setAsk(null);
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(null);
    }
  };

  return {
    busy,
    notice,
    ask,
    last,
    reopenedAt,
    run,
    /** Opens a question, or closes it ("Garder ma recherche", "Ne pas rouvrir", Back). */
    setAsk: (next: "close" | "reopen" | null) => {
      if (sending.current) return;
      setAsk(next);
      setNotice(null);
    },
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
  const city = scope.me?.locality ?? null;
  const zones = useQuery({
    queryKey: keys.zones(city?.id ?? ""),
    queryFn: zonesQuery(send, city?.id ?? ""),
    enabled: city !== null,
  });
  const [picked, setPicked] = useState<readonly Zone[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<ManageNotice | null>(null);
  const [done, setDone] = useState<readonly string[] | null>(null);
  const sending = useRef(false);
  const lost = useRef<string | null>(null);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.navigate({ pathname: "/recherches/[id]", params: { id: intentId } });
  };
  const found = intent.data?.data;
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
        stopped={stopped}
        onRetry={() => void intent.refetch()}
      />
    );
  }

  const own = found.zones.map((zone) => ({ id: zone.id, name: zone.name }));
  const others = zones.data
    ? zones.data.data.items
        .filter((zone) => !own.some((one) => one.id === zone.id))
        .map((zone) => ({ id: zone.id, name: zone.name }))
    : null;
  const state = stateNow({ state: found.state, expiresAt: found.expires_at }, found.server_time);
  // Only an active request takes zones: an expired one says so, any other has changed since.
  const blocked: ManageNotice | null =
    state === "active" ? null : state === "expired" ? { kind: "expired" } : { kind: "changed" };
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
    if (sending.current || picked.length === 0 || blocked) return;
    const ids = picked.map((zone) => zone.id);
    const body = `${String(found.version)}:${[...ids].sort().join(",")}`;
    if (!online) {
      setNotice({ kind: lost.current === body ? "lost" : "offline" });
      return;
    }
    sending.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const answer = await addIntentZones(send, found.id, found.version, ids);
      lost.current = null;
      const now = answer.data.intent;
      client.setQueryData(keys.intent(now.id), { data: now, at: answer.at });
      void client.invalidateQueries({ queryKey: keys.myIntents() });
      if (mounted.current) setDone(now.zones.map((zone) => zone.name));
    } catch (error) {
      if (retryable(error)) {
        lost.current = body;
        if (mounted.current) setNotice({ kind: "lost" });
        return;
      }
      const tried = lost.current === body;
      lost.current = null;
      const failure = failureOf(error);
      if (tried && failure.kind === "versionConflict") {
        // The try with no answer may have added them: the request as it is now says.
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
          void client.invalidateQueries({ queryKey: keys.myIntents() });
          if (mounted.current) setDone(fresh.data.zones.map((zone) => zone.name));
          return;
        }
        if (mounted.current) setNotice({ kind: "changed" });
        return;
      }
      const said = noticeOf(error);
      if (said.readAgain) void client.invalidateQueries({ queryKey: keys.intent(found.id) });
      // A zone closed meanwhile: the city's zones read again, so it's no longer offered.
      if (said.notice.kind === "zoneClosed") void client.invalidateQueries({ queryKey: keys.zones(city?.id ?? "") });
      if (mounted.current) setNotice(said.notice);
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <AddZones
      onBack={back}
      title={found.product.title}
      zones={own}
      picked={picked}
      others={others}
      othersStopped={zones.error !== null && zones.fetchStatus !== "fetching"}
      onToggle={toggle}
      search={search}
      onSearch={setSearch}
      onSend={() => void add()}
      busy={busy}
      blocked={blocked !== null}
      notice={notice ?? blocked}
      onRetry={
        notice?.kind === "lost" || notice?.kind === "offline" || notice?.kind === "failed"
          ? () => void add()
          : undefined
      }
      done={done ? { zones: done } : undefined}
    />
  );
}
