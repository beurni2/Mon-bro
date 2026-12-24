// Demander le prix's operations (B12, M09; spec §6, §28; ux §08; ai §8.2; T7, T10, T11, T17, T20, T54, T65):
// a buyer asks the shops that registered a followed pack, and each may answer that buyer alone.
// Built by Stage 3's slice 5 (docs/plans/stage-3-api.md section 8).
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as q from "../schemas/price-inquiries.ts";

export const PRICE_INQUIRY_OPERATIONS: readonly Operation[] = [
  {
    id: "countPriceInquiryShops",
    method: "post",
    path: "/v1/price-inquiry-counts",
    summary: "Count the shops a price request would reach",
    description:
      "For a signed-in buyer, before asking (B11 / Aucun prix): how many shops would read the request in these zones, by the same predicate (T65). Apart from the public comparison, and limited, so nobody can freely poll which packs shops registered: 60 reads in 10 minutes, as `countCatalogRegistrations`, then RATE_LIMITED with `retry_after_seconds`. A pack Le Prix du Jour doesn't follow answers NOT_FOLLOWED. A read sent as a `POST`, so the zones stay out of URLs and logs.",
    body: q.PriceInquiryCountRequest,
    ok: { status: 200, json: q.PriceInquiryCount },
    errors: ["NOT_FOLLOWED", "ZONE_NOT_ACTIVE"],
  },
  {
    id: "createPriceInquiry",
    method: "post",
    path: "/v1/price-inquiries",
    summary: "Ask the shops for a price",
    description:
      "For a signed-in buyer (B12; spec §6; ai §8.2): asks the shops that registered this pack, new, in these zones, for 24 hours (FQ25; T65). They read when it was asked, never who or where (T8). Asked again while it's open, the same inquiry answers, with any zone added to it and its time unchanged (A07). A pack that isn't followed answers NOT_FOLLOWED; one with a current price in these zones, STATE_CONFLICT, and the comparison shows it; no shop to ask, NO_ELIGIBLE_BRANCH, with nothing sent. Each ask takes a turn at `countPriceInquiryShops`' limit, since its refusal says the same thing; a retry under a key already answered takes none, and reads the request as it is then.",
    idempotent: true,
    body: q.PriceInquiryCreate,
    ok: { status: 201, json: q.PriceInquiry },
    errors: ["NOT_FOLLOWED", "STATE_CONFLICT", "NO_ELIGIBLE_BRANCH", "ZONE_NOT_ACTIVE"],
  },
  {
    id: "listMyPriceInquiries",
    method: "get",
    path: "/v1/me/price-inquiries",
    summary: "List the prices the buyer asked for",
    description:
      "For the signed-in buyer (B08 / Prix demandés): the last inquiry for each pack, the last asked first, with how many private answers hold now and how many shops have a public price since.",
    query: Type.Object({
      variant_id: opt(id("Only this pack: whether its price was asked for, for its page (B11).")),
      ...pageQuery,
    }),
    ok: { status: 200, json: q.PriceInquiryPage },
  },
  {
    id: "getPriceInquiry",
    method: "get",
    path: "/v1/price-inquiries/{inquiry_id}",
    summary: "Read a price asked for",
    description:
      "For the buyer who asked, alone (B12): the private answers that hold now, and the lowest price a shop published since, each kept apart (T11; A07). Anyone else gets NOT_FOUND (T7).",
    ok: { status: 200, json: q.PriceInquiry },
  },
  {
    id: "listBranchPriceInquiries",
    method: "get",
    path: "/v1/branches/{branch_id}/price-inquiries",
    summary: "List the prices asked of a branch",
    description:
      "For staff there holding `confirm_prices` (M09): one row per pack, however many buyers ask (A07), of those the predicate admits for the branch now (T65): one paused, unregistered, no longer followed or asked in other zones isn't here. A request whose 24 hours have passed stays while the branch's answer to it holds. A colleague there without the capability gets FORBIDDEN, and another branch's list answers NOT_FOUND (T7, T20).",
    query: Type.Object({
      variant_id: opt(id("Only this pack: the page opened from its row.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: q.BranchPriceInquiryPage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "answerPriceInquiry",
    method: "post",
    path: "/v1/branches/{branch_id}/price-inquiries/{inquiry_id}/answers",
    summary: "Answer one buyer's price request",
    description:
      "For staff there holding `confirm_prices` (M09; spec §6): the price for one pack, for this buyer alone, for 24 hours from the server's time (T1, T11; FQ110). Answering again replaces it, at a new version. It publishes nothing: a price for everyone is `confirmBranchPrices`, a second command. An inquiry the branch may not see answers NOT_FOUND (T7, T65); one whose 24 hours have passed, STATE_CONFLICT; an answer changed since it was read, VERSION_CONFLICT.",
    idempotent: true,
    body: q.PriceAnswerCreate,
    ok: { status: 201, json: q.PriceAnswerResult },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "VERSION_CONFLICT"],
  },
  {
    id: "withdrawPriceAnswer",
    method: "post",
    path: "/v1/branches/{branch_id}/price-answers/{answer_id}/withdrawal",
    summary: "Take a private answer back",
    description:
      "For staff there holding `confirm_prices`: the buyer no longer reads it, and nobody can reserve at it. A reservation already made keeps its price (T72). The branch may answer again while the inquiry is open. An answer that no longer holds answers STATE_CONFLICT.",
    idempotent: true,
    versioned: true,
    ok: { status: 201, json: q.PriceAnswerResult },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
];
