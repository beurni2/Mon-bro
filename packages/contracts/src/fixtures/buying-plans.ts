// Plans d'achat as the mock serves them (design handoff 9's brief; docs/plans/stage-7-api.md), on Thursday 3 December 2026
// at 10:00 until an example says otherwise. Ben's plan runs through them: a 43-inch television with Wi-Fi, new, at a price
// hoped for of 110 000, in four zones. 46 people want it, then 47 once Debby joins with Gounghin and Pissy. Three shops have
// answered: Maison Awa at Gounghin, Wend Électronique at Pissy, and Boutique Issa at Ouaga 2000, outside those. Karim's
// generator has one offer, and Debby's own freezer none yet. Boutique A reads Ben's plan at Gounghin: 38 people there, 32, 26
// and 19 in the other zones, of 47. All of it is made up (T44, T60), and a photograph is only an illustration (FQ19).
import { own } from "./branch-campaigns.ts";
import { fan, plan, productOf, shopOf, type Now, type Terms } from "./campaigns.ts";
import { ecranorCard, familyTv43, imageTv43, telesahelCard, value43, wifiYes } from "./catalog-v2.ts";
import type { Examples } from "./examples.ts";
import { without } from "./payments.ts";
import { maisonAwa, rizCard } from "./prices.ts";
import { debbyAccount } from "./support.ts";
import { branches, zones } from "./world.ts";

const at = (day: number, time: string, month = "2026-12") => `${month}-${String(day).padStart(2, "0")}T${time}:00Z`;
const READ = at(3, "10:00");
const DECIDED = at(3, "10:20");
const { gounghin, pissy, patteDoie, ouaga2000 } = zones;

// What they want.

const detail = ({ type, key, label, display, value }: typeof value43 | typeof wifiYes) => ({
  type,
  key,
  label,
  display,
  value,
  ...(type === "number" ? { comparison: "equal" } : {}),
});
const television = {
  id: "pa_7Qm4Tz2Wc8",
  product: { kind: "family", entry_id: familyTv43.id, version: 2, title: familyTv43.title, image: imageTv43 },
  details: [detail(value43), detail(wifiYes)],
  condition: "new",
  desired_xof: 110_000,
  creator_name: "Ben",
};
const televisionZones = [gounghin, pissy, patteDoie, ouaga2000];
const generator = {
  id: "pa_2Kd9Hs6Vx3",
  product: { kind: "family", entry_id: "prd_groupe_electrogene_2_kva", version: 1, title: "Groupe électrogène 2 kVA" },
  details: [],
  condition: "new",
  desired_xof: 160_000,
  creator_name: "Karim",
};
const freezer = {
  id: "pa_5Wn8Rb3Jf6",
  product: { kind: "family", entry_id: "prd_congelateur_100_l", version: 1, title: "Congélateur 100 L" },
  details: [],
  condition: "either",
  desired_xof: 95_000,
  creator_name: "Debby",
};
const riceZones = [pissy, gounghin];
const rice = {
  id: "pa_9Lc5Yp7Md4",
  product: {
    kind: "variant",
    entry_id: rizCard.id,
    version: 1,
    title: rizCard.title,
    brand: rizCard.brand,
    grade: rizCard.grade,
    pack: rizCard.pack,
  },
  details: [],
  condition: "new",
  desired_xof: 11_500,
  creator_name: "Ben",
};

interface Seen {
  readonly state?: "open" | "closed" | "removed";
  readonly interested: number;
  readonly proposals: number;
  readonly takes?: boolean;
  readonly ends: string;
  readonly ended?: string;
  readonly readAt?: string;
}
interface Wanted {
  readonly id: string;
  readonly product: { readonly title: string; readonly image?: object };
  readonly details: readonly object[];
  readonly condition: string;
  readonly desired_xof: number;
  readonly creator_name?: string;
}

const line = (wanted: Wanted, { state = "open", interested, proposals, takes, ends, ended }: Seen) => ({
  state,
  ...wanted,
  interested,
  proposals,
  takes_members: takes ?? state === "open",
  ends_at: ends,
  ...(ended === undefined ? {} : { ended_at: ended }),
});
const page = (wanted: Wanted, where: readonly object[], seen: Seen) => {
  const { product } = wanted;
  return {
    ...line(wanted, seen),
    ...(product.image === undefined ? {} : { images: [product.image] }),
    zones: where,
    server_time: seen.readAt ?? READ,
  };
};

const TV_ENDS = at(31, "09:20");
const tv = { interested: 46, proposals: 3, ends: TV_ENDS };
const tvJoined = { ...tv, interested: 47 };
const generatorSeen = { interested: 21, proposals: 1, ends: at(28, "16:45") };
const freezerSeen = { interested: 12, proposals: 0, ends: at(24, "12:10") };
const freezerZones = [gounghin, patteDoie];
const RICE_CLOSED = at(3, "08:15");
const riceSeen = { state: "closed", interested: 9, proposals: 1, ends: at(20, "07:30"), ended: RICE_CLOSED } as const;
/** After the plan has been over for seven days and none of its offers is open: its creator's name is no longer shown. */
const long = {
  state: "closed",
  interested: 47,
  proposals: 0,
  ends: TV_ENDS,
  ended: TV_ENDS,
  readAt: at(8, "10:00", "2027-01"),
} as const;

// What the shops answered with.

/** The television with Wi-Fi as the catalog states it since its second version (./catalog-v2.ts, `updateCatalogVariant`). */
const telesahel = { ...telesahelCard, attributes: [value43, wifiYes] };
const offer = (terms: Omit<Terms, "minimum" | "warrantyMonths" | "result">): Terms => ({
  ...terms,
  minimum: 1,
  warrantyMonths: 12,
  result: terms.closes.replace("18:00", "18:10"),
});
const hours = fan.place;
const awaOffer = offer({
  id: "pl_televiseur_maison_awa",
  product: productOf(ecranorCard),
  shop: maisonAwa,
  places: 15,
  steps: [
    [1, 120_000],
    [5, 110_000],
    [10, 105_000],
  ],
  deposit: 20_000,
  place: hours,
  opens: at(1, "15:00"),
  closes: at(5, "18:00"),
  pickup: [at(7, "08:00"), at(12, "18:00")],
});
const wendOffer = offer({
  id: "pl_televiseur_wend_electronique",
  product: { ...productOf(telesahel), catalog_version: 2 },
  shop: shopOf("bq_8Fj3Gt6Ne2", branches.wendElectroniquePissy),
  places: 12,
  steps: [
    [1, 118_000],
    [8, 112_000],
  ],
  deposit: 25_000,
  place: { ...hours, address: "Avenue de Pissy", landmark: "À côté du marché" },
  opens: at(2, "08:30"),
  closes: at(6, "18:00"),
  pickup: [at(8, "08:00"), at(14, "18:00")],
});
const issaOffer = offer({
  id: "pl_televiseur_boutique_issa",
  product: productOf(ecranorCard),
  shop: shopOf("bq_4Xr7Dv9Kq5", branches.boutiqueIssaOuaga2000),
  places: 20,
  steps: [
    [1, 115_000],
    [5, 105_000],
    [10, 100_000],
    [20, 95_000],
  ],
  deposit: 20_000,
  place: { ...hours, address: "Avenue Pascal Zagré", landmark: "Près du rond-point" },
  opens: at(3, "08:00"),
  closes: at(5, "18:00"),
  pickup: [at(7, "08:00"), at(12, "18:00")],
});
const answers: readonly (readonly [Terms, Now, { id: string; name: string; zone: object }])[] = [
  [awaOffer, { confirmed: 8 }, branches.maisonAwaGounghin],
  [wendOffer, { confirmed: 5 }, branches.wendElectroniquePissy],
  [issaOffer, { confirmed: 6 }, branches.boutiqueIssaOuaga2000],
];
const offers = answers.map(([terms, now]) => plan(terms, now).card);
/** The same offers as Mon Bro reads them on a line (./studio-campaigns.ts), the last answered first. */
const onALine = ([terms, now, branch]: (typeof answers)[number]) => ({ ...own(terms, now).card, branch, late: false });
const studioOffers = answers.map(onALine).reverse();
/** The one offer for Karim's generator. */
const generatorOffer = offer({
  id: "pl_groupe_electrogene_comptoir_issa",
  product: productOf({
    id: "var_groupe_electrogene_2_kva",
    title: "Groupe électrogène 2 kVA · essence",
    generic: true,
    pack: { count: 1 },
    attributes: [],
  }),
  shop: shopOf("bq_5Ts9Vb2Nc7", branches.comptoirIssaPatteDoie),
  places: 10,
  steps: [
    [1, 172_000],
    [5, 165_000],
  ],
  deposit: 30_000,
  place: { ...hours, address: "Route de Patte d’Oie", landmark: "Après le feu" },
  opens: at(1, "09:30"),
  closes: at(7, "18:00"),
  pickup: [at(9, "08:00"), at(14, "18:00")],
});

// The same plans for Debby.

const mine = (
  seen: ReturnType<typeof page>,
  version: number,
  part: { role?: "creator" | "member"; zones?: readonly object[] } = {},
) => ({ plan: seen, ...part, version });
const debbyZones = [gounghin, pissy];
const notIn = mine(page(television, televisionZones, tv), 1);
const joined = mine(page(television, televisionZones, tvJoined), 2, { role: "member", zones: debbyZones });
const withOuaga = mine(page(television, televisionZones, tvJoined), 3, {
  role: "member",
  zones: [...debbyZones, ouaga2000],
});
const freezerPage = (seen: Partial<Seen> = {}) => page(freezer, freezerZones, { ...freezerSeen, ...seen });
const debbysOwn = (seen: Partial<Seen> = {}) => mine(freezerPage(seen), 2, { role: "creator", zones: freezerZones });
const CLOSED_NOW = at(3, "10:04");
const closedNow = { state: "closed", ended: CLOSED_NOW, readAt: CLOSED_NOW } as const;
/** Karim's plan once Mon Bro has removed it (`decideStudioBuyingPlan`), as those who were in it read it. */
const removed = { state: "removed", ended: DECIDED, readAt: at(3, "10:30") } as const;
const forDebby = (inMine?: readonly boolean[], part: readonly string[] = []) => ({
  items: offers.map((campaign, i) => ({
    campaign,
    ...(inMine === undefined ? {} : { in_my_zones: inMine[i] ?? false }),
    ...(part[i] === undefined ? {} : { participation_state: part[i] }),
  })),
  total: offers.length,
  server_time: READ,
});

// The same plan for Boutique A, at Gounghin.

const wantedHere = {
  ...television,
  zone: gounghin,
  interested_here: 38,
  ends_at: TV_ENDS,
};
const byZone = (...counts: number[]) => televisionZones.map((zone, i) => ({ zone, interested: counts[i] ?? 0 }));
const ecranorHere = { registration_id: "bpr_boutique_a_ecranor_new", variant: ecranorCard, condition: "new" };
const answering = {
  ...wantedHere,
  images: [imageTv43],
  interested: 47,
  zones: byZone(38, 32, 26, 19),
  matches: [ecranorHere],
  server_time: at(3, "10:30"),
};
/** Its own plan of the same television, which ./branch-campaigns.ts publishes the next day: here it runs already. */
const itsOwn = "pl_televiseur_boutique_a";
const withItsOwn = (canAnswer: boolean) => ({
  ...answering,
  matches: [{ ...ecranorHere, campaign: { id: itsOwn, can_answer: canAnswer } }],
});
const ANSWERED = at(3, "10:36");
const itAnswers = {
  ...withItsOwn(false),
  answer: { campaign_id: itsOwn, answered_at: ANSWERED },
  server_time: ANSWERED,
};

// The same plan for Mon Bro.

const creatorOf = { ben: "K7MD-4QXT", karim: "R3WP-9FHC", debby: debbyAccount.reference };
const report = {
  id: "bpx_mock_1",
  state: "open",
  reason: "other",
  note: "Ce prix n’existe pas pour un appareil neuf.",
  received_at: at(3, "09:05"),
};
const studioLine = (wanted: Wanted, where: readonly object[], started: string, seen: Seen, reports = 0) => ({
  ...line(wanted, seen),
  zones: where,
  started_at: started,
  open_reports: reports,
});
const studioTv = studioLine(television, televisionZones, at(1, "09:20"), tvJoined);
const studioGenerator = studioLine(generator, [patteDoie, ouaga2000], at(28, "16:45", "2026-11"), generatorSeen, 1);
const studioFreezer = studioLine(freezer, freezerZones, at(24, "12:10", "2026-11"), freezerSeen);
const studioRice = studioLine(rice, riceZones, at(20, "07:30", "2026-11"), riceSeen);
const reported = {
  ...studioGenerator,
  creator: creatorOf.karim,
  offers: [onALine([generatorOffer, { confirmed: 2 }, branches.comptoirIssaPatteDoie])],
  reports: [report],
  decisions: [],
  version: 2,
  server_time: READ,
};
const founder = { user_id: "usr_founder", display_name: "Ben" };

const decision = (outcome: "kept" | "removed", reason: string) => ({
  id: `bpd_generator_${outcome}`,
  outcome,
  reason,
  by: founder,
  decided_at: DECIDED,
  reports_decided: 1,
});
const settled = { ...report, state: "decided" };
const kept = {
  ...reported,
  open_reports: 0,
  reports: [settled],
  decisions: [decision("kept", "Le prix souhaité est bas, mais rien n’est trompeur.")],
  version: 3,
  server_time: DECIDED,
};
const takenDown = {
  ...without(kept, "creator_name"),
  state: "removed",
  takes_members: false,
  ended_at: DECIDED,
  decisions: [decision("removed", "Le plan demande un produit qui n’est pas celui de la fiche.")],
};
const queued = {
  buying_plan_id: generator.id,
  title: generator.product.title,
  condition: generator.condition,
  creator_name: generator.creator_name,
  creator: creatorOf.karim,
  plan_state: "open",
  reasons: [report.reason],
  reports: 1,
  state: "open",
  first_reported_at: report.received_at,
};

export const BUYING_PLAN_EXAMPLES: Record<string, Examples> = {
  listBuyingPlans: {
    near: {
      summary: "Thursday 3 December, 10:00, in Gounghin, Pissy and Patte d'Oie: three plans, the newest first",
      value: {
        items: [line(television, tv), line(generator, generatorSeen), line(freezer, freezerSeen)],
        server_time: READ,
      },
    },
    same_product: {
      summary: "« Un plan existe déjà »: Ben's, for the product Debby just chose (B32)",
      value: { items: [line(television, tv)], server_time: READ },
    },
    none: { summary: "No plan there yet", value: { items: [], server_time: READ } },
  },
  getBuyingPlan: {
    open: { summary: "Ben's television: 46 people, three offers", value: page(television, televisionZones, tv) },
    no_offer_yet: { summary: "Debby's freezer: nobody answered yet, and no photograph", value: freezerPage() },
    closed: {
      summary: "Closed by Ben this morning, for an exact product: its offer goes on (P06)",
      value: page(rice, riceZones, riceSeen),
    },
    ended_long_ago: {
      summary: "A week after its last day, none of its offers open: no first name any more (FQ183)",
      value: page(without(television, "creator_name"), televisionZones, long),
    },
    takes_nobody: {
      summary: "Open, but nobody can join for now: none of its zones is open",
      value: page(freezer, [], { ...freezerSeen, takes: false }),
    },
  },
  listBuyingPlanProposals: {
    three: {
      summary: "Three shops, in the order they answered: 8 of 15, 5 of 12 and 6 of 20 pieces reserved",
      value: { items: offers, total: offers.length, server_time: READ },
    },
    none: { summary: "No shop answered yet", value: { items: [], total: 0, server_time: READ } },
  },
  createBuyingPlan: {
    started: {
      summary: "Debby's freezer, just published: 1 person wants it, Debby, in its zones",
      value: mine(
        page(freezer, freezerZones, { ...freezerSeen, interested: 1, readAt: at(24, "12:10", "2026-11") }),
        2,
        { role: "creator", zones: freezerZones },
      ),
    },
  },
  setBuyingPlanMembership: {
    joined: { summary: "« Plan rejoint »: 47 people now, and Debby can collect in Gounghin and Pissy", value: joined },
    zone_added: { summary: "« Ajouter Ouaga 2000 à ce plan ? »: added, and the same 47 people", value: withOuaga },
  },
  closeBuyingPlan: {
    closed: { summary: "« Plan fermé »: Debby's own, closed by Debby", value: debbysOwn(closedNow) },
  },
  reportBuyingPlan: {
    received: { summary: "Mon Bro has it, and will decide", value: { id: report.id, received_at: report.received_at } },
  },
  listMyBuyingPlans: {
    two: {
      summary: "One Debby joined, whose last offer in Debby's zones came yesterday, and one Debby started",
      value: {
        items: [
          { plan: line(television, tvJoined), role: "member", last_proposal_at: wendOffer.opens },
          { plan: line(freezer, freezerSeen), role: "creator" },
        ],
        server_time: READ,
      },
    },
    ended: {
      summary: "Closed by its creator this morning, and another Mon Bro removed",
      value: {
        items: [
          { plan: line(rice, riceSeen), role: "member", last_proposal_at: at(1, "08:00") },
          { plan: line(without(generator, "creator_name"), { ...generatorSeen, ...removed }), role: "member" },
        ],
        server_time: removed.readAt,
      },
    },
    none: { summary: "None yet", value: { items: [], server_time: READ } },
  },
  getMyBuyingPlan: {
    not_in_it: { summary: "Debby hasn't joined: no role, no zone, and `1` to send back", value: notIn },
    joined: { summary: "In it, with Gounghin and Pissy", value: joined },
    started_it: { summary: "Debby's own, still open: « Fermer mon plan »", value: debbysOwn() },
    left: {
      summary: "Debby left it: 46 people again, no role and no zone",
      value: mine(page(television, televisionZones, tv), 3),
    },
    closed: {
      summary: "Closed by Ben: a member may still change their zones, or leave",
      value: mine(page(rice, riceZones, riceSeen), 2, { role: "member", zones: [pissy] }),
    },
    removed: {
      summary: "« Plan retiré » by Mon Bro: only those who were in it read it",
      value: mine(
        page(without(generator, "creator_name"), [patteDoie, ouaga2000], { ...generatorSeen, ...removed }),
        2,
        { role: "member", zones: [patteDoie] },
      ),
    },
  },
  listMyBuyingPlanProposals: {
    joined: {
      summary: "Maison Awa and Wend Électronique are in Debby's zones, Boutique Issa isn't",
      value: forDebby([true, true, false]),
    },
    taking_part: {
      summary: "Debby paid for one at Maison Awa: « Tu participes »",
      value: forDebby([true, true, false], ["confirmed"]),
    },
    paying: {
      summary: "The payment at Maison Awa is still awaited: never « Tu participes » yet (T34)",
      value: forDebby([true, true, false], ["paying"]),
    },
    not_in_it: { summary: "Without having joined the plan", value: forDebby() },
    none: { summary: "No shop answered yet", value: { items: [], total: 0, server_time: READ } },
  },
  listBranchBuyingPlans: {
    one: {
      summary: "Boutique A · Gounghin sells this television: 38 people can collect there",
      value: { items: [{ ...wantedHere, answered: false }], server_time: at(3, "10:30") },
    },
    answered: {
      summary: "The same, once its offer answers it",
      value: { items: [{ ...wantedHere, answered: true }], server_time: ANSWERED },
    },
    none: { summary: "Nothing for what this shop sells", value: { items: [], server_time: at(3, "10:30") } },
  },
  getBranchBuyingPlan: {
    to_answer: {
      summary: "38 here, 32, 26 and 19 elsewhere, of 47; nothing of this product runs yet",
      value: answering,
    },
    with_a_plan_running: {
      summary: "The shop already runs a Plan d'offre of it: one tap proposes it (FQ185)",
      value: withItsOwn(true),
    },
    plan_stopped: { summary: "Its plan is stopped by Mon Bro: it can't answer for now", value: withItsOwn(false) },
    answered: {
      summary: "Answered",
      value: { ...itAnswers, server_time: at(3, "10:40") },
    },
    some_paid: {
      summary: "The next day: two of them paid for an offer, and count no more here",
      value: {
        ...answering,
        interested_here: 36,
        interested: 45,
        zones: byZone(36, 31, 25, 18),
        server_time: at(4, "09:00"),
      },
    },
  },
  proposeBranchCampaign: {
    proposed: {
      summary: "Its running plan answers Ben's from now",
      value: itAnswers,
    },
  },
  listStudioBuyingPlans: {
    open: {
      summary: "« En cours »: one of them reported",
      value: { items: [studioTv, studioGenerator, studioFreezer], server_time: READ },
    },
    ended: { summary: "« Terminés »", value: { items: [studioRice], server_time: READ } },
    none: { summary: "No plan", value: { items: [], server_time: READ } },
  },
  listStudioBuyingPlanReports: {
    open: { summary: "One plan to decide", value: { items: [queued], server_time: READ } },
    decided: {
      summary: "The same, kept",
      value: { items: [{ ...queued, state: "decided", outcome: "kept" }], server_time: DECIDED },
    },
    none: { summary: "Nothing to decide", value: { items: [], server_time: READ } },
  },
  getStudioBuyingPlan: {
    reported: { summary: "Karim's generator, reported this morning", value: reported },
    answered: {
      summary: "Ben's television, its three offers, and no report",
      value: {
        ...studioTv,
        images: [imageTv43],
        creator: creatorOf.ben,
        offers: studioOffers,
        reports: [],
        decisions: [],
        version: 1,
        server_time: READ,
      },
    },
    removed: { summary: "Removed: no first name any more", value: takenDown },
  },
  decideStudioBuyingPlan: {
    kept: { summary: "Kept as it is, with the reason", value: kept },
    removed: { summary: "Removed for good: nobody finds it, and its shops' offers go on", value: takenDown },
  },
};
