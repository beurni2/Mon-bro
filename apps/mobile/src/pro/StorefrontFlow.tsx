// M20 · Fiche de la boutique as a person uses it, in the Boutique tab (spec §18; ux §17;
// docs/plans/stage-1-app-pro-storefront.md), for whoever holds `manage_branches` at the active branch
// (the api lane's `branch.manage`; FQ35): anyone else gets F11's refusal and nothing is read for them.
// - `FicheFlow` (F40): the branch read afresh by id, its name and address in the fields; "Enregistrer
//   la fiche" sends one `PATCH /v1/branches/{id}` with only what changed, If-Match the version the
//   form started from. A VERSION_CONFLICT reads the branch again: if it already holds what was typed
//   (an earlier try went through), it's saved; else the form starts from the new version, keeping
//   what was typed in the fields the person changed.
// - `HoursFlow` (F41): the week as cards (src/pro/hours.ts), saved alone the same way.
// - `PreviewFlow` (F42): the server's public projection (src/api/storefront.ts), memory only.
// Each form belongs to the branch it opened for: another branch chosen starts it again for that one
// (`key`), so nothing typed for one branch is ever sent for another (ux §17). Offline, the branch as
// last read shows with the time of its last answer, and the saves are held (T52).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useRef, useState, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { branchQuery, updateBranch, type BranchChange, type OwnBranch } from "../api/pro.ts";
import { categoriesQuery } from "../api/profile.ts";
import { FailureError, type Fetched } from "../api/query.ts";
import { previewKey, previewQuery } from "../api/storefront.ts";
import { tp } from "../copy/index.ts";
import { AccessDenied } from "../screens/Branches.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { StorefrontFiche, StorefrontHours, StorefrontPreview } from "../screens/Storefront.tsx";
import { useProContext, type ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import { groupsOf, hoursLines, periodsFrom, splitGroup, type Group, type HoursErrors, type Slot } from "./hours.ts";
import { mayManage, rolesLine } from "./words.ts";

const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };
const stopKind = (error: unknown) => (failureOf(error).kind === "offline" ? "offline" : "unavailable");

/** A read that failed, or that the phone paused for being offline: the panel with "Réessayer". */
function stopOf(query: { error: unknown; fetchStatus: string }, retry: () => void): Stopped | null {
  if (query.error) return { kind: stopKind(query.error), retry };
  if (query.fetchStatus === "paused") return { kind: "offline", retry };
  return null;
}

/** The waits and refusals before a storefront screen: the context read, a branch, the right. */
function useGate(context: ProContextState, testID: string): ReactNode | null {
  const header = useProHeader(context);
  const router = useRouter();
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
  if (!mayManage(active))
    return (
      <AccessDenied
        header={header}
        what="storefront"
        role={rolesLine(active.roles)}
        onBack={() => {
          router.dismissTo("/pro/boutique");
        }}
      />
    );
  return null;
}

/** The branch, read afresh each time a form opens (`refetchOnMount: "always"`), from the phone's copy
 * offline. */
function useBranch(branchId: string) {
  const send = useApi();
  return useQuery({
    queryKey: keys.branch(branchId),
    queryFn: branchQuery(send, branchId),
    refetchOnMount: "always",
  });
}

/** The time of the copy shown, offline (T52). */
function useStale(answer: Fetched<OwnBranch> | undefined, retry: () => void) {
  const online = useOnline();
  return online ? null : { refreshedAt: answer?.at ?? null, onRetry: retry };
}

/** What the form starts from: the branch once read afresh, or offline the phone's copy. Frozen once
 * set, so a later read doesn't move what the person is changing under them. */
function useStart(branch: ReturnType<typeof useBranch>) {
  const online = useOnline();
  const [start, setStart] = useState<OwnBranch | null>(null);
  const fresh = branch.isFetchedAfterMount && !branch.isFetching && !branch.isError;
  const usable = branch.data && (fresh || !online) ? branch.data.data : null;
  if (start === null && usable) setStart(usable);
  return [start, setStart] as const;
}

/** A save's end and its refusals, shared by the fiche and the hours. */
function useSave(branchId: string, done: () => void) {
  const send = useApi();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const flying = useRef(false);

  async function save(
    version: number,
    change: BranchChange,
    handlers: { conflict: (now: OwnBranch) => boolean; field: (failure: Failure) => boolean },
  ) {
    if (flying.current) return;
    flying.current = true;
    setBusy(true);
    setStopped(null);
    setRefusal(undefined);
    try {
      const answer = await updateBranch(send, branchId, version, change);
      client.setQueryData(keys.branch(branchId), answer);
      // The branch's name shows in Espace Pro's header and lists (`GET /v1/me/pro`), its public
      // projection in the preview.
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      client.removeQueries({ queryKey: previewKey(branchId), exact: true });
      done();
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") setStopped(failure.kind);
      else if (failure.kind === "versionConflict") {
        // Changed since the form opened, or an earlier try went through: read it again to see which.
        const now = await client
          .query({ queryKey: keys.branch(branchId), queryFn: branchQuery(send, branchId), staleTime: 0, retry: false })
          .catch((reread: unknown) => {
            setStopped(stopKind(reread));
            return null;
          });
        if (now && handlers.conflict(now.data)) done();
        else if (now) setRefusal(tp("storefront.conflict"));
      } else if (failure.kind === "forbidden" || failure.kind === "missing") {
        // The right or the branch is gone: Espace Pro is read again, and the gate shows where it stands.
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        setRefusal(tp(failure.kind === "forbidden" ? "register.errors.forbidden" : "register.errors.gone"));
      } else if (!handlers.field(failure)) setRefusal(tp("register.errors.invalid"));
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }
  return { busy, stopped, refusal, save };
}

export function FicheFlow() {
  const context = useProContext();
  const gate = useGate(context, "fiche-waiting");
  if (gate || !context.active) return gate;
  return <Fiche key={context.active.branch.id} context={context} branchId={context.active.branch.id} />;
}

function Fiche({ context, branchId }: { context: ProContextState; branchId: string }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const branch = useBranch(branchId);
  const stale = useStale(branch.data, () => void branch.refetch());
  const [start, setStart] = useStart(branch);
  const [name, setName] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ name?: string | undefined; address?: string | undefined }>({});
  const { busy, stopped, refusal, save } = useSave(branchId, () => {
    router.back();
  });
  if (!start)
    return <ProWaiting header={header} testID="fiche-waiting" stopped={stopOf(branch, () => void branch.refetch())} />;
  const shownName = name ?? start.name;
  const shownAddress = address ?? start.address;

  function onSave() {
    if (!start) return;
    const next = { name: shownName.trim(), address: shownAddress.trim() };
    const missing = {
      ...(next.name === "" ? { name: tp("storefront.errors.name") } : {}),
      ...(next.address === "" ? { address: tp("storefront.errors.address") } : {}),
    };
    setErrors(missing);
    if (Object.keys(missing).length > 0) return;
    const change: BranchChange = {
      ...(next.name === start.name ? {} : { name: next.name }),
      ...(next.address === start.address ? {} : { address: next.address }),
    };
    if (Object.keys(change).length === 0) {
      router.back();
      return;
    }
    void save(start.version, change, {
      conflict: (now) => {
        // Saved already if the server holds what was typed; else start from it, keeping each field
        // the person changed.
        if ((change.name ?? now.name) === now.name && (change.address ?? now.address) === now.address) return true;
        setStart(now);
        if (change.name === undefined) setName(null);
        if (change.address === undefined) setAddress(null);
        return false;
      },
      field: (failure) => {
        if (failure.kind !== "invalid" && failure.kind !== "rule") return false;
        const field = failure.param?.endsWith("name") ? "name" : failure.param?.endsWith("address") ? "address" : null;
        if (!field) return false;
        setErrors({ [field]: tp("storefront.errors.noNumber") });
        return true;
      },
    });
  }

  return (
    <StorefrontFiche
      header={header}
      stale={stale}
      name={shownName}
      onName={(text) => {
        setName(text);
        setErrors((now) => ({ ...now, name: undefined }));
      }}
      nameError={errors.name}
      city={start.locality.name}
      zone={start.zone.name}
      address={shownAddress}
      onAddress={(text) => {
        setAddress(text);
        setErrors((now) => ({ ...now, address: undefined }));
      }}
      addressError={errors.address}
      onHours={() => {
        router.push("/pro/boutique/horaires");
      }}
      onPreview={() => {
        router.push("/pro/boutique/apercu");
      }}
      onSave={onSave}
      busy={busy}
      stopped={stopped ? { kind: stopped, retry: onSave } : null}
      refusal={refusal}
      offline={!online}
    />
  );
}

export function HoursFlow() {
  const context = useProContext();
  const gate = useGate(context, "hours-waiting");
  if (gate || !context.active) return gate;
  return <Hours key={context.active.branch.id} context={context} branchId={context.active.branch.id} />;
}

/** Whether two weeks of periods are the same, in any order. */
const sameWeek = (a: readonly OwnBranch["hours"][number][], b: readonly OwnBranch["hours"][number][]) => {
  const line = (hours: typeof a) =>
    hours
      .map((one) => `${one.day} ${one.opens} ${one.closes}`)
      .sort()
      .join("|");
  return line(a) === line(b);
};

function Hours({ context, branchId }: { context: ProContextState; branchId: string }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const branch = useBranch(branchId);
  const stale = useStale(branch.data, () => void branch.refetch());
  const [start, setStart] = useStart(branch);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [errors, setErrors] = useState<HoursErrors>({});
  const { busy, stopped, refusal, save } = useSave(branchId, () => {
    router.back();
  });
  if (!start)
    return <ProWaiting header={header} testID="hours-waiting" stopped={stopOf(branch, () => void branch.refetch())} />;
  const shown = groups ?? groupsOf(start.hours);

  function change(next: Group[]) {
    setGroups(next);
    setErrors({});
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
      router.back();
      return;
    }
    void save(
      start.version,
      { hours: read.periods },
      {
        conflict: (now) => {
          if (sameWeek(read.periods, now.hours)) return true;
          setStart(now);
          return false;
        },
        field: (failure) => {
          if (failure.kind !== "invalid" || !failure.param?.startsWith("hours")) return false;
          setErrors({ "0.0.opens": tp("storefront.errors.time") });
          return true;
        },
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
      refusal={refusal}
      offline={!online}
    />
  );
}

export function PreviewFlow() {
  const context = useProContext();
  const gate = useGate(context, "preview-waiting");
  if (gate || !context.active) return gate;
  return <Preview key={context.active.branch.id} context={context} branchId={context.active.branch.id} />;
}

function Preview({ context, branchId }: { context: ProContextState; branchId: string }) {
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const preview = useQuery({
    queryKey: previewKey(branchId),
    queryFn: previewQuery(send, branchId),
    refetchOnMount: "always",
  });
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  const read = preview.data;
  if (!read)
    return (
      <ProWaiting header={header} testID="preview-waiting" stopped={stopOf(preview, () => void preview.refetch())} />
    );
  const front = read.data.storefront;
  const names = new Map((categories.data?.data.items ?? []).map((one) => [one.id, one.name]));
  return (
    <StorefrontPreview
      header={header}
      published={read.data.published}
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
