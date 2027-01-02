// M20 · The shop's hours and its page as buyers see it, in the Boutique tab (spec §18; ux §17;
// docs/plans/stage-1-app-pro-storefront.md), for whoever holds `manage_branches` at the active branch
// (the api lane's `branch.manage`; FQ35): anyone else gets F11's refusal and nothing is read for them.
// - `useSave`: one `PATCH /v1/branches/{id}` with only what changed, If-Match the version the form started from (moved on,
//   quietly, when the branch saved elsewhere on this phone still holds what the form shows). A VERSION_CONFLICT reads the
//   branch again: if it already holds what was typed (an earlier try went through), it's saved; if what the form shows is
//   unchanged there (another field changed), it's sent once more at the new version; else the form starts from the new
//   version, keeping what the person changed. The fiche's page (src/pro/FicheFlow.tsx) saves with it too.
// - `HoursFlow` (F41): the week as cards (src/pro/hours.ts), saved alone the same way; after a
//   conflict, the days the person changed keep what they typed and the others show the server's. What's typed
//   and not saved is kept as the fiche's is.
// - `PreviewFlow` (F42): the server's public projection (src/api/storefront.ts), memory only, with
//   the time of its answer offline.
// A read refused (the right or the branch gone) reads Espace Pro again, so the gate says where it stands.
// Each form belongs to the branch it opened for: another branch chosen starts it again for that one
// (`key`), so nothing typed for one branch is ever sent for another (ux §17). Offline, the branch as
// last read shows with the time of its last answer, and the saves are held (T52).
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { Redirect, useIsFocused, useRouter } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { branchQuery, updateBranch, type BranchChange, type OwnBranch } from "../api/pro.ts";
import { categoriesQuery } from "../api/profile.ts";
import { FailureError } from "../api/query.ts";
import { hearDetails } from "../api/shopDetails.ts";
import { previewKey, previewQuery } from "../api/storefront.ts";
import { tp } from "../copy/index.ts";
import { useSound } from "../requests/sound.ts";
import { ProWaiting } from "../screens/Pro.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { StorefrontHours, StorefrontPreview } from "../screens/Storefront.tsx";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useProHeader } from "./header.tsx";
import {
  groupsOf,
  hoursLines,
  mergeWeek,
  periodsFrom,
  sameWeek,
  splitGroup,
  type Group,
  type HoursErrors,
  type Slot,
} from "./hours.ts";
import { staleOf } from "./ProductsFlow.tsx";
import { mayManage } from "./words.ts";

export const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };
export const stopKind = (error: unknown) => (failureOf(error).kind === "offline" ? "offline" : "unavailable");

/** A read that failed, or that the phone paused for being offline: the panel with "Réessayer". */
export function stopOf(query: { error: unknown; fetchStatus: string }, retry: () => void): Stopped | null {
  if (query.error) return { kind: stopKind(query.error), retry };
  if (query.fetchStatus === "paused") return { kind: "offline", retry };
  return null;
}

/** A read refused because the right or the branch is gone: Espace Pro's context is read again, and
 * the gate shows F11's refusal or another branch once it has. */
export function useLost(error: unknown) {
  const client = useQueryClient();
  const kind = error ? failureOf(error).kind : null;
  const lost = kind === "forbidden" || kind === "missing";
  useEffect(() => {
    if (lost) void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
  }, [lost, client]);
}

/** The waits and refusals before a storefront screen: the context read, a branch, the right. */
export function useGate(
  context: ProContextState,
  testID: string,
  what: "storefront" | "audience" = "storefront",
): ReactNode | null {
  const header = useProHeader(context);
  const active = context.active;
  if (context.pro && !context.reading && !active) return <Redirect href="/pro/boutique" />;
  if (!active)
    return (
      <ProWaiting
        header={header}
        testID={testID}
        stopped={context.failed ? { kind: stopKind(context.failed), retry: context.retry } : null}
      />
    );
  if (!mayManage(active)) return <Denied context={context} what={what} />;
  return null;
}

/** The branch, read afresh each time a form opens (`refetchOnMount: "always"`), from the phone's copy
 * offline. */
export function useBranch(branchId: string) {
  const send = useApi();
  const branch = useQuery({
    queryKey: keys.branch(branchId),
    queryFn: branchQuery(send, branchId),
    refetchOnMount: "always",
  });
  useLost(branch.error);
  return branch;
}

/** What stands over the form while the branch it starts from can't be read again (T52). */
export const useStale = (branch: ReturnType<typeof useBranch>) =>
  staleOf(branch.data?.at ?? null, useOnline(), [branch], () => void branch.refetch());

/** What the form starts from: the branch once read afresh, or offline the phone's copy. Frozen once
 * set, so a later read doesn't move what the person is changing under them; but a newer copy whose
 * fields this form shows are the same (the hours saved from the fiche, say) becomes the start, so its
 * version is the one sent. */
export function useStart(branch: ReturnType<typeof useBranch>, same: (a: OwnBranch, b: OwnBranch) => boolean) {
  const online = useOnline();
  const [start, setStart] = useState<OwnBranch | null>(null);
  const fresh = branch.isFetchedAfterMount && !branch.isFetching && !branch.isError;
  const usable = branch.data && (fresh || !online) ? branch.data.data : null;
  const cached = branch.data?.data;
  if (start === null && usable) setStart(usable);
  else if (start && cached && cached.version > start.version && same(cached, start)) setStart(cached);
  return [start, setStart] as const;
}

/** The week as typed and not saved, with the hours it was typed over: kept the same way. */
type TypedWeek = { groups: Group[]; over: OwnBranch["hours"] };
export const typedWeekKey = (branchId: string) => keys.branch(branchId, "hours-typed");

/** What a conflict comes to: saved already, worth sending again at the new version, or a refusal to
 * say, with the form now starting from the server's copy. */
type Conflict = "saved" | "again" | { said: string };

/** A save's end and its refusals, shared by the fiche and the hours. `done` leaves the page, only while it's the one in
 * front: an answer that lands after the person went back never closes the page they're on by then. What was typed, kept
 * under `typed`, has then done its work, whenever the answer comes; but not what another visit typed since. `aside`: saved
 * with the page still open under another tab. `lost`: the page was left and it isn't known to be saved. */
export function useSave(
  branchId: string,
  typed: QueryKey,
  done: () => void,
  { aside, lost }: { aside?: (now: OwnBranch) => void; lost?: () => void } = {},
) {
  const send = useApi();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const flying = useRef(false);
  const focused = useIsFocused();
  const front = useRef(focused);
  useEffect(() => {
    front.current = focused;
    return () => {
      front.current = false;
    };
  }, [focused]);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  /** Saved, now or by an earlier try: the branch's name shows in Espace Pro's header and lists
   * (`GET /v1/me/pro`), its public projection in the preview. */
  function landed(sent: unknown, now: OwnBranch) {
    void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
    client.removeQueries({ queryKey: previewKey(branchId), exact: true });
    // Its plans say where their buyers collect (FQ176).
    for (const plans of ["plans", "plan"]) void client.invalidateQueries({ queryKey: keys.branch(branchId, plans) });
    if (client.getQueryData(typed) === sent) client.removeQueries({ queryKey: typed, exact: true });
    if (front.current) done();
    else if (open.current) aside?.(now);
  }

  /** `change`: what to send, or how to make it ready first, files gone up: null when one couldn't, said by its page. */
  async function save(
    version: number,
    change: BranchChange | (() => Promise<BranchChange | null>),
    handlers: {
      conflict: (now: OwnBranch, change: BranchChange) => Conflict;
      field: (failure: Failure) => boolean | string;
    },
  ) {
    if (flying.current) return;
    const sent = client.getQueryData(typed);
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    let sure = false;
    try {
      let ready: BranchChange | null;
      try {
        ready = typeof change === "function" ? await change() : change;
      } catch (error) {
        refused(failureOf(error), handlers.field);
        return;
      }
      if (ready === null) return;
      let at = version;
      // Two tries at most: the second only when a conflict touched nothing this form shows.
      for (let tries = 1; tries <= 2; tries += 1) {
        try {
          const answer = await updateBranch(send, branchId, at, ready);
          client.setQueryData(keys.branch(branchId), answer);
          sure = true;
          landed(sent, answer.data);
          return;
        } catch (error) {
          const failure = failureOf(error);
          if (failure.kind !== "versionConflict") {
            refused(failure, handlers.field);
            return;
          }
          // Changed since the form opened, or an earlier try went through: read it again to see which.
          const now = await client
            .query({
              queryKey: keys.branch(branchId),
              queryFn: branchQuery(send, branchId),
              staleTime: 0,
              retry: false,
            })
            .catch((reread: unknown) => {
              setStopped(stopKind(reread));
              return null;
            });
          if (!now) return;
          const said = handlers.conflict(now.data, ready);
          if (said === "saved") {
            sure = true;
            landed(sent, now.data);
            return;
          }
          if (said === "again" && tries < 2) {
            at = now.data.version;
            continue;
          }
          setRefusal(said === "again" ? tp("storefront.conflict") : said.said);
          return;
        }
      }
    } finally {
      flying.current = false;
      setBusy(false);
      // Nobody is there to read why.
      if (!open.current && !sure) lost?.();
    }
  }

  function refused(failure: Failure, field: (failure: Failure) => boolean | string) {
    if (failure.kind === "offline" || failure.kind === "unavailable") setStopped(failure.kind);
    else if (failure.kind === "forbidden" || (failure.kind === "missing" && field(failure) !== true)) {
      // The right or the branch is gone: Espace Pro is read again, and the gate shows where it stands.
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      setRefusal(tp(failure.kind === "forbidden" ? "register.errors.forbidden" : "register.errors.gone"));
    } else if (failure.kind !== "missing") {
      const placed = field(failure);
      if (placed === false) setRefusal(tp("register.errors.invalid"));
      else if (typeof placed === "string") setRefusal(placed);
    }
  }
  return {
    busy,
    stopped,
    refusal,
    save,
    /** What « Réessayer » would send isn't what the page says any more. */
    settle: () => {
      setStopped(null);
    },
  };
}

export function HoursFlow() {
  const context = useProContext();
  const gate = useGate(context, "hours-waiting");
  if (gate || !context.active) return gate;
  return <Hours key={context.active.branch.id} context={context} active={context.active} />;
}

/** Whether a week as typed is the one saved. */
function holds(groups: readonly Group[], hours: OwnBranch["hours"]): boolean {
  const read = periodsFrom(groups);
  return !("errors" in read) && sameWeek(read.periods, hours);
}

function Hours({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const branchId = active.branch.id;
  const header = useProHeader(context);
  const client = useQueryClient();
  const router = useRouter();
  const online = useOnline();
  const branch = useBranch(branchId);
  const stale = useStale(branch);
  const [start, setStart] = useStart(branch, (a, b) => sameWeek(a.hours, b.hours));
  const [typed] = useState(() => client.getQueryData<TypedWeek>(typedWeekKey(branchId)));
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [errors, setErrors] = useState<HoursErrors>({});
  const forget = () => {
    client.removeQueries({ queryKey: typedWeekKey(branchId), exact: true });
  };
  const leave = () => {
    router.back();
  };
  const { busy, stopped, refusal, save } = useSave(branchId, typedWeekKey(branchId), leave);
  /** What was typed, over the hours as they are now; nothing of it left to save, as for the fiche. */
  const merged = typed && start ? mergeWeek(typed.over, typed.groups, start.hours) : null;
  const settled = merged !== null && start !== null && holds(merged, start.hours);
  useEffect(() => {
    // Until something is typed on this visit: that is kept in its place.
    if (settled && groups === null) client.removeQueries({ queryKey: typedWeekKey(branchId), exact: true });
  }, [settled, groups, client, branchId]);
  if (!start)
    return <ProWaiting header={header} testID="hours-waiting" stopped={stopOf(branch, () => void branch.refetch())} />;
  /** Typed earlier over hours that have changed since: said, as after a refused save. */
  const moved = typed !== undefined && !settled && !sameWeek(typed.over, start.hours);
  const kept = settled ? null : moved ? merged : typed?.groups;
  const shown = groups ?? kept ?? groupsOf(start.hours);

  function change(next: Group[]) {
    setGroups(next);
    setErrors({});
    if (!start) return;
    // Typed back to the hours saved: nothing to keep.
    if (holds(next, start.hours)) forget();
    else client.setQueryData<TypedWeek>(typedWeekKey(branchId), { groups: next, over: start.hours });
  }
  const at = (index: number, update: (group: Group) => Group) =>
    shown.map((group, one) => (one === index ? update(group) : group));

  function onSave() {
    if (!start) return;
    const read = periodsFrom(shown);
    if ("errors" in read) {
      setErrors(read.errors);
      return;
    }
    if (sameWeek(read.periods, start.hours)) {
      forget();
      leave();
      return;
    }
    void save(
      start.version,
      { hours: read.periods },
      {
        conflict: (now) => {
          if (sameWeek(read.periods, now.hours)) return "saved";
          const untouched = sameWeek(now.hours, start.hours);
          setStart(now);
          if (untouched) return "again";
          // Someone changed the hours meanwhile: the days changed here keep what was typed, the
          // others show what's saved now, and nothing is sent before the person looks.
          setGroups(mergeWeek(start.hours, shown, now.hours));
          setErrors({});
          return { said: tp("storefront.hoursConflict") };
        },
        // The server refusing hours the phone accepted: said for the whole week, never on a field
        // that may not be shown.
        field: (failure) =>
          failure.kind === "invalid" && failure.param?.startsWith("hours")
            ? tp("storefront.errors.hoursRefused")
            : false,
      },
    );
  }

  return (
    <StorefrontHours
      header={header}
      stale={stale}
      groups={shown}
      errors={errors}
      branch={start.name}
      zone={start.zone.name}
      onSlot={(group, slot, field: keyof Slot, text) => {
        change(
          at(group, (one) => ({
            ...one,
            slots: one.slots.map((each, index) => (index === slot ? { ...each, [field]: text } : each)),
          })),
        );
      }}
      onClosed={(group) => {
        change(at(group, (one) => ({ ...one, closed: !one.closed })));
      }}
      onAddSlot={(group) => {
        change(at(group, (one) => ({ ...one, slots: [...one.slots.slice(0, 1), { opens: "", closes: "" }] })));
      }}
      onRemoveSlot={(group) => {
        change(at(group, (one) => ({ ...one, slots: one.slots.slice(0, 1) })));
      }}
      onSplit={(group) => {
        change(splitGroup(shown, group));
      }}
      onSave={onSave}
      busy={busy}
      stopped={stopped ? { kind: stopped, retry: onSave } : null}
      refusal={refusal ?? (moved ? tp("storefront.hoursConflict") : undefined)}
      offline={!online}
    />
  );
}

export function PreviewFlow() {
  const context = useProContext();
  const gate = useGate(context, "preview-waiting");
  if (gate || !context.active) return gate;
  return <Preview key={context.active.branch.id} context={context} active={context.active} />;
}

function Preview({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const branchId = active.branch.id;
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const preview = useQuery({
    queryKey: previewKey(branchId),
    queryFn: previewQuery(send, branchId),
    refetchOnMount: "always",
  });
  useLost(preview.error);
  const online = useOnline();
  const sound = useSound();
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  const read = preview.data;
  if (!read)
    return (
      <ProWaiting header={header} testID="preview-waiting" stopped={stopOf(preview, () => void preview.refetch())} />
    );
  const front = read.data.storefront;
  // One that welcomes no buyer for now shows neither, on its page either (FQ42; the founder's §13).
  const shut = read.data.published && front.standing === "closed";
  const details = shut ? undefined : front.details;
  const says = details
    ? {
        note: details.note === undefined ? null : { text: details.note, spoken: details.note },
        voice: details.voice
          ? {
              label: tp("products.page.details.voice"),
              stopSpoken: tp("products.page.details.stopVoice"),
              seconds: details.voice.seconds,
              heard: sound.heard?.id === details.id ? sound.heard : null,
              failed:
                sound.failed?.id === details.id
                  ? tp(`products.page.details.${sound.failed.gone ? "gone" : "unheard"}`)
                  : null,
              onPress: () => {
                sound.press(details.id, () => hearDetails(send, details.id));
              },
            }
          : null,
      }
    : null;
  const names = new Map((categories.data?.data.items ?? []).map((one) => [one.id, one.name]));
  return (
    <StorefrontPreview
      header={header}
      stale={staleOf(read.at, online, [preview], () => void preview.refetch())}
      published={read.data.published}
      // Its address is signed afresh at each reading: drawn once this one is in, so it comes down once (T52).
      photo={shut || !preview.isFetchedAfterMount ? null : read.data.photo}
      says={says}
      name={front.name}
      zone={front.zone.name}
      city={front.locality.name}
      standing={front.standing}
      address={front.address}
      landmark={front.landmark}
      hours={hoursLines(front.hours)}
      categories={front.category_ids.flatMap((id) => {
        const name = names.get(id);
        return name ? [name] : [];
      })}
      onBack={() => {
        router.back();
      }}
    />
  );
}
