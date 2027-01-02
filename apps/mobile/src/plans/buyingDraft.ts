// The Plan d'achat being written (Stage 7, slice 4; B32; T14, T19, T54; docs/plans/stage-7-app-create.md): one at a time, kept
// on this phone with the cache of whoever writes it, so closing the app loses nothing, and emptied with it at sign-out.
// - Nothing in it is private once published: the product, what it must be, « Prix souhaité », the zones.
// - `pending`: the key and the words it was last sent under, when no answer came, so that the same plan is published once.
// - A guest's goes with them through the sign-in that « Publier » opens, once (T19).
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { keys } from "../api/keys.ts";
import type { Place } from "../prefs/guest.ts";
import type { Condition, Terms } from "../requests/terms.ts";

export type BuyingDraft = {
  entryId: string;
  title: string;
  /** What the product leaves open and the plan must say. */
  answers: Terms["answers"];
  /** Null: the first the product allows. */
  condition: Condition | null;
  /** « Prix souhaité », as typed. */
  desired: string;
  /** Null: Mes zones. */
  zones: readonly Place[] | null;
  pending: { key: string; body: string } | null;
};

const fresh = (entryId: string, title: string): BuyingDraft => ({
  entryId,
  title,
  answers: {},
  condition: null,
  desired: "",
  zones: null,
  pending: null,
});

let carried: BuyingDraft | null = null;
/** A guest's, as they leave for the sign-in. */
export function carryDraft(draft: BuyingDraft) {
  carried = draft;
}
/** Once signed in (B02): any other sign-in than the one « Publier » opened forgets it, so it never goes into the account of
 * whoever signs in next (as `settleGuestDraft`, src/requests/draft.ts). */
export function settleCarried(take: boolean) {
  if (!take) carried = null;
}

export function useBuyingDraft(signedIn: boolean, focused: boolean) {
  const client = useQueryClient();
  const queryKey = keys.buyingDraft();
  const kept = useQuery<BuyingDraft | null>({ queryKey, queryFn: skipToken }).data ?? null;
  const draft = signedIn && carried ? carried : kept;
  useEffect(() => {
    if (!focused || !carried) return;
    if (signedIn) client.setQueryData<BuyingDraft | null>(keys.buyingDraft(), carried);
    carried = null;
  }, [client, focused, signedIn]);
  return {
    draft,
    /** What's written so far of the plan for that product: another product's starts again, with the zones chosen. */
    change: (entryId: string, title: string, next: Partial<BuyingDraft>) => {
      const now = client.getQueryData<BuyingDraft | null>(queryKey) ?? null;
      const from = now?.entryId === entryId ? now : { ...fresh(entryId, title), zones: now?.zones ?? null };
      client.setQueryData<BuyingDraft | null>(queryKey, { ...from, title, ...next });
    },
    /** What came of the send under that key: the plan is published, and there's nothing left to write; or it was refused, and
     * the next send is a new one. Nothing once the cache is another's: it no longer holds that key (T14). */
    settle: (key: string, published: boolean) => {
      const now = client.getQueryData<BuyingDraft | null>(queryKey);
      if (now?.pending?.key === key)
        client.setQueryData<BuyingDraft | null>(queryKey, published ? null : { ...now, pending: null });
    },
  };
}
