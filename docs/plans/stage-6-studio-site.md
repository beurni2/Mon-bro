# Stage 6: a plan cancelled on figures that still hold, and four small corrections of the web

`claude/studio-site-179881336530363`, on 1 January 2027. No migration and no new route, and no dependence on another open pull request. Its sources: spec §12, §18, §19; ux §20, §27; S04, S06, W01, W03; T16, T34, T36, T51, T54; FQ143, ADR-095, ADR-108.

## 1. « Annuler le plan », in Studio (S06)

The page says how many buyers a cancellation gives their money back to, for how many pieces, and how much. The cancellation is for good, and the page may have been open for a while. It now sends those three figures with the reason (`seen`, in `StudioCampaignCancel`), and the server compares them with the plan's own, under the plan's lock (`services/api/src/studio-campaigns.ts` `moreThanSeen`):

- **more of any of the three:** PREVIEW_STALE, and nothing is cancelled. The page is read again: it says what goes back now, keeps the reason, and the next press sends the new figures as another command. It also ends any doubt about an earlier send without an answer, since a plan already cancelled answers STATE_CONFLICT;
- **the same or less:** it goes ahead. A buyer who left, or whose payment the partner took back, leaves less to give back than the operator agreed to;
- **a plan that has ended:** STATE_CONFLICT, as before, whatever was read.

Stopping and resuming send nothing more: they can be undone.

`seen` is required, so that no client can leave it out. Studio is the only one. While a deployment has replaced one of the two and not yet the other, a few minutes, Studio's cancellation is refused and nothing changes.

The shop's own cancellation (M14, `cancelBranchCampaign`) takes no body, and stays as it is.

## 2. Pictures, on both sites

Next's resizing address (`/_next/image`) answered for any picture of the site, and kept a copy of its own. No page uses it. It's off (`images.unoptimized`, in both `next.config.ts`), so it answers 404, with the sites' fixed headers as any other address: a public picture has one address, asked afresh each time (T16).

## 3. A name in one long word (W01, W03)

On a plan's page and on a shop's poster, such a name breaks instead of widening the page at 320 points or with text at 200 % (T51).

## 4. A buyer's case without an account (S04)

The API leaves out the account of a buyer without a number (`services/api/src/studio-support.ts` `accountOf`). Studio now reads such a case, and the queue it's in, as it reads any case without an account.

## 5. « Produits »

Espace Pro's tab is « Produits » since ADR-108. Studio's words that send a shop there, and what's named after it, say the same, with « dans Espace Pro »: Studio has a page of that name too.

## 6. Tests

- `tests/src/pro/studio-campaigns.test.ts`, « gives back no more than was read before it »: a payment that lands just before the decision, each of the three figures alone, a buyer who left since, and a plan already cancelled.
- `packages/contracts/src/studio-campaigns.test.ts` and `contract.test.ts`: what each of the three decisions takes, and who answers PREVIEW_STALE.
- `apps/studio/src/plan-act-steps.test.ts`: what goes out, and when the page is read again; `apps/studio/src/cases.test.ts` and `case-money.test.ts`.
- `apps/studio/e2e/plan-acts.spec.ts`: the page that says more now, with its scripts and without them.
- `apps/site/e2e/`: `site.spec.ts` (the resizing address), `plan.spec.ts` and `storefront-share.spec.ts` (the long name).
