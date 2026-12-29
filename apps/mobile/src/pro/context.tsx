// Espace Pro's context (spec §18; ux §01, §16): `GET /v1/me/pro` through the cache, which keeps it
// for reading offline (T52), and the active branch: the one the person last chose (M03), kept on the
// phone for the account (src/pro/kept.ts), used only while the context still lists it, else the
// first branch listed. Choosing a branch grants nothing: every command names its merchant or branch
// and the server checks the grant there again (T20); a branch no longer listed is never active, and
// the cache drops what it read of it (src/api/cache.ts). The business is the active branch's
// merchant (none if the context doesn't list it), or, with no branch, the first merchant listed. The person is its owner when the active
// branch's roles say so; with no branch listed, only the merchant's own answer can say (staff get
// FORBIDDEN there, spec §18).
//
// The provider sits at the app's root and reads nothing from the network: the branch and M01's first
// step kept on the phone, once per session. `useProContext` reads `GET /v1/me/pro` where a screen of
// Espace Pro asks for it, signed in only.
import { useQuery } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { newCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { proQuery } from "../api/pro.ts";
import type { Fetched } from "../api/query.ts";
import type { ProBody } from "../api/shapes.ts";
import { GUEST_TAG, useSession } from "../session/SessionProvider.tsx";
import { clearDraft, readActiveBranch, readDraft, saveActiveBranch, saveDraft, type Draft } from "./kept.ts";
import { restoreOffers } from "./offerDrafts.ts";
import { restorePlans } from "./planDrafts.ts";
import { restoreProposals } from "./proposalDrafts.ts";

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
  /** The branch chosen last on this phone since the app started, read when asked, wherever the person is; null while
   * none was. */
  chosen: () => string | null;
  keepDraft: (draft: Draft) => Promise<void>;
  dropDraft: () => Promise<void>;
  holdKey: () => Promise<string>;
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
    if (initial) return;
    if (tag === null) return;
    let live = true;
    Promise.all([
      readActiveBranch(tag).catch(() => null),
      readDraft(tag).catch(() => null),
      restoreProposals(tag).catch(() => undefined),
      restoreOffers(tag).catch(() => undefined),
      restorePlans(tag).catch(() => undefined),
    ]).then(
      ([branchId, draft]) => {
        if (live) setRead({ tag, branchId, draft });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [tag, initial]);

  /** The branch chosen last, for a save whose page was left before it went (T20). */
  const latest = useRef<string | null>(null);
  const chosen = useCallback(() => latest.current, []);
  const choose = useCallback(
    (branchId: string) => {
      latest.current = branchId;
      setRead((now) => ({ ...now, branchId }));
      if (tag !== null) saveActiveBranch(tag, branchId).catch(() => undefined);
    },
    [tag],
  );
  /** Keeps step 1 on the phone, with the creation's key the note already holds; the screen hears of
   * it only once it's written, so "enregistrée sur ce téléphone" is never said of a failed write. */
  const keepDraft = useCallback(
    async (draft: Draft) => {
      if (tag === null) throw new Error("no session to keep a draft for");
      const stored = await readDraft(tag).catch(() => null);
      const next: Draft = { ...draft, key: draft.key ?? stored?.key };
      await saveDraft(tag, next);
      setRead((now) => ({ ...now, draft: next }));
    },
    [tag],
  );
  const dropDraft = useCallback(async () => {
    setRead((now) => ({ ...now, draft: null }));
    await clearDraft();
  }, []);
  /** The merchant's creation's key: the one the note holds, else a new one written into it first. */
  const holdKey = useCallback(async () => {
    if (tag === null) throw new Error("no session to hold a key for");
    const stored = await readDraft(tag);
    if (!stored) throw new Error("no draft to hold a key for");
    if (stored.key) return stored.key;
    const next: Draft = { ...stored, key: newCommand().key };
    await saveDraft(tag, next);
    setRead((now) => ({ ...now, draft: next }));
    return next.key as string;
  }, [tag]);

  const value = useMemo(
    () => ({ kept, choose, chosen, keepDraft, dropDraft, holdKey }),
    [kept, choose, chosen, keepDraft, dropDraft, holdKey],
  );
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
  /** The last read's failure, an answer kept or not. */
  error: unknown;
  retry: () => void;
  /** The notes kept on the phone are still being read. */
  reading: boolean;
  choose: (branchId: string) => void;
  /** The branch chosen last on this phone since the app started, read when asked, wherever the person is; null while
   * none was. */
  chosen: () => string | null;
  draft: Draft | null;
  keepDraft: (draft: Draft) => Promise<void>;
  dropDraft: () => Promise<void>;
  holdKey: () => Promise<string>;
};

export function useProContext(): ProContextState {
  const send = useApi();
  const { session } = useSession();
  const { kept, choose, chosen, keepDraft, dropDraft, holdKey } = useKept();
  const query = useQuery({
    queryKey: keys.pro(),
    queryFn: proQuery(send),
    enabled: session.status === "signedIn",
  });
  const answer = query.data ?? null;
  const pro = answer?.data ?? null;
  const active = pro ? activeOf(pro, kept.branchId) : null;
  /** The active branch's business; only with no branch listed, the first business listed. A
   * branch whose business isn't listed names none, never another's. */
  const merchant = pro
    ? active
      ? (pro.merchants.find((one) => one.id === active.branch.merchant_id) ?? null)
      : (pro.merchants[0] ?? null)
    : null;
  return {
    answer,
    pro,
    active,
    merchant,
    owner: active?.roles.includes("owner") ?? false,
    failed: pro ? null : query.error,
    error: query.error,
    retry: () => {
      void query.refetch();
    },
    reading: kept.tag === undefined,
    choose,
    chosen,
    draft: kept.draft,
    keepDraft,
    dropDraft,
    holdKey,
  };
}
