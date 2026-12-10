// Espace Pro's Boutique tab as a person uses it (docs/plans/stage-1-app-pro-setup.md):
// - `ShopHome`: M20 / Aucune boutique by state (D3: no business, the first step kept on the phone,
//   a business with no branch); for the owner, the application where it stands, read with
//   `GET /v1/merchants/{id}`: M01 / Dossier incomplet while it's a draft (with the branch's address,
//   hours and photos from `GET /v1/branches/{id}`, and what the last submission said was missing),
//   else M02 by its status; for staff, their role at the active branch (M03 / Rôle actif): the
//   merchant's verification is the owner's alone, and staff never ask for it (spec §18).
// - `SwitchFlow`: M03 / Changer de boutique, asking first when the active branch holds a draft not
//   sent (src/pro/drafts.ts), then Rôle actif for the branch opened. Nothing is sent for the old
//   branch, and choosing grants nothing (T20).
// - `RoleFlow`, `FileView`: Rôle actif for the active branch; the application as saved, read only.
// Offline, what was read before shows with the time of its last answer (T52).
import { skipToken, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { branchQuery, merchantQuery, submissionKey, type Submission } from "../api/pro.ts";
import { FailureError } from "../api/query.ts";
import type { BranchBody, MerchantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { ActiveRole, SwitchBranch, type BusinessBranches } from "../screens/Branches.tsx";
import { ProNoShop, ProWaiting } from "../screens/Pro.tsx";
import { File, type FileRow } from "../screens/Register.tsx";
import { Verification } from "../screens/Verification.tsx";
import { openSite } from "../session/site.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { discardDraft, draftFor } from "./drafts.ts";
import { useProHeader } from "./header.tsx";
import { capabilityWords, hasCapability, hoursLine, rolesLine } from "./words.ts";

const kindOf = (error: unknown) =>
  error instanceof FailureError && error.failure.kind === "offline" ? ("offline" as const) : ("unavailable" as const);

/** The server's now, as the dates need it: the latest answer's time, else the phone's. */
const nowOf = (...times: (string | null | undefined)[]) =>
  times
    .filter((one): one is string => typeof one === "string")
    .sort()
    .at(-1) ?? new Date().toISOString();

const FILLABLE = ["branch_address", "branch_hours"];
const LATER = ["branch_photo", "identity_document", "branch_document"];

/** What the application lacks: what the last submission said, else what the branch shows. */
export function missingOf(branch: BranchBody, submission: Submission | undefined): string[] {
  if (submission && submission.missing.length > 0) return submission.missing;
  const missing: string[] = [];
  if (branch.address.trim() === "") missing.push("branch_address");
  if (branch.hours.length === 0) missing.push("branch_hours");
  if (branch.photos.length === 0) missing.push("branch_photo");
  return missing;
}

/** F23's rows and actions, from the merchant, its branch and what's missing. */
export function fileOf(merchant: MerchantBody, branch: BranchBody, missing: readonly string[]) {
  const address: FileRow = missing.includes("branch_address") ? "toFill" : "saved";
  const photo: FileRow = missing.includes("branch_photo") || branch.photos.length === 0 ? "toAdd" : "added";
  const fillable = missing.some((item) => FILLABLE.includes(item));
  return {
    business: merchant.business_name,
    zone: branch.zone.name,
    address,
    photo,
    hours: missing.includes("branch_hours") ? null : hoursLine(branch.hours),
    canComplete: fillable || missing.length === 0,
    later: missing.some((item) => LATER.includes(item)),
  };
}

function useMerchant(context: ProContextState, enabled: boolean) {
  const send = useApi();
  const id = context.merchant?.id ?? "";
  return useQuery({ queryKey: keys.merchant(id), queryFn: merchantQuery(send, id), enabled: enabled && id !== "" });
}

function useBranch(branchId: string | null, enabled: boolean) {
  const send = useApi();
  return useQuery({
    queryKey: keys.branch(branchId ?? ""),
    queryFn: branchQuery(send, branchId ?? ""),
    enabled: enabled && branchId !== null,
  });
}

export function ShopHome() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const toMoi = () => {
    router.dismissTo("/moi");
  };
  const { merchant: ref, active, owner } = context;
  /** The owner reads the merchant; with no branch listed, its answer says whether this is its owner. */
  const merchant = useMerchant(context, owner || (ref !== null && active === null));
  const draft = merchant.data?.data.verification.status === "draft";
  const branch = useBranch(active?.branch.id ?? null, owner && draft);
  const submission = useQuery<Submission>({
    queryKey: submissionKey(ref?.id ?? ""),
    queryFn: skipToken,
  }).data;

  if (!context.pro || context.reading)
    return (
      <ProWaiting
        header={header}
        testID="pro-shop-waiting"
        stopped={context.failed ? { kind: kindOf(context.failed), retry: context.retry } : null}
        onBack={toMoi}
      />
    );
  if (!ref)
    return (
      <ProNoShop
        header={header}
        state={
          context.draft
            ? { kind: "kept", business: context.draft.business_name || tp("header.noBusiness") }
            : { kind: "none" }
        }
        onStart={() => {
          router.push("/inscription");
        }}
        onBack={toMoi}
      />
    );
  if (!active) {
    const forbidden = merchant.error instanceof FailureError && merchant.error.failure.kind === "forbidden";
    if (!merchant.data && !forbidden)
      return (
        <ProWaiting
          header={header}
          testID="pro-shop-waiting"
          stopped={merchant.error ? { kind: kindOf(merchant.error), retry: () => void merchant.refetch() } : null}
          onBack={toMoi}
        />
      );
    return (
      <ProNoShop
        header={header}
        state={{ kind: "branch", business: ref.business_name, owner: !forbidden }}
        onStart={() => {
          router.push("/inscription/boutique");
        }}
        onBack={toMoi}
      />
    );
  }
  if (!owner) return <RoleView context={context} active={active} />;
  const read = merchant.data;
  if (!read)
    return (
      <ProWaiting
        header={header}
        testID="pro-shop-waiting"
        stopped={merchant.error ? { kind: kindOf(merchant.error), retry: () => void merchant.refetch() } : null}
        onBack={toMoi}
      />
    );
  const stale =
    !online || (merchant.isError && kindOf(merchant.error) === "offline")
      ? { refreshedAt: read.at, onRetry: () => void merchant.refetch() }
      : null;
  const status = read.data.verification.status;
  if (status === "draft") {
    const shown = branch.data;
    if (!shown)
      return (
        <ProWaiting
          header={header}
          testID="pro-shop-waiting"
          stopped={branch.error ? { kind: kindOf(branch.error), retry: () => void branch.refetch() } : null}
          onBack={toMoi}
        />
      );
    const { canComplete, ...rows } = fileOf(read.data, shown.data, missingOf(shown.data, submission));
    return (
      <File
        header={header}
        tabbed
        savedAt={read.data.created_at}
        now={nowOf(read.at, shown.at)}
        {...rows}
        notSent={submission?.unsent}
        onComplete={
          canComplete
            ? () => {
                router.push("/inscription/boutique");
              }
            : undefined
        }
        onBack={toMoi}
      />
    );
  }
  return (
    <Verification
      header={header}
      merchant={{ ...read.data, verification: { ...read.data.verification, status } }}
      zone={active.branch.zone.name}
      now={nowOf(read.at, context.answer?.at)}
      stale={stale}
      onFile={() => {
        router.push("/pro/boutique/dossier");
      }}
      onSupport={() => {
        openSite("aide");
      }}
      onOpenPro={() => {
        router.navigate("/pro/accueil");
      }}
    />
  );
}

function RoleView({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const header = useProHeader(context);
  const router = useRouter();
  return (
    <ActiveRole
      header={header}
      business={context.merchant?.business_name ?? ""}
      zone={active.branch.zone.name}
      role={rolesLine(active.roles)}
      owner={active.roles.includes("owner")}
      capabilities={capabilityWords(active.capabilities)}
      settlements={hasCapability(active.capabilities, "view_settlements")}
      onContinue={() => {
        router.navigate("/pro/accueil");
      }}
    />
  );
}

/** M03 / Rôle actif for the active branch (after a switch, or from Boutique for staff). */
export function RoleFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  if (!context.active) return <ProWaiting header={header} testID="pro-role-waiting" />;
  return <RoleView context={context} active={context.active} />;
}

/** The branches by business, in the context's order. */
export function groupsOf(context: ProContextState): BusinessBranches[] {
  const pro = context.pro;
  if (!pro) return [];
  const groups = new Map<string, BusinessBranches & { branches: BusinessBranches["branches"][number][] }>();
  for (const access of pro.branches) {
    const business =
      pro.merchants.find((one) => one.id === access.branch.merchant_id)?.business_name ?? access.branch.name;
    const group = groups.get(access.branch.merchant_id) ?? { business, branches: [] };
    group.branches.push({
      id: access.branch.id,
      zone: access.branch.zone.name,
      roles: rolesLine(access.roles),
      active: access.branch.id === context.active?.branch.id,
    });
    groups.set(access.branch.merchant_id, group);
  }
  return [...groups.values()];
}

export function SwitchFlow() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const [picked, setPicked] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const pro = context.pro;
  const active = context.active;
  if (!pro || !active) return <ProWaiting header={header} testID="pro-switch-waiting" />;
  const target = pro.branches.find((one) => one.branch.id === picked) ?? active;
  const targetBusiness =
    pro.merchants.find((one) => one.id === target.branch.merchant_id)?.business_name ?? target.branch.name;
  const activeBusiness = context.merchant?.business_name ?? active.branch.name;
  const draft = draftFor(active.branch.id);

  const open = () => {
    context.choose(target.branch.id);
    setAsking(false);
    router.replace("/pro/boutique/role");
  };

  return (
    <SwitchBranch
      header={header}
      businesses={groupsOf(context)}
      picked={target.branch.id}
      onPick={setPicked}
      target={{ business: targetBusiness, zone: target.branch.zone.name }}
      onOpen={() => {
        if (target.branch.id !== active.branch.id && draft) setAsking(true);
        else open();
      }}
      question={
        asking && draft
          ? {
              draft: draft.kind,
              business: activeBusiness,
              zone: active.branch.zone.name,
              onKeep: open,
              onDrop: () => {
                discardDraft(active.branch.id);
                open();
              },
              onStay: () => {
                setAsking(false);
              },
            }
          : null
      }
    />
  );
}

/** The application as saved, read only (M02's "Voir mon dossier"). */
export function FileView() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const merchant = useMerchant(context, context.owner);
  const branch = useBranch(context.active?.branch.id ?? null, context.owner);
  const back = () => {
    router.dismissTo("/pro/boutique");
  };
  if (!merchant.data || !branch.data) {
    const error = merchant.error ?? branch.error;
    return (
      <ProWaiting
        header={header}
        testID="pro-file-waiting"
        stopped={
          error ? { kind: kindOf(error), retry: () => void Promise.all([merchant.refetch(), branch.refetch()]) } : null
        }
      />
    );
  }
  const file = fileOf(merchant.data.data, branch.data.data, missingOf(branch.data.data, undefined));
  return (
    <File
      header={header}
      tabbed
      view
      savedAt={merchant.data.data.created_at}
      now={nowOf(merchant.data.at, branch.data.at)}
      business={file.business}
      zone={file.zone}
      address={file.address}
      photo={file.photo}
      hours={file.hours}
      onBack={back}
      backLabel={tp("file.viewBack")}
    />
  );
}
