// Espace Pro's Boutique tab as a person uses it (docs/plans/stage-1-app-pro-setup.md):
// - `ShopHome`: M20 / Aucune boutique by state (D3: no business, the first step kept on the phone,
//   a business with no branch); for the owner, the application where it stands, read with
//   `GET /v1/merchants/{id}`: M01 / Dossier incomplet while it's a draft (with the branch's address,
//   hours and photos from `GET /v1/branches/{id}`, and what the last submission said was missing,
//   the documents asked for among it), M02 / Informations demandées with what Studio asked for to
//   send again (src/pro/ResendFlow.tsx), the menu once it's approved (src/screens/ShopMenu.tsx, ADR-103),
//   else M02 by its status; for staff, the menu with the lines their role opens: the merchant's
//   verification is the owner's alone, and staff never ask for it (spec §18).
// - `SwitchFlow`: M03 / Changer de boutique, asking first when the active branch holds a draft not
//   sent (src/pro/drafts.ts), then Boutique for the branch opened. Nothing is sent for the old
//   branch, and choosing grants nothing (T20).
// - `FileView`: the application as saved, read only.
// Offline, what was read before shows with the time of its last answer (T52).
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  branchQuery,
  merchantQuery,
  sendSubmission,
  submissionKey,
  type OwnBranch,
  type Submission,
} from "../api/pro.ts";
import { FailureError } from "../api/query.ts";
import type { MerchantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { SwitchBranch, type BusinessBranches, type Unchecked } from "../screens/Branches.tsx";
import { ProNoShop, ProWaiting } from "../screens/Pro.tsx";
import { File, type FileRow } from "../screens/Register.tsx";
import { ShopMenu, type Lacking, type Ways } from "../screens/ShopMenu.tsx";
import { PLANS_ICON, Verification } from "../screens/Verification.tsx";
import { openSite } from "../session/site.ts";
import { AddressCheckFlow, openCheckOf } from "./AddressCheckFlow.tsx";
import { useWaysToCases } from "./CasesFlow.tsx";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useUnsure } from "./FicheFlow.tsx";
import { discardDraft, draftKindsFor } from "./drafts.ts";
import { PRO_TABS, type ProTab } from "../nav/tabs.ts";
import { useAbove, useProHeader } from "./header.tsx";
import { MONEY } from "./MoneyFlow.tsx";
import { shopIn, shopPlace } from "./place.ts";
import { staleOf } from "./ProductsFlow.tsx";
import { tabOpens } from "./ProTabBar.tsx";
import { Resend } from "./ResendFlow.tsx";
import { documentsAsked } from "./sending.ts";
import {
  activityWord,
  hasCapability,
  hoursLine,
  mayManage,
  mayManageStaff,
  plansBody,
  plansState,
  rolesLine,
} from "./words.ts";

const kindOf = (error: unknown) =>
  error instanceof FailureError && error.failure.kind === "offline" ? ("offline" as const) : ("unavailable" as const);

/** The server's now, as the dates need it: the latest answer's time, else the phone's. */
const nowOf = (...times: (string | null | undefined)[]) =>
  times
    .filter((one): one is string => typeof one === "string")
    .sort()
    .at(-1) ?? new Date().toISOString();

/** What step 2 can add or change; anything else missing is said to come later (T53). */
const FILLABLE = ["branch_address", "branch_hours", "branch_photo", "identity_document", "branch_document"];

/** What the application lacks: what the last submission said, and what this form can see is
 * empty (the address, the hours). Nothing else is guessed on the phone: what the review needs is
 * the server's to say when the application is sent. */
export function missingOf(branch: OwnBranch, submission: Submission | undefined): string[] {
  const missing = new Set(submission?.missing ?? []);
  if (branch.address.trim() === "") missing.add("branch_address");
  if (branch.hours.length === 0) missing.add("branch_hours");
  return [...missing];
}

/** F23's rows and actions, from the merchant, its branch among `pro`'s, what's missing and the last try. */
function fileOf(
  merchant: MerchantBody,
  branch: OwnBranch,
  pro: ProContextState["pro"],
  missing: readonly string[],
  submission?: Submission,
) {
  const address: FileRow = missing.includes("branch_address") ? "toFill" : "saved";
  const photo: FileRow = branch.photos.length === 0 ? "toAdd" : "added";
  // Step 2 can add the façade's photo too, so a branch without one is offered "Compléter".
  const fillable = missing.some((item) => FILLABLE.includes(item)) || branch.photos.length === 0;
  /** No answer says what's still missing: no try yet, or the last didn't reach the server. */
  const unanswered = !submission || submission.unsent || submission.missing.length === 0;
  return {
    business: merchant.business_name,
    zone: shopPlace(branch, pro),
    address,
    photo,
    hours: missing.includes("branch_hours") ? null : hoursLine(branch.hours),
    documents: documentsAsked(missing),
    canComplete: fillable,
    canSubmit: !fillable && unanswered,
    later: missing.some((item) => !FILLABLE.includes(item)),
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

/** The invitations waiting for this person, as Boutique's cards show them, and the way to F20. */
function useInvitations(context: ProContextState) {
  const router = useRouter();
  return {
    invitations: (context.pro?.invitations ?? []).map((one) => ({
      id: one.grant_id,
      business: one.merchant.business_name,
      zone: shopIn(one.branch, context.pro),
    })),
    onInvitation: (id: string) => {
      router.push({ pathname: "/pro/boutique/invitation", params: { grant: id } });
    },
  };
}

type Router = ReturnType<typeof useRouter>;

/** Where Boutique leads for this person, each line only with the right to it. `seen`: buyers see the shop; nothing of it
 * shows before it's verified, so there's no audience to read until then (ADR-100). */
function waysOf(router: Router, active: BranchAccess, onCases: Ways["onCases"], seen: boolean): Ways {
  const to = (path: Parameters<Router["push"]>[0]) => () => {
    router.push(path);
  };
  return {
    onFiche: mayManage(active) ? to("/pro/boutique/fiche") : undefined,
    onMoney: hasCapability(active.capabilities, "view_settlements") ? to(MONEY) : undefined,
    onAudience: seen && mayManage(active) ? to("/pro/boutique/audience") : undefined,
    onTeam: mayManageStaff(active) ? to("/pro/boutique/equipe") : undefined,
    onCases,
    onLeave: () => {
      router.dismissTo("/moi");
    },
  };
}

/** What an approved shop still can't do, for its owner: an activity Studio left out, whose pages would only stay empty,
 * and what its Plans d'offre wait for, in M13's own words (src/screens/PlanEditor.tsx `PlanWaits`). */
export function lackingOf({
  verification,
  campaign_eligibility: plans,
}: Pick<MerchantBody, "verification" | "campaign_eligibility">): Lacking[] {
  const left = (["answer_requests", "confirm_daily_prices"] as const).filter(
    (one) => !verification.permitted_activities.includes(one),
  );
  const state = plansState(verification.status, plans);
  const waits = state === "pending" && plans.missing.length > 0;
  return [
    ...(left.length > 0
      ? [
          {
            id: "activities" as const,
            icon: "lock" as const,
            title: tp("shopMenu.notAllowed"),
            items: left.map(activityWord),
          },
        ]
      : []),
    ...(state === "eligible"
      ? []
      : [
          {
            id: "plans" as const,
            icon: PLANS_ICON[state],
            title: tp("verification.plans", { status: tp(`verification.plansStatus.${state}`) }),
            body: waits ? tp("plans.waits.missing") : plansBody(verification.status, plans),
            items: waits ? plans.missing.map((one) => tp(`plans.waits.check.${one}`)) : [],
          },
        ]),
  ];
}

export function ShopHome() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const client = useQueryClient();
  const submit = useCommand();
  const [submitting, setSubmitting] = useState(false);
  const toMoi = () => {
    router.dismissTo("/moi");
  };
  const waiting = useInvitations(context);
  const { merchant: ref, active, owner, draft: kept, dropDraft } = context;
  const { list: onCases, restriction } = useWaysToCases(active);
  /** The owner reads the merchant; with no branch listed, its answer says whether this is its owner. */
  const merchant = useMerchant(context, owner || (ref !== null && active === null));
  const draft = merchant.data?.data.verification.status === "draft";
  /** The business's copy is from before this branch was added: it says nothing of it, so it's read again. */
  const unlisted =
    owner &&
    active !== null &&
    merchant.data !== undefined &&
    !merchant.data.data.branches.some((one) => one.id === active.branch.id);
  const reread = merchant.refetch;
  const activeId = active?.branch.id ?? null;
  const unsure = useUnsure(activeId ?? "");
  /** The branch it was read again for, once that read has ended. */
  const [rereadFor, setRereadFor] = useState<string | null>(null);
  useEffect(() => {
    if (!unlisted) return;
    void reread().then(() => {
      setRereadFor(activeId);
    });
  }, [unlisted, reread, activeId]);
  const branch = useBranch(active?.branch.id ?? null, owner && draft);
  const submission = useQuery<Submission>({
    queryKey: submissionKey(ref?.id ?? ""),
    queryFn: skipToken,
  }).data;
  /** The person owns a listed business: step 1's copy on the phone, with its number, has done its
   * work (an answer lost after the business was created leaves it behind otherwise). */
  const owns = ref !== null && (owner || (active === null && merchant.data !== undefined));
  useEffect(() => {
    if (owns && kept) void dropDraft().catch(() => undefined);
  }, [owns, kept, dropDraft]);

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
        {...waiting}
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
        {...waiting}
      />
    );
  }
  if (!owner) return <StaffMenu context={context} active={active} />;
  const read = unlisted ? undefined : merchant.data;
  if (!read)
    return (
      <ProWaiting
        header={header}
        testID="pro-shop-waiting"
        stopped={
          merchant.error || (unlisted && (!online || (rereadFor === activeId && !merchant.isFetching)))
            ? { kind: online ? kindOf(merchant.error) : "offline", retry: () => void merchant.refetch() }
            : null
        }
        onBack={toMoi}
      />
    );
  const stale = staleOf(read.at, online, [merchant], () => void merchant.refetch());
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
    const { canComplete, canSubmit, ...rows } = fileOf(
      read.data,
      shown.data,
      context.pro,
      missingOf(shown.data, submission),
      submission,
    );
    const merchantId = read.data.id;
    return (
      <File
        header={header}
        tabbed
        savedAt={read.data.created_at}
        now={nowOf(read.at, shown.at)}
        {...rows}
        notSent={submission?.unsent}
        stale={staleOf(
          read.at,
          online,
          [merchant, branch],
          () => void Promise.all([merchant.refetch(), branch.refetch()]),
        )}
        onComplete={
          canComplete
            ? () => {
                router.push("/inscription/boutique");
              }
            : undefined
        }
        onSubmit={
          canSubmit && online
            ? () => {
                if (submitting) return;
                setSubmitting(true);
                void sendSubmission(send, client, submit, merchantId).finally(() => {
                  setSubmitting(false);
                });
              }
            : undefined
        }
        submitting={submitting}
        onBack={toMoi}
      />
    );
  }
  const shown = { ...read.data, verification: { ...read.data.verification, status } };
  const toHours = () => {
    router.push("/pro/boutique/horaires");
  };
  // An address added since the file was sent has its own check, shown in place of the business's until
  // it's approved. A business refused can't send one: its own page says so.
  const check = status === "rejected" ? null : openCheckOf(read.data, active.branch.id);
  const ways = {
    ...waysOf(router, active, onCases, (status === "approved" || status === "restricted") && check === null),
    unsure,
  };
  const itsCheck = check ? (
    <AddressCheckFlow
      key={active.branch.id}
      header={header}
      merchant={read.data}
      check={check}
      now={nowOf(read.at, context.answer?.at)}
      stale={stale}
      onHours={toHours}
      onSupport={() => {
        openSite("aide");
      }}
      {...ways}
      onAddBranch={() => {
        router.push("/pro/boutique/ajouter");
      }}
      {...waiting}
    />
  ) : null;
  if (status === "needs_information")
    return (
      <Resend
        key={read.data.id}
        header={header}
        merchant={{ ...shown, verification: { ...shown.verification, status } }}
        branchId={active.branch.id}
        instead={itsCheck}
        ways={ways}
        now={nowOf(read.at, context.answer?.at)}
        stale={stale}
        onFile={() => {
          router.push("/pro/boutique/dossier");
        }}
        onHours={toHours}
        onSupport={() => {
          openSite("aide");
        }}
      />
    );
  if (itsCheck) return itsCheck;
  if (status === "approved")
    return <ShopMenu header={header} lacking={lackingOf(read.data)} stale={stale} {...ways} {...waiting} />;
  return (
    <Verification
      header={header}
      merchant={{ ...shown, verification: { ...shown.verification, status } }}
      now={nowOf(read.at, context.answer?.at)}
      stale={stale}
      onFile={() => {
        router.push("/pro/boutique/dossier");
      }}
      onSupport={() => {
        // A restriction is asked about in a case, answered in « Assistance »; the rest has the site's help.
        if (status === "restricted" && restriction) restriction();
        else openSite("aide");
      }}
      {...ways}
      {...waiting}
    />
  );
}

/** Where a branch's own check stands, in the words its people read: nothing once it's approved, or when it was
 * judged with the business's file. */
const uncheckedOf = (state: BranchAccess["check_state"]): Unchecked | undefined =>
  state === undefined || state === "approved" ? undefined : state === "rejected" ? "refused" : "waiting";

/** Boutique for whoever works there without owning it: the same menu, with the lines their role opens. */
function StaffMenu({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const waiting = useInvitations(context);
  const { list: onCases } = useWaysToCases(active);
  /** Everyone who works there is told while the branch isn't verified. */
  const branch = useBranch(active.branch.id, true).data;
  const unchecked = uncheckedOf(branch?.data.check_state);
  return (
    <ShopMenu
      header={header}
      lacking={[]}
      unchecked={unchecked}
      unsure={useUnsure(active.branch.id)}
      stale={staleOf(context.answer?.at ?? null, online, [context], context.retry)}
      {...waysOf(router, active, onCases, branch !== undefined && unchecked === undefined)}
      {...waiting}
    />
  );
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
      zone: shopPlace(access.branch, pro),
      roles: rolesLine(access.roles),
      active: access.branch.id === context.active?.branch.id,
      unchecked: uncheckedOf(access.check_state),
    });
    groups.set(access.branch.merchant_id, group);
  }
  return [...groups.values()];
}

export function SwitchFlow() {
  const context = useProContext();
  const { de } = useLocalSearchParams<{ de?: string }>();
  const tabs = useNavigation<{ navigate: (tab: ProTab) => void }>("/pro");
  const above = useAbove();
  // A business still writing its file finishes its first shop before it adds one.
  const status = useMerchant(context, context.owner).data?.data.verification.status;
  const mayAdd = context.owner && status !== undefined && status !== "draft";
  const from = PRO_TABS.find((one) => one === de) ?? "boutique";
  /** The same shop still: this page alone closes, whatever Boutique had open stays, and the tab they came from is as they
   * left it. */
  const leave = () => {
    if (above()) router.back();
    else router.dismissTo("/pro/boutique");
    if (from !== "boutique") tabs.navigate(from);
  };
  /** Another shop: Boutique from its first page, and the tab they came from, whose own pages of the shop before close
   * themselves (T20); Accueil when their role there has no such tab. */
  const change = (to: BranchAccess) => {
    context.choose(to.branch.id);
    router.dismissTo("/pro/boutique");
    if (from !== "boutique") tabs.navigate(tabOpens(from, to) ? from : "accueil");
  };
  const header = useProHeader(context);
  const router = useRouter();
  const [picked, setPicked] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const stay = () => {
    setAsking(false);
  };
  const pro = context.pro;
  const active = context.active;
  const drafts = active ? draftKindsFor(active.branch.id) : null;
  // Asked about drafts that went meanwhile (sent or emptied in another tab): nothing left to ask, now
  // or for a later draft.
  if (asking && !drafts) setAsking(false);
  // Android's Back closes the question and stays at the branch (F31's and F05's annotation).
  useAndroidBack(asking && drafts ? stay : from !== "boutique" ? leave : null);
  if (pro && !context.reading && !active) return <Redirect href="/pro/boutique" />;
  if (!pro || !active) return <ProWaiting header={header} testID="pro-switch-waiting" />;
  const target = pro.branches.find((one) => one.branch.id === picked) ?? active;
  const targetBusiness =
    pro.merchants.find((one) => one.id === target.branch.merchant_id)?.business_name ?? target.branch.name;
  const activeBusiness = context.merchant?.business_name ?? active.branch.name;

  const open = () => {
    setAsking(false);
    if (target.branch.id === active.branch.id) leave();
    else change(target);
  };

  return (
    <SwitchBranch
      header={header}
      businesses={groupsOf(context)}
      picked={target.branch.id}
      onPick={setPicked}
      target={{ business: targetBusiness, zone: shopPlace(target.branch, pro) }}
      onOpen={() => {
        if (target.branch.id !== active.branch.id && drafts) setAsking(true);
        else open();
      }}
      onAdd={
        mayAdd
          ? () => {
              router.push("/pro/boutique/ajouter");
            }
          : null
      }
      question={
        asking && drafts
          ? {
              drafts,
              business: activeBusiness,
              zone: shopIn(active.branch, pro),
              onKeep: open,
              onDrop: () => {
                discardDraft(active.branch.id);
                open();
              },
              onStay: stay,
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
  const online = useOnline();
  const merchant = useMerchant(context, context.owner);
  const branch = useBranch(context.active?.branch.id ?? null, context.owner);
  const back = () => {
    router.dismissTo("/pro/boutique");
  };
  // The application is the owner's alone (spec §18): anyone else, or someone with no branch, goes
  // back to Boutique, which says where they stand.
  if (context.pro && !context.reading && (!context.owner || !context.active)) return <Redirect href="/pro/boutique" />;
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
  const file = fileOf(merchant.data.data, branch.data.data, context.pro, missingOf(branch.data.data, undefined));
  const stale = staleOf(
    merchant.data.at,
    online,
    [merchant, branch],
    () => void Promise.all([merchant.refetch(), branch.refetch()]),
  );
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
      stale={stale}
      onBack={back}
      backLabel={tp("file.viewBack")}
    />
  );
}
