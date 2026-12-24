// Demander le prix (B12, M09; spec §6, §28; ux §08; ai §8.2; T10, T11, T17, T65): a buyer asks the shops
// that registered a followed pack for its price, and each may answer that buyer alone. A private
// answer is never a public price: its own schema, its own reads, and nothing here is in the
// comparison, a shop's page or another buyer's answer (A07). A shop reads when each buyer asked, and
// nothing of who or where (T8; FQ48).
import Type from "typebox";

import { amountXof, BranchRef, count, cursor, id, input, instant, serverTime, ZoneRef } from "../common.ts";
import { named, opt } from "../registry.ts";
import { CatalogVariantSummary } from "./catalog.ts";
import { BranchPrice, countedUntil, countUntil, DailyPrice } from "./prices.ts";

/** The zones of an inquiry or an alert, named as the comparison's are. */
export const chosenZones = (description: string) =>
  Type.Array(id(), { minItems: 1, maxItems: 100, uniqueItems: true, description });

const askedZones = () =>
  chosenZones(
    "The zones to ask in, as the comparison showed them: Mes zones, with any added for this search (T17). One that isn't open answers ZONE_NOT_ACTIVE.",
  );

// The buyer's side (B11 / Aucun prix, B12, B08 / Prix demandés).

export const PriceInquiryCreate = named(
  "PriceInquiryCreate",
  "Ask the shops of these zones for a pack's price.",
  input({ variant_id: id("The followed pack."), zone_ids: askedZones() }),
);

export const PriceInquiryCountRequest = named(
  "PriceInquiryCountRequest",
  "How many shops would be asked: the same body as asking.",
  input({ variant_id: id("The followed pack."), zone_ids: askedZones() }),
);

export const PriceInquiryCount = named(
  "PriceInquiryCount",
  'How many shops asking now would reach ("4 boutiques de Gounghin et de Pissy recevront ta demande"): a count, never a name (T73). Zero says that asking would reach nobody.',
  Type.Object({
    shops: count(
      "Branches the eligibility predicate admits for this pack's price in those zones (T65): the ones that would read the request.",
    ),
    server_time: serverTime(),
  }),
);

export const PriceInquiryState = named(
  "PriceInquiryState",
  "As of this read (T1), the first that applies. not_followed: Le Prix du Jour no longer follows the pack, so it can't be asked for again; expired: its 24 hours have passed; open: the shops may answer until `expires_at`. An answer already given doesn't wait for the state: it's shown while it holds (PriceAnswer).",
  Type.Enum(["not_followed", "expired", "open"]),
);

export const PriceAnswerShop = named(
  "PriceAnswerShop",
  'The branch that answered, shown "<name> · <zone>" ("Maison Awa · Gounghin").',
  Type.Object({
    name: Type.String({ description: "The branch's name." }),
    zone: ZoneRef,
    public_id: opt(
      id(
        "Its storefront's public id, once it has a page: a branch added since Studio's decision may answer before it has one (FQ88).",
      ),
    ),
  }),
);

export const PriceAnswer = named(
  "PriceAnswer",
  "A shop's private answer (\"Réponse privée de Maison Awa\"), for the buyer who asked and nobody else (T11; A07). It holds 24 hours by the server's clock (FQ110), while its shop stands behind it: once the shop pauses the product or marks it unavailable, or is suspended, it no longer holds and isn't here, as an offer (T65). It's never one of the shops' public prices.",
  Type.Object({
    id: id("The answer's id."),
    version: Type.Integer({
      minimum: 1,
      description:
        "The answer's version: the shop answering again makes a new one. Reserving at it names the one read (T27; part 3 of the stage's contract).",
    }),
    shop: PriceAnswerShop,
    amount_xof: amountXof("The shop's price for one pack, for this buyer.", 1),
    answered_at: instant("When the shop answered, by the server's clock (T1)."),
    expires_at: instant("24 hours after `answered_at`: from then on, it no longer holds (T2)."),
    reservable: Type.Boolean({
      description:
        "Whether one can be reserved at this price now: the branch could still answer for this pack (T65; FQ46), it counts the pack's stock and has a free unit (FQ111). False once the pack is no longer followed. False for every answer until a reservation can be made at one, as `DailyPrice.reservable`.",
    }),
  }),
);

const inquiryFields = {
  id: id(),
  variant: CatalogVariantSummary,
  state: PriceInquiryState,
  asked_at: instant("When the buyer asked."),
  expires_at: instant("24 hours after `asked_at`: until then the shops may answer (FQ25)."),
  answered: Type.Boolean({
    description:
      "Whether a shop answered it, or an answer from before still holds: with `state` expired and no public price, false reads « Sans réponse ». A shop that took its answer back hasn't answered.",
  }),
  zones: Type.Array(ZoneRef, { description: "The zones asked in, those added since included (T17)." }),
  shops: count(
    "Branches of those zones with a current public price for the pack, one confirmed since they were asked included: the comparison shows them.",
  ),
  counted_until: countedUntil,
};

export const PriceInquiry = named(
  "PriceInquiry",
  "A price the buyer asked for, for that buyer alone (B12).",
  Type.Object({
    ...inquiryFields,
    answers: Type.Array(PriceAnswer, {
      description:
        "The buyer's private answers for this pack that hold now, those given to a request before this one included, one per shop, its last: by amount, then the latest, then id.",
    }),
    lowest: opt(DailyPrice),
    server_time: serverTime(),
  }),
);

export const PriceInquirySummary = named(
  "PriceInquirySummary",
  "A price asked for, in the buyer's list (B08 / Prix demandés).",
  Type.Object({
    ...inquiryFields,
    answers: count("The private answers that hold now, as `PriceInquiry.answers` counts them."),
    answers_until: countUntil("the answers `answers` counts", "a shop may answer, or take its answer back,"),
  }),
);

export const PriceInquiryPage = named(
  "PriceInquiryPage",
  "The prices the buyer asked for, the last time each pack was asked: the last asked first, then id.",
  Type.Object({
    items: Type.Array(PriceInquirySummary),
    answers: count(
      "The private answers that hold now for every pack the query lists, not this page's alone (« 1 réponse »).",
    ),
    answers_until: countUntil(
      "the answers this `answers` counts, those of the packs on other pages included",
      "a shop may answer, or take its answer back,",
    ),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

// The shop's side (M04, M09).

export const BranchPriceAnswer = named(
  "BranchPriceAnswer",
  "The branch's own answer to one buyer, for its staff.",
  Type.Object({
    id: id(),
    version: Type.Integer({
      minimum: 1,
      description: "Sent back to answer again (`expected_version`) or to take it back (`If-Match`).",
    }),
    state: Type.Enum(["held", "withdrawn"], {
      description:
        "held: it stands until `expires_at`, unless the shop stops offering the pack, or answered a later request of the same buyer's, which it isn't told; withdrawn: the shop took it back. A reservation made at it keeps its price (T72).",
    }),
    amount_xof: amountXof("For one pack.", 1),
    answered_at: instant("When it was given."),
    expires_at: instant("24 hours after `answered_at`."),
  }),
);

export const PriceAnswerResult = named(
  "PriceAnswerResult",
  "The branch's answer as the command left it.",
  Type.Object({ answer: BranchPriceAnswer, server_time: serverTime() }),
);

export const BranchPriceAsker = named(
  "BranchPriceAsker",
  "One buyer asking for the pack's price: when they asked, and nothing else of them. Never a name, a phone, their zones, or how many shops they asked (T8, T10; FQ48). A merchant with two branches the request reaches reads the same request at each.",
  Type.Object({
    inquiry_id: id("What the answer names."),
    asked_at: instant("When they asked."),
    expires_at: instant(
      "Until when the branch may answer. Once passed, the request is here only while the branch's answer to it still holds, to be read or taken back.",
    ),
    answer: opt(BranchPriceAnswer),
  }),
);

export const BranchPriceInquiry = named(
  "BranchPriceInquiry",
  "A pack whose price is asked for, once however many ask (A07; M09), with the branch's own line for it, so that publishing a price is a confirmation like another (`confirmBranchPrices`), its own second command.",
  Type.Object({
    variant: CatalogVariantSummary,
    waiting: count(
      "Requests of the last 24 hours that hold no answer from the branch: a buyer whose answer it took back waits again.",
    ),
    askers: Type.Array(BranchPriceAsker, {
      maxItems: 50,
      description:
        "Those waiting first, then those whose answer holds, each group the first to ask first, then id. The first fifty.",
    }),
    asker_count: count("How many there are, those past the fiftieth included."),
    price: BranchPrice,
  }),
);

export const BranchPriceInquiryPage = named(
  "BranchPriceInquiryPage",
  "The packs whose price is asked of the branch: those with a buyer waiting first, the first asked first, then id.",
  Type.Object({
    branch: BranchRef,
    items: Type.Array(BranchPriceInquiry),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

export const PriceAnswerCreate = named(
  "PriceAnswerCreate",
  "Answer one buyer: an amount for one pack, which holds 24 hours from the server's time (FQ110). It publishes nothing.",
  input({
    amount_xof: amountXof("The price for one pack, for this buyer alone.", 1),
    expected_version: Type.Integer({
      minimum: 0,
      description:
        "The branch's answer as read: 0 when it gave none. Another version answers VERSION_CONFLICT (T54): a colleague answered since.",
    }),
  }),
);
