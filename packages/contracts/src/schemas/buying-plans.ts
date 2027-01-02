// Plans d'achat (spec §7, §8, §29; ux §09, §10; B15, B32 to B34, M23, W04; ai §9; cat §10; T9, T10, T12, T16, T18, T29,
// T54, T65, T66; ADR-110 to ADR-112). Declared in Stage 7's contract (`docs/plans/stage-7-api.md` sections 3 to 5). A buying
// plan is a Plan d'achat: people who want the same product, at a price they hope for. Wanting is free and binds nobody:
// no answer here holds an amount to pay. A shop answers with a Plan d'offre, read by its own shapes (./campaigns.ts). No
// field says who is in a plan or where each can collect; the one person named is its creator, by the name they agreed
// to show. Every count is the server's, and counts people, never pieces (T12).
import Type from "typebox";

import {
  amountXof,
  count,
  cursor,
  displayText,
  id,
  input,
  instant,
  MOST_ZONES,
  serverTime,
  timedPage,
  version,
  ZoneRef,
} from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CampaignSummary, ParticipationState } from "./campaigns.ts";
import {
  AttributeValueInput,
  CatalogEntryKind,
  CatalogImage,
  CatalogVariantSummary,
  ItemCondition,
  Pack,
  productImages,
} from "./catalog.ts";
import { IntentCondition, IntentProductInput } from "./intents.ts";

const ATTRIBUTE_KEY = "^[a-z][a-z0-9_]{0,39}$";

export const BuyingPlanState = named(
  "BuyingPlanState",
  "Where a Plan d'achat stands, by the server's clock (T1): open, people may join and shops may answer; closed, by its creator or at its last day (« Plan fermé »), and the offers already made go on (P06); removed, by Mon Bro (« Plan retiré »), which only those who are in it read, and Studio.",
  Type.Enum(["open", "closed", "removed"]),
);

export const BuyingPlanProduct = named(
  "BuyingPlanProduct",
  "What the plan is for (T64): a family, which several variants answer, or one exact variant. As it was when the plan was published; once Studio merged it into another, what it became.",
  Type.Object({
    kind: CatalogEntryKind,
    entry_id: id("The catalog's entry: another plan for the same one starts from it."),
    version: Type.Integer({ minimum: 1, description: "The entry's version the plan names." }),
    title: Type.String({ description: 'As shown: "Smart TV 43 pouces".' }),
    brand: opt(Type.String()),
    model: opt(Type.String()),
    grade: opt(Type.String()),
    pack: opt(Pack),
    image: opt(CatalogImage),
  }),
);

const detailFields = {
  key: Type.String({ pattern: ATTRIBUTE_KEY }),
  label: Type.String({ description: 'The schema\'s label: "Écran".' }),
  display: Type.String({ description: 'As shown: "43 pouces", "Oui".' }),
};
export const BuyingPlanChoiceDetail = named(
  "BuyingPlanChoiceDetail",
  "A choice attribute's value.",
  Type.Object({ type: Type.Literal("choice"), ...detailFields, value: Type.String() }),
);
export const BuyingPlanNumberDetail = named(
  "BuyingPlanNumberDetail",
  "A number attribute's value, and how it's compared: for a family, a shop's product with it, as the category's schema says; for an exact variant, always equal, since it's what the product is, and shops are matched by the variant itself.",
  Type.Object({
    type: Type.Literal("number"),
    ...detailFields,
    value: Type.Number(),
    comparison: Type.Enum(["equal", "at_least", "at_most"]),
  }),
);
export const BuyingPlanBooleanDetail = named(
  "BuyingPlanBooleanDetail",
  "A yes-or-no attribute's value.",
  Type.Object({ type: Type.Literal("boolean"), ...detailFields, value: Type.Boolean() }),
);
export const BuyingPlanDetail = tagged(
  "BuyingPlanDetail",
  "One thing the product must be. All of a plan's details must be met: a preference has no place in one.",
  "type",
  [BuyingPlanChoiceDetail, BuyingPlanNumberDetail, BuyingPlanBooleanDetail],
);

/** What anyone reads of a plan, whoever they are: its line, its page, and the shops' and Studio's too. */
export const planTerms = {
  id: id("The plan's id: random, and the one its public page is opened by. It says nothing of the others (T7, T16)."),
  product: BuyingPlanProduct,
  details: Type.Array(BuyingPlanDetail, {
    description:
      "In the schema's order. For a family, what its creator asked for; for an exact variant, what it states itself.",
  }),
  condition: IntentCondition,
  desired_xof: amountXof(
    "« Prix souhaité »: what they hope to pay for one piece. Nobody sells at it, and it's never shown as an offer's price (T28, T29).",
    1,
  ),
  creator_name: opt(
    Type.String({
      description:
        "« Plan lancé par Ben »: the first name its creator agreed to show when they published it (T12). Absent once it isn't shown any more: « Plan lancé par un acheteur ». That's seven days after the plan's end, or once none of its offers is open any more if that's later (FQ183); when its creator's account is deleted; and once the plan is removed.",
    }),
  ),
};

const lineFields = {
  state: BuyingPlanState,
  ...planTerms,
  interested: count(
    "« 47 acheteurs intéressés »: how many people are in it now, its creator among them. People, never pieces, and never beside « pièces réservées » as if the two could be added (T29).",
  ),
  proposals: count(
    "« 3 propositions de boutiques »: the Plans d'offre that answer it and are open or about to open (`listBuyingPlanProposals`).",
  ),
  takes_members: Type.Boolean({
    description:
      "Whether someone may join now. false once it ended, and while an open one takes nobody, for a cause that isn't said: every zone closed, the product withdrawn, or Plans d'achat closed for everyone.",
  }),
  ends_at: instant("Its last moment: « Jusqu'au 31 décembre ». Thirty days after it started (FQ178)."),
  ended_at: opt(
    instant("Once it ended: when. Its last moment, or sooner when its creator closed it or Mon Bro removed it."),
  ),
};

export const BuyingPlanSummary = named(
  "BuyingPlanSummary",
  "A Plan d'achat on a line (B15, B32's « Un plan existe déjà »). Never who is in it, nor where anyone can collect (T9, T12).",
  Type.Object(lineFields),
);

export const BuyingPlanPage = timedPage(
  "BuyingPlanPage",
  "The open plans with one of the zones asked, the newest first, then id: the same order for everyone (T73). One that ends between two pages may be missed.",
  BuyingPlanSummary,
);

export const BuyingPlan = named(
  "BuyingPlan",
  "A Plan d'achat's page, the same for everyone (B33, W04). An ended one still says what became of it (T16).",
  Type.Object({
    ...lineFields,
    images: productImages("Its product's:", "product.image"),
    zones: Type.Array(ZoneRef, {
      description:
        "Where people can collect, in the order its creator chose: its zones that are open now. Empty when none is.",
    }),
    server_time: serverTime(),
  }),
);

const proposalCount = count("How many there are in all, whatever this page holds.");

export const BuyingPlanProposalPage = named(
  "BuyingPlanProposalPage",
  "The Plans d'offre that answer a Plan d'achat and are open or about to open, each as on a line of « Bons plans », in the order the shops answered, then id (T73). One that's full for now or takes nobody new is among them; one that closed, ended or was cancelled isn't.",
  Type.Object({
    items: Type.Array(CampaignSummary),
    total: proposalCount,
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

// The same plan, for someone signed in.

export const BuyingPlanRole = named(
  "BuyingPlanRole",
  "creator: they started it (« Mon plan »), and its zones are theirs; member: they joined it (« Plan rejoint »).",
  Type.Enum(["creator", "member"]),
);

export const MyBuyingPlan = named(
  "MyBuyingPlan",
  "A Plan d'achat as someone signed in opens it: the plan, and what's theirs in it. Nobody else reads their zones (T12).",
  Type.Object({
    plan: BuyingPlan,
    role: opt(BuyingPlanRole),
    zones: opt(
      Type.Array(ZoneRef, {
        description:
          "With `role`: « Tes zones pour ce plan », where they can collect, those of them that are open. They count for this plan alone (T18).",
      }),
    ),
    version: version(
      "Of what's theirs in it, which moves when they join, change their zones or leave, and with nothing else: send it back in `If-Match`. 1 for someone who never joined it.",
    ),
  }),
);

export const MyBuyingPlanSummary = named(
  "MyBuyingPlanSummary",
  "A plan they started or joined, on a line.",
  Type.Object({
    plan: BuyingPlanSummary,
    role: BuyingPlanRole,
    last_proposal_at: opt(
      instant(
        "When the last shop answered, among the offers open now in one of their zones for this plan. Accueil says so until they open the plan: the phone compares it with the last it showed (T1). Absent without one.",
      ),
    ),
  }),
);

export const MyBuyingPlanPage = timedPage(
  "MyBuyingPlanPage",
  "The plans they started or joined, whatever Mes zones are now: open ones first, then the last started or joined, then id. One that ended stays seven days, or while one of its offers is open if that's longer (FQ183). One that ends between two pages may be there twice.",
  MyBuyingPlanSummary,
);

export const MyBuyingPlanProposal = named(
  "MyBuyingPlanProposal",
  "An offer that answers the plan, and what it is for this buyer. `participation_state` is where their own place in it stands, however they came to it, and absent without one or once it ended: « Tu participes » is said of `confirmed` and `counted` alone, once the partner has the payment (T34; `getMyCampaign`).",
  Type.Object({
    campaign: CampaignSummary,
    in_my_zones: opt(
      Type.Boolean({
        description:
          "Whether its shop is in one of their zones for this plan. If not, its zone is one of the plan's (`BuyingPlan.zones`) and the plan isn't removed, « Je participe » first asks to add it (T18); otherwise the quote's own question stands (`CampaignQuote.outside_my_zones`). Absent for someone who isn't in the plan.",
      }),
    ),
    participation_state: opt(ParticipationState),
  }),
);

export const MyBuyingPlanProposalPage = named(
  "MyBuyingPlanProposalPage",
  "The same offers as `BuyingPlanProposalPage`, in the same order, for someone signed in.",
  Type.Object({
    items: Type.Array(MyBuyingPlanProposal),
    total: proposalCount,
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

// The commands.

const zoneIds = (description: string) =>
  Type.Array(id(), { minItems: 1, maxItems: MOST_ZONES, uniqueItems: true, description });

export const BuyingPlanCreate = named(
  "BuyingPlanCreate",
  "« Publier le Plan d'achat » (B32; spec §7): what everyone will read, as its creator read it on the page. Nothing of it changes afterwards (FQ180), and nothing comes from a private request: no budget, no note (P05, T8).",
  input({
    product: IntentProductInput,
    details: Type.Array(AttributeValueInput, {
      maxItems: 40,
      description:
        "What the product must be, each once: for a family, its required attributes at least (`required_attribute_keys`). None for an exact variant, which states its own. Anything else answers INVALID_REQUEST naming `details`.",
    }),
    condition: IntentCondition,
    desired_xof: amountXof("« Prix souhaité », for one piece: everyone reads it.", 1),
    zone_ids: zoneIds(
      "Where people can collect, in this order, and where its creator can: the same list, for good (ADR-112). Open zones of their city: one that isn't answers ZONE_NOT_ACTIVE naming `zone_ids`.",
    ),
    creator_name: displayText(
      60,
      "The first name as the page showed it: their account's (`getMe`). Another than the account's now, or one that holds a number, a link or an address, answers INVALID_REQUEST naming it (T12, T13).",
    ),
  }),
);

export const BuyingPlanMembership = named(
  "BuyingPlanMembership",
  "« Où peux-tu retirer le produit ? » (B33; T18): whoever sends it is in the plan with these zones, and no others.",
  input({
    zone_ids: zoneIds(
      "Among the plan's: another answers INVALID_REQUEST naming `zone_ids`, and one of them closed since, ZONE_NOT_ACTIVE.",
    ),
  }),
);

// A shop's side (M23).

const branchPlanFields = {
  ...planTerms,
  zone: ZoneRef,
  interested_here: count(
    "« 38 acheteurs peuvent retirer à Gounghin »: how many still want it and can collect in this branch's zone. People, each once; who has paid for an offer that answers this plan isn't among them, but for its creator, always counted (ADR-112).",
  ),
  ends_at: instant("Its last moment: nobody joins or answers after it."),
};

export const BranchBuyingPlanSummary = named(
  "BranchBuyingPlanSummary",
  "An open Plan d'achat this branch could answer, on its line in Espace Pro: what people want, and how many of them can collect in its zone. Never one of them (T12).",
  Type.Object({
    ...branchPlanFields,
    answered: Type.Boolean({ description: "An offer of this branch's, open or about to open, answers it already." }),
  }),
);

export const BranchBuyingPlanPage = timedPage(
  "BranchBuyingPlanPage",
  "The open plans this branch could answer now (T65), the newest first, then id. None by its category alone.",
  BranchBuyingPlanSummary,
);

export const BuyingPlanZoneCount = named(
  "BuyingPlanZoneCount",
  "How many of them can collect in one zone. « Le même acheteur peut compter dans plusieurs zones. »: the counts of several zones are never added up. None is ever 0: the plan's creator is counted in each of its open zones, whether they have bought or not (ADR-112).",
  Type.Object({ zone: ZoneRef, interested: count("As `interested_here`, in that zone.") }),
);

export const BuyingPlanMatch = named(
  "BuyingPlanMatch",
  "One of the branch's products that is what they want.",
  Type.Object({
    registration_id: id("Sent to publish an offer of it (`publishBranchCampaign`)."),
    variant: CatalogVariantSummary,
    condition: ItemCondition,
    campaign: opt(
      Type.Object(
        {
          id: id(),
          can_answer: Type.Boolean({
            description:
              "Whether it can answer the plan now (« Proposer mon plan en cours »; `proposeBranchCampaign`). false once an offer of the branch's answers it (`answer`), and while Mon Bro or the shop's new address stops it: « Mes plans » says which (`getBranchCampaign`). A full one can.",
          }),
        },
        {
          description:
            "The branch's Plan d'offre of this product that hasn't closed. While there's one, no other can be published for it (FQ175).",
        },
      ),
    ),
  }),
);

export const BranchBuyingPlan = named(
  "BranchBuyingPlan",
  "« Répondre à un Plan d'achat » (M23; spec §8): what people want, how many, and what this branch can answer with. Its figures come from one reading of the plan. Never a member, nor another shop's offer (T10, T12).",
  Type.Object({
    ...branchPlanFields,
    images: productImages("Its product's:", "product.image"),
    interested: count(
      "« sur 47 intéressés »: how many still want it, wherever they can collect, counted as `interested_here` is. It can be lower than the public count, which has those who have paid too.",
    ),
    zones: Type.Array(BuyingPlanZoneCount, {
      description:
        "« Voir les autres zones »: each of the plan's open zones, this branch's included, in the plan's order.",
    }),
    matches: Type.Array(BuyingPlanMatch, {
      minItems: 1,
      description: "The branch's products that fit, by title, then id.",
    }),
    answer: opt(
      Type.Object(
        { campaign_id: id("`getBranchCampaign`."), answered_at: instant("When.") },
        {
          description:
            "This branch's answer, while that offer is open or about to open: one at a time. Another may come once it has ended.",
        },
      ),
    ),
    server_time: serverTime(),
  }),
);

export const BuyingPlanProposalCreate = named(
  "BuyingPlanProposalCreate",
  "« Proposer mon plan en cours » (FQ185; ADR-111): a Plan d'offre of this branch's that runs already. None of its terms change (T31).",
  input({ campaign_id: id("One of `matches`' whose `can_answer` is true.") }),
);
