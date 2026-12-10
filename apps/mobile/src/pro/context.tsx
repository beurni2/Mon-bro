// Espace Pro's context (spec §18; ux §01, §16): `GET /v1/me/pro` through the cache, which keeps it
// for reading offline (T52), and the active branch: the one the person last chose (M03), kept on the
// phone for the account (src/pro/kept.ts), used only while the context still lists it, else the
// first branch listed. Choosing a branch grants nothing: every command names its merchant or branch
// and the server checks the grant there again (T20); a branch no longer listed is never active, and
// the cache drops what it read of it (src/api/cache.ts). The business is the active branch's
// merchant, or, with no branch, the first merchant listed. The person is its owner when the active
// branch's roles say so; with no branch listed, only the merchant's own answer can say (staff get
// FORBIDDEN there, spec §18).
//
// The provider sits at the app's root and reads nothing from the network: the branch and M01's first
// step kept on the phone, once per session. `useProContext` reads `GET /v1/me/pro` where a screen of
// Espace Pro asks for it, signed in only.
import { useQuery } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { proQuery } from "../api/pro.ts";
import type { Fetched } from "../api/query.ts";
import type { ProBody } from "../api/shapes.ts";
import { GUEST_TAG, useSession } from "../session/SessionProvider.tsx";
import { clearDraft, readActiveBranch, readDraft, saveActiveBranch, saveDraft, type Draft } from "./kept.ts";

export type BranchAccess = ProBody["branches"][number];
export type MerchantRef = ProBody["merchants"][number];

type Kept = {
  /** The tag the notes were read for; undefined until read. */
  tag: string | undefined;
  branchId: string | null;
  draft: Draft | null;
};

type Value = {
  kept: Kept;
  choose: (branchId: string) => void;
  keepDraft: (draft: Draft) => Promise<void>;
  dropDraft: () => Promise<void>;
};

const Ctx = createContext<Value | null>(null);

const signedInTag = (tag: string | null) => (tag === null || tag === GUEST_TAG ? null : tag);

const NOTHING: Kept = { tag: undefined, branchId: null, draft: null };

export function ProProvider({ children, initial }: { children: ReactNode; initial?: Partial<Omit<Kept, "tag">> }) {
  const { cacheTag } = useSession();
  const tag = signedInTag(cacheTag);
  const [read, setRead] = useState<Kept>(() =>
    initial ? { branchId: null, draft: null, ...initial, tag: tag ?? "given" } : NOTHING,
  );
  /** The notes of this session: none signed out, still being read until they're this session's. */
  const kept: Kept = initial ? read : tag === null || read.tag !== tag ? NOTHING : read;

  useEffect(() => {
    if (initial || tag === null) return;
    let live = true;
    Promise.all([readActiveBranch(tag).catch(() => null), readDraft(tag).catch(() => null)]).then(
      ([branchId, draft]) => {
        if (live) setRead({ tag, branchId, draft });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [tag, initial]);

  const choose = useCallback(
    (branchId: string) => {
      setRead((now) => ({ ...now, branchId }));
      if (tag !== null) saveActiveBranch(tag, branchId).catch(() => undefined);
    },
    [tag],
  );
  const keepDraft = useCallback(
    async (draft: Draft) => {
      setRead((now) => ({ ...now, draft }));
      if (tag !== null) await saveDraft(tag, draft);
    },
    [tag],
  );
  const dropDraft = useCallback(async () => {
    setRead((now) => ({ ...now, draft: null }));
    await clearDraft();
  }, []);

  const value = useMemo(() => ({ kept, choose, keepDraft, dropDraft }), [kept, choose, keepDraft, dropDraft]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function useKept(): Value {
  const value = useContext(Ctx);
  if (!value) throw new Error("useProContext outside ProProvider");
  return value;
}

/** The active branch: the one chosen, if the context still lists it, else the first listed. */
export function activeOf(pro: ProBody, chosen: string | null): BranchAccess | null {
  return pro.branches.find((one) => one.branch.id === chosen) ?? pro.branches[0] ?? null;
}

export type ProContextState = {
  /** What `GET /v1/me/pro` answered, with its time; null while it's read, or if it couldn't be. */
  answer: Fetched<ProBody> | null;
  pro: ProBody | null;
  active: BranchAccess | null;
  merchant: MerchantRef | null;
  /** The active branch's roles name the owner. */
  owner: boolean;
  /** The context couldn't be read and none was kept: why, and the way to try again. */
  failed: unknown;
  retry: () => void;
  /** The notes kept on the phone are still being read. */
  reading: boolean;
  choose: (branchId: string) => void;
  draft: Draft | null;
  keepDraft: (draft: Draft) => Promise<void>;
  dropDraft: () => Promise<void>;
};

export function useProContext(): ProContextState {
  const send = useApi();
  const { session } = useSession();
  const { kept, choose, keepDraft, dropDraft } = useKept();
  const query = useQuery({
    queryKey: keys.pro(),
    queryFn: proQuery(send),
    enabled: session.status === "signedIn",
  });
  const answer = query.data ?? null;
  const pro = answer?.data ?? null;
  const active = pro ? activeOf(pro, kept.branchId) : null;
  const merchant = pro
    ? (pro.merchants.find((one) => one.id === active?.branch.merchant_id) ?? pro.merchants[0] ?? null)
    : null;
  return {
    answer,
    pro,
    active,
    merchant,
    owner: active?.roles.includes("owner") ?? false,
    failed: pro ? null : query.error,
    retry: () => {
      void query.refetch();
    },
    reading: kept.tag === undefined,
    choose,
    draft: kept.draft,
    keepDraft,
    dropDraft,
  };
}
