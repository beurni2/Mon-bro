// Trouve-moi ça's operations (spec §4, §5, §28; ai §7; cat §8; T8, T26, T54, T65, T66, T72, T73): the
// buyer's requests, the shops' leads, offers and matches, threads and the buyer's own uploads. Every
// shop-side operation asks the one eligibility predicate (T65): a branch it doesn't admit gets
// NOT_FOUND, exactly as for a request that doesn't exist (T7). Built by Stage 2's slices 3 (requests,
// leads, reports, uploads) and 4 (offers, matches, threads).
import Type from "typebox";

import { pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as i from "../schemas/intents.ts";
import { ListedProducts, ListedSearch } from "../schemas/listed.ts";
import { UploadTicket } from "../schemas/uploads.ts";

export const INTENT_OPERATIONS: Operation[] = [
  {
    id: "searchListedProducts",
    method: "post",
    path: "/v1/listed-product-searches",
    summary: "Find what shops already list",
    description:
      "Trouve-moi ça's first answer (B05; ADR-094): the products the shops of these zones list now at the buyer's price or below, each with its shop, and how many they list above it. Nothing is asked of any shop: a request goes out only if the buyer then publishes one (`createIntent`). The prices are Le Prix du Jour's, confirmed in the last 24 hours by the server's clock (T1, T2), never a private offer, a private answer or a plan's price (T11). New goods alone (FQ108). A read sent as a `POST`, so what the buyer would pay stays out of URLs and logs; it's kept nowhere and told to nobody (T8).",
    public: true,
    body: ListedSearch,
    ok: { status: 200, json: ListedProducts },
  },
  {
    id: "previewIntent",
    method: "post",
    path: "/v1/intent-previews",
    summary: "Count the branches a draft would reach",
    description:
      "For the buyer reviewing a draft (B07 / Vérifie ta recherche; ai §7.3): how many branches the eligibility predicate admits for its terms now, in Mes zones and the zones added, naming none (T65, T73). With no shop that has the product, `category` says whom the buyer may ask instead: the shops of its own category, or of the nearest above it that has some, with how many there are (ADR-094); nothing is sent to them unless the buyer publishes with it. Nothing is kept or sent. A read sent as a `POST`, so the terms stay out of URLs and logs. An added zone that isn't active answers ZONE_NOT_ACTIVE. Counted: an account's previews, publications (createIntent) and edits that give a product, the buyer's words, a category, requirements, a condition or zones (updateIntent) share one limit of 60 in ten minutes from the first, then RATE_LIMITED with `retry_after_seconds`, before anything is looked up.",
    body: i.IntentPreviewRequest,
    ok: { status: 200, json: i.IntentPreview },
    errors: ["ZONE_NOT_ACTIVE"],
  },
  {
    id: "createIntent",
    method: "post",
    path: "/v1/intents",
    summary: "Publish a request",
    description:
      "Publishes the buyer's request (spec §4; ai §7.3): the product by catalog identity at the version the buyer saw, snapshotted with its requirements, zones and a seven-day expiry by the server's clock (T1, T64). Dispatch goes to the branches the predicate admits, deduplicated per branch (T65), through the outbox. With none eligible, NO_ELIGIBLE_BRANCH, and nothing is published or sent (ai §7.2), unless the body names a category (`category_id`): the request then goes to its shops, those of its zones that sell a product of it now (ADR-094). A product the catalog doesn't know is sent the same way, in the buyer's own words (`wanted`). The budget is kept for the server's comparisons and reaches no shop (T8). Visible text that looks like contact details isn't refused: the app warns before publishing (T14). An added zone that isn't active answers ZONE_NOT_ACTIVE; a photo not ready, MEDIA_NOT_READY. An account publishes ten requests in twenty-four hours, closed ones counted, and keeps ten open at a time, a reserved one among them: INTENT_LIMIT, with `retry_after_seconds` when it's the day's (FQ173). Each publication takes a turn at previewIntent's limit before anything is written (RATE_LIMITED, nothing kept, so the same key may be sent again); a retry under a key already answered is never limited.",
    idempotent: true,
    body: i.IntentCreate,
    ok: { status: 201, json: i.Intent },
    errors: ["NO_ELIGIBLE_BRANCH", "ZONE_NOT_ACTIVE", "MEDIA_NOT_READY", "INTENT_LIMIT"],
  },
  {
    id: "getIntent",
    method: "get",
    path: "/v1/intents/{intent_id}",
    summary: "Read a request",
    description:
      "For its buyer alone (B08): with the budget, the photos through short-lived URLs (T14), and `server_time` for the expiry (T1). Anyone else gets NOT_FOUND (T7).",
    ok: { status: 200, json: i.Intent },
  },
  {
    id: "listMyIntents",
    method: "get",
    path: "/v1/me/intents",
    summary: "List the buyer's requests",
    description: "The signed-in buyer's requests (B08), by state.",
    query: Type.Object({ state: opt(i.IntentState), ...pageQuery }),
    ok: { status: 200, json: i.IntentPage },
  },
  {
    id: "updateIntent",
    method: "patch",
    path: "/v1/intents/{intent_id}",
    summary: "Edit a request",
    description:
      "For its buyer, with `If-Match` so two phones can't replace each other's edits (spec §4, §28; T54). A material edit makes a new revision: earlier offers are marked to reconfirm, and those the new terms no longer take from their registration are withdrawn, even when their branch can answer again from another (FQ69, FQ83). Zones are only added, which reaches new branches without touching compatible offers. A lower budget recomputes the buyer's matches and tells no shop (T8). An edit no branch is eligible for answers NO_ELIGIBLE_BRANCH and changes nothing; with a `category_id`, it goes to that category's shops as a publication does (ADR-094), and a request that reaches a category's shops keeps it while its product stays the same. An expired request answers INTENT_EXPIRED; a reserved, closed, fulfilled or removed one (FQ74), STATE_CONFLICT. An edit that gives a product, the buyer's words, a category, requirements, a condition or zones takes a turn at previewIntent's limit first (RATE_LIMITED, nothing changed). A zone the request already reaches is no change, even if closed since.",
    versioned: true,
    body: i.IntentChange,
    ok: { status: 200, json: i.IntentRevision },
    errors: ["NO_ELIGIBLE_BRANCH", "INTENT_EXPIRED", "STATE_CONFLICT", "ZONE_NOT_ACTIVE", "MEDIA_NOT_READY"],
  },
  {
    id: "renewIntent",
    method: "post",
    path: "/v1/intents/{intent_id}/renewal",
    summary: "Extend a request",
    description:
      "For its buyer: seven more days from now by the server's clock, eligibility checked again and the request routed again to branches newly eligible (spec §4; T1, T26). An active or expired request is extended; a fulfilled one opens again for another unit, explicitly, as a new revision, so every earlier offer needs its shop's reconfirmation. A reserved, closed or removed one (FQ74) answers STATE_CONFLICT. An expired or fulfilled one needs room among the ten an account keeps open at a time, else INTENT_LIMIT (FQ173); an open one is extended whatever their number. With no branch eligible now, NO_ELIGIBLE_BRANCH, and nothing changes.",
    idempotent: true,
    versioned: true,
    ok: { status: 201, json: i.Intent },
    errors: ["NO_ELIGIBLE_BRANCH", "STATE_CONFLICT", "INTENT_LIMIT"],
  },
  {
    id: "closeIntent",
    method: "post",
    path: "/v1/intents/{intent_id}/closure",
    summary: "Close a request",
    description:
      "For its buyer: no new lead or offer from now; its leads end for their branches, who aren't told why, and its threads become read-only (spec §4). A retry with the same key answers the close it made; a reserved request answers STATE_CONFLICT until its reservation ends, and a removed one (FQ74) always.",
    idempotent: true,
    versioned: true,
    ok: { status: 201, json: i.Intent },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "markIntentSeen",
    method: "post",
    path: "/v1/intents/{intent_id}/seen",
    summary: "Mark a request's offers or messages as read",
    description:
      "For its buyer, once a page of its offers or of one of its threads is on screen, so that B08 counts what is new since (spec §3): a read never marks anything. A mark only moves forward. Whatever is named that isn't on this request, or an offer the buyer can't read now, is left out and not told (T7, T8). No shop learns of it.",
    idempotent: true,
    body: i.SeenMark,
    ok: { status: 201, json: i.SeenMarked },
  },
  {
    id: "listLeads",
    method: "get",
    path: "/v1/branches/{branch_id}/leads",
    summary: "Read a branch's Demandes",
    description:
      "For the branch's staff holding `answer_requests` (M05 / Demandes; spec §18): the requests the eligibility predicate admits the branch to, checked at this read whatever a notification said (T65), and those it offered on that ended or no longer reach it, ended, as of the revision its offer answered; never a lead it hadn't answered once it ended. The full current set, paged, never a delta. No budget, buyer name or phone (T8; FQ48). Other staff of the branch get FORBIDDEN.",
    query: Type.Object({
      state: opt(i.LeadState),
      category_id: opt(Type.String({ minLength: 1, maxLength: 64, description: "Only this category's (ux M05)." })),
      ...pageQuery,
    }),
    ok: { status: 200, json: i.LeadPage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "getLead",
    method: "get",
    path: "/v1/branches/{branch_id}/leads/{intent_id}",
    summary: "Read a lead",
    description:
      "For the branch's staff holding `answer_requests` (M06): the request as the branch may read it, with its matching registrations and its own offers (ai §7.2). A request the predicate doesn't admit the branch to answers NOT_FOUND, like one that doesn't exist (T7, T65); a lead that ended, or a revision the branch isn't eligible for, stays readable to a branch that offered on it, ended, as of the revision its offer answered. Other staff of the branch get FORBIDDEN.",
    ok: { status: 200, json: i.Lead },
    errors: ["FORBIDDEN"],
  },
  {
    id: "reportIntent",
    method: "post",
    path: "/v1/branches/{branch_id}/leads/{intent_id}/reports",
    summary: "Report a request",
    description:
      "For the branch's staff holding `answer_requests`, through the predicate (T65): reports a request to Studio's moderation (S05; spec §19), with a reason. The buyer isn't told who reported it. `not_relevant` says the request isn't for this shop: it's counted in Studio's measures (cat §13.3) and never moderated (FQ102), so the shop isn't told Studio will look at it; a branch's second one on the same request counts once and answers the first's receipt. A request Studio removed is no longer the branch's lead: NOT_FOUND, as for any lead it can't read. Counted: an account makes 20 reports of requests in ten minutes from the first, across its branches, then RATE_LIMITED with `retry_after_seconds`, before anything is looked up (nothing kept, so the same key may be sent again); a retry under a key already answered is never limited, and answers the report it made.",
    idempotent: true,
    body: i.IntentReportCreate,
    ok: { status: 201, json: i.ReportReceipt },
    errors: ["FORBIDDEN"],
  },
  {
    id: "createOffer",
    method: "post",
    path: "/v1/intents/{intent_id}/offers",
    summary: "Answer a lead with an offer",
    description:
      "For staff of the branch named holding `answer_requests` (spec §5, §18): a private offer from one of the lead's matching registrations, for the quantity its current revision asks (T26), with the catalog snapshot and the shop's own details on the product as they are now (T72; ADR-092); the server computes its total. It answers the same whether or not the offer is within the buyer's budget: one above it is left out of the buyer's results and reads like any other here (T8). A request the branch can't read answers NOT_FOUND exactly as a missing one (T7, T65): one the predicate doesn't admit it to, or no longer open, unless the branch offered on it; it never learns of a newer revision. A lead of the branch's that ended (it offered, and the request is no longer open or no longer admits it) answers STATE_CONFLICT, for a reason not told (FQ69); so does a second offer from a registration that already sent one, even withdrawn or declined (FQ83). Then an old revision, OFFER_STALE; no warranty on a request requiring one, INVALID_REQUEST naming `warranty_months`; a registration whose availability isn't confirmed, STOCK_CONFLICT without `available`; more units than the branch's free stock of that variant and condition, STOCK_CONFLICT with `available`; a photo not ready, MEDIA_NOT_READY.",
    idempotent: true,
    body: i.OfferCreate,
    ok: { status: 201, json: i.BranchOffer },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "OFFER_STALE", "STOCK_CONFLICT", "MEDIA_NOT_READY"],
  },
  {
    id: "reviseOffer",
    method: "post",
    path: "/v1/branches/{branch_id}/offers/{offer_id}/revisions",
    summary: "Revise or reconfirm an offer",
    description:
      "For staff of its branch holding `answer_requests`, the branch named (T20): a new version, restating every term against the request's current revision, with the shop's own details on the product as they are now (ADR-092), which reconfirms an offer marked to reconfirm (spec §5; T26); an expired offer may be revised while its lead is open, with a new validity. The buyer accepts the new version afresh before reserving (T27). Another branch's offer answers NOT_FOUND (T7, T10). A branch no longer eligible, the lead no longer open, a registration the request's current terms no longer take, or a withdrawn, declined or reserved offer answers STATE_CONFLICT, for a reason not told; an offer handed over is revised once its buyer opens the request again for another unit (spec §4), and can be reserved again; an old revision, OFFER_STALE; no warranty on a request requiring one, INVALID_REQUEST naming `warranty_months`; availability not confirmed or stock short, STOCK_CONFLICT. The new version's `alternative` says whether its registration is now an alternative or the product asked for, which the buyer's revision may have changed (FQ83).",
    idempotent: true,
    versioned: true,
    body: i.OfferRevise,
    ok: { status: 201, json: i.BranchOffer },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "OFFER_STALE", "STOCK_CONFLICT", "MEDIA_NOT_READY"],
  },
  {
    id: "withdrawOffer",
    method: "post",
    path: "/v1/branches/{branch_id}/offers/{offer_id}/withdrawal",
    summary: "Withdraw an offer",
    description:
      "For staff of its branch holding `answer_requests`, the branch named (T20): the buyer can no longer reserve it, and sees it withdrawn (spec §5). A retry with the same key answers the withdrawal it made; a reserved offer answers STATE_CONFLICT (its reservation decides, held or handed over, until the request is open again to the branch for another unit).",
    idempotent: true,
    versioned: true,
    ok: { status: 201, json: i.BranchOffer },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "getBranchOffer",
    method: "get",
    path: "/v1/branches/{branch_id}/offers/{offer_id}",
    summary: "Read the branch's offer",
    description:
      "For the branch's staff holding `answer_requests`: its own offer and its state, when its buyer accepted it and the version before, never whether the buyer sees it (T8), nor a read URL of its photos (T71). Another branch's offer answers NOT_FOUND (T7, T10); other staff of the branch, FORBIDDEN.",
    ok: { status: 200, json: i.BranchOffer },
    errors: ["FORBIDDEN"],
  },
  {
    id: "listBranchOffers",
    method: "get",
    path: "/v1/branches/{branch_id}/offers",
    summary: "List the branch's offers",
    description:
      "For the branch's staff holding `answer_requests` (Espace Pro's Offres): the branch's own private offers, by state, never whether the buyer sees one (T8). Other staff of the branch get FORBIDDEN.",
    query: Type.Object({ state: opt(i.BranchOfferState), ...pageQuery }),
    ok: { status: 200, json: i.BranchOfferPage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "getOffer",
    method: "get",
    path: "/v1/offers/{offer_id}",
    summary: "Read an offer",
    description:
      "For the request's buyer alone (B09): the offer with its branch, its comparable total and its photos of the actual item through short-lived URLs (T14, T71). An offer above the buyer's budget, and anyone else's, answer NOT_FOUND (T7, T8).",
    ok: { status: 200, json: i.BuyerOffer },
  },
  {
    id: "declineOffer",
    method: "post",
    path: "/v1/offers/{offer_id}/decline",
    summary: "Decline an offer",
    description:
      "For the request's buyer: the offer leaves the comparison and stays readable, its action disabled; its branch reads it as declined (spec §5; T27). With `If-Match`, the decline is of the version the buyer read; a retry with the same key answers the decline it made; a reserved offer answers STATE_CONFLICT, and so does one sold before its request was opened again, unless the request is open to its branch now.",
    idempotent: true,
    versioned: true,
    ok: { status: 201, json: i.BuyerOffer },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listIntentMatches",
    method: "get",
    path: "/v1/intents/{intent_id}/matches",
    summary: "Compare a request's offers",
    description:
      "For its buyer (B09): the request's private offers alone (FQ51; T66), current and past, each checked again at this read (spec §5): only an active one is reservable; one waiting for reconfirmation, withdrawn (by its shop, for a revision that no longer takes it from its registration, or with its registration paused, removed, not available or short of the quantity's stock), expired or declined stays listed with its action disabled (T27); an offer above the budget is never listed (T8). Every card has the same fields in the same order (T73). In receipt order by default (FQ61), or by comparable total or recency, then id (T28). Anyone else gets NOT_FOUND (T7).",
    query: Type.Object({
      sort: opt(
        Type.Enum(["received", "total", "recent"], {
          description:
            "received (the default), total (lowest first) or recent (the newest `revised_at` or `received_at` first).",
        }),
      ),
      state: opt(i.BuyerOfferState),
      ...pageQuery,
    }),
    ok: { status: 200, json: i.IntentMatchPage },
  },
  {
    id: "listIntentThreads",
    method: "get",
    path: "/v1/intents/{intent_id}/threads",
    summary: "List a request's threads",
    description: "For its buyer: one thread per branch that opened one (spec §5). Anyone else gets NOT_FOUND (T7).",
    ok: { status: 200, json: i.ThreadList },
  },
  {
    id: "openLeadThread",
    method: "post",
    path: "/v1/intents/{intent_id}/threads",
    summary: "Open a thread on a lead",
    description:
      "For staff of the branch named holding `answer_requests`, through the predicate (T65): opens the branch's one thread with the buyer, or answers the one it has (spec §5: the same thread on retries). A lead no longer open answers STATE_CONFLICT; other staff of the branch, FORBIDDEN.",
    idempotent: true,
    body: i.LeadThreadOpen,
    ok: { status: 201, json: i.Thread },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "openOfferThread",
    method: "post",
    path: "/v1/offers/{offer_id}/threads",
    summary: "Ask an offer's shop privately",
    description:
      "For the request's buyer (B09: ask privately): opens the one thread between the request and the offer's branch, or answers the one it has (spec §5: the same thread on retries). An offer above the budget, and anyone else's, answer NOT_FOUND (T7, T8); a request closed, expired, fulfilled or removed, or one that no longer admits the offer's branch (its thread would be read-only), STATE_CONFLICT.",
    idempotent: true,
    ok: { status: 201, json: i.Thread },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listThreadMessages",
    method: "get",
    path: "/v1/threads/{thread_id}/messages",
    summary: "Read a thread",
    description:
      "For its buyer and its branch's staff holding `answer_requests` alone (spec §5): a branch's staff through the predicate, or through its offer on that revision (T65). The thread in its state now, then the newest messages first. Anyone else gets NOT_FOUND (T7, T10), the branch's other staff included. A cursor that names none of the thread's messages answers INVALID_REQUEST naming `cursor`.",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: i.ThreadMessagePage },
  },
  {
    id: "sendThreadMessage",
    method: "post",
    path: "/v1/threads/{thread_id}/messages",
    summary: "Send a message",
    description:
      "For its buyer, or its branch's staff holding `answer_requests` with the branch named (T20). The app sends the message's delivery id as the `Idempotency-Key`, so a retried send returns the same message, once (spec §5). A read-only thread answers STATE_CONFLICT; other staff of the branch, FORBIDDEN. Counted: an account sends 60 messages in ten minutes from the first, across its threads, then RATE_LIMITED with `retry_after_seconds`, before anything is looked up (nothing kept, so the same key may be sent again); a retry under a key already answered is never limited. Text that looks like contact details isn't refused: the other side may report it.",
    idempotent: true,
    body: i.ThreadMessageCreate,
    ok: { status: 201, json: i.ThreadMessage },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "reportThreadMessage",
    method: "post",
    path: "/v1/threads/{thread_id}/messages/{message_id}/reports",
    summary: "Report a message",
    description:
      "For the thread's other party, staff naming the branch (T20): reports a message to Studio with a reason (spec §19), the thread open or read-only. Its author isn't told who reported it. Staff of the branch without `answer_requests` get FORBIDDEN, and so does a message of the caller's own side; a message Studio hid, STATE_CONFLICT. Counted: an account makes 20 reports in ten minutes from the first, across its threads, then RATE_LIMITED with `retry_after_seconds`, before anything is looked up (nothing kept, so the same key may be sent again); a retry under a key already answered is never limited, and answers the report it made.",
    idempotent: true,
    body: i.ThreadReportCreate,
    ok: { status: 201, json: i.ReportReceipt },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "createMyUpload",
    method: "post",
    path: "/v1/me/uploads",
    summary: "Get a signed upload URL for a buyer's photo",
    description:
      "For the signed-in buyer: a signed URL for one of their own photos, a request's reference photo or a support case's evidence (T14, T15). As with `createUpload`, the receipt keeps the upload's id, never the URL: a replay with the same key signs a fresh URL until the file arrives, for a day at most, then answers STATE_CONFLICT. The worker re-encodes it and strips its metadata and location before anyone else reads it. An account has the limit of `createUpload`.",
    idempotent: true,
    body: i.BuyerUploadCreate,
    ok: { status: 201, json: UploadTicket },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "getMyUpload",
    method: "get",
    path: "/v1/me/uploads/{upload_id}",
    summary: "Read a buyer's upload's state",
    description:
      "For its uploader: whether it's ready to attach. It never carries a read URL (T14). One that nothing attached within a day answers NOT_FOUND (FQ40), as attaching it does.",
    ok: { status: 200, json: i.BuyerUpload },
  },
];
