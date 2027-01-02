// A small fake of the API for the flow tests over Expo Router's testing library (B03, Moi, Mes
// préférences, Accueil). It keeps one profile the way the contract describes it: `If-Match`
// checked, the version raised by each save, `profile_complete` once there's a name, a city and an
// open zone, the closed city and zones refused. `world` is its state, which each test sets up;
// `installFakeApi` and `removeFakeApi` go in `beforeEach` and `afterEach`.
import { givesPhoneNumber, holdsContactAddress, holdsLink, holdsPhoneNumber } from "@monbro/domain/text";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { notifyManager, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen } from "expo-router/testing-library";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { BackHandler } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { expectNothingSaid, watchConsole } from "./console.ts";
import { resetFiles } from "./files.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");
export const app = join(__dirname, "../app");
// The pages, read here before any test's clock starts. The router reads them all at its first render: with no
// Jest cache yet, that alone takes longer than the 5 seconds a test has. So a test file's `jest.mock` factory
// runs before that file's own constants are set: what it returns may read one, the factory itself may not.
for (const file of readdirSync(app, { recursive: true, encoding: "utf8" }))
  if (/\.tsx?$/.test(file)) jest.requireActual(join(app, file));
export const session = {
  access_token: "access-sentinel-7f3a",
  access_expires_at: "2099-12-08T09:00:00.000Z",
  refresh_token: "refresh-sentinel-91c2",
  refresh_expires_at: "2099-01-07T08:00:00.000Z",
  phone_suffix: "27",
  api: "https://monbro-api-dev.fly.dev",
};

export const ouaga = { id: "loc_ouagadougou", name: "Ouagadougou" };
export const bobo = { id: "loc_bobo_dioulasso", name: "Bobo-Dioulasso" };
export const gounghin = { id: "zone_gounghin", name: "Gounghin" };
export const ouaga2000 = { id: "zone_ouaga_2000", name: "Ouaga 2000" };
export const patteDoie = { id: "zone_patte_doie", name: "Patte d’Oie" };
export const pissy = { id: "zone_pissy", name: "Pissy" };
export const ZONES = [gounghin, ouaga2000, patteDoie, pissy];
/** Bobo-Dioulasso's zones, when a test opens it. */
export const BOBO_ZONES = [{ id: "zone_dafra", name: "Dafra" }];
export const CATEGORIES = [
  { id: "cat_alimentation", name: "Alimentation" },
  { id: "cat_electronique", name: "Électronique" },
  { id: "cat_tv", name: "Téléviseurs", parent_id: "cat_electronique" },
];
/** The server's time on every answer of the fake: 9 December at 08:00 in Ouagadougou (UTC+0). */
export const SERVER_TIME = "2026-12-09T08:00:00.000Z";

export type Place = { id: string; name: string };
export type Profile = {
  id: string;
  phone_suffix: string;
  display_name?: string;
  locality?: Place;
  zones: Place[];
  archived_zones: Place[];
  interest_category_ids: string[];
  profile_complete: boolean;
  version: number;
  created_at: string;
};
export type Call = {
  method: string;
  /** The host, so a test tells the API from storage. */
  host: string;
  path: string;
  query: string;
  ifMatch: string | undefined;
  key?: string | undefined;
  body: unknown;
  /** Every header sent, by its name as given. */
  headers: Record<string, string>;
  /** A binary body's size: a file put to storage. */
  bytes?: number;
};

/** An upload as the server keeps it (the contract's Upload, with what the fake needs). */
export type FakeUpload = {
  id: string;
  purpose: string;
  content_type: string;
  byte_size: number;
  /** A merchant's upload; none for the buyer's own (`POST /v1/me/uploads`). */
  merchant_id?: string;
  status: "pending" | "processing" | "ready" | "rejected";
  rejection?: "type" | "size" | "unreadable" | "length";
};
/** Storage's host in the fake's tickets, as in the contract's example. */
export const STORAGE = "storage.example.invalid";
/** A queued answer: a response, a network error, a response to come, or one held until a test lets
 * it go, then answered as the fake API would (`held`). */
export type Reply = Response | Error | Promise<Response> | ((next: () => Response) => Promise<Response>);

export const newAccount = (): Profile => ({
  id: "usr_new",
  phone_suffix: "27",
  zones: [],
  archived_zones: [],
  interest_category_ids: [],
  profile_complete: false,
  version: 1,
  created_at: "2026-12-09T08:00:00.000Z",
});

/** Ben, as handoff 1's F16 draws him: Ouagadougou, Gounghin, Pissy and Patte d'Oie. */
export const ben = (): Profile => ({
  ...newAccount(),
  id: "usr_ben",
  display_name: "Ben",
  locality: ouaga,
  zones: [gounghin, pissy, patteDoie],
  interest_category_ids: ["cat_electronique"],
  profile_complete: true,
  version: 4,
});

/** Espace Pro's world (spec §18): the caller's access, and the merchants and branches as their owner
 * reads them. */
export type Access = { branch: Branch["ref"]; roles: string[]; capabilities: string[] };
export type Branch = {
  ref: { id: string; merchant_id: string; name: string; zone: Place };
  locality: Place;
  address: string;
  hours: { day: string; opens: string; closes: string }[];
  photos: unknown[];
  /** The branch's own check, when it was added after the business's file was sent (FQ146). */
  check?: BranchCheck;
  /** It has answered a buyer: its zone can't change any more. */
  told?: boolean;
  /** What it tells of itself. */
  presentation?: OwnDetailsHeld | undefined;
  version: number;
};
export type BranchCheck = {
  state: "to_send" | "submitted" | "needs_information" | "approved" | "rejected";
  requested_items: string[];
  reason?: string;
  submitted_at?: string;
  decided_at?: string;
  version?: number;
};
export type Merchant = {
  id: string;
  business_name: string;
  business_phone_suffix: string;
  category_ids: string[];
  branches: Branch["ref"][];
  verification: {
    id: string;
    status: string;
    permitted_activities: string[];
    requested_items: string[];
    reason?: string;
    submitted_at?: string;
    decided_at?: string;
    version: number;
  };
  campaign_eligibility: { status: string; missing: string[] };
  version: number;
  created_at: string;
};
/** A staff grant (the contract's `StaffGrant`). */
export type Grant = {
  id: string;
  merchant_id: string;
  branch?: Branch["ref"];
  role: string;
  capabilities: string[];
  status: "invited" | "active" | "revoked" | "expired";
  member: { display_name?: string; phone_suffix: string };
  invited_at: string;
  accepted_at?: string;
  expires_at?: string;
  revoked_at?: string;
};

/** What each invitable role gives at its branch, as services/api/src/authz/capabilities.ts resolves it. */
export const ROLE_CAPABILITIES: Record<string, string[]> = {
  manager: ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"],
  sales_clerk: ["answer_requests", "confirm_prices"],
  cashier: ["confirm_pickups"],
  finance: ["view_settlements"],
};

/** A grant at a merchant's branch, as `inviteStaff` (and an acceptance) would leave it. */
export function addGrant(merchant: Merchant, role: string, more: Partial<Grant> & { branchAt?: number } = {}): Grant {
  const { branchAt = 0, ...rest } = more;
  const grant: Grant = {
    id: `grt_${String(world.grants.length + 1)}`,
    merchant_id: merchant.id,
    ...(merchant.branches[branchAt] ? { branch: merchant.branches[branchAt] } : {}),
    role,
    capabilities: [...(ROLE_CAPABILITIES[role] ?? [])],
    status: "active",
    member: { phone_suffix: "42" },
    invited_at: "2026-12-08T10:00:00.000Z",
    // An active grant was accepted; an invitation, or one revoked or expired, says so itself.
    ...(rest.status === undefined || rest.status === "active" ? { accepted_at: "2026-12-08T10:05:00.000Z" } : {}),
    ...rest,
  };
  world.grants.push(grant);
  return grant;
}

export const OWNER_CAPABILITIES = [
  "answer_requests",
  "confirm_prices",
  "publish_offers",
  "adjust_stock",
  "confirm_pickups",
  "view_settlements",
  "manage_branches",
  "manage_staff",
];

/** A shop nobody follows or has looked at. */
const NOBODY_YET = { followers: 0, new_followers: 0, visits: 0, product_views: 0, since: "2026-12-01T00:00:00Z" };

export const world: {
  profile: Profile;
  open: Record<string, boolean>;
  openZones: Place[];
  calls: Call[];
  replies: Map<string, Reply[]>;
  pro: { merchants: { id: string; business_name: string }[]; branches: Access[]; invitations: unknown[] };
  merchants: Map<string, Merchant>;
  branches: Map<string, Branch>;
  /** What a submission answers: what's missing, or nothing (submitted). */
  missing: string[];
  /** The commands' receipts, by route and Idempotency-Key, as the server keeps them (T54): only
   * what was done, since a refusal rolls its receipt back (services/api/src/command.ts). */
  receipts: Map<string, { body: string; response: Response }>;
  uploads: Map<string, FakeUpload>;
  /** What shops tell of their products (ADR-092), and those taken off since. */
  details: Map<string, OwnDetailsHeld>;
  detailsGone: Set<string>;
  recordings: number;
  /** What the worker says of each file put, in turn: "ready" when none is queued. */
  verdicts: ("ready" | "processing" | "type" | "size" | "unreadable")[];
  /** Slice 6: the shared catalog, the proposals made, each branch's stock lines and movements. */
  variants: Variant[];
  proposals: Proposal[];
  stock: Map<string, Line[]>;
  movements: Movement[];
  /** Slice 9 (B31): the public storefronts by their public id, as the contract's answer has them, and
   * each one's reviews; one left out answers NOT_FOUND. */
  shops: Map<string, Record<string, unknown>>;
  shopReviews: Map<string, Record<string, unknown>>;
  /** Slice 7a: fields a test plants in the storefront preview's answer. */
  preview: Record<string, unknown>;
  /** What `getShopAudience` counts for any branch (M24). */
  audience: Record<string, unknown>;
  /** Slice 7b: every merchant's staff grants, as the server keeps them (the owners' own included). */
  grants: Grant[];
  /** Slice 3a (catalog v2, M07): the published variants, the shop types, each branch's registrations. */
  entries: Entry[];
  shopTypes: { id: string; name: string; category_ids: string[]; family_ids: string[] }[];
  products: Map<string, Registration[]>;
  /** Stage 3, slice 3 (M08): each branch's price list, why its prices reach no buyer if they don't, and
   * the server's time of the answers about them. */
  prices: Map<string, FakePrice[]>;
  hiddenPrices: Map<string, string>;
  /** The variants no shop may price, and why (ADR-090), by id. */
  unpriced: Map<string, "not_exact" | "stopped">;
  priceTime: string;
  /** Slice 4a (B10, B11): the packs Le Prix du Jour knows of, with every price shops said for them. */
  packs: FakePack[];
  /** Stage 6, slice 2 (B15, B16): the Plans d'offre there are, in any zone and state. */
  plans: FakePlan[];
  /** Stage 7, slice 2 (B15, B33, B34): the Plans d'achat there are, in any zone and state. */
  wanted: FakeWanted[];
  /** Slice 7 (M13): what the shop may publish, and what it published. */
  planDesk: FakePlanDesk;
  /** Slice 3 (B17): the quotes made, by their id, and how many networks the partner takes payments from. */
  placeQuotes: Map<
    string,
    { plan: string; expiresAt: string; quantity: number; outside: boolean; from: string | undefined }
  >;
  networks: number;
  /** Slice 5 (B12): the prices asked for, another buyer's among them. */
  inquiries: FakeInquiry[];
  /** Slice 8 (B25): the price alerts, another buyer's among them, and how many one may keep (FQ113). */
  alerts: FakeAlert[];
  alertLimit: number;
  /** Slice 9 (B26, B27): what buyers keep, another's among them, and what Ben's purchases saved. */
  favourites: FakeFavourite[];
  /** What changed at the shops followed, as the contract's answer has it (ADR-100). */
  shopNews: Record<string, unknown>[];
  savings: FakeSaving[];
  /** The total the server says, where it isn't what the purchases listed add up to. */
  savingsTotal: number | null;
  /** Stage 4, slice 2 (B28): what buyers paid, another's among them; and what the partner says when it's asked of
   * one: how it replied, and what that changed. */
  payments: FakePayment[];
  /** Stage 4, slice 4 (M18): a branch's money at the partner, by branch. */
  money: Map<string, FakeMoney>;
  accounts: Map<string, FakeAccount>;
  /** Stage 4, slice 6a (M19): a branch's own cases, by branch, in the order the server gives them. */
  shopCases: Map<string, FakeShopCase[]>;
  partner: { reply: "answered" | "unreachable" | "asked_recently" | "nothing_to_ask"; says?: Partial<FakePayment> };
  /** Slice 6 (M09): the packs each branch is asked the price of. */
  askers: Map<string, FakeAskedPack[]>;
  /** Slice 4a (B05): the families. */
  families: Family[];
  /** Slice 4b (B06): each category's published attribute schema; one left out answers NOT_FOUND. */
  schemas: Record<string, unknown>;
  /** Part 4c: the buyer's requests as the server keeps them, the branches a preview or a publish
   * would reach now, and the server's time of the answers about them. */
  intents: FakeIntent[];
  eligible: number;
  /** ADR-094: how many shops of its category could answer when none has the product; none offers it. */
  inCategory: number;
  intentTime: string;
  /** Part 4f: the offers a material edit names, to wait for their shop or withdrawn (FQ69). */
  editOffers: { reconfirm: string[]; withdrawn: string[] };
  /** Part 4d: the buyer's suggestions of missing products, as the server keeps them. */
  suggestions: FakeSuggestion[];
  /** Slice 5 (M05): each branch's leads, as the server holds them (with planted fields a lead must
   * never show: a budget, a buyer's name and phone), and the branches' offers by id. */
  leads: Map<string, FakeLead[]>;
  offers: Map<string, FakeOffer>;
  /** Slice 6a (M06): the registration each offer came from (one offer per request and registration). */
  offerRegistrations: Map<string, string>;
  /** Slice 6b (B09): the offers on the buyer's requests, as the server holds them, above the budget
   * or not: the server never lists those above it (T8). */
  theirOffers: FakeTheirOffer[];
  /** Slice 6c (B09, M06): the private threads, one per request and branch, with their messages. */
  threads: FakeThread[];
  /** What was on the buyer's page (markIntentSeen): each offer's version, and each thread's newest
   * message of the shop's. */
  seen: { offers: Record<string, number>; threads: Record<string, string> };
  /** Part 6d: the reports of a thread's messages, as Studio would receive them. */
  reports: FakeReport[];
  /** M05: the reports of requests by the branches that received them (reportIntent). */
  intentReports: FakeIntentReport[];
  /** Slice 7a (B22): the buyer's reservations as the server keeps them, each offer's free units
   * (plenty when left out), and the deadline reserving now gives (24 hours on when null; FQ47). */
  reservations: FakeReservation[];
  units: Record<string, number>;
  holdUntil: string | null;
  /** Slice 8a (B23): each reservation's current pickup code (PICKUP_CODE when left out), the reissues
   * asked for, and when each purchase was handed over (the server's time when left out). */
  pickupCodes: Record<string, string>;
  reissues: string[];
  handedOver: Record<string, string>;
  /** Slice 8b (M17): each handover the counter sent past its branch's checks, by purchase (never the
   * code), and the shop's receipt number of each purchase handed over. */
  redemptions: string[];
  counterReceipts: Record<string, string>;
  /** The warranty of the offer's version each reservation was made on, by reservation: its receipt
   * names it with the reservation's fees (the api lane's PR #203; T72). */
  reservedWarranty: Record<string, number | null>;
  /** Slice 8c (B24): each purchase's review as its author reads it, and the purchases their buyer may
   * not review (FQ87: someone who worked at the shop). */
  reviews: Record<string, Record<string, unknown>>;
  notReviewable: string[];
  /** Slice 10 (B30): the buyer's support cases, the newest last. */
  cases: FakeCase[];
  /** Stage 2A slice 3 (B05): whether the guidance serves (AI_UNAVAILABLE when off, as on `dev`
   * before the api lane's slice 2, so Stage 2's tests see B05 as before), the buyer's session as the
   * server keeps it, the answers a test lines up for the next messages (`understoodTurn` when none),
   * and the steps for the next taps (the fake's own when none). */
  guidance: { on: boolean; session: FakeGuidance | null; next: GuidanceTurn[]; afterTaps: GuidanceStep[] };
  /** Stage 2A slice 5 (M07): Mes produits' guided search, as `guidance` is B05's: off unless a test
   * turns it on (AI_UNAVAILABLE, so Stage 2's tests see M07's search as before), the shop's session,
   * the answers lined up for the next messages (`selectionFoundTurn` when none) and the next taps. */
  selection: { on: boolean; session: FakeSelection | null; next: SelectionTurn[]; afterTaps: SelectionTurn[] };
  /** Stage 3 slice 10 (B10): Le Prix du Jour's search in the buyer's own words, as `selection` is M07's: off
   * unless a test turns it on (`words_served`), the buyer's session, and the answers lined up for the next
   * messages and the next taps. */
  dayGuide: { on: boolean; session: FakeDayGuide | null; next: DayTurn[]; afterTaps: DayTurn[] };
  /** Stage 2A slice 6 (M06): a shop's guided offer on one lead, as `selection` is M07's: off unless a
   * test turns it on (AI_UNAVAILABLE, so Stage 2's tests see M06's form as before), the shop's session,
   * and the answers lined up for the next messages (`offerDraftedTurn` when none). */
  offerGuide: { on: boolean; session: FakeOfferGuide | null; next: OfferGuideTurn[] };
  /** Stage 6 slice 12 (M13): a plan's terms in the shop's own words: off unless a test turns it on, the shop's sessions,
   * and what the next messages say (`PLAN_HEARD` when none). */
  planGuide: { on: boolean; sessions: Map<string, FakePlanGuide>; next: PlanGuideTurn[] };
  /** Slice 4 (B05's voice): whether sessions offer voice, the account's consent and the disclosure
   * in force, the recordings issued (their declared size, whether their bytes arrived), and what the
   * next transcriptions answer: a transcript, or a refusal's code (`transcript` when none). */
  voice: {
    on: boolean;
    disclosure: number;
    consent: {
      state: "none" | "given" | "withdrawn";
      given_version?: number;
      given_at?: string;
      withdrawn_at?: string;
    };
    recordings: Map<string, { byte_size: number; stored: boolean; text?: string }>;
    heard: string[];
    /** Which recording each creation's key issued, for its replays; the last issued. */
    issued: Map<string, string>;
    last?: string;
  };
} = {
  profile: newAccount(),
  open: {},
  openZones: [],
  calls: [],
  replies: new Map(),
  pro: { merchants: [], branches: [], invitations: [] },
  merchants: new Map(),
  branches: new Map(),
  missing: [],
  receipts: new Map(),
  uploads: new Map(),
  details: new Map(),
  detailsGone: new Set(),
  recordings: 0,
  verdicts: [],
  variants: [],
  proposals: [],
  stock: new Map(),
  movements: [],
  preview: {},
  audience: { ...NOBODY_YET },
  shops: new Map(),
  shopReviews: new Map(),
  grants: [],
  entries: [],
  shopTypes: [],
  products: new Map(),
  prices: new Map(),
  hiddenPrices: new Map(),
  unpriced: new Map(),
  priceTime: SERVER_TIME,
  packs: [],
  plans: [],
  wanted: [],
  planDesk: openDesk(),
  placeQuotes: new Map(),
  networks: 2,
  inquiries: [],
  alerts: [],
  alertLimit: 10,
  favourites: [],
  shopNews: [],
  savings: [],
  savingsTotal: null,
  payments: [],
  money: new Map(),
  accounts: new Map(),
  shopCases: new Map(),
  partner: { reply: "answered" },
  askers: new Map(),
  families: [],
  schemas: {},
  intents: [],
  eligible: 3,
  inCategory: 0,
  intentTime: SERVER_TIME,
  editOffers: { reconfirm: [], withdrawn: [] },
  suggestions: [],
  leads: new Map(),
  offers: new Map(),
  offerRegistrations: new Map(),
  theirOffers: [],
  seen: { offers: {}, threads: {} },
  threads: [],
  reports: [],
  intentReports: [],
  reservations: [],
  units: {},
  holdUntil: null,
  pickupCodes: {},
  reissues: [],
  handedOver: {},
  redemptions: [],
  counterReceipts: {},
  reservedWarranty: {},
  reviews: {},
  notReviewable: [],
  cases: [],
  guidance: { on: false, session: null, next: [], afterTaps: [] },
  selection: { on: false, session: null, next: [], afterTaps: [] },
  dayGuide: { on: false, session: null, next: [], afterTaps: [] },
  offerGuide: { on: false, session: null, next: [] },
  planGuide: { on: false, sessions: new Map(), next: [] },
  voice: newVoice(),
};

const branchBody = (branch: Branch) => ({
  id: branch.ref.id,
  merchant_id: branch.ref.merchant_id,
  name: branch.ref.name,
  locality: branch.locality,
  zone: branch.ref.zone,
  address: branch.address,
  hours: branch.hours,
  photos: branch.photos,
  ...(branch.check ? { check_state: branch.check.state } : {}),
  ...(branch.presentation ? { presentation: branch.presentation } : {}),
  version: branch.version,
});

/** A merchant and its branches, as `POST /v1/merchants` would leave them, owned by the caller. */
export function addMerchant(
  name: string,
  zones: Place[],
  status = "draft",
  more: Partial<Merchant["verification"]> = {},
): Merchant {
  const id = `mer_${String(world.merchants.size + 1)}`;
  const refs = zones.map((zone, index) => ({ id: `brn_${id}_${String(index + 1)}`, merchant_id: id, name, zone }));
  for (const ref of refs)
    world.branches.set(ref.id, {
      ref,
      locality: ouaga,
      address: `Adresse · ${ref.zone.name}`,
      hours: [],
      photos: [],
      version: 1,
    });
  const merchant: Merchant = {
    id,
    business_name: name,
    business_phone_suffix: "27",
    category_ids: ["cat_electronique"],
    branches: refs,
    verification: {
      id: `ver_${id}`,
      status,
      permitted_activities: [],
      requested_items: [],
      version: 1,
      ...(status === "draft" ? {} : { submitted_at: "2026-12-08T09:05:00.000Z" }),
      ...more,
    },
    campaign_eligibility: {
      status: "not_started",
      missing: ["settlement_identity", "operational_readiness", "paid_feature"],
    },
    version: 1,
    created_at: "2026-12-08T09:05:00.000Z",
  };
  world.merchants.set(id, merchant);
  world.pro.merchants.push({ id, business_name: name });
  for (const ref of refs)
    world.pro.branches.push({ branch: ref, roles: ["owner"], capabilities: [...OWNER_CAPABILITIES] });
  world.grants.push({
    id: `grt_owner_${id}`,
    merchant_id: id,
    role: "owner",
    capabilities: [...OWNER_CAPABILITIES],
    status: "active",
    member: { ...(world.profile.display_name ? { display_name: world.profile.display_name } : {}), phone_suffix: "27" },
    invited_at: "2026-12-08T09:05:00.000Z",
    accepted_at: "2026-12-08T09:05:00.000Z",
  });
  return merchant;
}

/** The api lane's `listStaffGrants` order: active and invited first, then the rest, each newest first. */
const current = (grant: Grant) => (grant.status === "active" || grant.status === "invited" ? 0 : 1);
const byServer = (a: Grant, b: Grant) =>
  current(a) - current(b) || b.invited_at.localeCompare(a.invited_at) || a.id.localeCompare(b.id);

/** A grant as the api lane's `grantOf` answers it: the member's name only while it's active. */
const asServer = (grant: Grant): Grant =>
  grant.status === "active" ? grant : { ...grant, member: { phone_suffix: grant.member.phone_suffix } };

/** The staff grants' routes (the contract's `listStaffGrants`, `inviteStaff`, `acceptStaffGrant`,
 * `revokeStaffGrant`): the merchant's owner alone lists, invites and revokes; only the invited person
 * accepts; the owner's own grant is never revoked. */
function staffAnswer(method: string, path: string, body: unknown): Response | null {
  const list = /^\/v1\/merchants\/([^/]+)\/staff-grants$/.exec(path);
  if (list) {
    const id = list[1] ?? "";
    const grants = world.pro.branches.filter((one) => one.branch.merchant_id === id);
    if (!world.merchants.has(id) || grants.length === 0) return refusal(404, "NOT_FOUND");
    if (!grants.some((one) => one.roles.includes("owner"))) return refusal(403, "FORBIDDEN");
    if (method === "GET")
      return json(200, {
        items: world.grants
          .filter((grant) => grant.merchant_id === id)
          .sort(byServer)
          .map(asServer),
      });
    if (method !== "POST") return null;
    const sent = body as { phone: string; role: string; branch_id: string };
    const merchant = world.merchants.get(id);
    const branchAt = merchant?.branches.findIndex((ref) => ref.id === sent.branch_id) ?? -1;
    if (!merchant || branchAt < 0) return refusal(404, "NOT_FOUND", { param: "branch_id" });
    if (!/^\+226\d{8}$/.test(sent.phone)) return refusal(422, "INVALID_REQUEST", { param: "phone" });
    const grant = addGrant(merchant, sent.role, {
      branchAt,
      status: "invited",
      member: { phone_suffix: sent.phone.slice(-2) },
      invited_at: SERVER_TIME,
    });
    return json(201, grant);
  }
  const one = /^\/v1\/staff-grants\/([^/]+)\/(revocation|acceptance)$/.exec(path);
  if (!one || method !== "POST") return null;
  const [, grantId = "", act] = one;
  const grant = world.grants.find((it) => it.id === grantId);
  if (act === "revocation") {
    const owns = (merchantId: string) =>
      world.pro.branches.some((it) => it.branch.merchant_id === merchantId && it.roles.includes("owner"));
    if (!grant || !owns(grant.merchant_id)) return refusal(404, "NOT_FOUND");
    if (grant.role === "owner") return refusal(409, "STATE_CONFLICT");
    // One already revoked or expired answers as it is, nothing written (the api lane's `revokeStaffGrant`).
    if (grant.status === "revoked" || grant.status === "expired") return json(200, asServer(grant));
    Object.assign(grant, { status: "revoked", revoked_at: SERVER_TIME });
    return json(200, asServer(grant));
  }
  const invitation = (
    world.pro.invitations as {
      grant_id: string;
      merchant: { id: string; business_name: string };
      branch: Branch["ref"];
      role: string;
    }[]
  ).find((it) => it.grant_id === grantId);
  if (!invitation) {
    // Accepting twice answers the active grant.
    const mine = grant?.status === "active" && world.pro.branches.some((it) => it.branch.id === grant.branch?.id);
    return mine ? json(200, grant) : refusal(404, "NOT_FOUND");
  }
  if (grant && (grant.status === "revoked" || grant.status === "expired")) return refusal(409, "STATE_CONFLICT");
  const accepted: Grant = grant ?? {
    id: grantId,
    merchant_id: invitation.merchant.id,
    branch: invitation.branch,
    role: invitation.role,
    capabilities: [...(ROLE_CAPABILITIES[invitation.role] ?? [])],
    status: "invited",
    member: { phone_suffix: world.profile.phone_suffix },
    invited_at: "2026-12-08T10:00:00.000Z",
  };
  Object.assign(accepted, { status: "active", accepted_at: SERVER_TIME });
  world.pro.invitations = world.pro.invitations.filter((it) => (it as { grant_id: string }).grant_id !== grantId);
  if (!world.pro.merchants.some((it) => it.id === invitation.merchant.id))
    world.pro.merchants.push(invitation.merchant);
  world.pro.branches.push({ branch: invitation.branch, roles: [invitation.role], capabilities: accepted.capabilities });
  return json(200, accepted);
}

const proRoute = /^\/v1\/(merchants|branches)\/([^/]+)(?:\/(branches|verification-submissions|check-submissions))?$/;

/** The merchant as its owner reads it, with each branch that has a check of its own. */
const merchantBody = (merchant: Merchant) => ({
  ...merchant,
  branch_checks: merchant.branches.flatMap((ref) => {
    const check = world.branches.get(ref.id)?.check;
    return check ? [{ branch: ref, ...check }] : [];
  }),
});

const ownsMerchant = (id: string) => world.merchants.has(id) && world.pro.merchants.some((one) => one.id === id);

/** `POST /v1/uploads` and `GET /v1/uploads/{id}`, as the contract describes them. */
function uploadAnswer(method: string, path: string, body: unknown): Response | null {
  if (method === "POST" && path === "/v1/uploads") {
    const sent = body as { purpose: string; content_type: string; byte_size: number; merchant_id: string };
    if (!ownsMerchant(sent.merchant_id)) return refusal(404, "NOT_FOUND", { param: "merchant_id" });
    // A photo from the owner or a role that manages branches; a document from the owner alone.
    const grants = world.pro.branches.filter((one) => one.branch.merchant_id === sent.merchant_id);
    // Slice 6a: an offer's photo from staff answering requests too (the api lane's PR #156).
    const may =
      sent.purpose === "verification_document"
        ? grants.some((one) => one.roles.includes("owner"))
        : sent.purpose === "offer_photo" || sent.purpose === "case_evidence"
          ? grants.some(
              (one) =>
                one.capabilities.includes("manage_branches") ||
                // Slice 6a (M19): a case's photo, from whoever may write in one of the shop's.
                one.capabilities.includes(sent.purpose === "offer_photo" ? "answer_requests" : "view_settlements"),
            )
          : // ADR-104: a shop's own photo of a product, from whoever may list it.
            sent.purpose === "product_photo"
            ? grants.some((one) => one.capabilities.includes("answer_requests"))
            : grants.some((one) => one.capabilities.includes("manage_branches"));
    if (grants.length > 0 && !may) return refusal(403, "FORBIDDEN");
    if (sent.byte_size < 1 || sent.byte_size > 10_000_000)
      return refusal(422, "INVALID_REQUEST", { param: "byte_size" });
    const id = `upl_${String(world.uploads.size + 1)}`;
    world.uploads.set(id, { id, ...sent, status: "pending" });
    return json(201, {
      upload_id: id,
      upload_url: `https://${STORAGE}/upload/sign/pending/${id}?token=ticket-sentinel-${id}`,
      headers: [
        { name: "Content-Type", value: sent.content_type },
        { name: "Cache-Control", value: "no-store" },
      ],
      expires_at: "2026-12-09T08:15:00.000Z",
      server_time: SERVER_TIME,
    });
  }
  const match = /^\/v1\/uploads\/([^/]+)$/.exec(path);
  if (method !== "GET" || !match) return null;
  const upload = world.uploads.get(match[1] ?? "");
  if (!upload) return refusal(404, "NOT_FOUND");
  return json(200, {
    id: upload.id,
    purpose: upload.purpose,
    content_type: upload.content_type,
    status: upload.status,
    ...(upload.rejection ? { rejection: upload.rejection } : {}),
    created_at: SERVER_TIME,
    ...(upload.status === "ready" ? { ready_at: SERVER_TIME } : {}),
  });
}

/** `GET /v1/categories/{id}/schema`, and the buyer's own uploads (`POST /v1/me/uploads`,
 * `GET /v1/me/uploads/{id}`), as the contract describes them (slice 4b). */
function buyerAnswer(method: string, path: string, body: unknown): Response | null {
  const schema = /^\/v1\/categories\/([^/]+)\/schema$/.exec(path);
  if (method === "GET" && schema) {
    const found = world.schemas[schema[1] ?? ""];
    return found ? json(200, found) : refusal(404, "NOT_FOUND", { param: "category_id" });
  }
  if (method === "POST" && path === "/v1/me/uploads") {
    const sent = body as { purpose: string; content_type: string; byte_size: number };
    if (sent.purpose !== "request_photo" && sent.purpose !== "case_evidence")
      return refusal(422, "INVALID_REQUEST", { param: "purpose" });
    if (sent.content_type !== "image/jpeg" && sent.content_type !== "image/png")
      return refusal(422, "INVALID_REQUEST", { param: "content_type" });
    if (sent.byte_size < 1 || sent.byte_size > 10_000_000)
      return refusal(422, "INVALID_REQUEST", { param: "byte_size" });
    const id = `upl_${String(world.uploads.size + 1)}`;
    world.uploads.set(id, { id, ...sent, status: "pending" });
    return json(201, {
      upload_id: id,
      upload_url: `https://${STORAGE}/upload/sign/pending/${id}?token=ticket-sentinel-${id}`,
      headers: [{ name: "Content-Type", value: sent.content_type }],
      expires_at: "2026-12-09T08:15:00.000Z",
      server_time: SERVER_TIME,
    });
  }
  const mine = /^\/v1\/me\/uploads\/([^/]+)$/.exec(path);
  if (method !== "GET" || !mine) return null;
  const upload = world.uploads.get(mine[1] ?? "");
  if (!upload || upload.merchant_id !== undefined) return refusal(404, "NOT_FOUND");
  return json(200, {
    id: upload.id,
    purpose: upload.purpose,
    content_type: upload.content_type,
    status: upload.status,
    ...(upload.rejection ? { rejection: upload.rejection } : {}),
    created_at: SERVER_TIME,
    ...(upload.status === "ready" ? { ready_at: SERVER_TIME } : {}),
  });
}

// Part 4c: Trouve-moi ça's requests (B07, B08), as the contract describes them (`previewIntent`,
// `createIntent`, `getIntent`, `listMyIntents`): the product by entry and version (T64), the zones
// Mes zones and those added, NO_ELIGIBLE_BRANCH with none eligible, a seven-day expiry by the
// server's clock (T1).
export type FakeIntent = {
  id: string;
  /** The short reference the server draws at publication (FQ48). */
  reference: string;
  state: "active" | "reserved" | "closed" | "expired" | "fulfilled" | "removed";
  revision: number;
  product: {
    kind: string;
    /** Absent of a product in the buyer's own words (`wanted`, ADR-094). */
    entry_id?: string;
    version?: number;
    title: string;
    brand?: string;
    image?: unknown;
    archived: boolean;
  };
  /** The category whose shops it reached, none of its zones having the product. */
  category?: { id: string; name: string };
  requirements: Record<string, unknown>[];
  condition: string;
  quantity: number;
  max_total_xof: number;
  zones: Place[];
  description: string;
  accepts_alternatives: boolean;
  warranty: string;
  photos: { id: string; url: string; url_expires_at: string }[];
  eligible_branches: number;
  offers_received: number;
  version: number;
  expires_at: string;
  created_at: string;
  updated_at: string;
};
type IntentTerms = {
  product?: { entry_id: string; version: number };
  wanted?: string;
  category_id?: string;
  requirements: { key: string; type: string; value: unknown }[];
  condition: string;
  quantity: number;
  extra_zone_ids?: string[];
};
type IntentSent = IntentTerms & {
  max_total_xof: number;
  description: string;
  accepts_alternatives: boolean;
  warranty: string;
  photo_upload_ids?: string[];
};
const WEEK_MS = 7 * 24 * 3_600_000;

/** A short reference as the server draws one (FQ48), the nth: « RCH2-K4TX », « RCH3-K4TX »… through
 * the 32 signs the pattern allows, so 32 in a row differ. A test that asserts a lead's reference names
 * it, rather than count on the order the fake draws them in. */
export const fakeReference = (n: number) => `RCH${"23456789ABCDEFGHJKLMNPQRSTUVWXYZ"[n % 32] ?? "2"}-K4TX`;

const parentOf = (categoryId: string) => CATEGORIES.find((one) => one.id === categoryId)?.parent_id;
const entryAsked = (id: string) =>
  world.entries.find((one) => one.id === id) ?? world.families.find((one) => one.id === id);
/** Whom a request would reach: the shops that have its product; when none does, its category's, once the buyer sends it
 * to them (ADR-094). */
const reachOf = (sent: IntentTerms) => (sent.product && world.eligible > 0 ? world.eligible : 0);
const categoryAsked = (sent: IntentTerms) => {
  const category = CATEGORIES.find((one) => one.id === sent.category_id);
  return category && reachOf(sent) === 0 && world.inCategory > 0 ? { id: category.id, name: category.name } : null;
};

/** A request's terms checked as the server checks them, or its refusal. */
function intentTermsRefused(sent: IntentTerms): Response | null {
  if ((sent.product === undefined) === (sent.wanted === undefined))
    return refusal(422, "INVALID_REQUEST", { param: sent.product ? "wanted" : "product" });
  const category = CATEGORIES.find((one) => one.id === sent.category_id);
  if (sent.category_id !== undefined && !category) return refusal(422, "INVALID_REQUEST", { param: "category_id" });
  if (sent.product) {
    const entry = entryAsked(sent.product.entry_id);
    if (!entry || entry.status !== "published") return refusal(404, "NOT_FOUND", { param: "entry_id" });
    if (entry.version !== sent.product.version) return refusal(422, "INVALID_REQUEST", { param: "version" });
    if (entry.kind === "family") {
      const keysSent = sent.requirements.map((one) => one.key);
      if (entry.required_attribute_keys.some((key) => !keysSent.includes(key)))
        return refusal(422, "INVALID_REQUEST", { param: "requirements" });
    }
    // Its own category or one above it (ADR-094).
    if (category && category.id !== entry.category_id && parentOf(entry.category_id) !== category.id)
      return refusal(422, "INVALID_REQUEST", { param: "category_id" });
  } else {
    // The buyer's own words, in a category they chose, with nothing required of it.
    if (
      sent.wanted === undefined ||
      sent.wanted.trim() !== sent.wanted ||
      sent.wanted === "" ||
      sent.wanted.length > 100
    )
      return refusal(422, "INVALID_REQUEST", { param: "wanted" });
    if (!category) return refusal(422, "INVALID_REQUEST", { param: "category_id" });
    if (sent.requirements.length > 0) return refusal(422, "INVALID_REQUEST", { param: "requirements" });
  }
  if (!Number.isInteger(sent.quantity) || sent.quantity < 1)
    return refusal(422, "INVALID_REQUEST", { param: "quantity" });
  const open = world.openZones.map((zone) => zone.id);
  if ((sent.extra_zone_ids ?? []).some((id) => !open.includes(id)))
    return refusal(422, "ZONE_NOT_ACTIVE", { param: "extra_zone_ids" });
  return null;
}

const summaryOf = (intent: FakeIntent) => ({
  id: intent.id,
  reference: intent.reference,
  state: intent.state,
  title: intent.product.title,
  quantity: intent.quantity,
  offers_received: intent.offers_received,
  expires_at: intent.expires_at,
  updated_at: intent.updated_at,
});

/** Requirements as the server writes them: the schema's label and comparison, the value as shown. */
function written(categoryId: string | undefined, requirements: IntentTerms["requirements"]) {
  const schema = world.schemas[categoryId ?? ""] as
    { attributes: { key: string; label: string; comparison: string; unit?: string }[] } | undefined;
  return requirements.map((one) => {
    const attribute = schema?.attributes.find((each) => each.key === one.key);
    const display =
      one.type === "boolean"
        ? one.value === true
          ? "Oui"
          : "Non"
        : `${String(one.value)}${attribute?.unit ? ` ${attribute.unit}` : ""}`;
    return {
      ...one,
      label: attribute?.label ?? one.key,
      display,
      ...(one.type === "number" ? { comparison: attribute?.comparison ?? "equal" } : {}),
    };
  });
}

/** A request's state as the server reads it now: an active one past its expiry has expired (T1). */
const intentStateNow = (intent: FakeIntent) =>
  intent.state === "active" && Date.parse(intent.expires_at) <= Date.parse(world.intentTime) ? "expired" : intent.state;

/** What's new on a request, as the api lane's `newsOf` says it (services/api/src/news.ts): the offers
 * within the budget the buyer could reserve now, at a version they haven't had, and the shops' messages
 * they haven't, without those Studio hid; its branch when one sent them all. Planted, what a card must
 * never show (T9). */
function newsOf(intent: FakeIntent): Record<string, unknown> {
  type From = { id: string };
  const one = (from: From[]) => {
    const [first] = from;
    return first && from.every((each) => each.id === first.id)
      ? { branch: { ...first, phone: THREAD_SENTINELS.phone } }
      : {};
  };
  const offers = world.theirOffers.filter(
    (offer) =>
      offer.intent_id === intent.id &&
      intentStateNow(intent) === "active" &&
      offer.state === "active" &&
      offer.total_xof <= intent.max_total_xof &&
      (world.seen.offers[offer.id] ?? 0) < offer.version,
  );
  const messages = world.threads
    .filter((each) => each.intent_id === intent.id)
    .flatMap((each) =>
      each.messages
        .slice(each.messages.findIndex((message) => message.id === world.seen.threads[each.id]) + 1)
        .filter((message) => message.author === "branch" && !message.hidden)
        .map(() => each),
    );
  const thread = messages[0];
  const news = {
    ...(offers.length === 0
      ? {}
      : {
          offers: {
            count: offers.length,
            revised: offers.filter((offer) => world.seen.offers[offer.id] !== undefined).length,
            ...one(offers.map((offer) => offer.branch as From)),
          },
        }),
    ...(messages.length === 0
      ? {}
      : {
          messages: {
            count: messages.length,
            ...one(messages.map((each) => each.branch)),
            ...(messages.every((each) => each === thread) ? { thread_id: thread?.id } : {}),
          },
        }),
  };
  return Object.keys(news).length === 0 ? {} : { news };
}

/** `markIntentSeen`: the offers named, at the versions shown, and a thread up to the shop's message
 * named; a mark only moves forward, and nothing says what was left out (T7, T8). */
function seenAnswer(method: string, path: string, body: unknown): Response | null {
  const match = /^\/v1\/intents\/([^/]+)\/seen$/.exec(path);
  if (method !== "POST" || !match) return null;
  const intent = world.intents.find((each) => each.id === match[1]);
  if (!intent) return refusal(404, "NOT_FOUND");
  const sent = body as { offers?: { offer_id: string; version: number }[]; message_id?: string };
  if (Object.keys(sent).some((key) => key !== "offers" && key !== "message_id"))
    return refusal(422, "INVALID_REQUEST", { param: "body" });
  if (sent.offers === undefined && sent.message_id === undefined)
    return refusal(422, "INVALID_REQUEST", { param: "body" });
  if (sent.offers && (sent.offers.length < 1 || sent.offers.length > 100))
    return refusal(422, "INVALID_REQUEST", { param: "offers" });
  for (const { offer_id, version } of sent.offers ?? []) {
    const offer = world.theirOffers.find((each) => each.id === offer_id && each.intent_id === intent.id);
    if (offer && offer.total_xof <= intent.max_total_xof && version <= offer.version)
      world.seen.offers[offer_id] = Math.max(world.seen.offers[offer_id] ?? 0, version);
  }
  for (const each of world.threads.filter((one) => one.intent_id === intent.id)) {
    const at = (id: string | undefined) => each.messages.findIndex((message) => message.id === id);
    if (sent.message_id !== undefined && at(sent.message_id) > at(world.seen.threads[each.id]))
      if (each.messages[at(sent.message_id)]?.author === "branch") world.seen.threads[each.id] = sent.message_id;
  }
  return json(201, { ...newsOf(intent), server_time: world.intentTime });
}

/** Part 4e's commands on one request, as the contract describes them (`renewIntent`, `closeIntent`,
 * `updateIntent` with zones added): `If-Match` first, then the state, then eligibility. */
function intentCommand(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  const match = /^\/v1\/intents\/([^/]+?)(\/renewal|\/closure)?$/.exec(path);
  if (!match || !(method === "PATCH" ? match[2] === undefined : method === "POST" && match[2] !== undefined))
    return null;
  const intent = world.intents.find((each) => each.id === match[1]);
  if (!intent) return refusal(404, "NOT_FOUND");
  if (ifMatch !== `"${String(intent.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: intent.version });
  const state = intentStateNow(intent);
  const now = world.intentTime;
  const later = new Date(Date.parse(now) + WEEK_MS).toISOString();
  if (match[2] === "/renewal") {
    if (state !== "active" && state !== "expired" && state !== "fulfilled") return refusal(409, "STATE_CONFLICT");
    if (world.eligible === 0) return refusal(409, "NO_ELIGIBLE_BRANCH");
    Object.assign(intent, {
      state: "active",
      revision: intent.revision + (state === "fulfilled" ? 1 : 0),
      version: intent.version + 1,
      eligible_branches: world.eligible,
      expires_at: later,
      updated_at: now,
    });
    return json(201, { ...intent, server_time: now });
  }
  if (match[2] === "/closure") {
    if (state !== "active" && state !== "expired") return refusal(409, "STATE_CONFLICT");
    Object.assign(intent, { state: "closed", version: intent.version + 1, updated_at: now });
    return json(201, { ...intent, server_time: now });
  }
  const sent = body as Partial<IntentSent>;
  if (Object.keys(sent).length === 0) return refusal(422, "INVALID_REQUEST", { param: "body" });
  if (!("extra_zone_ids" in sent)) return intentEdit(intent, state, sent);
  if (Object.keys(sent).length !== 1 || !Array.isArray(sent.extra_zone_ids) || sent.extra_zone_ids.length === 0)
    return refusal(422, "INVALID_REQUEST", { param: "extra_zone_ids" });
  if (state === "expired") return refusal(409, "INTENT_EXPIRED");
  if (state !== "active") return refusal(409, "STATE_CONFLICT");
  const open = world.openZones.map((zone) => zone.id);
  if (sent.extra_zone_ids.some((id) => !open.includes(id)))
    return refusal(422, "ZONE_NOT_ACTIVE", { param: "extra_zone_ids" });
  if (world.eligible === 0) return refusal(409, "NO_ELIGIBLE_BRANCH");
  const added = world.openZones.filter(
    (zone) => sent.extra_zone_ids?.includes(zone.id) && !intent.zones.some((one) => one.id === zone.id),
  );
  // Zones the request already has change nothing (the api lane, 12 December).
  if (added.length > 0)
    Object.assign(intent, {
      zones: [...intent.zones, ...added],
      version: intent.version + 1,
      eligible_branches: world.eligible,
      updated_at: now,
    });
  return json(200, {
    intent: { ...intent, server_time: now },
    material: false,
    reconfirm_offer_ids: [],
    withdrawn_offer_ids: [],
    server_time: now,
  });
}

/** Part 4f's edit (`updateIntent` without zones), after `If-Match`: the state, the fields' checks,
 * then eligibility for a material edit, which makes a new revision and names the offers to
 * reconfirm or withdrawn (`world.editOffers`). Every change moves the version. Part 4g: another
 * product, published at that version, with every required attribute of a family. */
function intentEdit(intent: FakeIntent, state: string, sent: Partial<IntentSent>): Response {
  if (state === "expired") return refusal(409, "INTENT_EXPIRED");
  if (state !== "active") return refusal(409, "STATE_CONFLICT");
  const entryId = sent.product?.entry_id ?? intent.product.entry_id;
  const entry = world.entries.find((one) => one.id === entryId) ?? world.families.find((one) => one.id === entryId);
  if (sent.product) {
    if (!entry || entry.status !== "published") return refusal(404, "NOT_FOUND", { param: "entry_id" });
    if (entry.version !== sent.product.version) return refusal(422, "INVALID_REQUEST", { param: "version" });
    const keysSent = (sent.requirements ?? []).map((one) => one.key);
    if (
      entry.kind === "family" &&
      entry.id !== intent.product.entry_id &&
      entry.required_attribute_keys.some((key) => !keysSent.includes(key))
    )
      return refusal(422, "INVALID_REQUEST", { param: "requirements" });
  }
  if (sent.quantity !== undefined && (!Number.isInteger(sent.quantity) || sent.quantity < 1))
    return refusal(422, "INVALID_REQUEST", { param: "quantity" });
  if (sent.max_total_xof !== undefined && (!Number.isInteger(sent.max_total_xof) || sent.max_total_xof < 1))
    return refusal(422, "INVALID_REQUEST", { param: "max_total_xof" });
  if (sent.description !== undefined && (sent.description !== sent.description.trim() || sent.description.length < 1))
    return refusal(422, "INVALID_REQUEST", { param: "description" });
  // A photo the buyer may not attach (gone, or never theirs) answers like a missing request, naming
  // nothing (the api lane's PR #148); one not checked yet, MEDIA_NOT_READY.
  for (const id of sent.photo_upload_ids ?? []) {
    const upload = world.uploads.get(id);
    if (!upload) return refusal(404, "NOT_FOUND");
    if (upload.status !== "ready") return refusal(409, "MEDIA_NOT_READY", { param: "photo_upload_ids" });
  }
  const material =
    sent.product !== undefined ||
    sent.requirements !== undefined ||
    sent.condition !== undefined ||
    sent.quantity !== undefined ||
    sent.warranty !== undefined ||
    sent.accepts_alternatives !== undefined;
  if (material && world.eligible === 0) return refusal(409, "NO_ELIGIBLE_BRANCH");
  const now = world.intentTime;
  Object.assign(intent, {
    ...(sent.product
      ? {
          product:
            entry && entry.id !== intent.product.entry_id
              ? {
                  kind: entry.kind,
                  entry_id: entry.id,
                  version: sent.product.version,
                  title: entry.title,
                  ...(entry.kind === "variant" && entry.brand ? { brand: entry.brand } : {}),
                  archived: false,
                }
              : { ...intent.product, version: sent.product.version },
        }
      : {}),
    ...(sent.requirements ? { requirements: written(entry?.category_id, sent.requirements) } : {}),
    ...(sent.condition !== undefined ? { condition: sent.condition } : {}),
    ...(sent.quantity !== undefined ? { quantity: sent.quantity } : {}),
    ...(sent.max_total_xof !== undefined ? { max_total_xof: sent.max_total_xof } : {}),
    ...(sent.description !== undefined ? { description: sent.description } : {}),
    ...(sent.accepts_alternatives !== undefined ? { accepts_alternatives: sent.accepts_alternatives } : {}),
    ...(sent.warranty !== undefined ? { warranty: sent.warranty } : {}),
    ...(sent.photo_upload_ids !== undefined
      ? {
          photos: sent.photo_upload_ids.map((id) => ({
            id: `photo_${id}`,
            url: `https://${STORAGE}/object/sign/private/requests/${id}?token=ticket-sentinel-${id}`,
            url_expires_at: new Date(Date.parse(now) + 3_600_000).toISOString(),
          })),
        }
      : {}),
    revision: intent.revision + (material ? 1 : 0),
    version: intent.version + 1,
    ...(material ? { eligible_branches: world.eligible } : {}),
    updated_at: now,
  });
  return json(200, {
    intent: { ...intent, server_time: now },
    material,
    reconfirm_offer_ids: material ? world.editOffers.reconfirm : [],
    withdrawn_offer_ids: material ? world.editOffers.withdrawn : [],
    server_time: now,
  });
}

function intentsAnswer(
  method: string,
  path: string,
  query: URLSearchParams,
  ifMatch: string | undefined,
  body: unknown,
): Response | null {
  const command = intentCommand(method, path, ifMatch, body);
  if (command) return command;
  if (method === "POST" && path === "/v1/intent-previews") {
    const sent = body as IntentTerms & { max_total_xof?: unknown };
    // A count never needs the budget (T8): one sent here is a leak.
    if ("max_total_xof" in sent) return refusal(422, "INVALID_REQUEST", { param: "max_total_xof" });
    const refused = intentTermsRefused(sent);
    if (refused) return refused;
    const own = CATEGORIES.find((one) => one.id === entryAsked(sent.product?.entry_id ?? "")?.category_id);
    const chosen = categoryAsked(sent);
    // A category the buyer hasn't chosen is named beside the zero, never counted for them.
    const offered = chosen ?? (own && reachOf(sent) === 0 && world.inCategory > 0 ? own : null);
    return json(200, {
      eligible_branches: reachOf(sent) || (sent.wanted !== undefined && chosen ? world.inCategory : 0),
      ...(sent.product && offered
        ? { category: { id: offered.id, name: offered.name, eligible_branches: world.inCategory } }
        : {}),
      server_time: world.intentTime,
    });
  }
  if (method === "POST" && path === "/v1/intents") {
    const sent = body as IntentSent;
    const refused = intentTermsRefused(sent);
    if (refused) return refused;
    if (!Number.isInteger(sent.max_total_xof) || sent.max_total_xof < 1)
      return refusal(422, "INVALID_REQUEST", { param: "max_total_xof" });
    if (sent.description !== sent.description.trim() || sent.description.length < 1)
      return refusal(422, "INVALID_REQUEST", { param: "description" });
    // A photo the buyer may not attach (gone, or never theirs): NOT_FOUND naming it (the api lane's
    // PR #148); one not checked yet, MEDIA_NOT_READY.
    for (const id of sent.photo_upload_ids ?? []) {
      const upload = world.uploads.get(id);
      if (!upload) return refusal(404, "NOT_FOUND", { param: "photo_upload_ids" });
      if (upload.status !== "ready") return refusal(409, "MEDIA_NOT_READY", { param: "photo_upload_ids" });
    }
    const toCategory = categoryAsked(sent);
    if (reachOf(sent) === 0 && !toCategory) return refusal(409, "NO_ELIGIBLE_BRANCH");
    // The buyer's own session it was prepared in, which publishing completes (ai §4.3).
    const guided = (sent as { guidance_id?: string }).guidance_id;
    if (guided !== undefined && world.guidance.session?.id !== guided)
      return refusal(404, "NOT_FOUND", { param: "guidance_id" });
    if (
      world.guidance.session &&
      guided === world.guidance.session.id &&
      ["created", "awaiting_clarification", "ready_for_review"].includes(world.guidance.session.status)
    )
      world.guidance.session.status = "completed";
    const entry = sent.product && entryAsked(sent.product.entry_id);
    const now = world.intentTime;
    const extra = (sent.extra_zone_ids ?? []).map((id) => world.openZones.find((zone) => zone.id === id) as Place);
    const intent: FakeIntent = {
      id: `int_${String(world.intents.length + 1)}`,
      reference: fakeReference(world.intents.length),
      state: "active",
      revision: 1,
      product: sent.product
        ? {
            kind: entry?.kind ?? "variant",
            entry_id: sent.product.entry_id,
            version: sent.product.version,
            title: entry?.title ?? "",
            ...(entry?.kind === "variant" && entry.brand ? { brand: entry.brand } : {}),
            archived: false,
          }
        : { kind: "wanted", title: sent.wanted ?? "", archived: false },
      ...(toCategory ? { category: toCategory } : {}),
      requirements: written(entry?.category_id, sent.requirements),
      condition: sent.condition,
      quantity: sent.quantity,
      max_total_xof: sent.max_total_xof,
      zones: [...world.profile.zones, ...extra],
      description: sent.description,
      accepts_alternatives: sent.accepts_alternatives,
      warranty: sent.warranty,
      photos: (sent.photo_upload_ids ?? []).map((id) => ({
        id,
        url: `https://${STORAGE}/object/sign/private/requests/${id}?token=ticket-sentinel-${id}`,
        url_expires_at: new Date(Date.parse(now) + 3_600_000).toISOString(),
      })),
      eligible_branches: toCategory ? world.inCategory : world.eligible,
      offers_received: 0,
      version: 1,
      expires_at: new Date(Date.parse(now) + WEEK_MS).toISOString(),
      created_at: now,
      updated_at: now,
    };
    world.intents.push(intent);
    return json(201, { ...intent, server_time: now });
  }
  const one = /^\/v1\/intents\/([^/]+)$/.exec(path);
  if (method === "GET" && one) {
    const intent = world.intents.find((each) => each.id === one[1]);
    return intent ? json(200, { ...intent, server_time: world.intentTime }) : refusal(404, "NOT_FOUND");
  }
  if (method === "GET" && path === "/v1/me/intents") {
    const order = (intent: FakeIntent) => (intent.state === "active" || intent.state === "reserved" ? 0 : 1);
    const items = [...world.intents]
      .sort((a, b) => order(a) - order(b) || b.updated_at.localeCompare(a.updated_at))
      .map((intent) => ({ ...summaryOf(intent), ...newsOf(intent) }));
    return json(200, { ...paged(items, query), server_time: world.intentTime });
  }
  return null;
}

/** A request already published, as a test sets it up: Ben's television, by default. */
export function published(more: Partial<FakeIntent> = {}): FakeIntent {
  const at = "2026-12-08T08:40:00.000Z";
  const intent: FakeIntent = {
    id: `int_${String(world.intents.length + 1)}`,
    reference: fakeReference(world.intents.length),
    state: "active",
    revision: 1,
    product: { kind: "family", entry_id: TV_FAMILY.id, version: 1, title: TV_FAMILY.title, archived: false },
    requirements: [
      {
        type: "number",
        key: "ecran_pouces",
        label: "Écran",
        display: "43 pouces",
        value: 43,
        importance: "required",
        source: "default",
        comparison: "equal",
      },
    ],
    condition: "new",
    quantity: 1,
    max_total_xof: 185_000,
    zones: [gounghin, pissy],
    description: "Pour le salon, avec la télécommande.",
    accepts_alternatives: false,
    warranty: "required",
    photos: [],
    eligible_branches: 3,
    offers_received: 0,
    version: 1,
    expires_at: "2026-12-15T08:40:00.000Z",
    created_at: at,
    updated_at: at,
    ...more,
  };
  world.intents.push(intent);
  return intent;
}

/** Storage's signed URL: one `PUT` of the declared type and size, never over an earlier file. */
function storageAnswer(method: string, path: string, headers: Record<string, string>, bytes: number): Response {
  const voice = /^\/upload\/sign\/voice\/([^/]+)$/.exec(path)?.[1];
  if (voice !== undefined) {
    const recording = world.voice.recordings.get(voice);
    if (method !== "PUT" || !recording) return new Response(null, { status: 404 });
    if (recording.stored) return new Response(null, { status: 409 });
    if (
      headers["Content-Type"] !== "audio/mp4" ||
      headers["Cache-Control"] !== "no-store" ||
      bytes !== recording.byte_size
    )
      return new Response(null, { status: 400 });
    recording.stored = true;
    return new Response(null, { status: 200 });
  }
  const upload = world.uploads.get(/^\/upload\/sign\/pending\/([^/]+)$/.exec(path)?.[1] ?? "");
  if (method !== "PUT" || !upload) return new Response(null, { status: 404 });
  if (upload.status !== "pending") return new Response(null, { status: 409 });
  if (headers["Content-Type"] !== upload.content_type || bytes !== upload.byte_size)
    return new Response(null, { status: 400 });
  const verdict = world.verdicts.shift() ?? "ready";
  if (verdict === "ready" || verdict === "processing") upload.status = verdict;
  else Object.assign(upload, { status: "rejected", rejection: verdict });
  return new Response(null, { status: 200 });
}

/** An upload named in a write: this merchant's, of this purpose, and ready. */
function uploadRefused(ids: readonly string[], merchantId: string, purpose: string, param: string): Response | null {
  for (const id of ids) {
    const upload = world.uploads.get(id);
    if (!upload || upload.merchant_id !== merchantId || upload.purpose !== purpose)
      return refusal(404, "NOT_FOUND", { param });
    if (upload.status !== "ready") return refusal(409, "MEDIA_NOT_READY", { param });
  }
  return null;
}

/** A photo as the branch lists it once its upload is put there. */
export const photoOf = (uploadId: string) => ({
  id: `pho_${uploadId}`,
  url: `https://${STORAGE}/public/${uploadId}.jpg`,
  width: 1200,
  height: 900,
});

/** `GET /v1/branches/{id}/audience` (M24): counts, for whoever holds `manage_branches` there. `world.audience` is what
 * they are, with whatever a test plants beside them. */
function audienceAnswer(branchId: string): Response {
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("manage_branches")) return refusal(403, "FORBIDDEN");
  return json(200, { ...world.audience, server_time: SERVER_TIME });
}

/** `GET /v1/branches/{id}/storefront-preview` (M20 / Aperçu public): the contract's PublicStorefront
 * for whoever holds `manage_branches` there, published once the merchant is approved. `world.preview`
 * adds what a test plants in the answer (a field the contract doesn't name, say). */
function previewAnswer(branchId: string): Response {
  const branch = world.branches.get(branchId);
  const access = accessAt(branchId);
  if (!branch || !access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("manage_branches")) return refusal(403, "FORBIDDEN");
  const merchant = world.merchants.get(branch.ref.merchant_id);
  const status = merchant?.verification.status ?? "draft";
  return json(200, {
    storefront: {
      public_id: `pub_${branchId}`,
      business_name: merchant?.business_name ?? branch.ref.name,
      name: branch.ref.name,
      locality: branch.locality,
      zone: branch.ref.zone,
      address: branch.address,
      hours: branch.hours,
      photos: [],
      category_ids: merchant?.category_ids ?? [],
      standing: status === "restricted" ? "restricted" : "verified",
      ...world.preview,
    },
    published: status === "approved" || status === "restricted",
    server_time: SERVER_TIME,
  });
}

/** `GET /v1/storefronts/{public_id}` and its reviews (B31): public, so a guest reads them too; an
 * unknown id and one not published answer alike (T7, T16). */
function shopAnswer(method: string, path: string, query: URLSearchParams): Response | null {
  if (method === "GET" && path === "/v1/storefronts") {
    const zones = query.getAll("zone_id");
    const items = [...world.shops.values()].flatMap((shop) => {
      const front = shop.storefront as {
        public_id: string;
        name: string;
        zone: Place;
        standing: string;
        photos: object[];
        categories?: object[];
      };
      if (!zones.includes(front.zone.id)) return [];
      const { public_id, name, zone, standing, photos, categories = [] } = front;
      const [photo] = photos;
      return [{ public_id, name, zone, standing, categories, ...(photo ? { photo } : {}), ...planted }];
    });
    return json(200, { ...paged(items, query), server_time: SERVER_TIME });
  }
  // A page of the shop's opened: only counted.
  if (method === "POST" && /^\/v1\/storefronts\/[^/]+\/visits$/.test(path)) return new Response(null, { status: 204 });
  const route = /^\/v1\/storefronts\/([^/]+)(\/reviews)?$/.exec(path);
  if (method !== "GET" || !route) return null;
  const id = decodeURIComponent(route[1] ?? "");
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return refusal(422, "INVALID_REQUEST", { param: "public_id" });
  const found = world.shops.get(id);
  if (!found) return refusal(404, "NOT_FOUND");
  if (route[2]) return json(200, world.shopReviews.get(id) ?? { summary: { reviews: 0 }, items: [] });
  // Its plans that run or will: all it has to say of them (`PublicStorefrontView.campaigns`).
  const plans = world.plans.filter(
    (plan) => slug(plan.shop) === id && ["scheduled", "open"].includes(planStateOf(plan)),
  );
  return json(200, {
    server_time: plans.length > 0 ? world.priceTime : SERVER_TIME,
    categories: [],
    products: [],
    product_count: 0,
    ...found,
    ...(plans.length > 0 ? { campaigns: plans.map(planCardBody) } : {}),
  });
}

function proAnswer(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  if (method === "GET" && path === "/v1/me/pro")
    return json(200, {
      ...world.pro,
      branches: world.pro.branches.map((access) => {
        const check = world.branches.get(access.branch.id)?.check;
        return check ? { ...access, check_state: check.state } : access;
      }),
    });
  if (method === "POST" && path === "/v1/merchants") {
    const sent = body as {
      business_name: string;
      category_ids: string[];
      first_branch: { address: string; hours: Branch["hours"]; zone_id: string };
    };
    const zone = world.openZones.find((one) => one.id === sent.first_branch.zone_id);
    if (!zone) return refusal(422, "ZONE_NOT_ACTIVE", { param: "first_branch.zone_id" });
    if (/\d{8}/.test(sent.first_branch.address.replace(/\s/g, "")))
      return refusal(422, "INVALID_REQUEST", { param: "first_branch.address" });
    const merchant = addMerchant(sent.business_name, [zone]);
    merchant.category_ids = sent.category_ids;
    const branch = world.branches.get(merchant.branches[0]?.id ?? "");
    if (branch) Object.assign(branch, { address: sent.first_branch.address, hours: sent.first_branch.hours });
    return json(201, merchant);
  }
  const preview = /^\/v1\/branches\/([^/]+)\/storefront-preview$/.exec(path);
  if (method === "GET" && preview) return previewAnswer(preview[1] ?? "");
  const audience = /^\/v1\/branches\/([^/]+)\/audience$/.exec(path);
  if (method === "GET" && audience) return audienceAnswer(audience[1] ?? "");
  const match = proRoute.exec(path);
  if (!match) return null;
  const [, kind, id = "", sub] = match;
  if (kind === "merchants") {
    const merchant = world.merchants.get(id);
    const access = world.pro.branches.find((one) => one.branch.merchant_id === id);
    if (!merchant || !world.pro.merchants.some((one) => one.id === id)) return refusal(404, "NOT_FOUND");
    if (access && !access.roles.includes("owner")) return refusal(403, "FORBIDDEN");
    if (method === "GET" && sub === undefined) return json(200, merchantBody(merchant));
    if (method === "PATCH" && sub === undefined) {
      // The api lane's `updateMerchant`: a phone number in the public name, the header, the version,
      // then the categories; a list of categories replaces them.
      const { business_name, business_phone, category_ids } = body as {
        business_name?: string;
        business_phone?: string;
        category_ids?: string[];
      };
      if (/(\d[ .-]?){8}/.test(business_name ?? "")) return refusal(422, "INVALID_REQUEST", { param: "business_name" });
      if (ifMatch !== `"${String(merchant.version)}"`)
        return refusal(409, "VERSION_CONFLICT", { current_version: merchant.version });
      if (category_ids?.some((one) => !CATEGORIES.some((category) => category.id === one)))
        return refusal(404, "NOT_FOUND", { param: "category_ids" });
      const listed = world.pro.merchants.find((one) => one.id === id);
      if (business_name !== undefined) {
        merchant.business_name = business_name;
        if (listed) listed.business_name = business_name;
      }
      if (business_phone !== undefined) merchant.business_phone_suffix = business_phone.slice(-2);
      if (category_ids !== undefined) merchant.category_ids = [...category_ids];
      merchant.version += 1;
      return json(200, merchantBody(merchant));
    }
    if (method === "POST" && sub === "verification-submissions") {
      if (merchant.verification.status !== "draft" && merchant.verification.status !== "needs_information")
        return refusal(409, "STATE_CONFLICT");
      const documents = (body as { documents: { upload_id: string; kind: string; branch_id?: string }[] }).documents;
      const refused = uploadRefused(
        documents.map((one) => one.upload_id),
        id,
        "verification_document",
        "documents",
      );
      if (refused) return refused;
      // An address with a check of its own isn't the file's (the api lane's `submitVerification`).
      const covered = merchant.branches.filter((ref) => !world.branches.get(ref.id)?.check);
      if (documents.some((one) => one.branch_id !== undefined && !covered.some((ref) => ref.id === one.branch_id)))
        return refusal(404, "NOT_FOUND", { param: "documents" });
      // What's still missing once this submission's documents and the branches' photos are counted.
      const photographed = covered.every((ref) => (world.branches.get(ref.id)?.photos.length ?? 0) > 0);
      const missing = world.missing.filter(
        (item) =>
          !(item === "branch_photo" && photographed) &&
          !((item === "identity_document" || item === "branch_document") && documents.some((one) => one.kind === item)),
      );
      if (missing.length > 0) return refusal(422, "VERIFICATION_INCOMPLETE", { missing });
      merchant.verification = {
        ...merchant.verification,
        status: "submitted",
        requested_items: [],
        submitted_at: SERVER_TIME,
        version: merchant.verification.version + 1,
      };
      return json(201, merchant.verification);
    }
    if (method === "POST" && sub === "branches") {
      const sent = body as { name: string; address: string; hours: Branch["hours"]; zone_id: string };
      const zone = world.openZones.find((one) => one.id === sent.zone_id);
      if (!zone) return refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_id" });
      const ref = { id: `brn_${id}_${String(merchant.branches.length + 1)}`, merchant_id: id, name: sent.name, zone };
      const branch: Branch = {
        ref,
        locality: ouaga,
        address: sent.address,
        hours: sent.hours,
        photos: [],
        ...(merchant.verification.status === "draft"
          ? {}
          : { check: { state: "to_send" as const, requested_items: [] } }),
        version: 1,
      };
      world.branches.set(ref.id, branch);
      merchant.branches.push(ref);
      world.pro.branches.push({ branch: ref, roles: ["owner"], capabilities: [...OWNER_CAPABILITIES] });
      return json(201, branchBody(branch));
    }
    return null;
  }
  const branch = world.branches.get(id);
  const access = world.pro.branches.find((one) => one.branch.id === id);
  if (!branch || !access) return refusal(404, "NOT_FOUND");
  if (method === "GET") return json(200, branchBody(branch));
  if (method === "PATCH") {
    // The api lane's `branch.manage`: `manage_branches` at the branch (FQ35).
    if (!access.capabilities.includes("manage_branches")) return refusal(403, "FORBIDDEN");
    if (ifMatch !== `"${String(branch.version)}"`)
      return refusal(409, "VERSION_CONFLICT", { current_version: branch.version });
    const {
      photo_upload_ids: photos,
      zone_id: zoneId,
      presentation,
      ...change
    } = body as { photo_upload_ids?: string[]; zone_id?: string; presentation?: SentDetails };
    if (presentation) {
      const refused = detailsRefused(id, presentation, branch.presentation, "presentation");
      if (refused) return refused;
    }
    if (zoneId !== undefined && zoneId !== branch.ref.zone.id) {
      const zone = world.openZones.find((one) => one.id === zoneId);
      if (!zone) return refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_id" });
      const state = branch.check?.state ?? world.merchants.get(branch.ref.merchant_id)?.verification.status ?? "";
      if (branch.told || !["draft", "to_send", "needs_information"].includes(state))
        return refusal(409, "STATE_CONFLICT", { param: "zone_id" });
      branch.ref.zone = zone;
    }
    if (photos) {
      const kept = (one: string) => branch.photos.some((photo) => (photo as { id: string }).id === one);
      const refused = uploadRefused(
        photos.filter((one) => !kept(one)),
        branch.ref.merchant_id,
        "branch_photo",
        "photo_upload_ids",
      );
      if (refused) return refused;
      branch.photos = photos.map((one) =>
        kept(one)
          ? branch.photos.find((photo) => (photo as { id: string }).id === one)
          : // A branch's photo keeps its upload's id (the api lane's `photosOf`).
            { ...photoOf(one), id: one },
      );
    }
    if (presentation) branch.presentation = keptDetails(presentation, branch.presentation);
    Object.assign(branch, change, { version: branch.version + 1 });
    return json(200, branchBody(branch));
  }
  if (method === "POST" && sub === "check-submissions") return checkAnswer(branch, access.roles, body);
  return null;
}

/** The api lane's `submitBranchCheck`: the owner's alone, from `to_send` or `needs_information`; what's
 * still missing, item by item. */
function checkAnswer(branch: Branch, roles: string[], body: unknown): Response {
  if (!roles.includes("owner")) return refusal(403, "FORBIDDEN");
  const { check } = branch;
  if (!check || (check.state !== "to_send" && check.state !== "needs_information"))
    return refusal(409, "STATE_CONFLICT");
  const ids = (body as { document_upload_ids: string[] }).document_upload_ids;
  const refused = uploadRefused(ids, branch.ref.merchant_id, "verification_document", "document_upload_ids");
  if (refused) return refused;
  const missing = [
    ...(world.openZones.some((one) => one.id === branch.ref.zone.id) ? [] : ["branch_zone"]),
    ...(branch.hours.length === 0 ? ["branch_hours"] : []),
    ...(branch.photos.length === 0 ? ["branch_photo"] : []),
    ...(check.requested_items.includes("branch_document") && ids.length === 0 ? ["branch_document"] : []),
  ];
  if (missing.length > 0) return refusal(422, "VERIFICATION_INCOMPLETE", { missing });
  branch.check = {
    state: "submitted",
    requested_items: [],
    submitted_at: SERVER_TIME,
    version: (check.version ?? 0) + 1,
  };
  return json(201, { branch: branch.ref, ...branch.check });
}

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", date: new Date(SERVER_TIME).toUTCString() },
  });
export const refusal = (status: number, code: string, facts: object = {}) =>
  json(status, { code, message: "x", request_id: "r", ...facts });

// Slice 6: the shared catalog and the branches' stock (M07, M11), as the contract describes them.
export type Variant = {
  id: string;
  label: string;
  product_id: string;
  product_name: string;
  category_id: string;
  brand?: string;
  pack: { count: number; container?: string; size?: { value: number; unit: string } };
  specs: { key: string; label: string; value: string }[];
  status: "active" | "merged" | "archived";
  /** A merged variant's: the one it went into (Studio's S02 merge, spec §19). */
  merged_into?: { id: string; label: string };
  version: number;
};
/** A line's counts once `on_hand` units are there: what was promised stays promised. */
const countsOf = ({ reserved, pooled }: Counts, on_hand: number): Counts => {
  const promised = reserved + pooled;
  return {
    on_hand,
    free: Math.max(on_hand - promised, 0),
    reserved,
    pooled,
    ...(promised > on_hand ? { uncovered: promised - on_hand } : {}),
  };
};
/** `uncovered`: reserved units the branch no longer has (the api lane's slice 5 part 2), only above zero. */
export type Counts = { on_hand: number; free: number; reserved: number; pooled: number; uncovered?: number };
/** A branch's line of a variant in one condition (ADR-052). */
export type Line = {
  variant: { id: string; label: string };
  condition: "new" | "used";
  counts: Counts;
  version: number;
  updated_at: string;
};
export type Movement = {
  id: string;
  branch_id: string;
  variant: { id: string; label: string };
  condition: "new" | "used";
  reason: string;
  on_hand_delta: number;
  free_delta: number;
  reserved_delta: number;
  pooled_delta: number;
  uncovered_delta?: number;
  counts_after: Counts;
  version_after: number;
  note?: string;
  recorded_by: { source: "branch" | "reservation"; display_name?: string };
  recorded_at: string;
};
export type Proposal = {
  id: string;
  branch: Branch["ref"];
  proposed: unknown;
  photos: unknown[];
  status: string;
  variant?: { id: string; label: string };
  reason?: string;
  created_at: string;
  decided_at?: string;
  /** Slice 2d (api PR #133): always sent since; a test's own Stage 1 proposal may leave them out. */
  version?: number;
  condition?: "new" | "used";
  consented_at?: string;
  exchanges?: { kind: "request" | "answer"; message: string; at: string }[];
  current?: unknown;
  registration?: { outcome: "registered"; branch_product_id: string } | { outcome: "not_registered"; reason: string };
};

type SchemaAttribute = {
  type: string;
  key: string;
  label: string;
  unit?: string;
  choices?: { value: string; label: string }[];
};

/** A proposal's attributes as the server writes them back: each with its schema's label and its
 * value as shown (services/api's statedAttributes keeps type, key and value). */
function statedOf(categoryId: string, attributes: { type: string; key: string; value: unknown }[] | undefined) {
  if (attributes === undefined) return undefined;
  const schema = (world.schemas[categoryId] as { attributes: SchemaAttribute[] } | undefined)?.attributes ?? [];
  return attributes.map((one) => {
    const attribute = schema.find((each) => each.key === one.key);
    const display =
      one.type === "choice"
        ? (attribute?.choices?.find((choice) => choice.value === one.value)?.label ?? String(one.value))
        : one.type === "boolean"
          ? one.value
            ? "Oui"
            : "Non"
          : `${String(one.value)}${attribute?.unit ? `\u00A0${attribute.unit}` : ""}`;
    return { ...one, label: attribute?.label ?? one.key, display, on_card: true };
  });
}

/** Whether every attribute sent is one the category's schema has, with a value it takes. */
function attributesFit(categoryId: string, attributes: { type: string; key: string; value: unknown }[]): boolean {
  const schema = (world.schemas[categoryId] as { attributes: SchemaAttribute[] } | undefined)?.attributes;
  if (!schema) return false;
  return attributes.every((one) => {
    const attribute = schema.find((each) => each.key === one.key);
    if (!attribute || attribute.type !== one.type) return false;
    if (one.type === "choice") return attribute.choices?.some((choice) => choice.value === one.value) ?? false;
    if (one.type === "boolean") return typeof one.value === "boolean";
    return typeof one.value === "number" && one.value > 0;
  });
}

/** The api lane's `catalog.propose`: one of the tasks that name a variant at the branch. */
const PROPOSE_TASKS = ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock"];

export const RIZ: Variant = {
  id: "var_riz_parfume_marque_du_marche_25kg",
  label: "Riz parfumé · Marque du Marché · sac de 25 kg",
  product_id: "prd_riz_parfume_marque_du_marche_25kg",
  product_name: "Riz parfumé",
  category_id: "cat_alimentation",
  brand: "Marque du Marché",
  pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } },
  specs: [],
  status: "active",
  version: 1,
};
export const TV: Variant = {
  id: "var_smart_tv_43",
  label: "Smart TV 43 pouces",
  product_id: "prd_smart_tv_43",
  product_name: "Smart TV",
  category_id: "cat_tv",
  pack: { count: 1 },
  specs: [{ key: "ecran_pouces", label: "Écran", value: "43 pouces" }],
  status: "active",
  version: 1,
};
const VARIANTS = [RIZ, TV];

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** A branch's stock line, as a first count would leave it (tests set what they need), new unless
 * said. */
export function stockAt(
  branchId: string,
  variant: Variant,
  counts: Partial<Counts> & { on_hand: number },
  condition: Line["condition"] = "new",
): Line {
  const full = { free: counts.on_hand, reserved: 0, pooled: 0, ...counts };
  const line: Line = {
    variant: { id: variant.id, label: variant.label },
    condition,
    counts: full,
    version: 1,
    updated_at: SERVER_TIME,
  };
  world.stock.set(branchId, [...(world.stock.get(branchId) ?? []), line]);
  return line;
}

const accessAt = (branchId: string) => world.pro.branches.find((one) => one.branch.id === branchId);

function catalogAnswer(
  method: string,
  path: string,
  query: URLSearchParams,
  ifMatch: string | undefined,
  body: unknown,
): Response | null {
  const one = /^\/v1\/catalog\/variants\/([^/]+)$/.exec(path);
  if (method === "GET" && one) {
    const variant = world.variants.find((each) => each.id === one[1]);
    return variant ? json(200, variant) : refusal(404, "NOT_FOUND");
  }
  if (method === "POST" && path === "/v1/catalog/proposals") {
    const sent = body as {
      branch_id: string;
      proposed: { category_id: string; attributes?: { type: string; key: string; value: unknown }[] };
      condition?: "new" | "used";
      register_if_approved?: true;
      photo_upload_ids?: string[];
    };
    const access = accessAt(sent.branch_id);
    if (!access) return refusal(404, "NOT_FOUND", { param: "branch_id" });
    if (!access.capabilities.some((capability) => PROPOSE_TASKS.includes(capability))) return refusal(403, "FORBIDDEN");
    if (!CATEGORIES.some((one) => one.id === sent.proposed.category_id))
      return refusal(404, "NOT_FOUND", { param: "proposed.category_id" });
    if (sent.proposed.attributes && !attributesFit(sent.proposed.category_id, sent.proposed.attributes))
      return refusal(422, "INVALID_REQUEST", { param: "proposed.attributes" });
    const refused = uploadRefused(
      sent.photo_upload_ids ?? [],
      access.branch.merchant_id,
      "catalog_photo",
      "photo_upload_ids",
    );
    if (refused) return refused;
    const attributes = statedOf(sent.proposed.category_id, sent.proposed.attributes);
    const proposal: Proposal = {
      id: `prp_${String(world.proposals.length + 1)}`,
      branch: access.branch,
      proposed: { ...sent.proposed, ...(attributes ? { attributes } : {}) },
      photos: (sent.photo_upload_ids ?? []).map(photoOf),
      status: "submitted",
      created_at: SERVER_TIME,
      version: 1,
      condition: sent.condition ?? "new",
      ...(sent.register_if_approved ? { consented_at: SERVER_TIME } : {}),
      exchanges: [],
    };
    world.proposals.unshift(proposal);
    return json(201, proposal);
  }
  const proposals = /^\/v1\/merchants\/([^/]+)\/catalog-proposals$/.exec(path);
  if (method === "GET" && proposals) {
    const merchantId = proposals[1] ?? "";
    if (!world.pro.branches.some((one) => one.branch.merchant_id === merchantId)) return refusal(404, "NOT_FOUND");
    const branchId = query.get("branch_id");
    if (branchId !== null && !accessAt(branchId)) return refusal(404, "NOT_FOUND", { param: "branch_id" });
    const status = query.get("status");
    return json(200, {
      items: world.proposals.filter(
        (one) =>
          one.branch.merchant_id === merchantId &&
          (branchId === null || one.branch.id === branchId) &&
          (status === null || one.status === status),
      ),
    });
  }
  const proposal = /^\/v1\/catalog\/proposals\/([^/]+)(?:\/(answers|withdrawal))?$/.exec(path);
  if (proposal) {
    const found = world.proposals.find((one) => one.id === proposal[1]);
    // The staff of its branch read it; the owner, every branch's (T7: another's is missing).
    const readable =
      found !== undefined &&
      (accessAt(found.branch.id) !== undefined ||
        world.pro.branches.some(
          (one) => one.branch.merchant_id === found.branch.merchant_id && one.roles.includes("owner"),
        ));
    if (method === "GET" && proposal[2] === undefined)
      return found && readable ? json(200, found) : refusal(404, "NOT_FOUND");
    if (method !== "POST" || proposal[2] === undefined) return null;
    const sent = body as { branch_id: string; message?: string; photo_upload_ids?: string[] };
    const access = accessAt(sent.branch_id);
    if (!found || !access || found.branch.id !== sent.branch_id) return refusal(404, "NOT_FOUND");
    if (!access.capabilities.some((capability) => PROPOSE_TASKS.includes(capability))) return refusal(403, "FORBIDDEN");
    if (ifMatch === undefined) return refusal(422, "INVALID_REQUEST", { param: "If-Match" });
    if (ifMatch !== `"${String(found.version ?? 1)}"`)
      return refusal(409, "VERSION_CONFLICT", { current_version: found.version ?? 1 });
    if (proposal[2] === "withdrawal") {
      if (found.status !== "submitted" && found.status !== "needs_information") return refusal(409, "STATE_CONFLICT");
      found.status = "withdrawn";
      found.version = (found.version ?? 1) + 1;
      return json(201, found);
    }
    if (found.status !== "needs_information") return refusal(409, "STATE_CONFLICT");
    const ids = sent.photo_upload_ids ?? [];
    if (found.photos.length + ids.length > 4) return refusal(422, "INVALID_REQUEST", { param: "photo_upload_ids" });
    const refused = uploadRefused(ids, found.branch.merchant_id, "catalog_photo", "photo_upload_ids");
    if (refused) return refused;
    found.status = "submitted";
    found.version = (found.version ?? 1) + 1;
    found.photos = [...found.photos, ...ids.map(photoOf)];
    found.exchanges = [...(found.exchanges ?? []), { kind: "answer", message: sent.message ?? "", at: SERVER_TIME }];
    return json(201, found);
  }
  const stock = /^\/v1\/branches\/([^/]+)\/(stock|stock-movements)$/.exec(path);
  if (!stock) return null;
  const [, branchId = "", sub] = stock;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  const lines = world.stock.get(branchId) ?? [];
  // Both reads filter by `variant_id` and `condition` (ADR-052); lines by label, variant, then new first.
  const variantId = query.get("variant_id");
  const condition = query.get("condition");
  const matches = (one: { variant: { id: string }; condition: string }) =>
    (variantId === null || one.variant.id === variantId) && (condition === null || one.condition === condition);
  if (method === "GET" && sub === "stock") {
    const rank = (one: Line) => `${one.variant.id} ${one.condition}`;
    const found = lines
      .filter(matches)
      .sort((a, b) => a.variant.label.localeCompare(b.variant.label) || rank(a).localeCompare(rank(b)));
    return json(200, paged(found, query));
  }
  if (method === "GET") {
    // The server's cursor is the last movement given: one recorded meanwhile moves nothing.
    const found = world.movements.filter((one) => one.branch_id === branchId && matches(one));
    const start = found.findIndex(({ id }) => id === query.get("cursor")) + 1;
    const items = found.slice(start, start + Number(query.get("limit") ?? 20));
    const last = items.at(-1)?.id;
    return json(200, { items, ...(last === found.at(-1)?.id ? {} : { next_cursor: last }) });
  }
  if (method !== "POST") return null;
  if (!access.capabilities.includes("adjust_stock")) return refusal(403, "FORBIDDEN");
  const sent = body as {
    reason: "count" | "discrepancy";
    variant_id: string;
    condition?: "new" | "used";
    counted_on_hand?: number;
    quantity?: number;
    expected_version: number;
    note?: string;
  };
  const variant = world.variants.find((one) => one.id === sent.variant_id);
  if (!variant) return refusal(404, "NOT_FOUND", { param: "variant_id" });
  if (variant.status !== "active") return refusal(409, "STATE_CONFLICT");
  // The conditions its catalog entry allows; new alone for a variant never published (ADR-052).
  const held = sent.condition ?? "new";
  const allowed = world.entries.find((one) => one.id === variant.id)?.conditions ?? ["new"];
  if (!allowed.includes(held)) return refusal(422, "INVALID_REQUEST", { param: "condition" });
  const line = lines.find((one) => one.variant.id === variant.id && one.condition === held);
  const version = line?.version ?? 0;
  if (sent.expected_version !== version) return refusal(409, "VERSION_CONFLICT", { current_version: version });
  const before = line?.counts ?? { on_hand: 0, free: 0, reserved: 0, pooled: 0 };
  const delta = sent.reason === "count" ? (sent.counted_on_hand ?? 0) - before.on_hand : -(sent.quantity ?? 0);
  // A count says what's there, whatever was promised; units taken out are at most those there (services/api/src/stock.ts).
  if (before.on_hand + delta < 0) return refusal(409, "STOCK_CONFLICT", { available: before.on_hand });
  const after = countsOf(before, before.on_hand + delta);
  const next: Line = {
    variant: { id: variant.id, label: variant.label },
    condition: held,
    counts: after,
    version: version + 1,
    updated_at: SERVER_TIME,
  };
  world.stock.set(branchId, [...lines.filter((one) => one !== line), next]);
  const movement: Movement = {
    id: `mvt_${String(world.movements.length + 1)}`,
    branch_id: branchId,
    variant: next.variant,
    condition: held,
    reason: sent.reason,
    on_hand_delta: delta,
    free_delta: after.free - before.free,
    reserved_delta: 0,
    pooled_delta: 0,
    counts_after: after,
    version_after: next.version,
    ...(sent.note === undefined ? {} : { note: sent.note }),
    recorded_by: { source: "branch", display_name: "Awa" },
    recorded_at: SERVER_TIME,
  };
  world.movements.unshift(movement);
  return json(201, movement);
}

// Slice 3a: catalog v2 and Mes produits (M07), as the contract describes them (schemas/catalog.ts,
// schemas/assortment.ts) and services/api will serve them (slices 2b and 2c).
export type Entry = {
  kind: "variant";
  id: string;
  title: string;
  brand?: string;
  model?: string;
  generic: boolean;
  pack: { count: number };
  attributes: { type: string; key: string; label: string; value: unknown; display: string; on_card: boolean }[];
  image?: unknown;
  /** All its photos, on what's read about it alone: the plan's page, a pack's prices, the entry. */
  images?: unknown[];
  status: "published" | "archived";
  version: number;
  category_id: string;
  schema_version: number;
  family: { id: string; title: string };
  conditions: ("new" | "used")[];
};
/** Slice 4a (B05): a published family, as `searchCatalog` and `getCatalogEntry` give it. */
export type Family = {
  kind: "family";
  id: string;
  title: string;
  attributes: Entry["attributes"];
  required_attribute_keys: string[];
  image?: unknown;
  /** All its photos, on what's read about it alone: the plan's page, a pack's prices, the entry. */
  images?: unknown[];
  status: "published" | "archived";
  version: number;
  category_id: string;
  schema_version: number;
};
export type Registration = {
  id: string;
  branch: Branch["ref"];
  variant: Record<string, unknown>;
  variant_status: "published" | "archived";
  condition: "new" | "used";
  state: "active" | "paused" | "removed";
  availability: "unknown" | "available" | "unavailable";
  confirmed_at: string;
  version: number;
  registered_at: string;
  updated_at: string;
};

const screen43 = (value: number) => ({
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  value,
  display: `${String(value)} pouces`,
  on_card: true,
});
const smart = { type: "boolean", key: "smart_tv", label: "Smart TV", value: true, display: "Oui", on_card: true };
const wifi = { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true };
const size = (label: string) => ({
  type: "choice",
  key: "taille",
  label: "Taille",
  value: label.toLowerCase(),
  display: `Taille ${label}`,
  on_card: true,
});
const cotton = { type: "choice", key: "matiere", label: "Matière", value: "coton", display: "coton", on_card: true };
const tvEntry = (id: string, brand: string): Entry => ({
  kind: "variant",
  id,
  title: `${brand} 43″ Smart TV Wi-Fi`,
  brand,
  model: "43",
  generic: false,
  pack: { count: 1 },
  attributes: [screen43(43), smart, wifi],
  status: "published",
  version: 1,
  category_id: "cat_tv",
  schema_version: 1,
  family: { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" },
  conditions: ["new", "used"],
});
const poloEntry = (id: string, label: string): Entry => ({
  kind: "variant",
  id,
  title: "Polo en coton",
  generic: true,
  pack: { count: 1 },
  attributes: [size(label), cotton],
  status: "published",
  version: 1,
  category_id: "cat_vetements",
  schema_version: 1,
  family: { id: "prd_polo_coton", title: "Polo en coton" },
  conditions: ["new"],
});
export const TCL = tvEntry("var_tcl_43", "TCL");
export const HISENSE = tvEntry("var_hisense_43", "Hisense");
export const POLO_M = poloEntry("var_polo_m", "M");
export const POLO_S = poloEntry("var_polo_s", "S");
const ENTRIES = [HISENSE, TCL, POLO_M, POLO_S];
/** The televisions' family (B05): what every 43-inch smart TV with Wi-Fi states. */
export const TV_FAMILY: Family = {
  kind: "family",
  id: "prd_smart_tv_43",
  title: "Smart TV 43 pouces",
  attributes: [screen43(43), smart, wifi],
  required_attribute_keys: ["ecran_pouces", "smart_tv", "wifi"],
  status: "published",
  version: 1,
  category_id: "cat_tv",
  schema_version: 1,
};
const FAMILIES = [TV_FAMILY];
/** The televisions' schema (B06): what the family fixes, and what a buyer may answer: the
 * resolution, and the weight at most, in kilograms. */
export const TV_SCHEMA = {
  category_id: "cat_tv",
  version: 1,
  attributes: [
    {
      type: "number",
      key: "ecran_pouces",
      label: "Écran",
      required: true,
      on_card: true,
      comparison: "equal",
      unit: "pouces",
    },
    { type: "boolean", key: "smart_tv", label: "Smart TV", required: false, on_card: true, comparison: "equal" },
    { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: true, comparison: "equal" },
    {
      type: "choice",
      key: "resolution",
      label: "Résolution",
      required: false,
      on_card: true,
      comparison: "equal",
      choices: [
        { value: "hd", label: "HD" },
        { value: "full_hd", label: "Full HD" },
        { value: "uhd_4k", label: "4K" },
      ],
    },
    {
      type: "number",
      key: "poids",
      label: "Poids",
      required: false,
      on_card: false,
      comparison: "at_most",
      unit: "kg",
    },
  ],
};
export const SHOP_TYPES = [
  { id: "sht_electronique", name: "Électronique", category_ids: ["cat_electronique", "cat_tv"], family_ids: [] },
  { id: "sht_vetements", name: "Vêtements", category_ids: ["cat_vetements"], family_ids: [] },
];

export const cardOfEntry = (entry: Entry) => ({
  id: entry.id,
  title: entry.title,
  ...(entry.brand === undefined ? {} : { brand: entry.brand }),
  ...(entry.model === undefined ? {} : { model: entry.model }),
  generic: entry.generic,
  pack: entry.pack,
  attributes: entry.attributes,
  ...(entry.image === undefined ? {} : { image: entry.image }),
});

/** Twelve more televisions of one brand in the catalog: two pages of ten, so M07's search shows its
 * filters. */
export function fillCatalog() {
  for (let index = 0; index < 12; index += 1)
    world.entries.push({
      ...TCL,
      id: `var_sony_${String(index)}`,
      title: `Sony 50″ Smart TV ${String(index)}`,
      brand: "Sony",
    });
}

/** A registration at a branch, as a test sets it up. */
export function registered(branchId: string, entry: Entry, more: Partial<Registration> = {}): Registration {
  const branch = world.branches.get(branchId)?.ref ?? accessAt(branchId)?.branch;
  if (!branch) throw new Error(`no branch ${branchId}`);
  const rows = world.products.get(branchId) ?? [];
  const row: Registration = {
    id: `bpr_${String(rows.length + 1)}_${entry.id}`,
    branch,
    variant: cardOfEntry(entry),
    variant_status: entry.status,
    condition: "new",
    state: "active",
    availability: "unknown",
    confirmed_at: "2026-12-08T10:00:00.000Z",
    version: 1,
    registered_at: "2026-12-08T10:00:00.000Z",
    updated_at: "2026-12-08T10:00:00.000Z",
    ...more,
  };
  world.products.set(branchId, [...rows, row]);
  return row;
}

// Slice 5 (M05): a branch's leads and its own offers, as the contract describes them (`listLeads`,
// `getLead`, `getBranchOffer`). The server never sends a budget, a buyer's name or phone to a shop
// (T8): the fake plants them anyway, so a test can prove the app shows and keeps none of them.
export const LEAD_SENTINELS = { budget: 987_654, name: "Bénédicte Sentinelle", phone: "+22670998877" };
export const LEAD_TIME = "2026-12-09T08:00:00.000Z";

export type FakeLead = {
  id: string;
  /** The request's short reference (FQ48). */
  reference: string;
  branch: Branch["ref"];
  state: "open" | "paused" | "ended";
  revision: number;
  quantity: number;
  condition: "new" | "used" | "either";
  zone: Place;
  expires_at: string;
  received_at: string;
  product: Record<string, unknown>;
  title: string;
  image?: unknown;
  /** Sent to a category's shops, and wanted cheaper than what's listed (ADR-094). */
  category?: { id: string; name: string };
  wants_cheaper?: boolean;
  requirements: Record<string, unknown>[];
  description: string;
  accepts_alternatives: boolean;
  warranty: "required" | "preferred" | "not_needed";
  photos: { id: string; url: string; small_url?: string; url_expires_at: string }[];
  matches: {
    registration_id: string;
    variant: Record<string, unknown>;
    condition: "new" | "used";
    alternative: boolean;
  }[];
  offers: { id: string; version: number; state: string }[];
  server_time: string;
};
export type FakeOffer = Record<string, unknown> & { id: string; branch: Branch["ref"]; version: number; state: string };

const TV_REQUIREMENTS = [
  {
    type: "number",
    key: "ecran_pouces",
    label: "Écran",
    display: "43 pouces",
    value: 43,
    comparison: "equal",
    importance: "required",
    source: "explicit",
  },
  {
    type: "boolean",
    key: "smart_tv",
    label: "Smart TV",
    display: "Oui",
    value: true,
    importance: "required",
    source: "explicit",
  },
  {
    type: "boolean",
    key: "wifi",
    label: "Wi-Fi",
    display: "Oui",
    value: true,
    importance: "required",
    source: "explicit",
  },
  {
    type: "choice",
    key: "resolution",
    label: "Résolution",
    display: "4K",
    value: "4k",
    importance: "preferred",
    source: "explicit",
  },
];

/** A lead for a branch, matching its first registration (`registered`), as a test sets it up. */
export function addLead(branchId: string, more: Partial<FakeLead> = {}): FakeLead {
  const branch = accessAt(branchId)?.branch;
  if (!branch) throw new Error(`no branch ${branchId}`);
  const rows = world.leads.get(branchId) ?? [];
  const id = more.id ?? `int_${String(rows.length + 1)}_${branchId}`;
  const registration = world.products.get(branchId)?.[0];
  const lead: FakeLead = {
    id,
    reference: fakeReference(rows.length),
    branch,
    state: "open",
    revision: 1,
    quantity: 1,
    condition: "new",
    zone: branch.zone,
    expires_at: "2026-12-12T10:00:00.000Z",
    received_at: "2026-12-08T08:40:00.000Z",
    product: {
      kind: "family",
      entry_id: "prd_smart_tv_43",
      version: 2,
      title: "Téléviseur 43 pouces",
      archived: false,
    },
    title: "Téléviseur 43 pouces",
    requirements: TV_REQUIREMENTS,
    description: "Pour le salon, avec la télécommande.",
    wants_cheaper: false,
    accepts_alternatives: true,
    warranty: "not_needed",
    photos: [
      {
        id: `upl_ref_${id}`,
        url: `https://${STORAGE}/object/sign/private/requests/upl_ref_${id}?token=lead-photo-sentinel`,
        small_url: `https://${STORAGE}/object/sign/private/requests/upl_ref_${id}_small?token=lead-photo-sentinel`,
        url_expires_at: "2026-12-09T09:00:00.000Z",
      },
    ],
    matches: registration
      ? [
          {
            registration_id: registration.id,
            variant: registration.variant,
            condition: registration.condition,
            alternative: false,
          },
        ]
      : [],
    offers: [],
    server_time: LEAD_TIME,
    ...more,
  };
  world.leads.set(branchId, [...rows, lead]);
  return lead;
}

/** The branch's offer on a lead, as `getBranchOffer` gives it; the lead names it. */
export function addOffer(lead: FakeLead, more: Partial<FakeOffer> = {}): FakeOffer {
  const match = lead.matches[0];
  const offer: FakeOffer = {
    id: `off_${lead.id}`,
    version: 1,
    intent_id: lead.id,
    intent_revision: 1,
    branch: lead.branch,
    product: {
      variant: match?.variant ?? cardOfEntry(TCL),
      catalog_version: 1,
      condition: match?.condition ?? "new",
      alternative: false,
    },
    quantity: lead.quantity,
    unit_price_xof: 135_000,
    fees: [],
    total_xof: 135_000 * lead.quantity,
    valid_until: "2026-12-11T18:00:00.000Z",
    warranty_months: 12,
    photo_ids: ["upl_offer_photo"],
    state: "sent",
    sent_at: "2026-12-08T09:10:00.000Z",
    server_time: LEAD_TIME,
    ...more,
  };
  world.offers.set(offer.id, offer);
  lead.offers = [
    ...lead.offers.filter((one) => one.id !== offer.id),
    { id: offer.id, version: offer.version, state: offer.state },
  ];
  return offer;
}

// Slice 6b (B09): a request's offers for its buyer (`listIntentMatches`, `getOffer`, `declineOffer`).

export type FakeTheirOffer = Record<string, unknown> & {
  id: string;
  intent_id: string;
  version: number;
  state: string;
  total_xof: number;
  received_at: string;
  revised_at?: string;
};

export const WEND_PISSY = {
  id: "bra_wend_pissy",
  merchant_id: "mer_wend",
  name: "Wend Électronique",
  zone: pissy,
};
export const AWA_GOUNGHIN = {
  id: "bra_awa_gounghin",
  merchant_id: "mer_awa",
  name: "Maison Awa",
  zone: gounghin,
};

/** What B09 never shows, planted in every offer the fake answers: its whitelist drops it (T9). */
export const OFFER_SENTINEL = "Note-sentinelle-B09";

/** An offer on the buyer's request, as the server holds it: the Hisense at Wend Électronique · Pissy,
 * by default, within the budget. */
export function theirOffer(intent: FakeIntent, more: Partial<FakeTheirOffer> = {}): FakeTheirOffer {
  const offer: FakeTheirOffer = {
    id: `off_${String(world.theirOffers.length + 1)}`,
    version: 1,
    intent_id: intent.id,
    intent_revision: intent.revision,
    branch: WEND_PISSY,
    product: { variant: cardOfEntry(HISENSE), catalog_version: 1, condition: "new", alternative: false },
    quantity: intent.quantity,
    unit_price_xof: 125_000,
    fees: [],
    total_xof: 125_000 * intent.quantity,
    valid_until: "2026-12-11T18:00:00.000Z",
    warranty_months: 6,
    note: OFFER_SENTINEL,
    storefront_id: "sto_sentinel",
    photos: [
      {
        id: `pho_offer_${String(world.theirOffers.length + 1)}`,
        url: `https://${STORAGE}/private/offer-${String(world.theirOffers.length + 1)}.jpg?token=signed`,
        small_url: `https://${STORAGE}/private/offer-${String(world.theirOffers.length + 1)}-small.jpg?token=signed`,
        url_expires_at: "2026-12-09T08:15:00.000Z",
      },
    ],
    state: "active",
    received_at: `2026-12-08T09:${String(10 + world.theirOffers.length).padStart(2, "0")}:00.000Z`,
    ...more,
  };
  world.theirOffers.push(offer);
  return offer;
}

/** An offer as the server answers it to its buyer: its earlier version left out while that total is
 * above the request's budget now (T8; the api lane's PR #161). */
const served = (offer: FakeTheirOffer, intent: FakeIntent) => {
  const { previous, ...rest } = offer;
  const before = previous as { total_xof: number } | undefined;
  return {
    ...rest,
    ...(before && before.total_xof <= intent.max_total_xof ? { previous: before } : {}),
    ...threadIdOf(offer.intent_id, (offer.branch as { id: string }).id),
    server_time: world.intentTime,
  };
};

/** The buyer's request an offer answers, when it's within its budget: one above it is not there (T8). */
function shownOffer(id: string): { offer: FakeTheirOffer; intent: FakeIntent } | null {
  const offer = world.theirOffers.find((one) => one.id === id);
  const intent = world.intents.find((one) => one.id === offer?.intent_id);
  if (!offer || !intent || offer.total_xof > intent.max_total_xof) return null;
  return { offer, intent };
}

function theirOffersAnswer(
  method: string,
  path: string,
  query: URLSearchParams,
  ifMatch: string | undefined,
): Response | null {
  const listed = /^\/v1\/intents\/([^/]+)\/matches$/.exec(path);
  if (method === "GET" && listed) {
    const intent = world.intents.find((one) => one.id === listed[1]);
    if (!intent) return refusal(404, "NOT_FOUND");
    const sort = query.get("sort") ?? "received";
    const recent = (one: FakeTheirOffer) => one.revised_at ?? one.received_at;
    const items = world.theirOffers
      .filter((one) => one.intent_id === intent.id && one.total_xof <= intent.max_total_xof)
      .sort(
        (a, b) =>
          (sort === "total"
            ? a.total_xof - b.total_xof
            : sort === "recent"
              ? recent(b).localeCompare(recent(a))
              : a.received_at.localeCompare(b.received_at)) || a.id.localeCompare(b.id),
      )
      .map((one) => served(one, intent));
    return json(200, { ...paged(items, query), server_time: world.intentTime });
  }
  const one = /^\/v1\/offers\/([^/]+)$/.exec(path);
  if (method === "GET" && one) {
    const shown = shownOffer(one[1] ?? "");
    return shown ? json(200, served(shown.offer, shown.intent)) : refusal(404, "NOT_FOUND");
  }
  const declined = /^\/v1\/offers\/([^/]+)\/decline$/.exec(path);
  if (method === "POST" && declined) {
    const shown = shownOffer(declined[1] ?? "");
    if (!shown) return refusal(404, "NOT_FOUND");
    if (ifMatch !== `"${String(shown.offer.version)}"`)
      return refusal(409, "VERSION_CONFLICT", { current_version: shown.offer.version });
    if (shown.offer.state === "reserved") return refusal(409, "STATE_CONFLICT");
    shown.offer.state = "declined";
    return json(201, served(shown.offer, shown.intent));
  }
  return null;
}

// Slice 7a (B22): reserving an offer, reading and cancelling the reservation (the api lane's PR #164).

export type FakeReservation = Record<string, unknown> & {
  id: string;
  reference: string;
  state: string;
  version: number;
  intent_id: string;
  offer_id: string;
  quantity: number;
  deadline: string;
  on_hold: boolean;
  /** When it was cancelled, handed over or resolved: said in the buyer's list alone. */
  ended_at?: string;
  /** What a Plan d'offre adds to one it made (Stage 6, slice 9), as `planned` plants it. */
  campaign?: FakePlanSale | undefined;
};
export type FakePlanSale = {
  campaign_id: string;
  final_xof: number;
  paid_online_xof: number;
  simulated: boolean;
  ended_because?: "not_supplied" | "dispute" | "payment_taken_back";
};

/** One a plan made: sold at its final price, a part of it paid online, the rest to collect. */
export const planned = (final: number, online: number, more: Partial<FakePlanSale> = {}) => ({
  total_xof: final,
  amount_due_xof: final - online,
  campaign: { campaign_id: "cmp_1", final_xof: final, paid_online_xof: online, simulated: true, ...more },
});
const campaignOf = (one: FakeReservation) =>
  one.campaign
    ? {
        campaign: {
          ...one.campaign,
          late: one.state === "reserved" && Date.parse(one.deadline) <= Date.parse(world.intentTime),
        },
      }
    : {};

/** Where Wend Électronique · Pissy hands over, as a reservation and its review name it. */
export const WEND_PICKUP = {
  address: "Rue fictive 12, Pissy",
  landmark: "Face à la pharmacie fictive",
  hours: [
    { day: "monday", opens: "08:00", closes: "18:00" },
    { day: "tuesday", opens: "08:00", closes: "18:00" },
    { day: "wednesday", opens: "08:00", closes: "18:00" },
    { day: "thursday", opens: "08:00", closes: "18:00" },
    { day: "friday", opens: "08:00", closes: "18:00" },
    { day: "saturday", opens: "09:00", closes: "13:00" },
  ],
};

/** What B22 never says, planted in every reservation the fake answers (T9, T13): the purchase behind it
 * and the public id of its branch's storefront, which only opens B31. */
export const RESERVATION_SENTINELS = { purchase: "pur_sentinel_b22", storefront: "sto_sentinel_b22" };

const DAY_MS = 24 * 3_600_000;
const deadlineNow = () => world.holdUntil ?? new Date(Date.parse(world.intentTime) + DAY_MS).toISOString();

/** A reservation as the server answers its buyer: past its deadline it reads expired at this read,
 * unless a case holds it (T1). */
const servedReservation = (one: FakeReservation) => ({
  ...one,
  // Its own page's answer doesn't say it; the list does.
  ended_at: undefined,
  ...(one.state === "reserved" &&
  !one.on_hold &&
  !one.campaign &&
  Date.parse(one.deadline) <= Date.parse(world.intentTime)
    ? { state: "expired" }
    : {}),
  ...campaignOf(one),
  server_time: world.intentTime,
});

/** A reservation of the buyer's, as the server would have made it from an offer (or as a test plants
 * it): Wend Électronique's Hisense, to collect by tomorrow at 08:00. */
export function reservation(offer: FakeTheirOffer, more: Partial<FakeReservation> = {}): FakeReservation {
  const n = world.reservations.length + 1;
  const one: FakeReservation = {
    id: `res_${String(n)}`,
    reference: `K7Q${"MNPQRSTUVW"[n % 10] ?? "M"}-4TXD`,
    state: "reserved",
    branch: offer.branch,
    product: offer.product,
    quantity: offer.quantity as number,
    total_xof: offer.total_xof,
    amount_due_xof: offer.total_xof,
    deadline: deadlineNow(),
    on_hold: false,
    stock_exception: false,
    purchase_id: RESERVATION_SENTINELS.purchase,
    created_at: world.intentTime,
    version: 1,
    intent_id: offer.intent_id,
    offer_id: offer.id,
    offer_version: offer.version,
    unit_price_xof: offer.unit_price_xof,
    // A copy, so an offer's fees changed in place afterwards never move the reservation's (T72).
    fees: Array.isArray(offer.fees) ? offer.fees.map((fee: unknown) => ({ ...(fee as object) })) : [],
    pickup: WEND_PICKUP,
    branch_standing: "active",
    storefront_id: RESERVATION_SENTINELS.storefront,
    ...threadIdOf(offer.intent_id, (offer.branch as { id: string }).id),
    ...more,
  };
  world.reservations.push(one);
  world.reservedWarranty[one.id] = typeof offer.warranty_months === "number" ? offer.warranty_months : 0;
  return one;
}

/** That reservation as if made at a day's price (Stage 3): from no request and no offer, so with no
 * conversation either, and of a shop that said nothing of a warranty. */
export function atDayPrice(one: FakeReservation): FakeReservation {
  Object.assign(one, { intent_id: undefined, offer_id: undefined, offer_version: undefined, thread_id: undefined });
  world.reservedWarranty[one.id] = null;
  return one;
}

/** A receipt's terms (the api lane's PR #203): the warranty and the fees of the offer's version the
 * reservation was made on, never the offer's as it reads since (T72). As the server's `receiptOf`, it
 * refuses a reservation without them rather than answer a receipt with none. */
function receiptTerms(one: FakeReservation) {
  const warranty = world.reservedWarranty[one.id];
  if (warranty === undefined || !Array.isArray(one.fees))
    throw new Error(`the fake has no reserved terms for ${one.id}: make it with reservation()`);
  return { ...(warranty === null ? {} : { warranty_months: warranty }), fees: one.fees };
}

/** `previewReservation` and `createReservation`'s checks, in the contract's order (RESERVE_CHECKS). */
function reserveRefusal(sent: Record<string, unknown>): Response | { offer: FakeTheirOffer; intent: FakeIntent } {
  const source = (sent.source ?? {}) as { offer_id?: unknown; offer_version?: unknown };
  const shown = typeof source.offer_id === "string" ? shownOffer(source.offer_id) : null;
  if (!shown) return refusal(404, "NOT_FOUND");
  const { offer, intent } = shown;
  if (typeof source.offer_version !== "number" || source.offer_version > offer.version)
    return refusal(422, "INVALID_REQUEST", { param: "source.offer_version" });
  if (source.offer_version === offer.version) {
    const own: [string, unknown][] = [
      ["branch_id", (offer.branch as { id: string }).id],
      ["variant_id", (offer.product as { variant: { id: string } }).variant.id],
      ["quantity", offer.quantity],
      ["accepted_total_xof", offer.total_xof],
    ];
    const other = own.find(([field, value]) => sent[field] !== value);
    if (other) return refusal(422, "INVALID_REQUEST", { param: other[0] });
  }
  if (
    source.offer_version < offer.version ||
    offer.state === "to_reconfirm" ||
    Date.parse(offer.valid_until as string) <= Date.parse(world.intentTime)
  )
    return refusal(409, "OFFER_STALE");
  if (offer.state !== "active" || !["active", "expired"].includes(intent.state)) return refusal(409, "STATE_CONFLICT");
  if (intent.state === "expired" || Date.parse(intent.expires_at) <= Date.parse(world.intentTime))
    return refusal(409, "INTENT_EXPIRED");
  const free = world.units[offer.id];
  if (free !== undefined && free < (offer.quantity as number))
    return refusal(409, "STOCK_CONFLICT", { available: free });
  return shown;
}

/** What reserving at a day's price or a private answer sends (Stage 3, slice 7). */
type SentAtPrice = {
  source: {
    type: string;
    price_id?: string;
    price_version?: number;
    answer_id?: string;
    answer_version?: number;
    accepted_zone_id?: string;
  };
  branch_id?: string;
  variant_id: string;
  quantity: number;
  accepted_total_xof: number;
};
/** Those two sources, in the contract's order (PRICE_CHECKS). The reservation made is as an offer's, from no
 * offer and no request. */
function reserveAtPrice(preview: boolean, sent: SentAtPrice): Response {
  const { source } = sent;
  const invalid = (param: string) => refusal(422, "INVALID_REQUEST", { param });
  const daily = source.type === "daily_price";
  const [found] = daily
    ? world.packs.flatMap((pack) =>
        pack.prices
          .filter((one) => dayPriceId(pack, one) === source.price_id)
          .map((one) => ({ pack, given: one, from: one.confirmedAt })),
      )
    : world.inquiries
        .filter((one) => !one.other)
        .flatMap((asked) =>
          asked.answers
            .filter((one) => answerIdOf(asked, one) === source.answer_id)
            .map((one) => ({ pack: asked.pack, given: one, from: one.answeredAt })),
        );
  if (!found) return refusal(404, "NOT_FOUND");
  const { pack, given, from } = found;
  const version = (daily ? source.price_version : source.answer_version) ?? 0;
  if (version < (given.version ?? 1) || !holdsNow(from) || !pack.followed) return refusal(409, "PRICE_STALE");
  if (version > (given.version ?? 1)) return invalid(daily ? "source.price_version" : "source.answer_version");
  if (sent.branch_id !== undefined) return invalid("branch_id");
  if (sent.variant_id !== pack.entry.id) return invalid("variant_id");
  if (sent.quantity > 5) return invalid("quantity");
  if (sent.accepted_total_xof !== given.amount * sent.quantity) return invalid("accepted_total_xof");
  const outside = !world.profile.zones.some((zone) => zone.id === given.zone.id);
  if (daily && outside && source.accepted_zone_id !== given.zone.id) return invalid("source.accepted_zone_id");
  const branch = {
    id: `bra_${slug(given.shop)}`,
    merchant_id: `mer_${slug(given.shop)}`,
    name: given.shop,
    zone: given.zone,
  };
  const already = world.reservations.some(
    (one) =>
      servedReservation(one).state === "reserved" &&
      (one.branch as { id: string }).id === branch.id &&
      (one.product as { variant: { id: string } }).variant.id === pack.entry.id,
  );
  if (already) return refusal(409, "STATE_CONFLICT");
  const atPrices = world.reservations.filter(
    (one) =>
      servedReservation(one).state === "reserved" && ["daily_price", "price_answer"].includes(String(one.source)),
  );
  if (atPrices.length >= 5) return refusal(409, "RESERVATION_LIMIT");
  const units = given.units ?? 0;
  if (units < sent.quantity) return refusal(409, "STOCK_CONFLICT", { available: units });
  const product = { variant: cardOfEntry(pack.entry), catalog_version: 1, condition: "new", alternative: false };
  const total = given.amount * sent.quantity;
  if (preview)
    return json(200, {
      branch,
      product,
      quantity: sent.quantity,
      total_xof: total,
      amount_due_xof: total,
      deadline: new Date(Date.parse(world.priceTime) + DAY_MS).toISOString(),
      pickup: WEND_PICKUP,
      server_time: world.priceTime,
      ...planted,
    });
  const made = atDayPrice(
    reservation(
      {
        branch,
        product,
        quantity: sent.quantity,
        total_xof: total,
        unit_price_xof: given.amount,
      } as unknown as FakeTheirOffer,
      { source: source.type, storefront_id: slug(given.shop) },
    ),
  );
  given.units = units - sent.quantity;
  return json(201, servedReservation(made));
}

/** A reservation in its buyer's list (slice 7b): its summary, with the purchase's id planted, which
 * the list doesn't name and the phone never keeps (T9). */
const summaryOfReservation = (one: FakeReservation) => ({
  id: one.id,
  reference: one.reference,
  state: servedReservation(one).state,
  branch: one.branch,
  title: (one.product as { variant: { title: string } }).variant.title,
  product: one.product,
  quantity: one.quantity,
  amount_due_xof: one.amount_due_xof,
  deadline: one.deadline,
  on_hold: one.on_hold,
  stock_exception: one.stock_exception,
  ...(servedReservation(one).state === "reserved"
    ? {}
    : { ended_at: servedReservation(one).state === "expired" ? one.deadline : one.ended_at }),
  ...campaignOf(one),
  purchase_id: RESERVATION_SENTINELS.purchase,
});

/** A reservation at its branch, for its staff (slice 7c, M12): the contract's BranchReservation, its
 * state as of this read, with its purchase's id (M12's reserved card opens M17 with it, slice 8b). */
const branchReservationOf = (one: FakeReservation) => ({
  id: one.id,
  reference: one.reference,
  state: servedReservation(one).state,
  branch: one.branch,
  product: one.product,
  quantity: one.quantity,
  total_xof: one.total_xof,
  amount_due_xof: one.amount_due_xof,
  deadline: one.deadline,
  on_hold: one.on_hold,
  stock_exception: one.stock_exception,
  purchase_id: one.purchase_id,
  created_at: one.created_at,
  ...campaignOf(one),
});

/** Reserved as of this read first, the nearest deadline first; then the rest, the last ended first in
 * the buyer's list, the last reserved first in the branch's; then id (the api lane's orders). */
function inServerOrder<T extends { id: string; state: string; deadline: string; ended_at?: string }>(
  items: readonly T[],
  by: "ended" | "created",
): T[] {
  const due = items
    .filter((one) => one.state === "reserved")
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.id.localeCompare(b.id));
  const at = (item: T) => {
    const value = by === "ended" ? item.ended_at : world.reservations.find((one) => one.id === item.id)?.created_at;
    return typeof value === "string" ? Date.parse(value) : 0;
  };
  const rest = items
    .filter((one) => one.state !== "reserved")
    .sort((a, b) => at(b) - at(a) || a.id.localeCompare(b.id));
  return [...due, ...rest];
}

function reservationsAnswer(
  method: string,
  path: string,
  query: URLSearchParams,
  ifMatch: string | undefined,
  body: unknown,
): Response | null {
  if (method === "GET" && path === "/v1/me/reservations")
    return json(200, {
      ...paged(inServerOrder(world.reservations.map(summaryOfReservation), "ended"), query),
      server_time: world.intentTime,
    });
  // `listBranchReservations` (M12): staff of the branch holding `confirm_pickups`; anyone else there
  // FORBIDDEN, and a branch the caller doesn't work at reads as missing (T7, T20).
  const atBranch = /^\/v1\/branches\/([^/]+)\/reservations$/.exec(path);
  if (method === "GET" && atBranch) {
    const access = accessAt(atBranch[1] ?? "");
    if (!access) return refusal(404, "NOT_FOUND");
    if (!access.capabilities.includes("confirm_pickups")) return refusal(403, "FORBIDDEN");
    const state = query.get("state");
    const items = world.reservations
      .filter((one) => (one.branch as { id: string }).id === access.branch.id)
      .map(branchReservationOf)
      .filter((one) => state === null || one.state === state);
    return json(200, { ...paged(inServerOrder(items, "created"), query), server_time: world.intentTime });
  }
  if (method === "POST" && (path === "/v1/reservation-previews" || path === "/v1/reservations")) {
    const priced = (body as { source?: { type?: string } }).source?.type !== "offer";
    if (priced) return reserveAtPrice(path === "/v1/reservation-previews", body as SentAtPrice);
    const checked = reserveRefusal((body ?? {}) as Record<string, unknown>);
    if (checked instanceof Response) return checked;
    const { offer } = checked;
    if (path === "/v1/reservation-previews")
      return json(200, {
        branch: offer.branch,
        product: offer.product,
        quantity: offer.quantity,
        total_xof: offer.total_xof,
        amount_due_xof: offer.total_xof,
        deadline: deadlineNow(),
        pickup: WEND_PICKUP,
        server_time: world.intentTime,
      });
    const made = reservation(offer);
    offer.state = "reserved";
    checked.intent.state = "reserved";
    if (world.units[offer.id] !== undefined) world.units[offer.id] = (world.units[offer.id] ?? 0) - made.quantity;
    return json(201, servedReservation(made));
  }
  const one = /^\/v1\/reservations\/([^/]+)$/.exec(path);
  if (method === "GET" && one) {
    const found = world.reservations.find((it) => it.id === one[1]);
    return found ? json(200, servedReservation(found)) : refusal(404, "NOT_FOUND");
  }
  const cancelled = /^\/v1\/reservations\/([^/]+)\/cancellation$/.exec(path);
  if (method === "POST" && cancelled) {
    const found = world.reservations.find((it) => it.id === cancelled[1]);
    if (!found) return refusal(404, "NOT_FOUND");
    if (ifMatch !== `"${String(found.version)}"`)
      return refusal(409, "VERSION_CONFLICT", { current_version: found.version });
    if (servedReservation(found).state !== "reserved") return refusal(409, "STATE_CONFLICT");
    found.state = "cancelled";
    found.ended_at = world.intentTime;
    found.version += 1;
    // The units go back once, and the request is active again while it's still valid (spec §14).
    const offer = world.theirOffers.find((it) => it.id === found.offer_id);
    if (offer?.state === "reserved") offer.state = "active";
    if (offer && world.units[offer.id] !== undefined)
      world.units[offer.id] = (world.units[offer.id] ?? 0) + found.quantity;
    const intent = world.intents.find((it) => it.id === found.intent_id);
    if (intent?.state === "reserved") intent.state = "active";
    return json(201, servedReservation(found));
  }
  return pickupAnswer(method, path, body) ?? counterAnswer(method, path, query, body);
}

// Slice 8a (B23): the buyer's pickup code, a new one, and the purchase (the api lane's PRs #164, #170).

/** The code every reservation starts with, unless a test plants another: six digits that appear
 * nowhere else in the fake, so a test can look for them in the phone's storage and the screen. */
export const PICKUP_CODE = "583104";

/** A new code for a reissue: each one different from the last. */
const nextCode = (code: string) => String((Number(code) + 111_111) % 1_000_000).padStart(6, "0");

/** The code a first reissue makes of PICKUP_CODE. */
export const REISSUED_CODE = nextCode(PICKUP_CODE);

// Slice 8b (M16, M17): the branch's purchases, one at the counter, and the handover. A purchase is its
// reservation's (`purchase_id`, which a counter test sets on each); the code the buyer presents is the
// reservation's pickup code (PICKUP_CODE unless reissued).
const purchaseStateOf = (one: FakeReservation) => {
  const state = servedReservation(one).state;
  return state === "reserved" ? "ready" : state === "collected" ? "collected" : "cancelled";
};

const branchPurchaseSummaryOf = (one: FakeReservation) => {
  const state = purchaseStateOf(one);
  const id = one.purchase_id as string;
  return {
    id,
    reference: one.reference,
    state,
    title: (one.product as { variant: { title: string } }).variant.title,
    product: one.product,
    quantity: one.quantity,
    amount_due_xof: state === "ready" ? one.amount_due_xof : 0,
    on_hold: one.on_hold,
    deadline: one.deadline,
    ...(state === "collected" ? { handed_over_at: world.handedOver[id] ?? world.intentTime } : {}),
    ...campaignOf(one),
  };
};

const branchPurchaseOf = (one: FakeReservation) => {
  const state = purchaseStateOf(one);
  const id = one.purchase_id as string;
  const counterReference = world.counterReceipts[id];
  return {
    id,
    reference: one.reference,
    state,
    branch: one.branch,
    product: one.product,
    quantity: one.quantity,
    amount_due_xof: state === "ready" ? one.amount_due_xof : 0,
    on_hold: one.on_hold,
    reservation_id: one.id,
    deadline: one.deadline,
    ...(state === "collected"
      ? {
          receipt: {
            product: one.product,
            quantity: one.quantity,
            branch: one.branch,
            ...receiptTerms(one),
            total_xof: one.total_xof,
            paid_at_counter_xof: (one.total_xof as number) - (one.campaign?.paid_online_xof ?? 0),
            paid_online_xof: one.campaign?.paid_online_xof ?? 0,
            outstanding_xof: 0,
            ...(counterReference ? { counter_receipt_reference: counterReference } : {}),
            handed_over_at: world.handedOver[id] ?? world.intentTime,
          },
          handed_over_by: "cashier",
        }
      : {}),
    ...campaignOf(one),
    server_time: world.intentTime,
  };
};

type FakeRedemption = {
  branch_id?: string;
  code?: string;
  expected_balance_xof?: number;
  counter_receipt_reference?: string;
};

function counterAnswer(method: string, path: string, query: URLSearchParams, body: unknown): Response | null {
  const list = /^\/v1\/branches\/([^/]+)\/purchases$/.exec(path);
  const one = /^\/v1\/branches\/([^/]+)\/purchases\/([^/]+)$/.exec(path);
  const at = list?.[1] ?? one?.[1];
  if (method === "GET" && at !== undefined) {
    // Staff of the branch holding `confirm_pickups`; anyone else there FORBIDDEN; a branch the caller
    // doesn't work at, or another branch's purchase, missing (T7, T20).
    const access = accessAt(at);
    if (!access) return refusal(404, "NOT_FOUND");
    // Whoever publishes plans there reads those a plan made, and no other (the contract's part 2).
    const all = access.capabilities.includes("confirm_pickups");
    if (!all && !access.capabilities.includes("publish_offers")) return refusal(403, "FORBIDDEN");
    const mine = world.reservations.filter(
      (it) =>
        (it.branch as { id: string }).id === at &&
        (all || it.campaign) &&
        (query.get("campaign_id") ?? it.campaign?.campaign_id) === it.campaign?.campaign_id,
    );
    if (one) {
      const found = mine.find((it) => it.purchase_id === one[2]);
      return found ? json(200, branchPurchaseOf(found)) : refusal(404, "NOT_FOUND");
    }
    const reference = query.get("reference");
    const items = mine.map(branchPurchaseSummaryOf).filter((it) => reference === null || it.reference === reference);
    // Ready first, the nearest deadline first; then the others, the newest first (the api lane's order).
    const ready = items
      .filter((it) => it.state === "ready")
      .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.id.localeCompare(b.id));
    const rest = items.filter((it) => it.state !== "ready").reverse();
    return json(200, { ...paged([...ready, ...rest], query), server_time: world.intentTime });
  }
  const cannot = /^\/v1\/branches\/([^/]+)\/purchases\/([^/]+)\/not-supplied$/.exec(path);
  if (method === "POST" && cannot) {
    const access = accessAt(cannot[1] ?? "");
    if (!access) return refusal(404, "NOT_FOUND");
    if (!access.capabilities.includes("publish_offers")) return refusal(403, "FORBIDDEN");
    const found = world.reservations.find(
      (it) => it.purchase_id === cannot[2] && (it.branch as { id: string }).id === cannot[1],
    );
    if (!found) return refusal(404, "NOT_FOUND");
    if (!found.campaign || purchaseStateOf(found) !== "ready") return refusal(409, "STATE_CONFLICT");
    if (!(body as { reason?: string }).reason?.trim()) return refusal(422, "INVALID_REQUEST", { param: "reason" });
    found.state = "resolved";
    found.campaign = { ...found.campaign, ended_because: "not_supplied" };
    return json(201, branchPurchaseOf(found));
  }
  const redeem = /^\/v1\/purchases\/([^/]+)\/redeem$/.exec(path);
  if (method === "POST" && redeem) {
    // The contract's order: FORBIDDEN, NOT_FOUND, STATE_CONFLICT, PURCHASE_ON_HOLD, BALANCE_CHANGED,
    // INVALID_REQUEST for the receipt number, then the code (T25: one refusal for every cause).
    const sent = body as FakeRedemption;
    const access = accessAt(sent.branch_id ?? "");
    if (!access?.capabilities.includes("confirm_pickups")) return refusal(403, "FORBIDDEN");
    const found = world.reservations.find(
      (it) => it.purchase_id === redeem[1] && (it.branch as { id: string }).id === sent.branch_id,
    );
    if (!found) return refusal(404, "NOT_FOUND");
    world.redemptions.push(redeem[1] ?? "");
    if (purchaseStateOf(found) !== "ready") return refusal(409, "STATE_CONFLICT");
    if (found.on_hold) return refusal(409, "PURCHASE_ON_HOLD");
    if (sent.expected_balance_xof !== found.amount_due_xof) return refusal(409, "BALANCE_CHANGED");
    if ((found.amount_due_xof as number) > 0 && !sent.counter_receipt_reference)
      return refusal(422, "INVALID_REQUEST", { param: "counter_receipt_reference" });
    if (sent.code !== (world.pickupCodes[found.id] ?? PICKUP_CODE)) return refusal(422, "PICKUP_CODE_REFUSED");
    const id = found.purchase_id as string;
    found.state = "collected";
    found.ended_at = world.intentTime;
    world.handedOver[id] = world.intentTime;
    if (sent.counter_receipt_reference) world.counterReceipts[id] = sent.counter_receipt_reference;
    return json(201, branchPurchaseOf(found));
  }
  return null;
}

function pickupAnswer(method: string, path: string, body: unknown): Response | null {
  const code = /^\/v1\/reservations\/([^/]+)\/pickup-code$/.exec(path);
  const reissue = /^\/v1\/reservations\/([^/]+)\/pickup-code-reissues$/.exec(path);
  const forCode = (method === "GET" && code?.[1]) || (method === "POST" && reissue?.[1]) || null;
  if (forCode) {
    // The buyer's own alone (the fake's world is the buyer's): an unknown id is NOT_FOUND (T7); one no
    // longer reserved at this read, STATE_CONFLICT. A case's hold shows the code (the contract).
    const found = world.reservations.find((it) => it.id === forCode);
    if (!found) return refusal(404, "NOT_FOUND");
    if (servedReservation(found).state !== "reserved") return refusal(409, "STATE_CONFLICT");
    if (method === "POST") {
      world.pickupCodes[found.id] = nextCode(world.pickupCodes[found.id] ?? PICKUP_CODE);
      world.reissues.push(found.id);
      return json(201, { reservation_id: found.id, reissued_at: world.intentTime, server_time: world.intentTime });
    }
    return json(200, {
      reservation_id: found.id,
      code: world.pickupCodes[found.id] ?? PICKUP_CODE,
      expires_at: found.deadline,
      server_time: world.intentTime,
    });
  }
  const purchase = /^\/v1\/purchases\/([^/]+)$/.exec(path);
  if (method === "GET" && purchase) {
    const found = world.reservations.find((it) => it.purchase_id === purchase[1]);
    if (!found) return refusal(404, "NOT_FOUND");
    const state = servedReservation(found).state;
    const collected = state === "collected";
    return json(200, {
      id: found.purchase_id,
      reference: found.reference,
      state: state === "reserved" ? "ready" : collected ? "collected" : "cancelled",
      branch: found.branch,
      product: found.product,
      quantity: found.quantity,
      amount_due_xof: collected ? 0 : found.amount_due_xof,
      on_hold: found.on_hold,
      reservation_id: found.id,
      deadline: found.deadline,
      ...campaignOf(found),
      ...(found.campaign ? { payment_id: found.payment_id } : {}),
      ...(collected
        ? {
            receipt: {
              product: found.product,
              quantity: found.quantity,
              branch: found.branch,
              ...receiptTerms(found),
              total_xof: found.total_xof,
              paid_at_counter_xof: (found.total_xof as number) - (found.campaign?.paid_online_xof ?? 0),
              paid_online_xof: found.campaign?.paid_online_xof ?? 0,
              outstanding_xof: 0,
              ...(world.counterReceipts[found.purchase_id as string]
                ? { counter_receipt_reference: world.counterReceipts[found.purchase_id as string] }
                : {}),
              handed_over_at: world.handedOver[found.purchase_id as string] ?? world.intentTime,
            },
          }
        : {}),
      ...(world.reviews[found.purchase_id as string] ? { review: world.reviews[found.purchase_id as string] } : {}),
      reviewable: reviewable(found),
      server_time: world.intentTime,
    });
  }
  // Slice 8c (B24): one review per purchase handed over (spec §20), STATE_CONFLICT first, as the server
  // checks it (services/api/src/reviews.ts); then a text with a phone number in it refused (T13), by the
  // server's own rule (@monbro/domain/text).
  const review = /^\/v1\/purchases\/([^/]+)\/review$/.exec(path);
  if (method === "POST" && review) {
    const id = review[1] ?? "";
    const found = world.reservations.find((it) => it.purchase_id === id);
    if (!found) return refusal(404, "NOT_FOUND");
    const sent = body as Record<string, unknown>;
    if (!reviewable(found)) return refusal(409, "STATE_CONFLICT");
    if (typeof sent.text === "string" && holdsPhoneNumber(sent.text))
      return refusal(422, "INVALID_REQUEST", { param: "text" });
    const made = {
      id: `rev_${id}`,
      price_compliance: sent.price_compliance,
      accuracy: sent.accuracy,
      availability: sent.availability,
      service: sent.service,
      collection: sent.collection,
      ...(typeof sent.text === "string" ? { text: sent.text } : {}),
      purchase_month: world.intentTime.slice(0, 7),
      hidden: false,
      created_at: world.intentTime,
    };
    world.reviews[id] = made;
    return json(201, made);
  }
  return null;
}

/** Handed over, not yet reviewed, and not bought by someone who worked at the shop (FQ87). */
const reviewable = (one: FakeReservation) => {
  const id = one.purchase_id as string;
  return (
    servedReservation(one).state === "collected" && world.reviews[id] === undefined && !world.notReviewable.includes(id)
  );
};

/** The request's thread with a branch, as an offer or a lead names it once it's open. */
const threadIdOf = (intentId: string, branchId: string) => {
  const one = threadOf(intentId, branchId);
  return one ? { thread_id: one.id } : {};
};

// Slice 10 (B30): the buyer's support cases (the api lane's PR #180; services/api/src/support-cases.ts).

type FakeEvent = { kind: string; at: string; text?: string; photos?: number };
export type FakeCase = {
  id: string;
  reference: string;
  kind: string;
  state: "open" | "in_review" | "resolved" | "appealed";
  subject?: { type: string; id: string; reference: string; title: string; branch?: unknown };
  payment?: Record<string, unknown> & { payment_id: string; awaiting_recovery: boolean };
  statement: string;
  evidence: string[];
  on_hold: boolean;
  history: FakeEvent[];
  resolution?: Record<string, unknown>;
  appeal?: Record<string, unknown>;
  opened_at: string;
  updated_at: string;
};
/** The signed address of an evidence photo, which nothing on the phone may keep (T14). */
export const EVIDENCE_SENTINEL = "evidence-sentinel";

const servedCase = (one: FakeCase) => ({
  ...one,
  evidence: one.evidence.map((id) => ({
    id,
    url: `https://${STORAGE}/object/sign/private/${id}?token=${EVIDENCE_SENTINEL}`,
    url_expires_at: new Date(Date.parse(world.intentTime) + 3_600_000).toISOString(),
  })),
  server_time: world.intentTime,
});

/** A case as the server would have opened it about one of the buyer's reservations, held by it, about one
 * of their requests, or about nothing in particular (null), or as a test plants it. */
export function supportCase(about: FakeReservation | FakeIntent | null, more: Partial<FakeCase> = {}): FakeCase {
  const n = world.cases.length + 1;
  const statement = more.statement ?? "Le produit présenté ne correspond pas à l’offre.";
  const held = about && "deadline" in about ? about : null;
  const asked = about && !("deadline" in about) ? about : null;
  const one: FakeCase = {
    id: `cas_${String(n)}`,
    reference: `C2X${"LMNPQRSTUV"[n % 10] ?? "L"}-9PDF`,
    kind: held ? "pickup_problem" : "other",
    state: "open",
    ...(held
      ? {
          subject: {
            type: "reservation",
            id: held.id,
            reference: held.reference,
            title: (held.product as { variant: { title: string } }).variant.title,
            branch: held.branch,
          },
        }
      : asked
        ? { subject: { type: "intent", id: asked.id, reference: asked.reference, title: asked.product.title } }
        : {}),
    statement,
    evidence: [],
    on_hold: held !== null,
    history: [{ kind: "opened", at: world.intentTime, text: statement }],
    opened_at: world.intentTime,
    updated_at: world.intentTime,
    ...more,
  };
  world.cases.push(one);
  if (held && one.on_hold) held.on_hold = true;
  return one;
}

/** A case about one of the buyer's payments, as the server would have opened it (Stage 4, slice 3). */
export function paymentCase(about: FakePayment, problem: string, more: Partial<FakeCase> = {}): FakeCase {
  const { variant, branch } = paymentBody(about).for;
  return supportCase(null, {
    kind: "payment_problem",
    payment: {
      payment_id: about.id,
      reference: about.reference,
      problem,
      product_title: variant.title,
      branch,
      simulated: about.simulated,
      awaiting_recovery: false,
      ...PAYMENT_SENTINELS,
    },
    ...more,
  });
}
/** The case a payment leads to: one that isn't resolved, or whose refund waits for the shop's money; the one about the
 * shop, when there are two (FQ130). */
const caseOfPayment = (paymentId: string) => {
  const theirs = world.cases.filter(
    ({ payment, state }) => payment?.payment_id === paymentId && (state !== "resolved" || payment.awaiting_recovery),
  );
  return theirs.find((one) => isWithShop(one.payment?.problem)) ?? theirs[0];
};

/** An evidence upload the case may take: the buyer's own, for a case, ready, in no other case. */
function evidenceRefusal(ids: readonly string[]): Response | null {
  const param = "photo_upload_ids";
  for (const id of ids) {
    const upload = world.uploads.get(id);
    if (upload?.purpose !== "case_evidence" || world.cases.some((one) => one.evidence.includes(id)))
      return refusal(404, "NOT_FOUND", { param });
    if (upload.status !== "ready") return refusal(409, "MEDIA_NOT_READY", { param });
  }
  return null;
}

function casesAnswer(method: string, path: string, query: URLSearchParams, body: unknown): Response | null {
  if (method === "GET" && path === "/v1/me/support-cases") {
    // Those still open first, then the last changed first; a page of 20 unless asked otherwise.
    const items = [...world.cases]
      .reverse()
      .sort(
        (a, b) =>
          Number(a.state === "resolved") - Number(b.state === "resolved") ||
          Date.parse(b.updated_at) - Date.parse(a.updated_at),
      )
      .slice(0, Number(query.get("limit") ?? 20))
      .map(({ id, reference, kind, state, subject, payment, on_hold, opened_at, updated_at }) => ({
        id,
        reference,
        kind,
        state,
        ...(subject ? { subject } : {}),
        ...(payment ? { payment } : {}),
        on_hold,
        opened_at,
        updated_at,
      }));
    return json(200, { items, server_time: world.intentTime });
  }
  const sent = (body ?? {}) as Record<string, unknown>;
  const photos = Array.isArray(sent.photo_upload_ids) ? (sent.photo_upload_ids as string[]) : [];
  const words = (value: unknown) =>
    typeof value === "string" && /^\S(?:[\s\S]*\S)?$/u.test(value) && value.length <= 1000;
  if (method === "POST" && path === "/v1/support-cases") {
    const { kind, subject } = sent as { kind: string; subject?: { type: string; id: string } };
    if (!words(sent.statement)) return refusal(422, "INVALID_REQUEST", { param: "statement" });
    // Stage 4, slice 3: about a payment of theirs, and one of what may be wrong with it now.
    if (kind === "payment_problem") {
      const { payment } = sent as { payment?: { payment_id: string; problem: string } };
      if (!payment || subject) return refusal(422, "INVALID_REQUEST", { param: "payment" });
      const paid = world.payments.find((one) => one.id === payment.payment_id && !one.other);
      if (!paid) return refusal(404, "NOT_FOUND", { param: "payment" });
      const refused = evidenceRefusal(photos);
      if (refused) return refused;
      if (!problemsOf(paid).includes(payment.problem)) return refusal(409, "STATE_CONFLICT");
      const statement = sent.statement as string;
      const history = [
        {
          kind: "opened",
          at: world.intentTime,
          text: statement,
          ...(photos.length > 0 ? { photos: photos.length } : {}),
        },
      ];
      return json(201, servedCase(paymentCase(paid, payment.problem, { statement, evidence: photos, history })));
    }
    // Slice 10b: a case about a request of theirs, or about nothing in particular.
    if (subject === undefined || subject.type === "intent") {
      const asked = subject ? world.intents.find((one) => one.id === subject.id) : null;
      if (asked === undefined) return refusal(404, "NOT_FOUND", { param: "subject" });
      const refused = evidenceRefusal(photos);
      if (refused?.status === 404) return refused;
      if (kind !== "other") return refusal(422, "INVALID_REQUEST", { param: "subject" });
      if (refused) return refused;
      if (asked && world.cases.some((one) => one.subject?.id === asked.id && one.state !== "resolved"))
        return refusal(409, "STATE_CONFLICT");
      const statement = sent.statement as string;
      const history = [
        {
          kind: "opened",
          at: world.intentTime,
          text: statement,
          ...(photos.length > 0 ? { photos: photos.length } : {}),
        },
      ];
      return json(201, servedCase(supportCase(asked, { statement, evidence: photos, history })));
    }
    const about = world.reservations.find((one) =>
      subject.type === "purchase" ? one.purchase_id === subject.id : one.id === subject.id,
    );
    if (!about) return refusal(404, "NOT_FOUND", { param: "subject" });
    const refused = evidenceRefusal(photos);
    if (refused?.status === 404) return refused;
    if (kind !== (subject.type === "purchase" ? "purchase_problem" : "pickup_problem"))
      return refusal(422, "INVALID_REQUEST", { param: "subject" });
    if (refused) return refused;
    const theirs = world.cases.filter((one) => one.subject?.id === subject.id);
    const state = servedReservation(about).state;
    if (
      subject.type === "purchase"
        ? state !== "collected" || theirs.some((one) => one.state !== "resolved")
        : state !== "reserved" || about.on_hold
    )
      return refusal(409, "STATE_CONFLICT");
    const made = supportCase(about, {
      kind,
      statement: sent.statement as string,
      evidence: photos,
      on_hold: subject.type === "reservation",
      history: [
        {
          kind: "opened",
          at: world.intentTime,
          text: sent.statement as string,
          ...(photos.length > 0 ? { photos: photos.length } : {}),
        },
      ],
    });
    if (made.subject) made.subject = { ...made.subject, type: subject.type, id: subject.id };
    return json(201, servedCase(made));
  }
  const one = /^\/v1\/support-cases\/([^/]+)(\/messages|\/appeal)?$/u.exec(path);
  if (!one) return null;
  const found = world.cases.find((it) => it.id === one[1]);
  if (!found) return refusal(404, "NOT_FOUND");
  if (method === "GET" && one[2] === undefined) return json(200, servedCase(found));
  if (method !== "POST") return null;
  if (one[2] === "/messages") {
    if (sent.text !== undefined && !words(sent.text)) return refusal(422, "INVALID_REQUEST", { param: "text" });
    if (sent.text === undefined && photos.length === 0) return refusal(422, "INVALID_REQUEST", { param: "text" });
    const refused = evidenceRefusal(photos);
    if (refused) return refused;
    if (found.state === "resolved") return refusal(409, "STATE_CONFLICT");
    found.evidence = [...found.evidence, ...photos];
    found.history = [
      ...found.history,
      {
        kind: sent.text === undefined ? "evidence_added" : "buyer_message",
        at: world.intentTime,
        ...(sent.text === undefined ? {} : { text: sent.text as string }),
        ...(photos.length > 0 ? { photos: photos.length } : {}),
      },
    ];
  } else {
    if (!words(sent.statement)) return refusal(422, "INVALID_REQUEST", { param: "statement" });
    if (found.state !== "resolved" || found.appeal) return refusal(409, "STATE_CONFLICT");
    found.state = "appealed";
    found.appeal = { statement: sent.statement, sent_at: world.intentTime };
    found.history = [...found.history, { kind: "appealed", at: world.intentTime, text: sent.statement as string }];
  }
  found.updated_at = world.intentTime;
  return json(201, servedCase(found));
}

// Slice 6c (B09, M06): the private threads (the api lane's PR #158; docs/plans/stage-2-threads.md).

/** What a thread or a message must never show, planted in every answer about one (FQ48, T9). */
export const THREAD_SENTINELS = { name: "Prénom-sentinelle-6c", phone: "+22670112233", staff: "Vendeur-sentinelle" };

export type FakeMessage = { id: string; author: "buyer" | "branch"; body: string; hidden: boolean; sent_at: string };
export type FakeThread = {
  id: string;
  intent_id: string;
  branch: Branch["ref"];
  state: "open" | "read_only";
  created_at: string;
  /** Oldest first, as sent. */
  messages: FakeMessage[];
};

/** A report as the server keeps it: the side that reported, never told to the author (spec §19). */
export type FakeReport = {
  id: string;
  thread_id: string;
  message_id: string;
  side: "buyer" | "branch";
  reason: string;
  note?: string;
};

/** A request's report as the server keeps it: the branch's, never told to the buyer (spec §19). */
export type FakeIntentReport = { id: string; branch_id: string; intent_id: string; reason: string; note?: string };

const REPORT_REASONS = ["prohibited", "contact_details", "abusive", "spam", "other"];

/** The request's thread with a branch, if one is open. */
export const threadOf = (intentId: string, branchId: string) =>
  world.threads.find((one) => one.intent_id === intentId && one.branch.id === branchId);

/** A thread the test starts with, its messages given oldest first. */
export function thread(
  intentId: string,
  branch: Branch["ref"],
  messages: Partial<FakeMessage>[] = [],
  more: Partial<FakeThread> = {},
): FakeThread {
  const made: FakeThread = {
    id: `thr_${String(world.threads.length + 1)}`,
    intent_id: intentId,
    branch,
    state: "open",
    created_at: "2026-12-08T09:30:00.000Z",
    messages: [],
    ...more,
  };
  world.threads.push(made);
  for (const message of messages) addMessage(made, message.author ?? "buyer", message.body ?? "", message);
  return made;
}

let sentCount = 0;

function addMessage(into: FakeThread, author: "buyer" | "branch", body: string, more: Partial<FakeMessage> = {}) {
  sentCount += 1;
  const message: FakeMessage = {
    id: `msg_${String(sentCount)}`,
    author,
    body,
    hidden: false,
    sent_at: `2026-12-08T10:${String(sentCount % 60).padStart(2, "0")}:00.000Z`,
    ...more,
  };
  into.messages.push(message);
  return message;
}

/** A thread as the server answers it: its branch and state, and, planted, what it must never show. */
const threadBody = (one: FakeThread) => {
  const last = one.messages.at(-1);
  return {
    id: one.id,
    intent_id: one.intent_id,
    branch: one.branch,
    state: one.state,
    ...(last ? { last_message_at: last.sent_at } : {}),
    created_at: one.created_at,
    buyer: { display_name: THREAD_SENTINELS.name, phone: THREAD_SENTINELS.phone },
  };
};

/** A message as the server answers it: a hidden one with an empty body on both sides (spec §19). */
const messageBody = (message: FakeMessage) => ({
  ...message,
  body: message.hidden ? "" : message.body,
  sent_by: { display_name: message.author === "buyer" ? THREAD_SENTINELS.name : THREAD_SENTINELS.staff },
  phone: THREAD_SENTINELS.phone,
});

/** An open or reused thread, and the 201 both answer with. */
function openThread(intentId: string, branch: Branch["ref"]): Response {
  const there = threadOf(intentId, branch.id);
  if (there) return json(201, threadBody(there));
  const made = thread(intentId, branch, [], { created_at: "2026-12-08T09:50:00.000Z" });
  return json(201, threadBody(made));
}

/** Who sends: staff name the thread's branch and need `answer_requests` there; the buyer names none. */
function threadAuthor(into: FakeThread, branchId: unknown): Response | "buyer" | "branch" {
  if (branchId === undefined) return "buyer";
  if (branchId !== into.branch.id) return refusal(404, "NOT_FOUND");
  const access = accessAt(into.branch.id);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("answer_requests")) return refusal(403, "FORBIDDEN");
  return "branch";
}

function threadsAnswer(method: string, path: string, query: URLSearchParams, body: unknown): Response | null {
  const fromOffer = /^\/v1\/offers\/([^/]+)\/threads$/.exec(path);
  if (method === "POST" && fromOffer) {
    // The buyer asks an offer's shop: one above the budget, or not theirs, isn't there (T7, T8).
    const shown = shownOffer(fromOffer[1] ?? "");
    if (!shown) return refusal(404, "NOT_FOUND");
    if (shown.intent.state !== "active") return refusal(409, "STATE_CONFLICT");
    return openThread(shown.intent.id, shown.offer.branch as Branch["ref"]);
  }
  const fromLead = /^\/v1\/intents\/([^/]+)\/threads$/.exec(path);
  if (method === "GET" && fromLead) {
    // Part 6d, part 2 (listIntentThreads): for the request's buyer alone (every request here is the
    // signed-in buyer's; another's is NOT_FOUND, T7), the newest message first, a thread with none by
    // when it opened, then its id.
    const intent = world.intents.find((each) => each.id === fromLead[1]);
    if (!intent) return refusal(404, "NOT_FOUND");
    const latest = (one: FakeThread) => one.messages.at(-1)?.sent_at ?? one.created_at;
    const items = world.threads
      .filter((one) => one.intent_id === intent.id)
      .sort((a, b) => latest(b).localeCompare(latest(a)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map(threadBody);
    return json(200, { items });
  }
  if (method === "POST" && fromLead) {
    const branchId = (body as { branch_id?: string } | undefined)?.branch_id ?? "";
    const access = accessAt(branchId);
    const lead = leadAt(branchId, fromLead[1] ?? "");
    if (!access || !lead) return refusal(404, "NOT_FOUND");
    if (!access.capabilities.includes("answer_requests")) return refusal(403, "FORBIDDEN");
    // As the api lane's `standing` says: a request no longer open to the branch is STATE_CONFLICT for
    // one that offered on it, NOT_FOUND for any other (T7).
    if (!leadOpen(lead)) return lead.offers.length > 0 ? refusal(409, "STATE_CONFLICT") : refusal(404, "NOT_FOUND");
    return openThread(lead.id, lead.branch);
  }
  const leadReports = /^\/v1\/branches\/([^/]+)\/leads\/([^/]+)\/reports$/.exec(path);
  if (method === "POST" && leadReports) return intentReportAnswer(leadReports[1] ?? "", leadReports[2] ?? "", body);
  const reports = /^\/v1\/threads\/([^/]+)\/messages\/([^/]+)\/reports$/.exec(path);
  if (method === "POST" && reports) return reportAnswer(reports[1] ?? "", reports[2] ?? "", body);
  const messages = /^\/v1\/threads\/([^/]+)\/messages$/.exec(path);
  if (!messages) return null;
  const one = world.threads.find((each) => each.id === messages[1]);
  if (!one) return refusal(404, "NOT_FOUND");
  if (method === "GET") {
    const newest = [...one.messages].reverse().map(messageBody);
    return json(200, { thread: threadBody(one), ...paged(newest, query), server_time: world.intentTime });
  }
  if (method !== "POST") return null;
  const sent = body as { body?: string; branch_id?: string } | undefined;
  const author = threadAuthor(one, sent?.branch_id);
  if (author instanceof Response) return author;
  if (one.state === "read_only") return refusal(409, "STATE_CONFLICT");
  const text = sent?.body ?? "";
  if (text.trim() === "" || text.length > 1000) return refusal(422, "INVALID_REQUEST", { param: "body" });
  return json(201, messageBody(addMessage(one, author, text)));
}

/** Part 6d: reportThreadMessage, for the thread's other side (the api lane's services/api/src/threads.ts):
 * staff name the branch and need `answer_requests`; a message of one's own side is FORBIDDEN; a
 * read-only thread may be reported. Its receipt carries, planted, what the app must never keep. */
function reportAnswer(threadId: string, messageId: string, body: unknown): Response {
  const one = world.threads.find((each) => each.id === threadId);
  if (!one) return refusal(404, "NOT_FOUND");
  const asked = body as { reason?: string; note?: string; branch_id?: string } | undefined;
  const side = threadAuthor(one, asked?.branch_id);
  if (side instanceof Response) return side;
  const message = one.messages.find((each) => each.id === messageId);
  if (!message) return refusal(404, "NOT_FOUND");
  if (message.author === side) return refusal(403, "FORBIDDEN");
  const reason = asked?.reason ?? "";
  if (!REPORT_REASONS.includes(reason)) return refusal(422, "INVALID_REQUEST", { param: "reason" });
  if (asked?.note !== undefined && (asked.note.length > 500 || asked.note.trim() === ""))
    return refusal(422, "INVALID_REQUEST", { param: "note" });
  const report: FakeReport = {
    id: `rpt_${String(world.reports.length + 1)}`,
    thread_id: one.id,
    message_id: message.id,
    side,
    reason,
    ...(asked?.note === undefined ? {} : { note: asked.note }),
  };
  world.reports.push(report);
  return json(201, {
    id: report.id,
    received_at: world.intentTime,
    reported_by: { display_name: THREAD_SENTINELS.name, phone: THREAD_SENTINELS.phone },
    note: THREAD_SENTINELS.staff,
  });
}

/** M05: reportIntent, for a branch the request is open to (the api lane's services/api/src/leads.ts): an
 * ended, expired or paused one answers NOT_FOUND; `not_relevant` takes no note and is kept once per branch
 * and request (FQ102). Its receipt carries, planted, what the app must never keep. */
function intentReportAnswer(branchId: string, intentId: string, body: unknown): Response {
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("answer_requests")) return refusal(403, "FORBIDDEN");
  const lead = leadAt(branchId, intentId);
  if (!lead || !leadOpen(lead)) return refusal(404, "NOT_FOUND");
  const { reason = "", note } = body as { reason?: string; note?: string };
  if (reason !== "not_relevant" && !REPORT_REASONS.includes(reason))
    return refusal(422, "INVALID_REQUEST", { param: "reason" });
  if (note !== undefined && (reason === "not_relevant" || note.length > 500 || note.trim() === ""))
    return refusal(422, "INVALID_REQUEST", { param: "note" });
  const first = world.intentReports.find(
    (one) =>
      reason === "not_relevant" && one.reason === reason && one.branch_id === branchId && one.intent_id === intentId,
  );
  const kept = first ?? {
    id: `rpt_i${String(world.intentReports.length + 1)}`,
    branch_id: branchId,
    intent_id: intentId,
    reason,
    ...(note === undefined ? {} : { note }),
  };
  if (!first) world.intentReports.push(kept);
  return json(201, { id: kept.id, received_at: world.intentTime, ...planted });
}

/** What the server would never send a shop, planted in every lead the fake answers (T8). */
const planted = {
  max_total_xof: LEAD_SENTINELS.budget,
  buyer: { display_name: LEAD_SENTINELS.name, phone: LEAD_SENTINELS.phone },
};

/** The planted values inside a lead's zone, requirements and matches too, so the app's whitelists
 * are proven at every depth (T9). */
const nestedPlanted = (lead: FakeLead) => ({
  zone: { ...lead.zone, ...planted },
  requirements: lead.requirements.map((one) => ({ ...one, ...planted })),
  matches: lead.matches.map((one) => ({ ...one, ...planted, variant: { ...one.variant, ...planted } })),
});

/** What an offer's terms say, as `createOffer` and `reviseOffer` send them. */
type SentTerms = {
  intent_revision: number;
  quantity: number;
  unit_price_xof: number;
  fees: { label: string; amount_xof: number }[];
  valid_until: string;
  warranty_months: number;
  note?: string;
  photo_upload_ids?: string[];
};

/** The lead a branch holds, by its id. */
const leadAt = (branchId: string, intentId: string) => world.leads.get(branchId)?.find((one) => one.id === intentId);

/** Whether a lead takes an offer now: open and not past its expiry by the server's time (T1). */
const leadOpen = (lead: FakeLead) => lead.state === "open" && lead.expires_at > LEAD_TIME;

/** The terms' own refusals, as the server checks them after the lead's state (the api lane's PR #156). */
function termsRefused(lead: FakeLead, sent: SentTerms): Response | null {
  if (sent.intent_revision < lead.revision) return refusal(409, "OFFER_STALE");
  if (sent.quantity !== lead.quantity) return refusal(422, "INVALID_REQUEST", { param: "quantity" });
  if (lead.warranty === "required" && sent.warranty_months === 0)
    return refusal(422, "INVALID_REQUEST", { param: "warranty_months" });
  if (sent.valid_until <= LEAD_TIME || sent.valid_until > lead.expires_at)
    return refusal(422, "INVALID_REQUEST", { param: "valid_until" });
  const fees = sent.fees.reduce((sum, fee) => sum + fee.amount_xof, 0);
  if (sent.unit_price_xof * sent.quantity + fees > 1_000_000_000)
    return refusal(422, "INVALID_REQUEST", { param: "unit_price_xof" });
  return null;
}

/** An offer's terms written onto it, its total the server's. */
function writeTerms(offer: FakeOffer, sent: SentTerms) {
  const fees = sent.fees.reduce((sum, fee) => sum + fee.amount_xof, 0);
  Object.assign(offer, {
    intent_revision: sent.intent_revision,
    quantity: sent.quantity,
    unit_price_xof: sent.unit_price_xof,
    fees: sent.fees,
    total_xof: sent.unit_price_xof * sent.quantity + fees,
    valid_until: sent.valid_until,
    warranty_months: sent.warranty_months,
    photo_ids: sent.photo_upload_ids ?? [],
    server_time: LEAD_TIME,
  });
}

/** Names the offer's version and state in its lead. */
function tellLead(offer: FakeOffer) {
  for (const leads of world.leads.values())
    for (const lead of leads)
      if (lead.id === offer.intent_id)
        lead.offers = lead.offers.map((one) =>
          one.id === offer.id ? { id: offer.id, version: offer.version, state: offer.state } : one,
        );
}

/** Slice 6a (M06): `createOffer`, `reviseOffer` and `withdrawOffer`, answered alike whatever the
 * buyer's budget (T8), each answer planted with what a shop must never be shown. */
function offersAnswer(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  if (method !== "POST") return null;
  const created = /^\/v1\/intents\/([^/]+)\/offers$/.exec(path);
  if (created) {
    const sent = body as SentTerms & { branch_id: string; registration_id: string };
    const access = accessAt(sent.branch_id);
    if (!access) return refusal(404, "NOT_FOUND", { param: "branch_id" });
    if (!access.capabilities.includes("answer_requests")) return refusal(403, "FORBIDDEN");
    const lead = leadAt(sent.branch_id, created[1] ?? "");
    if (!lead) return refusal(404, "NOT_FOUND");
    if (!leadOpen(lead)) return lead.offers.length > 0 ? refusal(409, "STATE_CONFLICT") : refusal(404, "NOT_FOUND");
    const match = lead.matches.find((one) => one.registration_id === sent.registration_id);
    if (!match) return refusal(422, "INVALID_REQUEST", { param: "registration_id" });
    if (
      [...world.offerRegistrations.entries()].some(
        ([offerId, registration]) =>
          registration === sent.registration_id && world.offers.get(offerId)?.intent_id === lead.id,
      )
    )
      return refusal(409, "STATE_CONFLICT");
    const refused =
      termsRefused(lead, sent) ??
      uploadRefused(sent.photo_upload_ids ?? [], access.branch.merchant_id, "offer_photo", "photo_upload_ids");
    if (refused) return refused;
    const offer: FakeOffer = {
      id: `off_${String(world.offers.size + 1)}`,
      version: 1,
      intent_id: lead.id,
      branch: lead.branch,
      product: {
        variant: match.variant,
        catalog_version: 1,
        condition: match.condition,
        alternative: match.alternative,
      },
      state: "sent",
      sent_at: LEAD_TIME,
    };
    writeTerms(offer, sent);
    world.offers.set(offer.id, offer);
    world.offerRegistrations.set(offer.id, sent.registration_id);
    lead.offers = [...lead.offers, { id: offer.id, version: 1, state: "sent" }];
    return json(201, { ...offer, ...planted });
  }
  const command = /^\/v1\/branches\/([^/]+)\/offers\/([^/]+)\/(revisions|withdrawal)$/.exec(path);
  if (!command) return null;
  const [, branchId = "", offerId = "", what] = command;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("answer_requests")) return refusal(403, "FORBIDDEN");
  const offer = world.offers.get(offerId);
  if (!offer || offer.branch.id !== branchId) return refusal(404, "NOT_FOUND");
  if (ifMatch !== `"${String(offer.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: offer.version });
  if (what === "withdrawal") {
    if (
      offer.state === "reserved" ||
      offer.state === "withdrawn" ||
      offer.state === "declined" ||
      offer.state === "ended"
    )
      return refusal(409, "STATE_CONFLICT");
    offer.version += 1;
    offer.state = "withdrawn";
    offer.server_time = LEAD_TIME;
    tellLead(offer);
    return json(201, { ...offer, ...planted });
  }
  const sent = body as SentTerms;
  const lead = leadAt(branchId, String(offer.intent_id));
  if (!lead || !leadOpen(lead) || ["withdrawn", "declined", "reserved", "ended"].includes(offer.state))
    return refusal(409, "STATE_CONFLICT");
  const kept = offer.photo_ids as string[];
  const fresh = (sent.photo_upload_ids ?? []).filter((one) => !kept.includes(one));
  const refused =
    termsRefused(lead, sent) ?? uploadRefused(fresh, access.branch.merchant_id, "offer_photo", "photo_upload_ids");
  if (refused) return refused;
  writeTerms(offer, sent);
  offer.version += 1;
  offer.state = "sent";
  tellLead(offer);
  return json(201, { ...offer, ...planted });
}

/** `getBranchDashboard` (M04; the api lane's services/api/src/dashboard.ts): the branch's counts from
 * its rows here, each only for a capability the caller holds there and absent otherwise (T20); anyone
 * not of the branch, NOT_FOUND (T7). What it would never send is planted beside them (T8). */
function dashboardAnswer(method: string, path: string): Response | null {
  const branchId = /^\/v1\/branches\/([^/]+)\/dashboard$/.exec(path)?.[1];
  if (method !== "GET" || branchId === undefined) return null;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  const may = (capability: string) => access.capabilities.includes(capability);
  const purchases = world.reservations
    .filter((one) => (one.branch as { id: string }).id === branchId)
    .filter((one) => purchaseStateOf(one) === "ready");
  const leads = (world.leads.get(branchId) ?? []).filter(leadOpen);
  const offers = [...world.offers.values()].filter((offer) => offer.branch.id === branchId);
  return json(200, {
    branch: access.branch,
    ...(may("confirm_pickups")
      ? {
          pickups_due: purchases.filter((one) => !one.on_hold).length,
          on_hold: purchases.filter((one) => one.on_hold).length,
        }
      : {}),
    ...(may("adjust_stock")
      ? { stock_exceptions: (world.stock.get(branchId) ?? []).filter((line) => line.counts.uncovered).length }
      : {}),
    ...(may("answer_requests")
      ? {
          unanswered_leads: leads.filter((lead) => lead.offers.length === 0).length,
          offers_to_reconfirm: offers.filter((offer) => offer.state === "to_reconfirm").length,
        }
      : {}),
    // None while the branch's prices reach no buyer, whoever reads it.
    ...(may("confirm_prices") && !world.hiddenPrices.has(branchId)
      ? {
          prices_to_confirm: (world.prices.get(branchId) ?? [])
            .map(priceLine)
            .filter(
              (line) =>
                line.availability === "in_stock" &&
                (line.not_current_reason === "expired" || line.not_current_reason === "withdrawn"),
            ).length,
          price_inquiries: (world.askers.get(branchId) ?? []).filter((one) => askedPackRow(branchId, one).waiting > 0)
            .length,
        }
      : {}),
    ...(readsShopCases(access.capabilities)
      ? { case_questions: shopCasesOf(branchId, access.capabilities).filter((one) => one.question?.waits).length }
      : {}),
    server_time: world.intentTime,
    ...planted,
  });
}

// Stage 3, slice 3 (M08): a branch's price list and its confirmation, as the contract describes them
// (`listBranchPrices`, `confirmBranchPrices`) and services/api serves them: the lines by title, whether
// each counts judged at the server's time (T2), a row at another version refused alone with the line as
// it is now, and nothing written while the branch's prices reach no buyer.
export type FakePrice = {
  entry: Entry;
  version: number;
  availability?: "in_stock" | "unavailable";
  amount_xof?: number;
  confirmed_at?: string;
  withdrawal?: { reason: "different_amount" | "unavailable"; withdrawn_at: string };
  /** Mes produits says it's out of stock; the counted stock has no free unit. */
  outOfStock?: boolean;
  noFreeUnit?: boolean;
};
const dayAfter = (instant: string) => new Date(Date.parse(instant) + DAY_MS).toISOString();

/** A line of the branch's list, as a test sets it up: said in stock at `amount`, at `confirmedAt`, or
 * never priced. */
export function priceAt(
  branchId: string,
  entry: Entry,
  said: { amount: number; confirmedAt: string } | null,
  more: Partial<FakePrice> = {},
): FakePrice {
  const line: FakePrice = {
    entry,
    version: said ? 1 : 0,
    ...(said ? { availability: "in_stock" as const, amount_xof: said.amount, confirmed_at: said.confirmedAt } : {}),
    ...more,
  };
  world.prices.set(branchId, [...(world.prices.get(branchId) ?? []), line]);
  return line;
}

function priceLine(line: FakePrice) {
  const past =
    line.confirmed_at !== undefined && Date.parse(world.priceTime) >= Date.parse(dayAfter(line.confirmed_at));
  const reason = line.outOfStock
    ? "product_unavailable"
    : line.availability === undefined
      ? "never_priced"
      : past
        ? "expired"
        : line.availability === "unavailable"
          ? "unavailable"
          : line.withdrawal
            ? "withdrawn"
            : line.noFreeUnit
              ? "no_free_unit"
              : undefined;
  return {
    variant: cardOfEntry(line.entry),
    version: line.version,
    ...(line.confirmed_at === undefined
      ? {}
      : {
          availability: line.availability,
          amount_xof: line.amount_xof,
          confirmed_at: line.confirmed_at,
          expires_at: dayAfter(line.confirmed_at),
        }),
    current: reason === undefined,
    ...(reason === undefined ? {} : { not_current_reason: reason }),
    ...(line.withdrawal ? { withdrawal: line.withdrawal } : {}),
    ...planted,
  };
}

function pricesAnswer(method: string, path: string, query: URLSearchParams, body: unknown): Response | null {
  const branchId = /^\/v1\/branches\/([^/]+)\/prices$/.exec(path)?.[1];
  if (branchId === undefined) return null;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("confirm_prices")) return refusal(403, "FORBIDDEN");
  const lines = world.prices.get(branchId) ?? [];
  const hidden = world.hiddenPrices.get(branchId);
  if (method === "GET") {
    const listed = [...lines].sort((a, b) => a.entry.title.localeCompare(b.entry.title)).map(priceLine);
    return json(200, {
      branch: access.branch,
      ...(hidden === undefined ? {} : { hidden_reason: hidden }),
      ...paged(listed, query),
      server_time: world.priceTime,
    });
  }
  if (method !== "POST") return null;
  if (hidden !== undefined) return refusal(409, "STATE_CONFLICT");
  const { prices } = body as {
    prices: {
      variant_id: string;
      availability: "in_stock" | "unavailable";
      expected_version: number;
      amount_xof?: number;
    }[];
  };
  const results = prices.map((row) => {
    const line = lines.find((one) => one.entry.id === row.variant_id);
    if (!line) return { outcome: "refused", variant_id: row.variant_id, reason: "not_followed" };
    if (line.version !== row.expected_version)
      return { outcome: "refused", variant_id: row.variant_id, reason: "version_conflict", price: priceLine(line) };
    line.version += 1;
    line.availability = row.availability;
    if (row.amount_xof !== undefined) line.amount_xof = row.amount_xof;
    line.confirmed_at = world.priceTime;
    delete line.withdrawal;
    return { outcome: "confirmed", variant_id: row.variant_id, price: priceLine(line) };
  });
  return json(201, { branch: access.branch, results, server_time: world.priceTime });
}

// Stage 3, slice 4a (B10, B11): the public reads, as the contract describes them (`listDailyProducts`,
// `compareDailyPrices`) and services/api will serve them: each price judged at the server's time (T2), the
// zones asked alone, cheapest first then the latest confirmed, and none for a pack not followed (CAT-07).
/** `units`: the shop's free counted units, so one can be reserved; none left, buyers don't see the price
 * (FQ111). Without it, the shop never counted the pack. */
export type FakeDayPrice = {
  shop: string;
  zone: Place;
  amount: number;
  confirmedAt: string;
  version?: number;
  units?: number;
  details?: {
    id: string;
    note?: string;
    voice?: { seconds: number };
    photos?: Omit<ReturnType<typeof ownPhoto>, "upload_id" | "url_expires_at">[];
  };
};
/** `sellers`: the shops that registered it, which a price request reaches. */
export type FakePack = {
  entry: Entry;
  followed: boolean;
  mergedInto?: string;
  prices: FakeDayPrice[];
  sellers?: { shop: string; zone: Place }[];
};

/** A pack Le Prix du Jour follows, with the prices said for it. */
export function follow(entry: Entry, prices: FakeDayPrice[] = [], more: Partial<FakePack> = {}): FakePack {
  const pack: FakePack = { entry, followed: true, prices, ...more };
  world.packs.push(pack);
  return pack;
}
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/gu, "_");

export const dayPriceId = (pack: FakePack, price: Pick<FakeDayPrice, "shop">) =>
  `qte_${slug(price.shop)}_${slug(pack.entry.id)}`;

function dayPricesOf(pack: FakePack, zones: readonly string[]) {
  const now = Date.parse(world.priceTime);
  return pack.followed
    ? pack.prices
        .filter((one) => zones.includes(one.zone.id) && one.units !== 0)
        .filter((one) => Date.parse(one.confirmedAt) <= now && now < Date.parse(dayAfter(one.confirmedAt)))
        .sort((a, b) => a.amount - b.amount || b.confirmedAt.localeCompare(a.confirmedAt))
        .map((one) => ({
          id: dayPriceId(pack, one),
          version: one.version ?? 1,
          shop: { public_id: slug(one.shop), name: one.shop, zone: one.zone, ...planted },
          amount_xof: one.amount,
          confirmed_at: one.confirmedAt,
          expires_at: dayAfter(one.confirmedAt),
          reservable: (one.units ?? 0) > 0,
          ...(one.details ? { details: one.details } : {}),
          ...planted,
        }))
    : [];
}

export const dayProductOf = (pack: FakePack, prices: ReturnType<typeof dayPricesOf>) => ({
  variant: cardOfEntry(pack.entry),
  shops: prices.length,
  ...(prices[0] ? { lowest: prices[0], counted_until: soonestOf(prices.map((one) => one.expires_at)) } : {}),
  ...planted,
});

function dayAnswer(method: string, path: string, query: URLSearchParams): Response | null {
  const route = /^\/v1\/daily-prices(?:\/([^/]+))?$/.exec(path);
  if (method !== "GET" || !route) return null;
  const zones = query.getAll("zone_id");
  if (zones.length === 0) return refusal(422, "INVALID_REQUEST", { param: "zone_id" });
  if (route[1] === undefined) {
    const items = world.packs
      .filter((pack) => pack.followed)
      .map((pack) => ({ pack, prices: dayPricesOf(pack, zones) }))
      .sort(
        (a, b) =>
          Number(b.prices.length > 0) - Number(a.prices.length > 0) ||
          a.pack.entry.title.localeCompare(b.pack.entry.title, "fr"),
      )
      .map(({ pack, prices }) => dayProductOf(pack, prices));
    return json(200, {
      ...paged(items, query),
      server_time: world.priceTime,
      words_served: world.dayGuide.on,
      voice_served: world.dayGuide.on && world.voice.on,
    });
  }
  const pack = world.packs.find((one) => one.entry.id === decodeURIComponent(route[1] ?? ""));
  if (!pack) return refusal(404, "NOT_FOUND");
  const prices = dayPricesOf(pack, zones);
  const [first] = prices;
  return json(200, {
    variant: cardOfEntry(pack.entry),
    images: pack.entry.images,
    variant_version: 1,
    followed: pack.followed,
    ...(pack.mergedInto === undefined ? {} : { merged_into: { id: pack.mergedInto } }),
    shops: prices.length,
    ...(prices.length > 0 ? { counted_until: soonestOf(prices.map((one) => one.expires_at)) } : {}),
    ...(first
      ? { range: { lowest_xof: first.amount_xof, highest_xof: prices.at(-1)?.amount_xof ?? first.amount_xof } }
      : {}),
    prices: prices.slice(0, 100),
    server_time: world.priceTime,
    ...planted,
  });
}

// ADR-094 (B05): what shops list for a search, as the contract describes it (`searchListedProducts`): the same prices as
// Le Prix du Jour's, in the zones asked, at the buyer's price or below, cheapest first; those above it only counted, with
// their lowest total; what a request could name only when nothing's found. New goods alone (FQ108).
type ListedSent = {
  what: { type: "words"; words: string } | { type: "entry"; entry_id: string; requirements?: unknown[] };
  quantity: number;
  max_total_xof?: number;
  zone_ids: string[];
};
function listedAnswer(method: string, path: string, body: unknown): Response | null {
  if (method !== "POST" || path !== "/v1/listed-product-searches") return null;
  const sent = body as ListedSent;
  const { what } = sent;
  if (what.type === "words" && (what.words.trim() === "" || what.words.length > 100))
    return refusal(422, "INVALID_REQUEST", { param: "words" });
  if (!Number.isInteger(sent.quantity) || sent.quantity < 1 || sent.quantity > 1000)
    return refusal(422, "INVALID_REQUEST", { param: "quantity" });
  if (sent.zone_ids.length === 0 || sent.zone_ids.length > 200)
    return refusal(422, "INVALID_REQUEST", { param: "zone_ids" });
  const words = what.type === "words" ? fold(what.words).split(/\s+/).filter(Boolean) : [];
  const named = (one: Entry | Family) =>
    what.type === "words"
      ? words.every((word) => fold(one.title).includes(word))
      : one.id === what.entry_id || (one.kind === "variant" && one.family.id === what.entry_id);
  const all = world.packs
    .filter((pack) => named(pack.entry))
    .flatMap((pack) =>
      dayPricesOf(pack, sent.zone_ids).map((price) => ({
        variant: cardOfEntry(pack.entry),
        price,
        total_xof: price.amount_xof * sent.quantity,
        ...planted,
      })),
    )
    .sort((a, b) => a.total_xof - b.total_xof || b.price.confirmed_at.localeCompare(a.price.confirmed_at));
  const most = sent.max_total_xof ?? Infinity;
  const items = all.filter((one) => one.total_xof <= most);
  const above = all.filter((one) => one.total_xof > most);
  // What a request could name: for a product, itself; for words, the products listed above the price first, each after its
  // family when the words name that too, then what else they find.
  const known: (Entry | Family)[] = [...world.families, ...world.entries].filter(
    (one) => one.status === "published" && (what.type === "words" ? named(one) : one.id === what.entry_id),
  );
  const rank = (one: Entry | Family) => {
    const at = above.findIndex(({ variant }) =>
      one.kind === "variant"
        ? variant.id === one.id
        : world.entries.some((entry) => entry.id === variant.id && entry.family.id === one.id),
    );
    return at === -1 ? above.length : at;
  };
  known.sort((a, b) => rank(a) - rank(b));
  return json(200, {
    items: items.slice(0, 50),
    count: items.length,
    ...(above[0] ? { above: { count: above.length, lowest_total_xof: above[0].total_xof } } : {}),
    in_catalog: known.length > 0,
    matches: items.length > 0 ? [] : known.slice(0, 5).map((one) => ({ ...one, images: undefined })),
    ...(all.length > 0 ? { counted_until: soonestOf(all.map((one) => one.price.expires_at)) } : {}),
    server_time: world.priceTime,
  });
}

// Stage 7, slice 2 (B15, B33, B34): Plans d'achat, as the contract describes them (`listBuyingPlans`, `getBuyingPlan`,
// `listBuyingPlanProposals` and the same under `/v1/me`): a read anyone may make says nothing of who asks (T9).
export type FakeWanted = {
  id: string;
  title: string;
  /** The brand of an exact variant; a family without it. */
  brand?: string;
  details: object[];
  condition: "new" | "used" | "either";
  desired: number;
  creator?: string;
  interested: number;
  zones: Place[];
  state: "open" | "closed" | "removed";
  takes?: boolean;
  startedAt: string;
  endsAt: string;
  /** The reader's part in it, and their zones for it. */
  role?: "creator" | "member";
  mine?: Place[];
  /** The catalogue's entry it's for; one of its own without it. */
  entryId?: string;
  /** Its zones closed since. */
  closedZones?: Place[];
  /** Of what's theirs in it (`If-Match`). */
  version: number;
  /** When a shop last answered it, in a zone of theirs. */
  answeredAt?: string;
  /** The Plans d'offre that answer it, in the order the shops answered. */
  offers: FakePlan[];
  /** The variants a shop sells that are what it wants, as the server's predicate says (T65). */
  fits?: string[];
  /** How many can collect in each zone, by its id: everyone without it. */
  inZone?: Record<string, number>;
  /** The shops' own plans that answer it, by id (`world.planDesk`), and when. */
  answers?: { campaign_id: string; answered_at: string }[];
};
/** Ben's television, which 46 people want in Gounghin and Pissy. */
export function wanted(more: Partial<FakeWanted> = {}): FakeWanted {
  const n = world.wanted.length + 1;
  const plan: FakeWanted = {
    id: `pa_${String(n)}`,
    title: "Téléviseur 43 pouces",
    details: [{ type: "boolean", key: "wifi", label: "Wi-Fi", display: "Oui", value: true }],
    condition: "new",
    desired: 110_000,
    creator: "Ben",
    interested: 46,
    zones: [gounghin, pissy],
    state: "open",
    startedAt: `2026-12-0${String(Math.max(1, 8 - n))}T09:20:00.000Z`,
    endsAt: "2026-12-31T09:20:00.000Z",
    version: 1,
    offers: [],
    ...more,
  };
  world.wanted.push(plan);
  return plan;
}
const offersOf = (plan: FakeWanted) => plan.offers.filter((one) => ["open", "scheduled"].includes(planStateOf(one)));
const wantedState = (plan: FakeWanted) =>
  plan.state === "open" && Date.parse(world.priceTime) >= Date.parse(plan.endsAt) ? "closed" : plan.state;
const wantedLine = (plan: FakeWanted) => ({
  id: plan.id,
  state: wantedState(plan),
  product: {
    kind: plan.brand ? "variant" : "family",
    entry_id: plan.entryId ?? `prd_${plan.id}`,
    version: 1,
    title: plan.title,
    ...(plan.brand ? { brand: plan.brand } : {}),
    ...plantedInPlan,
  },
  details: plan.details.map((one) => ({ ...one, ...plantedInPlan })),
  condition: plan.condition,
  desired_xof: plan.desired,
  ...(plan.creator ? { creator_name: plan.creator } : {}),
  interested: plan.interested,
  proposals: offersOf(plan).length,
  takes_members: wantedState(plan) === "open" && plan.takes !== false,
  ends_at: plan.endsAt,
  ...(wantedState(plan) === "open" ? {} : { ended_at: world.priceTime }),
  ...plantedInPlan,
});
const wantedBody = (plan: FakeWanted) => ({
  ...wantedLine(plan),
  zones: plan.zones.map((zone) => ({ ...zone, ...planted })),
  server_time: world.priceTime,
});

const myWantedBody = (plan: FakeWanted) => ({
  plan: wantedBody(plan),
  ...(plan.role
    ? {
        role: plan.role,
        zones: (plan.mine ?? plan.zones)
          .filter(({ id }) => plan.zones.some((zone) => zone.id === id))
          .map((zone) => ({ ...zone, ...plantedInPlan })),
      }
    : {}),
  version: plan.version,
});

/** `setBuyingPlanMembership` and `leaveBuyingPlan`: by the version of what's theirs, without a key. */
function membershipAnswer(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  const encoded = /^\/v1\/buying-plans\/([^/]+)\/membership$/.exec(path)?.[1];
  if (encoded === undefined || (method !== "PUT" && method !== "DELETE")) return null;
  const plan = world.wanted.find((one) => one.id === decodeURIComponent(encoded));
  if (!plan || (plan.state === "removed" && !plan.role)) return refusal(404, "NOT_FOUND");
  if (plan.role === "creator") return refusal(409, "STATE_CONFLICT");
  const stale = ifMatch !== `"${String(plan.version)}"`;
  const conflict = () => refusal(409, "VERSION_CONFLICT", { current_version: plan.version });
  if (method === "DELETE") {
    if (plan.role) {
      if (stale) return conflict();
      delete plan.role;
      delete plan.mine;
      plan.version += 1;
      plan.interested -= 1;
    }
    return new Response(null, { status: 204 });
  }
  const ids = (body as { zone_ids: string[] }).zone_ids;
  if (ids.length === 0 || new Set(ids).size !== ids.length)
    return refusal(422, "INVALID_REQUEST", { param: "zone_ids" });
  // As the server: one that never was the plan's is refused before its version, one closed since after it.
  const ever = [...plan.zones, ...(plan.closedZones ?? [])];
  if (ids.some((id) => !ever.some((zone) => zone.id === id)))
    return refusal(422, "INVALID_REQUEST", { param: "zone_ids" });
  const now = (plan.mine ?? plan.zones).map(({ id }) => id);
  if (plan.role && now.length === ids.length && ids.every((id) => now.includes(id)))
    return json(200, myWantedBody(plan));
  if (stale) return conflict();
  if (plan.state === "removed" || (!plan.role && (wantedState(plan) !== "open" || plan.takes === false)))
    return refusal(409, "STATE_CONFLICT");
  const zones = ids.flatMap((id) => plan.zones.find((zone) => zone.id === id) ?? []);
  if (zones.length !== ids.length) return refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" });
  if (!plan.role) plan.interested += 1;
  Object.assign(plan, { role: "member", mine: zones, version: plan.version + 1 });
  return json(200, myWantedBody(plan));
}

/** That entry, its family or a variant of it. */
const sameProduct = (one: string, other: string | undefined) => {
  if (other === undefined) return false;
  const family = (id: string) => world.entries.find((entry) => entry.id === id)?.family.id;
  return one === other || family(one) === other || family(other) === one;
};

type WantedSent = {
  product: { entry_id: string; version: number };
  details: { type: string; key: string; value: unknown }[];
  condition: FakeWanted["condition"];
  desired_xof: number;
  zone_ids: string[];
  creator_name: string;
};
/** `createBuyingPlan`, `closeBuyingPlan` and `reportBuyingPlan`, as the contract describes them. */
function wantedCommand(method: string, path: string, body: unknown): Response | null {
  if (method !== "POST") return null;
  if (path === "/v1/buying-plans") {
    const sent = body as WantedSent;
    const entry =
      world.families.find((one) => one.id === sent.product.entry_id) ??
      world.entries.find((one) => one.id === sent.product.entry_id);
    if (!entry || entry.status === "archived") return refusal(404, "NOT_FOUND", { param: "entry_id" });
    if (entry.version !== sent.product.version) return refusal(422, "INVALID_REQUEST", { param: "version" });
    if (!entry.image) return refusal(409, "STATE_CONFLICT", { param: "product" });
    const keys = sent.details.map(({ key }) => key);
    const asked = entry.kind === "family" ? entry.required_attribute_keys : [];
    if (asked.some((key) => !keys.includes(key)) || (entry.kind === "variant" && keys.length > 0))
      return refusal(422, "INVALID_REQUEST", { param: "details" });
    if (sent.creator_name !== world.profile.display_name || /\d/u.test(sent.creator_name))
      return refusal(422, "INVALID_REQUEST", { param: "creator_name" });
    // The server takes the zones of the account's own city alone.
    if (!world.profile.locality) return refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" });
    const zones = sent.zone_ids.flatMap((id) => world.openZones.find((zone) => zone.id === id) ?? []);
    if (zones.length !== sent.zone_ids.length) return refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" });
    const open = world.wanted.filter((one) => one.role === "creator" && wantedState(one) === "open");
    const same = open.find((one) => one.entryId === entry.id);
    if (same) return refusal(409, "BUYING_PLAN_LIMIT", { buying_plan_id: same.id });
    if (open.length >= 5) return refusal(409, "BUYING_PLAN_LIMIT");
    const plan = wanted({
      entryId: entry.id,
      title: entry.title,
      ...(entry.kind === "variant" ? { brand: entry.brand ?? "Sans marque" } : {}),
      details: [],
      condition: sent.condition,
      desired: sent.desired_xof,
      creator: sent.creator_name,
      interested: 1,
      zones: zones.map(({ id, name }) => ({ id, name })),
      role: "creator",
    });
    return json(201, myWantedBody(plan));
  }
  const route = /^\/v1\/buying-plans\/([^/]+)\/(closure|reports)$/.exec(path);
  if (!route) return null;
  const plan = world.wanted.find((one) => one.id === decodeURIComponent(route[1] ?? ""));
  if (!plan || (plan.state === "removed" && !plan.role)) return refusal(404, "NOT_FOUND");
  if (route[2] === "reports")
    return plan.role === "creator"
      ? refusal(403, "FORBIDDEN")
      : plan.state === "removed"
        ? refusal(409, "STATE_CONFLICT")
        : json(201, { id: "rep_plan", received_at: world.priceTime });
  if (plan.role !== "creator") return refusal(403, "FORBIDDEN");
  if (wantedState(plan) !== "open") return refusal(409, "STATE_CONFLICT");
  plan.state = "closed";
  return json(201, myWantedBody(plan));
}

/** What of the branch's fits a Plan d'achat (`buyingPlanMatches`), none when the branch couldn't answer it. */
function matchesAt(branchId: string, plan: FakeWanted) {
  const zone = world.branches.get(branchId)?.ref.zone;
  if (wantedState(plan) !== "open" || !zone || !plan.zones.some(({ id }) => id === zone.id)) return [];
  const answered = answerAt(branchId, plan) !== undefined;
  return (world.products.get(branchId) ?? [])
    .filter((row) => row.state === "active" && plan.fits?.includes(String(row.variant.id)))
    .filter((row) => plan.condition === "either" || plan.condition === row.condition)
    .map((row) => {
      const own = world.planDesk.published.find(
        (one) => one.registration_id === row.id && ["scheduled", "open"].includes(String(one.state)),
      );
      return {
        registration_id: row.id,
        variant: row.variant,
        condition: row.condition,
        ...(own
          ? {
              campaign: { id: own.id, can_answer: !answered && !(own.stops as []).length },
            }
          : {}),
      };
    });
}
const answerAt = (branchId: string, plan: FakeWanted) =>
  plan.answers?.find(({ campaign_id: id }) =>
    world.planDesk.published.some(
      (one) =>
        one.id === id &&
        ["scheduled", "open"].includes(String(one.state)) &&
        (one.pickup as { place: { id: string } }).place.id === branchId,
    ),
  );
const branchWantedBody = (branchId: string, plan: FakeWanted) => {
  const line = wantedLine(plan);
  const zone = world.branches.get(branchId)?.ref.zone;
  const { id, product, details, condition, desired_xof, ends_at } = line;
  return {
    id,
    product,
    details,
    condition,
    desired_xof,
    ends_at,
    ...(plan.creator ? { creator_name: plan.creator } : {}),
    zone: { id: zone?.id, name: zone?.name },
    interested_here: plan.inZone?.[zone?.id ?? ""] ?? plan.interested,
    ...plantedInPlan,
  };
};
/** `listBranchBuyingPlans`, `getBranchBuyingPlan` and `proposeBranchCampaign` (Stage 7, slice 6; M23; T7, T20, T65). */
function branchWantedAnswer(path: string, body: unknown): Response | null {
  const [, branchId = "", id = "", proposing = ""] =
    /^\/v1\/branches\/([^/]+)\/buying-plans(?:\/([^/]+)(\/proposals)?)?$/u.exec(path) ?? [];
  if (!branchId) return null;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  const publishes = access.capabilities.includes("publish_offers");
  if (!publishes && (proposing || !access.capabilities.includes("answer_requests"))) return refusal(403, "FORBIDDEN");
  const here = world.wanted.filter((one) => matchesAt(branchId, one).length > 0);
  if (!id)
    return json(200, {
      items: here
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .map((one) => ({ ...branchWantedBody(branchId, one), answered: answerAt(branchId, one) !== undefined })),
      server_time: world.priceTime,
    });
  const plan = here.find((one) => one.id === id);
  if (!plan) return refusal(404, "NOT_FOUND");
  if (proposing) {
    const { campaign_id: campaignId } = body as { campaign_id: string };
    const own = matchesAt(branchId, plan).find(({ campaign }) => campaign?.id === campaignId);
    if (!own) return refusal(404, "NOT_FOUND", { param: "campaign_id" });
    if (!own.campaign?.can_answer) return refusal(409, "STATE_CONFLICT", { param: "campaign_id" });
    plan.answers = [...(plan.answers ?? []), { campaign_id: campaignId, answered_at: world.priceTime }];
  }
  const answer = answerAt(branchId, plan);
  return json(proposing ? 201 : 200, {
    ...branchWantedBody(branchId, plan),
    interested: plan.interested,
    zones: plan.zones.map((zone) => ({ zone, interested: plan.inZone?.[zone.id] ?? plan.interested })),
    matches: matchesAt(branchId, plan),
    ...(answer ? { answer } : {}),
    server_time: world.priceTime,
  });
}

function wantedAnswer(method: string, path: string, query: URLSearchParams): Response | null {
  const route = /^\/v1(\/me)?\/buying-plans(?:\/([^/]+)(\/proposals)?)?$/.exec(path);
  if (method !== "GET" || !route) return null;
  const [, mine, encoded, proposals] = route;
  const timed = (page: object) => json(200, { ...page, server_time: world.priceTime });
  if (encoded === undefined) {
    if (mine) {
      const items = world.wanted
        .filter((one) => one.role)
        .map((one) => ({
          plan: wantedLine(one),
          role: one.role,
          ...(one.answeredAt ? { last_proposal_at: one.answeredAt } : {}),
          ...plantedInPlan,
        }));
      return timed(paged(items, query));
    }
    const zones = query.getAll("zone_id");
    if (zones.length === 0) return refusal(422, "INVALID_REQUEST", { param: "zone_id" });
    const like = query.get("entry_id");
    const items = world.wanted
      .filter((one) => like === null || sameProduct(like, one.entryId))
      .filter((one) => wantedState(one) === "open" && one.zones.some(({ id }) => zones.includes(id)))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map(wantedLine);
    return timed(paged(items, query));
  }
  const id = decodeURIComponent(encoded);
  if (!/^[A-Za-z0-9_-]{1,80}$/u.test(id)) return refusal(422, "INVALID_REQUEST", { param: "buying_plan_id" });
  const plan = world.wanted.find((one) => one.id === id);
  if (!plan || (plan.state === "removed" && !(mine && plan.role))) return refusal(404, "NOT_FOUND");
  if (!proposals) return json(200, mine ? myWantedBody(plan) : wantedBody(plan));
  const items = offersOf(plan).map((one) =>
    mine
      ? {
          campaign: planCardBody(one),
          ...(plan.role ? { in_my_zones: (plan.mine ?? plan.zones).some(({ id: zone }) => zone === one.zone.id) } : {}),
          ...(one.place && one.place.state !== "ended" ? { participation_state: one.place.state } : {}),
          ...plantedInPlan,
        }
      : planCardBody(one),
  );
  return timed({ ...paged(items, query), total: items.length });
}

// Stage 6, slice 2 (B15, B16): Plans d'offre, as the contract describes them (`listCampaigns`, `getCampaign`,
// `getMyCampaign`): those of the zones asked, open or about to, the soonest to close first; the price of the
// step the count has reached (T30); each state by the server's time (T1), no price once it's decided (T37).
export type FakePlan = {
  id: string;
  entry: Entry;
  shop: string;
  zone: Place;
  /** What was decided or done; without it, its times say. */
  ended?: "successful" | "unsuccessful" | "cancelled";
  full: boolean;
  /** Why this buyer may not take a place now (FQ174): it's of the shop they work at, or too many of theirs aren't paid. */
  refuses?: { status: 403; code: "FORBIDDEN" } | { status: 409; code: "PLACE_LIMIT"; wait?: number };
  suspended: boolean;
  confirmed: number;
  /** Pieces it needs; 1 in one published since ADR-095. */
  minimum: number;
  /** The most pieces one buyer may take; 1 without it. */
  maxEach?: number;
  /** How many are left for one more buyer, when that isn't the places less those reserved. */
  left?: number;
  address?: string;
  /** Its shop's address since, when it has moved (FQ176). */
  movedTo?: { address: string; landmark?: string };
  /** From how many pieces, the price of each: the first at the plan's minimum, its highest price. The last one's count is the
   * plan's places. */
  steps: [from: number, price: number][];
  /** How many it takes, when the last price comes before the last place. */
  places?: number;
  upfront: { kind: "deposit" | "full"; amount: number };
  opensAt: string;
  closesAt: string;
  /** Until when a buyer may leave; the end without it. */
  cancelBefore?: string;
  /** What a buyer pays on top of its money (T38). */
  fees?: number;
  /** Its published terms, by their hash (T33). */
  terms?: string;
  /** The buyer's own place, the last, and its payment (`FakePayment`), which says whether it's confirmed (T34). */
  place?: {
    /** A second place in the same plan has its own. */
    id?: string;
    state: "paying" | "checking" | "confirmed" | "counted" | "ended";
    ended?: string;
    payment: string;
    /** How many pieces it's for; 1 without it. */
    quantity?: number;
    quote?: string;
    refund?: { state: string; amount: number };
    /** False for a moment after the decision: the purchase isn't there yet. */
    made?: boolean;
    /** Handed over: nothing more to pay. */
    collected?: boolean;
  };
};
/** What no buyer may read of a plan, planted in each: who's in, where they collect, what the shop keeps (T9). */
export const PLAN_SENTINELS = { member: "Mariam Sentinelle", floor: 8_765 };
const plantedInPlan = {
  ...planted,
  members: [{ display_name: PLAN_SENTINELS.member, zone_id: "zone_sentinelle" }],
  floor_xof: PLAN_SENTINELS.floor,
};

/** The fan handoff 8 draws, 17 of 30, at Boutique A in Gounghin; the server reads 9 December at 8 h. */
export function offered(more: Partial<FakePlan> = {}): FakePlan {
  const plan: FakePlan = {
    id: `pl_${String(world.plans.length + 1)}`,
    entry: { ...TCL, id: "var_ventilateur", title: "Ventilateur sur pied 16 pouces", attributes: [] },
    shop: "Boutique A",
    zone: gounghin,
    full: false,
    suspended: false,
    confirmed: 17,
    minimum: 10,
    steps: [
      [10, 13_500],
      [20, 12_000],
      [30, 10_000],
    ],
    upfront: { kind: "deposit", amount: 3_000 },
    opensAt: "2026-12-08T08:00:00.000Z",
    closesAt: "2026-12-11T18:00:00.000Z",
    ...more,
  };
  world.plans.push(plan);
  return plan;
}

function planStateOf(plan: FakePlan) {
  const now = Date.parse(world.priceTime);
  if (plan.ended) return plan.ended;
  if (now >= Date.parse(plan.closesAt)) return "verifying";
  return now < Date.parse(plan.opensAt) ? "scheduled" : "open";
}

/** How many pieces its price is for: the fewest it needs, until more are reserved. */
const reachedOf = ({ steps, confirmed }: FakePlan) => Math.max(steps[0]?.[0] ?? 1, confirmed);
function planPriceOf(plan: FakePlan) {
  const reached = reachedOf(plan);
  return plan.steps.filter(([from]) => from <= reached).at(-1)?.[1] ?? 0;
}

export function planCardBody(plan: FakePlan) {
  const state = planStateOf(plan);
  const unit = planPriceOf(plan);
  return {
    id: plan.id,
    state,
    simulated: true,
    currency: "XOF",
    product: { variant: cardOfEntry(plan.entry), catalog_version: 1, condition: "new", ...plantedInPlan },
    shop: { public_id: slug(plan.shop), name: plan.shop, zone: { ...plan.zone, ...planted }, ...plantedInPlan },
    full_for_now: plan.full && state === "open",
    suspended: plan.suspended && (state === "open" || state === "scheduled"),
    confirmed: plan.confirmed,
    places: plan.places ?? plan.steps.at(-1)?.[0] ?? 0,
    minimum: plan.minimum,
    max_each: plan.maxEach ?? 1,
    ...(plan.ended ? {} : { provisional_xof: unit }),
    ...(plan.ended === "successful" ? { final_xof: unit } : {}),
    maximum_xof: plan.steps[0]?.[1] ?? 0,
    lowest_xof: plan.steps.at(-1)?.[1] ?? 0,
    upfront: {
      kind: plan.upfront.kind,
      amount_xof: plan.upfront.amount,
      fees_xof: plan.fees ?? 0,
      total_xof: plan.upfront.amount + (plan.fees ?? 0),
      ...plantedInPlan,
    },
    opens_at: plan.opensAt,
    closes_at: plan.closesAt,
    ...plantedInPlan,
  };
}

function planBody(plan: FakePlan) {
  const { steps, confirmed, upfront } = plan;
  const card = planCardBody(plan);
  const unit = card.provisional_xof;
  const next = steps.find(([from]) => from > reachedOf(plan));
  const live = card.state === "open" || card.state === "scheduled";
  return {
    ...card,
    images: plan.entry.images,
    warranty_months: 6,
    tiers: steps.map(([from, price], index) => ({
      from,
      to: (steps[index + 1]?.[0] ?? (plan.places ?? from) + 1) - 1,
      unit_xof: price,
      current: price === (unit ?? card.final_xof),
      ...plantedInPlan,
    })),
    ...(live && next ? { next: { missing: next[0] - confirmed, unit_xof: next[1], ...plantedInPlan } } : {}),
    ...(unit === undefined
      ? {}
      : {
          balance: {
            now_xof: upfront.kind === "full" ? 0 : unit - upfront.amount,
            most_xof: card.maximum_xof - upfront.amount,
          },
        }),
    cancel_before: plan.cancelBefore ?? plan.closesAt,
    pickup: {
      place: {
        address: plan.address ?? "Rue du marché",
        landmark: "En face de la pharmacie",
        hours: [],
        ...(plan.movedTo ? { moved_to: { ...plan.movedTo, ...plantedInPlan } } : {}),
      },
      from: "2026-12-12T08:00:00.000Z",
      until: "2026-12-18T18:00:00.000Z",
      ...plantedInPlan,
    },
    result_expected_at: new Date(Date.parse(plan.closesAt) + 600_000).toISOString(),
    ...(plan.ended && plan.ended !== "cancelled" ? { decided_at: world.priceTime } : {}),
    server_time: world.priceTime,
  };
}

const TERMS_HASH = "5f2b8c0d9e7a4136b1c4d8e2f7a90b3c6d5e8f1a2b4c7d9e0f3a6b8c1d4e7f20";
const leftIn = (plan: FakePlan) => plan.left ?? (plan.places ?? plan.steps.at(-1)?.[0] ?? 0) - plan.confirmed;
/** Why that many can't be taken now: this buyer may take none, or more than the plan lets one take, or than are left. */
function tooMany(plan: FakePlan, quantity: number): Response | null {
  if (plan.refuses) {
    const { status, code } = plan.refuses;
    const wait = "wait" in plan.refuses ? { retry_after_seconds: plan.refuses.wait } : {};
    return refusal(status, code, wait);
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > (plan.maxEach ?? 1))
    return refusal(422, "INVALID_REQUEST", { param: "quantity" });
  const available = leftIn(plan);
  if (plan.full || available < 1) return refusal(409, "CAMPAIGN_FULL");
  return available < quantity ? refusal(409, "STOCK_CONFLICT", { available }) : null;
}
/** From a Plan d'achat (`pickupThere`; T18): the shop's zone is one of theirs for it, or one to add; null when that plan
 * says nothing of it. */
function pickupThere(plan: FakePlan, from: string | undefined): "theirs" | "toAdd" | null {
  const buying = world.wanted.find((one) => one.id === from);
  const has = (zones: readonly { id: string }[]) => zones.some(({ id }) => id === plan.zone.id);
  if (!buying?.role || buying.state === "removed" || !buying.offers.some(({ id }) => id === plan.id)) return null;
  if (!has(buying.zones)) return null;
  return has(buying.mine ?? buying.zones) ? "theirs" : "toAdd";
}
/** What joining commits to now (`createCampaignQuote`, B17): good for ten minutes, or until the plan's end. */
function placeQuote(id: string, body: unknown): Response {
  const plan = world.plans.find((one) => one.id === id);
  if (!plan) return refusal(404, "NOT_FOUND");
  if (planStateOf(plan) !== "open" || plan.suspended || placeStands(plan)) return refusal(409, "STATE_CONFLICT");
  const { quantity = 1, buying_plan_id: from } = (body ?? {}) as { quantity?: number; buying_plan_id?: string };
  const refused = tooMany(plan, quantity);
  if (refused) return refused;
  const there = pickupThere(plan, from);
  if (there === "toAdd") return refusal(409, "ZONE_NOT_ACCEPTED", { zone: plan.zone });
  const outside = there === null && !world.profile.zones.some((zone) => zone.id === plan.zone.id);
  const said = planBody(plan);
  const now = Date.parse(world.priceTime);
  const quote = `cqt_${String(world.placeQuotes.size + 1)}`;
  const expiresAt = new Date(Math.min(now + 600_000, Date.parse(plan.closesAt))).toISOString();
  world.placeQuotes.set(quote, {
    plan: plan.id,
    expiresAt,
    quantity,
    outside,
    from: there === null ? undefined : from,
  });
  return json(201, {
    id: quote,
    campaign_id: plan.id,
    quantity,
    shop: said.shop,
    terms_hash: plan.terms ?? TERMS_HASH,
    simulated: true,
    currency: "XOF",
    kind: plan.upfront.kind,
    due_now_xof: plan.upfront.amount * quantity,
    // However many are taken.
    fees_now_xof: plan.fees ?? 0,
    total_now_xof: plan.upfront.amount * quantity + (plan.fees ?? 0),
    provisional_xof: (said.provisional_xof ?? 0) * quantity,
    maximum_xof: said.maximum_xof * quantity,
    balance: said.balance && {
      now_xof: said.balance.now_xof * quantity,
      most_xof: said.balance.most_xof * quantity,
    },
    networks: [
      { id: "net_a", name: "Réseau A" },
      { id: "net_b", name: "Réseau B" },
    ].slice(0, world.networks),
    // Where the shop said since, and nothing else (FQ176).
    pickup: { ...said.pickup, ...(plan.movedTo ? { place: { ...plan.movedTo, hours: [] } } : {}) },
    ...(plan.movedTo ? { address_changed: true } : {}),
    outside_my_zones: outside,
    cancel_before: said.cancel_before,
    expires_at: expiresAt,
    server_time: world.priceTime,
    ...plantedInPlan,
  });
}

const paymentOf = (plan: FakePlan) => world.payments.find((one) => one.id === plan.place?.payment);
/** A place that hasn't ended, or whose payment the partner hasn't settled (T35). */
const placeStands = (plan: FakePlan) =>
  plan.place !== undefined &&
  (plan.place.state !== "ended" || ["pending", "to_verify"].includes(paymentOf(plan)?.state ?? ""));

/** What a plan that succeeded leaves its buyer: the price less what was paid, and the purchase it made. */
const pickupOfPlan = (plan: FakePlan, paid: number) => {
  return {
    ...(plan.place?.collected
      ? {}
      : { pickup_balance_xof: Math.max(0, planPriceOf(plan) * (plan.place?.quantity ?? 1) - paid) }),
    ...(plan.place?.made === false ? {} : { purchase_id: `pur_${plan.id}`, reservation_id: `res_${plan.id}` }),
  };
};

const mayLeave = (plan: FakePlan) =>
  plan.place !== undefined &&
  !["ended", "counted"].includes(plan.place.state) &&
  Date.parse(world.priceTime) < Date.parse(plan.cancelBefore ?? plan.closesAt);

/** `cancelParticipation` (F06): the place free at once, what was paid owed back. */
function leaveAnswer(id: string): Response {
  const plan = world.plans.find((one) => one.place && placeId(one) === id);
  if (!plan?.place) return refusal(404, "NOT_FOUND");
  if (!mayLeave(plan)) return refusal(409, "STATE_CONFLICT");
  const paid = paymentOf(plan);
  const refund = paid?.state === "confirmed" ? { refund: { state: "due", amount: paid.amount } } : {};
  if (plan.place.state === "confirmed") plan.confirmed -= plan.place.quantity ?? 1;
  const { id: own, payment, quantity = 1 } = plan.place;
  plan.place = { ...(own ? { id: own } : {}), quantity, state: "ended", ended: "buyer_cancelled", payment, ...refund };
  // Nothing more is to be done on the partner's page.
  if (paid) delete paid.payUrl;
  return json(201, { participation: participationBody(plan), server_time: world.priceTime });
}

const placeId = (plan: FakePlan) => plan.place?.id ?? `par_${plan.id}`;

/** `Participation`: the buyer's own place, as its payment says. */
function participationBody(plan: FakePlan) {
  const paid = paymentOf(plan);
  if (!plan.place || !paid) throw new Error(`no payment for the place in ${plan.id}`);
  const { state, ended, refund } = plan.place;
  const back = refund?.state === "confirmed";
  // A place confirmed keeps its amounts while its payment is looked at again.
  const isIn = paid.state === "confirmed" || state === "confirmed" || state === "counted";
  return {
    id: placeId(plan),
    campaign_id: plan.id,
    state,
    ...(ended === undefined ? {} : { ended_because: ended }),
    quantity: plan.place.quantity ?? 1,
    ...(state === "paying" ? { held_until: new Date(Date.parse(paid.startedAt) + 300_000).toISOString() } : {}),
    payment_id: paid.id,
    payment_state: paid.state,
    paid_xof: isIn ? paid.amount : 0,
    fees_xof: paid.fees ?? 0,
    can_cancel: mayLeave(plan),
    ...(isIn && state !== "ended" ? { back_if_cancelled_xof: paid.amount } : {}),
    refund_owed_xof: refund && !back ? refund.amount : 0,
    refunded_xof: refund && back ? refund.amount : 0,
    ...(refund ? { refund_state: refund.state } : {}),
    ...(state === "counted" ? pickupOfPlan(plan, paid.amount) : {}),
    ...PAYMENT_SENTINELS,
    ...plantedInPlan,
  };
}

/** « Payer » (`joinCampaign`; T33): a place held and one payment started, or those this buyer already has (F01). */
function joinAnswer(id: string, body: unknown): Response {
  const plan = world.plans.find((one) => one.id === id);
  if (!plan) return refusal(404, "NOT_FOUND");
  const sent = body as Record<string, unknown>;
  // The same command again is answered as it was the first time.
  const resumed = plan.place !== undefined && plan.place.state !== "ended" && plan.place.quote !== sent.quote_id;
  if (!plan.place || plan.place.state === "ended") {
    if (planStateOf(plan) !== "open" || plan.suspended || placeStands(plan)) return refusal(409, "STATE_CONFLICT");
    const quote = world.placeQuotes.get(String(sent.quote_id));
    if (
      quote?.plan !== id ||
      sent.terms_hash !== (plan.terms ?? TERMS_HASH) ||
      Date.parse(world.priceTime) >= Date.parse(quote.expiresAt) ||
      // What it said of the zones no longer holds.
      (quote.from === undefined
        ? !quote.outside && !world.profile.zones.some((zone) => zone.id === plan.zone.id)
        : pickupThere(plan, quote.from) !== "theirs")
    )
      return refusal(409, "QUOTE_STALE");
    const refused = tooMany(plan, quote.quantity);
    if (refused) return refused;
    const { outside } = quote;
    const wrong =
      sent.accepts_maximum_xof !== (plan.steps[0]?.[1] ?? 0) * quote.quantity
        ? "accepts_maximum_xof"
        : sent.accepts_terms !== true
          ? "accepts_terms"
          : (sent.accepts_pickup_outside_my_zones === true) !== outside
            ? "accepts_pickup_outside_my_zones"
            : null;
    if (wrong) return refusal(422, "INVALID_REQUEST", { param: wrong });
    const payment = `pay_${String(world.payments.length + 1)}`;
    world.payments.push({
      id: payment,
      reference: "P7QM-4TXD",
      kind: plan.upfront.kind,
      state: "pending",
      simulated: true,
      entry: plan.entry,
      shop: plan.shop,
      zone: plan.zone,
      amount: plan.upfront.amount * quote.quantity,
      quantity: quote.quantity,
      fees: plan.fees ?? 0,
      startedAt: world.priceTime,
      plan: plan.id,
    });
    const again = plan.place ? { id: `par_${plan.id}_${String(world.payments.length)}` } : {};
    plan.place = { ...again, state: "paying", payment, quantity: quote.quantity, quote: String(sent.quote_id) };
  }
  return json(202, { participation: participationBody(plan), resumed, server_time: world.priceTime });
}

function plansAnswer(method: string, path: string, query: URLSearchParams, body: unknown): Response | null {
  const quoted = /^\/v1\/campaigns\/([^/]+)\/quotes$/.exec(path);
  if (method === "POST" && quoted) return placeQuote(decodeURIComponent(quoted[1] ?? ""), body);
  const joined = /^\/v1\/campaigns\/([^/]+)\/participations$/.exec(path);
  if (method === "POST" && joined) return joinAnswer(decodeURIComponent(joined[1] ?? ""), body);
  const left = /^\/v1\/participations\/([^/]+)\/cancellation$/.exec(path);
  if (method === "POST" && left) return leaveAnswer(decodeURIComponent(left[1] ?? ""));
  if (method === "GET" && path === "/v1/me/participations") {
    const items = world.plans
      .filter((one) => one.place && one.place.state !== "ended" && !one.ended)
      .sort((a, b) => a.closesAt.localeCompare(b.closesAt))
      .map((one) => ({ campaign: planCardBody(one), participation: participationBody(one), ...plantedInPlan }));
    return json(200, { ...paged(items, query), server_time: world.priceTime });
  }
  const route = /^\/v1(\/me)?\/campaigns(?:\/([^/]+))?$/.exec(path);
  if (method !== "GET" || !route) return null;
  const [, mine, id] = route;
  if (id === undefined) {
    if (mine) return null;
    const zones = query.getAll("zone_id");
    if (zones.length === 0) return refusal(422, "INVALID_REQUEST", { param: "zone_id" });
    const items = world.plans
      .filter((one) => zones.includes(one.zone.id) && ["open", "scheduled"].includes(planStateOf(one)))
      .sort((a, b) => a.closesAt.localeCompare(b.closesAt))
      .map(planCardBody);
    return json(200, { ...paged(items, query), server_time: world.priceTime });
  }
  // The contract's own shape for an id: anything else is refused, naming it.
  if (!/^[A-Za-z0-9_-]{1,80}$/u.test(decodeURIComponent(id)))
    return refusal(422, "INVALID_REQUEST", { param: "campaign_id" });
  const plan = world.plans.find((one) => one.id === decodeURIComponent(id));
  if (!plan) return refusal(404, "NOT_FOUND");
  if (!mine) return json(200, planBody(plan));
  const outside = !world.profile.zones.some((zone) => zone.id === plan.zone.id);
  return json(200, {
    campaign: planBody(plan),
    ...(plan.place ? { participation: participationBody(plan) } : {}),
    outside_my_zones: outside,
    ...plantedInPlan,
  });
}

// Stage 3, slice 5 (B12, B08 / Prix demandés): a buyer's price requests, as the contract describes them
// (`countPriceInquiryShops`, `createPriceInquiry`, `listMyPriceInquiries`, `getPriceInquiry`): one open
// request a pack, private answers for the buyer who asked alone (T11, A07), each judged at the server's time.
export type FakeAnswer = {
  shop: string;
  zone: Place;
  amount: number;
  answeredAt: string;
  page?: boolean;
  version?: number;
  /** As a day's price's. */
  units?: number;
};
export type FakeInquiry = {
  id: string;
  /** Someone else's: never told from one that isn't there (T7). */
  other?: boolean;
  pack: FakePack;
  zones: Place[];
  askedAt: string;
  answers: FakeAnswer[];
};
/** A price request, as a test sets it up: Ben's unless `other`. */
export function askedFor(pack: FakePack, more: Partial<FakeInquiry> = {}): FakeInquiry {
  const one: FakeInquiry = {
    id: `inq_${String(world.inquiries.length + 1)}`,
    pack,
    zones: [gounghin, pissy],
    askedAt: world.priceTime,
    answers: [],
    ...more,
  };
  world.inquiries.push(one);
  return one;
}
/** What no buyer may read of a request, planted in each: another buyer's, who asked, a shop's own terms. */
export const ASKED_SENTINELS = { other: "Debby-sentinel-b12", count: 987_654 };

const soonestOf = (ends: string[]): string | undefined => [...ends].sort()[0];
const holdsNow = (from: string) =>
  Date.parse(from) <= Date.parse(world.priceTime) && Date.parse(world.priceTime) < Date.parse(dayAfter(from));

export const answerIdOf = (one: FakeInquiry, answer: Pick<FakeAnswer, "shop">) => `ans_${one.id}_${slug(answer.shop)}`;

function askedBody(one: FakeInquiry) {
  const prices = dayPricesOf(
    one.pack,
    one.zones.map((zone) => zone.id),
  );
  const answers = one.answers
    .filter((it) => holdsNow(it.answeredAt))
    .sort((a, b) => a.amount - b.amount)
    .map((it) => ({
      id: answerIdOf(one, it),
      version: it.version ?? 1,
      shop: { name: it.shop, zone: it.zone, ...(it.page === false ? {} : { public_id: slug(it.shop) }), ...planted },
      amount_xof: it.amount,
      answered_at: it.answeredAt,
      expires_at: dayAfter(it.answeredAt),
      reservable: one.pack.followed && (it.units ?? 0) > 0,
      ...planted,
    }));
  return {
    summary: {
      id: one.id,
      variant: cardOfEntry(one.pack.entry),
      state: !one.pack.followed ? "not_followed" : holdsNow(one.askedAt) ? "open" : "expired",
      asked_at: one.askedAt,
      expires_at: dayAfter(one.askedAt),
      answered: one.answers.length > 0,
      zones: one.zones,
      shops: prices.length,
      ...(prices.length > 0 ? { counted_until: soonestOf(prices.map((it) => it.expires_at)) } : {}),
      other_buyers: ASKED_SENTINELS,
      ...planted,
    },
    answers,
    lowest: prices[0],
  };
}
const askedDetailOf = (one: FakeInquiry) => {
  const { summary, answers, lowest } = askedBody(one);
  return { ...summary, answers, ...(lowest ? { lowest } : {}), server_time: world.priceTime };
};

/** The server's answer about one request, whatever was asked for. */
export const askedReply =
  (one: FakeInquiry): Reply =>
  () =>
    Promise.resolve(json(200, askedDetailOf(one)));

function askedAnswer(method: string, path: string, query: URLSearchParams, body: unknown): Response | null {
  const mine = world.inquiries.filter((one) => !one.other);
  if (method === "GET" && path === "/v1/me/price-inquiries") {
    const variant = query.get("variant_id");
    // The last request for each pack, the last asked first.
    const last = [...mine]
      .sort((a, b) => b.askedAt.localeCompare(a.askedAt))
      .filter((one, index, all) => all.findIndex((it) => it.pack === one.pack) === index)
      .filter((one) => variant === null || one.pack.entry.id === variant)
      .map((one) => {
        const { summary, answers } = askedBody(one);
        const until = soonestOf(answers.map((it) => it.expires_at));
        return {
          ...summary,
          answers: answers.length,
          ...(until ? { answers_until: until } : {}),
        };
      });
    const all = soonestOf(last.flatMap((one) => one.answers_until ?? []));
    return json(200, {
      ...paged(last, query),
      answers: last.reduce((sum, one) => sum + one.answers, 0),
      ...(all ? { answers_until: all } : {}),
      server_time: world.priceTime,
    });
  }
  const read = /^\/v1\/price-inquiries\/([^/]+)$/.exec(path);
  if (method === "GET" && read) {
    const one = mine.find((it) => it.id === read[1]);
    return one ? json(200, askedDetailOf(one)) : refusal(404, "NOT_FOUND");
  }
  const count = path === "/v1/price-inquiry-counts";
  if (method !== "POST" || !(count || path === "/v1/price-inquiries")) return null;
  const { variant_id: variantId, zone_ids: zoneIds } = body as { variant_id: string; zone_ids: string[] };
  const pack = world.packs.find((one) => one.entry.id === variantId);
  if (!pack?.followed) return refusal(409, "NOT_FOLLOWED");
  const shops = (pack.sellers ?? []).filter((one) => zoneIds.includes(one.zone.id)).length;
  if (count) return json(200, { shops, server_time: world.priceTime, ...planted });
  if (dayPricesOf(pack, zoneIds).length > 0) return refusal(409, "STATE_CONFLICT");
  if (shops === 0) return refusal(409, "NO_ELIGIBLE_BRANCH");
  const zones = [ouaga2000, patteDoie, gounghin, pissy].filter((zone) => zoneIds.includes(zone.id));
  const open = mine.find((one) => one.pack === pack && holdsNow(one.askedAt));
  if (open) open.zones = [...open.zones, ...zones.filter((zone) => !open.zones.some((one) => one.id === zone.id))];
  return json(201, askedDetailOf(open ?? askedFor(pack, { zones })));
}

// Stage 3, slice 8 (B25): a buyer's price alerts, as the contract describes them (`listMyPriceAlerts`,
// `createPriceAlert`, `updatePriceAlert`, `deletePriceAlert`): one a pack, each judged at the server's time,
// reached by the lowest price that counts in its zones at or under its target (T2).
export type FakeAlert = {
  id: string;
  /** Someone else's: never told from one that isn't there (T7). */
  other?: boolean;
  pack: FakePack;
  target: number;
  zones: Place[];
  paused: boolean;
  until: string;
  version: number;
};
/** 30 days from an instant (FQ113). */
export const monthAfter = (instant: string) => new Date(Date.parse(instant) + 30 * DAY_MS).toISOString();
/** An alert, as a test sets it up: Ben's unless `other`. */
export function watch(pack: FakePack, target: number, more: Partial<FakeAlert> = {}): FakeAlert {
  const one: FakeAlert = {
    id: `alr_${slug(pack.entry.id)}`,
    pack,
    target,
    zones: [gounghin, pissy],
    paused: false,
    until: monthAfter(world.priceTime),
    version: 1,
    ...more,
  };
  world.alerts.unshift(one);
  return one;
}
function alertBody(one: FakeAlert) {
  const state = !one.pack.followed
    ? "not_followed"
    : Date.parse(world.priceTime) >= Date.parse(one.until)
      ? "expired"
      : one.paused
        ? "paused"
        : "active";
  const [lowest] = dayPricesOf(
    one.pack,
    one.zones.map((zone) => zone.id),
  );
  return {
    id: one.id,
    version: one.version,
    variant: cardOfEntry(one.pack.entry),
    target_xof: one.target,
    zones: one.zones,
    state,
    expires_at: one.until,
    ...(state === "active" && lowest && lowest.amount_xof <= one.target ? { reached: lowest } : {}),
    ...planted,
  };
}
function alertsAnswer(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  const route = /^\/v1\/me\/price-alerts(?:\/([^/]+))?$/.exec(path);
  if (!route) return null;
  const mine = world.alerts.filter((one) => !one.other);
  const placesOf = (ids: readonly string[]) =>
    [ouaga2000, patteDoie, gounghin, pissy].filter((zone) => ids.includes(zone.id));
  if (route[1] === undefined && method === "GET") {
    const items = mine.map(alertBody).sort((a, b) => Number("reached" in b) - Number("reached" in a));
    return json(200, { items, limit: world.alertLimit, server_time: world.priceTime });
  }
  if (route[1] === undefined) {
    const asked = body as { variant_id: string; target_xof: number; zone_ids: string[] };
    const pack = world.packs.find((one) => one.entry.id === asked.variant_id);
    if (!pack?.followed) return refusal(409, "NOT_FOLLOWED");
    if (mine.length >= world.alertLimit || mine.some((one) => one.pack === pack)) return refusal(409, "STATE_CONFLICT");
    const made = watch(pack, asked.target_xof, { zones: placesOf(asked.zone_ids) });
    return json(201, { alert: alertBody(made), server_time: world.priceTime });
  }
  const one = mine.find((alert) => alert.id === route[1]);
  if (!one) return refusal(404, "NOT_FOUND");
  if (method === "DELETE") {
    world.alerts = world.alerts.filter((alert) => alert !== one);
    return new Response(null, { status: 204 });
  }
  if (ifMatch !== `"${String(one.version)}"`) return refusal(409, "VERSION_CONFLICT", { current_version: one.version });
  const change = body as { target_xof?: number; zone_ids?: string[]; paused?: boolean; renew?: true };
  if ((change.renew || change.paused === false) && !one.pack.followed) return refusal(409, "NOT_FOLLOWED");
  if (change.target_xof !== undefined) one.target = change.target_xof;
  if (change.zone_ids) one.zones = placesOf(change.zone_ids);
  if (change.paused !== undefined) one.paused = change.paused;
  if (change.renew) {
    one.paused = false;
    one.until = monthAfter(world.priceTime);
  }
  one.version += 1;
  return json(200, { alert: alertBody(one), server_time: world.priceTime });
}

// Stage 3, slice 9 (B26, B27): what a buyer keeps and what their purchases saved, as the contract describes
// them (`listMyFavourites`, `saveFavourite`, `removeFavourite`, `getMySavings`): each once, as it is now in
// Mes zones; a saving is the reference's total less what was paid, never under 0, and none without one.
export type FakeShop = {
  id: string;
  name: string;
  zone: Place;
  standing?: "verified" | "restricted" | "closed";
  categories?: { id: string; name: string }[];
  photo?: { url: string; small_url?: string };
};
export type FakeFavourite = {
  id: string;
  /** Someone else's: never told from one that isn't there (T7). */
  other?: boolean;
  savedAt: string;
} & ({ pack: FakePack } | { shop: FakeShop });
export type FakeSaving = {
  id: string;
  entry: Entry;
  quantity?: number;
  shop: string;
  paid: number;
  collectedAt: string;
  reference: { shop: string; zone: Place; amount: number; confirmedAt: string } | null;
  /** Given back since they collected it: it saved nothing any more (A13). */
  givenBack?: { amount: number; at: string };
  /** Bought in a Plan d'offre (Stage 6): whether it was the simulated partner's money (T44). */
  simulated?: boolean;
};
/** What no buyer may read there, planted in each: who else keeps it, and a budget nothing is measured by (T45). */
export const SAVED_SENTINELS = { kept_by: "Debby-sentinel-b26", budget_xof: 765_432 };
/** A favourite, as a test sets it up: Ben's unless `other`. */
export function keepIn(kept: { pack: FakePack } | { shop: FakeShop }, more: { other?: boolean } = {}): FakeFavourite {
  const one = {
    id: `fav_${String(world.favourites.length + 1)}`,
    savedAt: world.priceTime,
    ...kept,
    ...more,
  };
  world.favourites.unshift(one);
  return one;
}
const keptId = (one: FakeFavourite) => ("pack" in one ? one.pack.entry.id : one.shop.id);
function favouriteBody(one: FakeFavourite) {
  const same = { id: one.id, saved_at: one.savedAt, ...SAVED_SENTINELS, ...planted };
  if ("shop" in one) {
    const { id: publicId, name, zone, standing = "verified", categories = [], photo } = one.shop;
    return {
      type: "shop",
      ...same,
      shop: { public_id: publicId, name, zone, ...planted },
      standing,
      categories,
      ...(photo ? { photo } : {}),
    };
  }
  const prices = dayPricesOf(
    one.pack,
    world.profile.zones.map((zone) => zone.id),
  );
  return {
    type: "pack",
    ...same,
    variant: cardOfEntry(one.pack.entry),
    followed: one.pack.followed,
    shops: prices.length,
    ...(prices[0] ? { lowest: prices[0], counted_until: soonestOf(prices.map((it) => it.expires_at)) } : {}),
  };
}
function savingBody(saving: FakeSaving) {
  const { id, entry, quantity = 1, shop, paid, collectedAt, reference, givenBack, simulated } = saving;
  const total = reference ? reference.amount * quantity : 0;
  return {
    purchase_id: id,
    product: { variant: cardOfEntry(entry), condition: "new", alternative: false },
    quantity,
    branch: { id: `bra_${slug(shop)}`, merchant_id: `mer_${slug(shop)}`, name: shop, zone: gounghin },
    paid_xof: paid,
    collected_at: collectedAt,
    ...(reference
      ? {
          reference: {
            shop: { public_id: slug(reference.shop), name: reference.shop, zone: reference.zone, ...planted },
            amount_xof: reference.amount,
            total_xof: total,
            confirmed_at: reference.confirmedAt,
          },
          saved_xof: givenBack ? 0 : Math.max(0, total - paid),
        }
      : {}),
    ...(givenBack ? { refunded_xof: givenBack.amount, corrected_at: givenBack.at } : {}),
    ...(simulated === undefined ? {} : { simulated }),
    ...SAVED_SENTINELS,
    ...planted,
  };
}
function savedAnswer(method: string, path: string, query: URLSearchParams, body: unknown): Response | null {
  if (method === "GET" && path === "/v1/me/savings") {
    const items = world.savings.map(savingBody).sort((a, b) => b.collected_at.localeCompare(a.collected_at));
    const total = items.reduce((sum, one) => sum + ("saved_xof" in one ? (one.saved_xof ?? 0) : 0), 0);
    return json(200, {
      total_xof: world.savingsTotal ?? total,
      ...paged(items, query),
      server_time: world.priceTime,
    });
  }
  // ADR-100: what changed at the shops they follow, the latest first.
  if (method === "GET" && path === "/v1/me/shop-news")
    return json(200, { ...paged(world.shopNews, query), server_time: world.priceTime });
  const route = /^\/v1\/me\/favourites(?:\/([^/]+))?$/.exec(path);
  if (!route) return null;
  const mine = world.favourites.filter((one) => !one.other);
  if (method === "GET" && route[1] === undefined) {
    const only = query.get("variant_id") ?? query.get("public_id");
    const type = query.get("type");
    const items = mine
      .filter(
        (one) => (only === null || keptId(one) === only) && (type === null || "shop" in one === (type === "shop")),
      )
      .map(favouriteBody);
    return json(200, { ...paged(items, query), server_time: world.priceTime });
  }
  if (method === "DELETE") {
    const one = mine.find((it) => it.id === route[1]);
    if (!one) return refusal(404, "NOT_FOUND");
    world.favourites = world.favourites.filter((it) => it !== one);
    return new Response(null, { status: 204 });
  }
  const asked = body as { type: "pack" | "shop"; variant_id?: string; public_id?: string };
  const already = mine.find((one) => keptId(one) === (asked.variant_id ?? asked.public_id));
  const answer = (one: FakeFavourite) => json(201, { favourite: favouriteBody(one), server_time: world.priceTime });
  if (already) return answer(already);
  if (asked.type === "pack") {
    const pack = world.packs.find((one) => one.entry.id === asked.variant_id);
    return pack?.followed ? answer(keepIn({ pack })) : refusal(409, "NOT_FOLLOWED");
  }
  const found = world.shops.get(asked.public_id ?? "");
  const front = found?.storefront as Omit<FakeShop, "id"> | undefined;
  if (!front) return refusal(404, "NOT_FOUND", { param: "public_id" });
  return answer(keepIn({ shop: { ...front, id: asked.public_id ?? "" } }));
}

// Stage 4, slice 2 (B28): a buyer's payments, as the contract describes them (listMyPayments, getPaymentAttempt,
// checkPaymentAttempt).
type FakeRefund = {
  id: string;
  amount: number;
  reason: string;
  state: "due" | "in_progress" | "confirmed" | "to_verify" | "cancelled";
  late?: boolean;
  waits?: boolean;
  confirmedAt?: string;
};
export type FakePayment = {
  id: string;
  reference: string;
  /** Another buyer's: it reads like one that isn't there (T7). */
  other?: boolean;
  kind: "deposit" | "full";
  state: "pending" | "to_verify" | "confirmed" | "failed" | "reversed";
  simulated: boolean;
  entry: Entry;
  shop: string;
  zone: Place;
  /** How many pieces it's for; 1 without it. */
  quantity?: number;
  amount: number;
  fees?: number;
  taken?: number;
  finalPrice?: number;
  balance?: number;
  hasPlace?: boolean;
  startedAt: string;
  confirmedAt?: string;
  refunds?: FakeRefund[];
  /** The Plan d'offre it was made for, and the partner's page while there's something to do there (B18). */
  plan?: string;
  payUrl?: string;
};
/** What the app never keeps of one, planted in each: the partner's own reference, an account of the journal, a
 * phone. */
export const PAYMENT_SENTINELS = {
  provider_reference: "sim-sentinel-b28",
  account: "journal-sentinel-b28",
  phone: "+22670000028",
};
const SETTLED = ["to_verify", "due", "in_progress", "confirmed"];
function paymentBody(one: FakePayment) {
  const refunds = one.refunds ?? [];
  const sum = (states: readonly string[]) =>
    refunds.filter(({ state }) => states.includes(state)).reduce((total, { amount }) => total + amount, 0);
  return {
    id: one.id,
    reference: one.reference,
    kind: one.kind,
    state: one.state,
    simulated: one.simulated,
    currency: "XOF",
    for: {
      variant: cardOfEntry(one.entry),
      catalog_version: 1,
      condition: "new",
      quantity: one.quantity ?? 1,
      branch: { id: `bra_${slug(one.shop)}`, merchant_id: `mer_${slug(one.shop)}`, name: one.shop, zone: one.zone },
      ...planted,
    },
    network: "Réseau A",
    amount_xof: one.amount,
    fees_xof: one.fees ?? 0,
    has_place: one.state === "confirmed" && (one.hasPlace ?? true),
    started_at: one.startedAt,
    ...(one.confirmedAt ? { confirmed_at: one.confirmedAt } : {}),
    refunded_xof: sum(["confirmed"]),
    refund_owed_xof: sum(["to_verify", "due", "in_progress"]),
    ...PAYMENT_SENTINELS,
    ...planted,
  };
}
const WITH_SHOP = ["not_supplied", "asked_more", "defective", "different"];
const isWithShop = (problem: unknown) => typeof problem === "string" && WITH_SHOP.includes(problem);
/** What a case may be opened for now, the likeliest first. While one stands: nothing, or, beside one about something
 * else than the shop, a problem with the shop (FQ130). */
function problemsOf(one: FakePayment): string[] {
  const placed = one.state === "confirmed" && (one.hasPlace ?? true);
  const theirs = caseOfPayment(one.id);
  if (theirs) return placed && !isWithShop(theirs.payment?.problem) ? WITH_SHOP : [];
  if (one.state === "to_verify" || one.state === "failed") return ["not_confirmed", "other"];
  const owed = one.refunds?.some(({ state }) => state !== "confirmed" && state !== "cancelled");
  return [...(owed ? ["refund_missing"] : []), ...(placed ? WITH_SHOP : []), "other"];
}
function paymentPage(one: FakePayment) {
  const theirs = caseOfPayment(one.id);
  return {
    ...paymentBody(one),
    ...(one.taken === undefined ? {} : { received_xof: one.taken }),
    ...(one.finalPrice === undefined ? {} : { final_price_xof: one.finalPrice }),
    ...(one.balance === undefined ? {} : { pickup_balance_xof: one.balance }),
    refunds: (one.refunds ?? []).map((refund) => ({
      id: refund.id,
      reference: "T4HL-9NPC",
      amount_xof: refund.amount,
      reason: refund.reason,
      state: refund.state,
      late: refund.late ?? false,
      awaiting_recovery: refund.waits ?? false,
      owed_since: one.startedAt,
      ...(refund.confirmedAt ? { confirmed_at: refund.confirmedAt } : {}),
      ...PAYMENT_SENTINELS,
    })),
    problems: problemsOf(one),
    ...(theirs ? { case_id: theirs.id } : {}),
    ...(one.plan === undefined ? {} : { campaign_id: one.plan }),
    ...(one.payUrl === undefined ? {} : { pay_url: one.payUrl }),
    can_check: one.state === "pending" || one.state === "to_verify",
    server_time: world.priceTime,
  };
}
function paymentsAnswer(method: string, path: string, query: URLSearchParams): Response | null {
  const mine = world.payments.filter((one) => !one.other);
  if (method === "GET" && path === "/v1/me/payments") {
    const states = query.getAll("state");
    const items = mine
      .filter((one) => states.length === 0 || states.includes(one.state))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map((one) => {
        const refund = SETTLED.find((state) => one.refunds?.some((it) => it.state === state));
        return { ...paymentBody(one), ...(refund ? { refund_state: refund } : {}) };
      });
    return json(200, { ...paged(items, query), server_time: world.priceTime });
  }
  const route = /^\/v1\/payment-attempts\/([^/]+)(\/checks)?$/.exec(path);
  if (!route) return null;
  const one = mine.find((it) => it.id === route[1]);
  if (!one) return refusal(404, "NOT_FOUND");
  if (method === "GET") return json(200, paymentPage(one));
  Object.assign(one, world.partner.says);
  return json(200, { reply: world.partner.reply, payment: paymentPage(one) });
}

// Stage 4, slice 4 (M18): a branch's money, as the contract describes it (`getBranchFinances`, `listBranchPayouts`,
// `listBranchBlockedSales`), for whoever holds `view_settlements` there; nothing paid online yet unless a test says so.
export type FakeMoney = {
  simulated?: boolean;
  sums?: Partial<
    Record<
      | "at_partner_xof"
      | "ready_xof"
      | "on_its_way_xof"
      | "waiting_xof"
      | "blocked_xof"
      | "paid_out_xof"
      | "undecided_xof"
      | "to_give_back_xof"
      | "to_return_xof",
      number
    >
  >;
  wide?: string[];
  /** What the shop owes, each with its reference (FQ128). */
  debts?: { reference: string; sale_reference: string; owed_xof: number; left_xof: number }[];
  payouts?: { id: string; reference: string; amount: number; at: string; state?: string }[];
  sales?: {
    id: string;
    reference: string;
    title: string;
    quantity?: number;
    amount: number;
    collectedAt?: string;
    reasons: string[];
    caseId?: string;
  }[];
};
/** What the app never keeps of a shop's money, planted in each answer: a buyer's phone and words, the partner's own
 * reference, the payout number whole. */
export const MONEY_SENTINELS = {
  buyer_phone: "+22670000018",
  statement: "sentinel-m18-words",
  provider_reference: "sim-sentinel-m18",
  number: "+22670001842",
};
/** The account that receives a shop's payouts (`getPayoutAccount`, `requestPayoutAccountCode`, `changePayoutAccount`;
 * FQ129), by its merchant: none given, and both names verified, unless a test says so. */
export type FakeAccount = {
  account?: { network: string; suffix: string; state: string; given: string; until?: string };
  networks?: { id: string; name: string }[];
  holders?: string[];
  simulated?: boolean;
  /** The code that works, sent by the last request; none before one is asked for. */
  code?: { challenge: string; digits: string; installation: string };
};
/** The six digits of the SMS, every time. */
export const ACCOUNT_CODE = "246810";
const later = (at: string, seconds: number) => new Date(Date.parse(at) + seconds * 1000).toISOString();
const accountBody = ({ account, networks, holders, simulated }: FakeAccount) => ({
  ...(account
    ? {
        account: {
          network: account.network,
          number_suffix: account.suffix,
          holder: "shop",
          state: account.state,
          changed_at: account.given,
          ...(account.state === "verified" ? { verified_at: account.given } : {}),
          ...(account.until ? { payouts_wait_until: account.until } : {}),
          number: MONEY_SENTINELS.number,
        },
      }
    : {}),
  networks: networks ?? NETWORKS,
  holders: holders ?? ["owner", "shop"],
  simulated: simulated ?? true,
  server_time: world.intentTime,
});
const NETWORKS = [
  { id: "net_a", name: "Réseau A" },
  { id: "net_b", name: "Réseau B" },
];
function accountAnswer(path: string, body: unknown): Response | null {
  const route = /^\/v1\/merchants\/([^/]+)\/payout-account(\/codes|\/changes)?$/.exec(path);
  if (!route) return null;
  const merchant = route[1] ?? "";
  const mine = world.pro.branches.filter((one) => one.branch.merchant_id === merchant);
  if (mine.length === 0) return refusal(404, "NOT_FOUND");
  const fake = world.accounts.get(merchant) ?? {};
  if (!route[2]) {
    if (!mine.some((one) => one.capabilities.includes("view_settlements"))) return refusal(403, "FORBIDDEN");
    return json(200, accountBody(fake));
  }
  if (!mine.some((one) => one.roles.includes("owner"))) return refusal(403, "FORBIDDEN");
  if ((fake.holders ?? ["owner"]).length === 0) return refusal(409, "STATE_CONFLICT");
  const sent = body as Record<string, string>;
  if (route[2] === "/codes") {
    const challenge = `chl_${String(world.calls.length)}`;
    world.accounts.set(merchant, {
      ...fake,
      code: { challenge, digits: ACCOUNT_CODE, installation: sent.installation_id ?? "" },
    });
    return json(202, {
      challenge_id: challenge,
      phone_suffix: world.profile.phone_suffix,
      expires_at: later(world.intentTime, 600),
      resend_available_at: later(world.intentTime, 60),
      server_time: world.intentTime,
    });
  }
  const network = (fake.networks ?? NETWORKS).find((one) => one.id === sent.network_id);
  if (!network) return refusal(422, "INVALID_REQUEST", { param: "network_id" });
  if (!fake.code) return refusal(422, "CODE_EXPIRED");
  if (
    sent.challenge_id !== fake.code.challenge ||
    sent.code !== fake.code.digits ||
    sent.installation_id !== fake.code.installation
  )
    return refusal(422, "CODE_INVALID");
  const next: FakeAccount = {
    ...fake,
    account: {
      network: network.name,
      suffix: (sent.phone ?? "").slice(-2),
      state: "checking",
      given: world.intentTime,
      until: later(world.intentTime, 72 * 3600),
    },
  };
  delete next.code;
  world.accounts.set(merchant, next);
  return json(201, accountBody(next));
}

function moneyAnswer(method: string, path: string, query: URLSearchParams): Response | null {
  const route = /^\/v1\/branches\/([^/]+)\/(finances|payouts|blocked-sales)$/.exec(path);
  if (!route || method !== "GET") return null;
  const access = world.pro.branches.find((one) => one.branch.id === route[1]);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("view_settlements")) return refusal(403, "FORBIDDEN");
  const {
    simulated = true,
    sums = {},
    wide = [],
    debts = [],
    payouts = [],
    sales = [],
  } = world.money.get(access.branch.id) ?? {};
  const server_time = world.intentTime;
  if (route[2] === "finances")
    return json(200, {
      branch: access.branch,
      simulated,
      currency: "XOF",
      at_partner_xof: 0,
      ready_xof: 0,
      on_its_way_xof: 0,
      waiting_xof: 0,
      blocked_xof: 0,
      paid_out_xof: 0,
      undecided_xof: 0,
      to_give_back_xof: 0,
      to_return_xof: 0,
      ...sums,
      debts,
      blocked_for_all: wide,
      ...MONEY_SENTINELS,
      server_time,
    });
  if (route[2] === "payouts") {
    const states = query.getAll("state");
    const items = payouts
      .filter(({ state = "paid" }) => states.length === 0 || states.includes(state))
      .map(({ id, reference, amount, at, state = "paid" }) => ({
        id,
        reference,
        simulated,
        state,
        amount_xof: amount,
        fees_xof: 0,
        sales: 1,
        network: "Réseau A",
        number_suffix: "42",
        prepared_at: at,
        ...(state === "preparing" ? {} : { sent_at: at }),
        ...(state === "paid" ? { paid_at: at } : {}),
        ...MONEY_SENTINELS,
      }));
    return json(200, { ...paged(items, query), server_time });
  }
  const items = sales.map(({ id, reference, title, quantity, amount, collectedAt, reasons, caseId }) => ({
    sale_id: id,
    reference,
    simulated,
    product_title: title,
    // As a server from before several pieces per buyer answers, unless a test says how many.
    ...(quantity === undefined ? {} : { quantity }),
    amount_xof: amount,
    ...(collectedAt ? { collected_at: collectedAt } : {}),
    reasons,
    blocked_since: server_time,
    ...(caseId ? { case_id: caseId } : {}),
    ...MONEY_SENTINELS,
  }));
  return json(200, { ...paged(items, query), server_time });
}

// Stage 4, slices 6a and 6b (M19): a branch's own cases, as the contract describes them (`listBranchCases`, `getBranchCase`,
// `addBranchCaseMessage`, `appealBranchCase`, `createBranchCase`): a payout's for whoever follows the money, any other for whoever manages the branch; the ones
// whose question waits first; one that isn't the caller's to read, NOT_FOUND (T7).
export type FakeShopStep = { kind: string; at: string; text?: string; photos?: number };
export type FakeShopCase = {
  id: string;
  reference: string;
  kind: string;
  state: "open" | "in_review" | "resolved" | "appealed";
  simulated: boolean;
  problem?: string;
  sale?: Record<string, unknown>;
  payout?: Record<string, unknown>;
  held_xof?: number;
  debt?: Record<string, unknown>;
  question?: { text: string; asked_at: string; answer_by: string; waits: boolean; answered_at?: string };
  opened_at: string;
  updated_at: string;
  statement?: string;
  evidence: string[];
  history: FakeShopStep[];
  decision?: Record<string, unknown>;
  can_add: boolean;
  can_appeal: boolean;
  appeal?: { statement: string; sent_at: string };
};
/** What a shop's case never says, planted beside each one: the customer's own words, photo, phone and refund, and what
 * Studio notes for itself. The signed address of the shop's own photo is `EVIDENCE_SENTINEL`'s. */
export const SHOP_CASE_SENTINELS = {
  customer_statement: "sentinel-m19-words",
  customer_evidence: [{ id: "upl_customer", url: `https://${STORAGE}/private/sentinel-m19-photo?token=signed` }],
  customer_phone: "+22670000019",
  refund_reference: "sentinel-m19-refund",
  internal_note: "sentinel-m19-note",
};
const readsShopCases = (capabilities: readonly string[]) =>
  capabilities.includes("manage_branches") || capabilities.includes("view_settlements");
const shopCasesOf = (branchId: string, capabilities: readonly string[]) =>
  (world.shopCases.get(branchId) ?? []).filter((one) =>
    capabilities.includes(one.kind === "payout" ? "view_settlements" : "manage_branches"),
  );
const late = (one: FakeShopCase) =>
  one.question
    ? { question: { ...one.question, late: Date.parse(world.intentTime) >= Date.parse(one.question.answer_by) } }
    : {};

function shopCasesAnswer(method: string, path: string, query: URLSearchParams, body: unknown): Response | null {
  const route = /^\/v1\/branches\/([^/]+)\/support-cases(?:\/([^/]+)(\/messages|\/appeal)?)?$/u.exec(path);
  if (!route) return null;
  const access = accessAt(route[1] ?? "");
  if (!access) return refusal(404, "NOT_FOUND");
  if (!readsShopCases(access.capabilities)) return refusal(403, "FORBIDDEN");
  const mine = shopCasesOf(access.branch.id, access.capabilities);
  const server_time = world.intentTime;
  const photosIn = (photos: readonly string[]): Response | null => {
    for (const id of photos) {
      const upload = world.uploads.get(id);
      if (!upload) return refusal(404, "NOT_FOUND", { param: "photo_upload_ids" });
      if (upload.status !== "ready") return refusal(409, "MEDIA_NOT_READY");
    }
    return null;
  };
  const served = (one: FakeShopCase) => ({
    ...one,
    ...late(one),
    branch: access.branch,
    evidence: one.evidence.map((id) => ({
      id,
      url: `https://${STORAGE}/object/sign/private/${id}?token=${EVIDENCE_SENTINEL}`,
      url_expires_at: new Date(Date.parse(server_time) + 3_600_000).toISOString(),
    })),
    ...SHOP_CASE_SENTINELS,
    server_time,
  });
  if (route[2] === undefined && method === "POST") {
    const {
      about,
      statement,
      photo_upload_ids: photos = [],
    } = body as {
      about: { type: string; sale_id?: string };
      statement?: string;
      photo_upload_ids?: string[];
    };
    if (!statement?.trim()) return refusal(422, "INVALID_REQUEST", { param: "statement" });
    if (!access.capabilities.includes(about.type === "payout" ? "view_settlements" : "manage_branches"))
      return refusal(403, "FORBIDDEN");
    const sale = world.money.get(access.branch.id)?.sales?.find((one) => one.id === about.sale_id);
    if (about.type === "sale" && !sale) return refusal(404, "NOT_FOUND", { param: "about" });
    const all = world.shopCases.get(access.branch.id) ?? [];
    const same = (one: FakeShopCase) =>
      about.type === "sale" ? one.sale?.sale_id === about.sale_id : one.kind === about.type;
    const verification = world.merchants.get(access.branch.merchant_id)?.verification.status;
    if (all.some((one) => one.state !== "resolved" && same(one))) return refusal(409, "STATE_CONFLICT");
    if (about.type === "restriction" && verification !== "restricted") return refusal(409, "STATE_CONFLICT");
    const lacking = photosIn(photos);
    if (lacking) return lacking;
    const made: FakeShopCase = {
      id: `cas_new_${String(all.length + 1)}`,
      reference: "P2WL-6TKC",
      kind: about.type,
      state: "open",
      simulated: true,
      ...(sale
        ? {
            sale: {
              sale_id: sale.id,
              reference: sale.reference,
              product_title: sale.title,
              condition: "new",
              share_xof: sale.amount,
            },
          }
        : {}),
      opened_at: server_time,
      updated_at: server_time,
      statement,
      evidence: photos,
      history: [
        { kind: "opened", at: server_time, text: statement, ...(photos.length > 0 ? { photos: photos.length } : {}) },
      ],
      can_add: true,
      can_appeal: false,
    };
    world.shopCases.set(access.branch.id, [...all, made]);
    if (sale) sale.caseId = made.id;
    return json(201, served(made));
  }
  if (route[2] === undefined) {
    if (method !== "GET") return null;
    const items = [...mine]
      .sort((one, other) => Number(other.question?.waits ?? false) - Number(one.question?.waits ?? false))
      .map((one) => {
        const line: Record<string, unknown> = { ...one, ...late(one), branch: access.branch, ...SHOP_CASE_SENTINELS };
        // What a line of the list doesn't say.
        for (const field of ["statement", "evidence", "history", "decision", "can_add", "can_appeal"])
          Reflect.deleteProperty(line, field);
        return line;
      });
    return json(200, { ...paged(items, query), server_time });
  }
  const one = mine.find((it) => it.id === route[2]);
  if (!one) return refusal(404, "NOT_FOUND");
  if (method === "GET" && route[3] === undefined) return json(200, served(one));
  if (method !== "POST" || route[3] === undefined) return null;
  if (route[3] === "/appeal") {
    const { statement } = body as { statement?: string };
    if (!statement?.trim()) return refusal(422, "INVALID_REQUEST", { param: "statement" });
    if (!one.can_appeal) return refusal(409, "STATE_CONFLICT");
    // It moves no money, and what was decided stands (FQ128).
    Object.assign(one, {
      state: "appealed",
      can_appeal: false,
      can_add: true,
      appeal: { statement, sent_at: server_time },
      history: [...one.history, { kind: "appealed", at: server_time, text: statement }],
      updated_at: server_time,
    });
    return json(201, served(one));
  }
  const { text, photo_upload_ids: photos = [] } = body as { text?: string; photo_upload_ids?: string[] };
  if (text === undefined && photos.length === 0) return refusal(422, "INVALID_REQUEST", { param: "text" });
  const lacking = photosIn(photos);
  if (lacking) return lacking;
  if (!one.can_add) return refusal(409, "STATE_CONFLICT");
  if (one.question?.waits) one.question = { ...one.question, waits: false, answered_at: server_time };
  one.evidence = [...one.evidence, ...photos];
  one.history = [
    ...one.history,
    {
      kind: "answer",
      at: server_time,
      ...(text === undefined ? {} : { text }),
      ...(photos.length > 0 ? { photos: photos.length } : {}),
    },
  ];
  one.updated_at = server_time;
  return json(201, served(one));
}

// Stage 3, slice 6 (M09): the prices asked of a branch, as the contract describes them
// (`listBranchPriceInquiries`, `answerPriceInquiry`, `withdrawPriceAnswer`): a row a pack, those who wait
// first, the first asked first; an answer for one buyer alone, at the version read, that publishes nothing.
export type FakeAsker = {
  id: string;
  askedAt: string;
  answer?: { version: number; amount: number; answeredAt: string; withdrawn?: boolean };
};
export type FakeAskedPack = { entry: Entry; askers: FakeAsker[] };
/** The buyers who ask a branch for a pack's price, each by the time they asked. */
export function askedOf(branchId: string, entry: Entry, askedAt: readonly string[]): FakeAskedPack {
  const pack: FakeAskedPack = {
    entry,
    askers: askedAt.map((one, index) => ({ id: `inq_${entry.id}_${String(index + 1)}`, askedAt: one })),
  };
  world.askers.set(branchId, [...(world.askers.get(branchId) ?? []), pack]);
  return pack;
}
const givenBody = (one: FakeAsker) =>
  one.answer && {
    id: `ans_${one.id}`,
    version: one.answer.version,
    state: one.answer.withdrawn ? "withdrawn" : "held",
    amount_xof: one.answer.amount,
    answered_at: one.answer.answeredAt,
    expires_at: dayAfter(one.answer.answeredAt),
    ...planted,
  };
const holdsFor = (one: FakeAsker) =>
  one.answer !== undefined && one.answer.withdrawn !== true && holdsNow(one.answer.answeredAt);

function askedPackRow(branchId: string, pack: FakeAskedPack) {
  const live = [...pack.askers]
    .filter((one) => holdsNow(one.askedAt) || holdsFor(one))
    .sort((a, b) => a.askedAt.localeCompare(b.askedAt) || a.id.localeCompare(b.id));
  const askers = [...live.filter((one) => !holdsFor(one)), ...live.filter(holdsFor)];
  const line = world.prices.get(branchId)?.find((one) => one.entry.id === pack.entry.id);
  return {
    variant: cardOfEntry(pack.entry),
    waiting: live.filter((one) => !holdsFor(one)).length,
    askers: askers.slice(0, 50).map((one) => ({
      inquiry_id: one.id,
      asked_at: one.askedAt,
      expires_at: dayAfter(one.askedAt),
      ...(one.answer ? { answer: givenBody(one) } : {}),
      // Nothing of the buyer is ever here: planted, so the app's whitelist is what proves it.
      zones: [LEAD_SENTINELS.name],
      ...planted,
    })),
    asker_count: askers.length,
    price: priceLine(line ?? { entry: pack.entry, version: 0 }),
    ...planted,
  };
}

function branchAskedAnswer(
  method: string,
  path: string,
  query: URLSearchParams,
  ifMatch: string | undefined,
  body: unknown,
): Response | null {
  const found =
    /^\/v1\/branches\/([^/]+)\/(?:price-inquiries(?:\/([^/]+)\/answers)?|price-answers\/([^/]+)\/withdrawal)$/.exec(
      path,
    );
  if (!found) return null;
  const [, branchId = "", inquiryId, answerId] = found;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("confirm_prices")) return refusal(403, "FORBIDDEN");
  const packs = world.askers.get(branchId) ?? [];
  if (method === "GET") {
    const variant = query.get("variant_id");
    const rows = packs
      .filter((one) => variant === null || one.entry.id === variant)
      .map((one) => askedPackRow(branchId, one))
      .filter((row) => row.asker_count > 0)
      .sort((a, b) => Number(b.waiting > 0) - Number(a.waiting > 0));
    return json(200, { branch: access.branch, ...paged(rows, query), server_time: world.priceTime });
  }
  if (method !== "POST") return null;
  const asker = packs
    .flatMap((one) => one.askers)
    .find((one) => one.id === inquiryId || (answerId !== undefined && `ans_${one.id}` === answerId));
  if (!asker) return refusal(404, "NOT_FOUND");
  const version = asker.answer?.version ?? 0;
  if (answerId !== undefined) {
    if (ifMatch !== `"${String(version)}"`) return refusal(409, "VERSION_CONFLICT", { current_version: version });
    if (!asker.answer || !holdsFor(asker)) return refusal(409, "STATE_CONFLICT");
    asker.answer = { ...asker.answer, version: version + 1, withdrawn: true };
  } else {
    const sent = body as { amount_xof: number; expected_version: number };
    if (!holdsNow(asker.askedAt)) return refusal(409, "STATE_CONFLICT");
    if (sent.expected_version !== version) return refusal(409, "VERSION_CONFLICT", { current_version: version });
    asker.answer = { version: version + 1, amount: sent.amount_xof, answeredAt: world.priceTime };
  }
  return json(201, { answer: givenBody(asker), server_time: world.priceTime });
}

function leadsAnswer(method: string, path: string, query: URLSearchParams): Response | null {
  const found = /^\/v1\/branches\/([^/]+)\/(leads|offers)(?:\/([^/]+))?$/.exec(path);
  if (!found || method !== "GET") return null;
  const [, branchId = "", kind, id] = found;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("answer_requests")) return refusal(403, "FORBIDDEN");
  const leads = world.leads.get(branchId) ?? [];
  if (kind === "offers" && id === undefined) {
    // `listBranchOffers` (Offres): the branch's own offers, newest sent first, never whether the
    // buyer sees one (T8).
    const items = [...world.offers.values()]
      .filter((offer) => offer.branch.id === branchId)
      .sort((a, b) => String(b.sent_at).localeCompare(String(a.sent_at)) || a.id.localeCompare(b.id))
      .map((offer) => ({
        id: offer.id,
        version: offer.version,
        intent_id: offer.intent_id,
        intent_revision: offer.intent_revision,
        branch: offer.branch,
        product: offer.product,
        quantity: offer.quantity,
        total_xof: offer.total_xof,
        valid_until: offer.valid_until,
        state: offer.state,
        sent_at: offer.sent_at,
        ...planted,
      }));
    return json(200, { ...paged(items, query), server_time: LEAD_TIME });
  }
  if (kind === "offers") {
    const offer = id === undefined ? undefined : world.offers.get(id);
    return offer && offer.branch.id === branchId
      ? json(200, { ...offer, ...threadIdOf(String(offer.intent_id), branchId) })
      : refusal(404, "NOT_FOUND");
  }
  if (id !== undefined) {
    const lead = leads.find((one) => one.id === id);
    if (!lead) return refusal(404, "NOT_FOUND");
    // The detail names the product by its snapshot (`product`), not by the summary's title and image.
    const detail: Record<string, unknown> = {
      ...lead,
      ...nestedPlanted(lead),
      ...planted,
      ...threadIdOf(lead.id, branchId),
    };
    delete detail.title;
    delete detail.image;
    return json(200, detail);
  }
  const order = (one: FakeLead) => (one.state === "open" ? 0 : 1);
  const items = [...leads]
    .sort((a, b) => order(a) - order(b) || b.received_at.localeCompare(a.received_at) || a.id.localeCompare(b.id))
    .map((lead) => {
      const offer = lead.offers.at(-1);
      return {
        id: lead.id,
        reference: lead.reference,
        branch: lead.branch,
        state: lead.state,
        quantity: lead.quantity,
        condition: lead.condition,
        expires_at: lead.expires_at,
        received_at: lead.received_at,
        title: lead.title,
        ...(lead.image === undefined ? {} : { image: lead.image }),
        ...(offer ? { offer_state: offer.state } : {}),
        ...(lead.category ? { category: lead.category } : {}),
        ...(lead.wants_cheaper ? { wants_cheaper: true } : {}),
        ...nestedPlanted(lead),
        ...planted,
      };
    });
  return json(200, { ...paged(items, query), server_time: LEAD_TIME });
}

const PAGE = (query: URLSearchParams, fallback: number) => {
  const limit = Number(query.get("limit") ?? fallback);
  const start = Number(query.get("cursor") ?? 0);
  return { limit, start };
};
function paged<T>(items: readonly T[], query: URLSearchParams, fallback = 20) {
  const { limit, start } = PAGE(query, fallback);
  const next = start + limit < items.length ? String(start + limit) : undefined;
  return { items: items.slice(start, start + limit), ...(next === undefined ? {} : { next_cursor: next }) };
}

const CATALOG_TASK_LIST = ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock"];
const sortedProducts = (rows: readonly Registration[]) =>
  [...rows].sort(
    (a, b) =>
      String(a.variant.title).localeCompare(String(b.variant.title), "fr") ||
      a.condition.localeCompare(b.condition) ||
      a.id.localeCompare(b.id),
  );

const heldAt = (branchId: string, variantId: string, condition: string) =>
  (world.products.get(branchId) ?? []).find(
    (one) => one.variant.id === variantId && one.condition === condition && one.state !== "removed",
  );
const stockLineAt = (branchId: string, variantId: string, condition: string) =>
  (world.stock.get(branchId) ?? []).find((one) => one.variant.id === variantId && one.condition === condition);

/** An answer without one of its fields. */
const without = (value: object, field: string) =>
  Object.fromEntries(Object.entries(value).filter(([one]) => one !== field)) as Record<string, unknown>;

/** A product's price and count at a branch, as its own page and Mes produits read them (ADR-090): the price for whoever
 * may give one, while the product may have one; the count for all the staff, once there's one. */
function priceAndStockAt(branchId: string, entry: Entry, condition: "new" | "used"): Record<string, unknown> {
  const line = stockLineAt(branchId, entry.id, condition);
  const stock = line ? { stock: { counts: line.counts, version: line.version, ...planted } } : {};
  const held = heldAt(branchId, entry.id, condition);
  const gives = accessAt(branchId)?.capabilities.includes("confirm_prices") ?? false;
  if (!gives || held?.state === "paused" || entry.status === "archived") return stock;
  const reason = condition === "used" ? ("used" as const) : world.unpriced.get(entry.id);
  if (reason !== undefined) return { ...stock, no_price_reason: reason };
  if (world.hiddenPrices.has(branchId)) return stock;
  const said = (world.prices.get(branchId) ?? []).find((one) => one.entry.id === entry.id) ?? { entry, version: 0 };
  const price = without(
    priceLine({
      ...said,
      outOfStock: held?.availability === "unavailable" || line?.counts.on_hand === 0,
      noFreeUnit: line?.counts.free === 0,
    }),
    "variant",
  );
  // The last price of a product the branch doesn't sell counts for nobody, and says no reason but « never ».
  if (held || price.version === 0)
    return { ...stock, price: held ? price : { ...price, not_current_reason: "never_priced" } };
  return { ...stock, price: { ...without(price, "not_current_reason"), current: false } };
}

/** A line of Mes produits (ADR-090): the registration, with its price and its count. */
function listedAt(branchId: string, row: Registration) {
  const entry = world.entries.find((one) => one.id === row.variant.id);
  if (row.state === "removed" || !entry) return row;
  return { ...row, ...without(priceAndStockAt(branchId, entry, row.condition), "no_price_reason") };
}
const pricesHiddenAt = (branchId: string) =>
  world.hiddenPrices.has(branchId) ? { prices_hidden_reason: world.hiddenPrices.get(branchId) } : {};

type SentSave = {
  variant_id: string;
  condition: "new" | "used";
  expected_version: number;
  price?: { amount_xof: number; expected_version: number };
  count?: { counted_on_hand: number; expected_version: number };
  availability?: "available" | "unavailable";
  details?: SentDetails;
};
/** `getBranchProduct` and `saveBranchProduct`: everything is judged before anything is written. */
function productPageAnswer(method: string, path: string, body: unknown): Response | null {
  const sheet = /^\/v1\/branches\/([^/]+)\/products\/([^/]+)$/u.exec(path);
  const save = /^\/v1\/branches\/([^/]+)\/product-saves$/u.exec(path);
  const branchId = sheet?.[1] ?? save?.[1];
  if (branchId === undefined) return null;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (sheet && method === "GET") {
    const entry = world.entries.find((one) => one.id === sheet[2]);
    if (!entry) return refusal(404, "NOT_FOUND", { param: "variant_id" });
    const conditions = (["new", "used"] as const).filter(
      (one) => (entry.status === "published" && entry.conditions.includes(one)) || heldAt(branchId, entry.id, one),
    );
    return json(200, {
      branch: access.branch,
      variant: entry,
      lines: conditions.map((condition) => {
        const held = heldAt(branchId, entry.id, condition);
        return {
          condition,
          ...(held
            ? {
                registration: {
                  id: held.id,
                  version: held.version,
                  state: held.state,
                  availability: held.availability,
                  ...planted,
                },
              }
            : {}),
          ...priceAndStockAt(branchId, entry, condition),
          ...(held && detailsAt(branchId, entry.id, condition)
            ? { details: { ...detailsAt(branchId, entry.id, condition), ...planted } }
            : {}),
          ...planted,
        };
      }),
      ...pricesHiddenAt(branchId),
      server_time: world.priceTime,
      ...planted,
    });
  }
  if (!save || method !== "POST") return null;
  if (!access.capabilities.some((capability) => CATALOG_TASK_LIST.includes(capability)))
    return refusal(403, "FORBIDDEN");
  const sent = body as SentSave;
  if (
    (sent.price && !access.capabilities.includes("confirm_prices")) ||
    (sent.count && !access.capabilities.includes("adjust_stock"))
  )
    return refusal(403, "FORBIDDEN");
  const entry = world.entries.find((one) => one.id === sent.variant_id);
  if (!entry) return refusal(404, "NOT_FOUND", { param: "variant_id" });
  if (sent.count && sent.availability) return refusal(422, "INVALID_REQUEST", { param: "availability" });
  if (sent.price && (sent.count?.counted_on_hand === 0 || sent.availability === "unavailable"))
    return refusal(422, "INVALID_REQUEST", { param: "price" });
  if (entry.status === "archived") return refusal(409, "STATE_CONFLICT", { param: "variant_id" });
  if (!entry.conditions.includes(sent.condition)) return refusal(422, "INVALID_REQUEST", { param: "condition" });
  const held = heldAt(branchId, entry.id, sent.condition);
  const old = (version: number | undefined, param: string) =>
    refusal(409, "VERSION_CONFLICT", { param, ...(version ? { current_version: version } : {}) });
  if ((held?.version ?? 0) !== sent.expected_version) return old(held?.version, "expected_version");
  const said = priceAndStockAt(branchId, entry, sent.condition);
  const line = stockLineAt(branchId, entry.id, sent.condition);
  if (sent.price && !("price" in said)) return refusal(409, "STATE_CONFLICT", { param: "price" });
  const priced = (world.prices.get(branchId) ?? []).find((one) => one.entry.id === entry.id);
  if (sent.price && (priced?.version ?? 0) !== sent.price.expected_version) return old(priced?.version, "price");
  if (sent.count && (line?.version ?? 0) !== sent.count.expected_version) return old(line?.version, "count");
  const unkept =
    sent.details &&
    detailsRefused(branchId, sent.details, detailsAt(branchId, entry.id, sent.condition), "details", sent.condition);
  if (unkept) return unkept;
  if (sent.details) keepDetails(branchId, entry.id, sent.condition, sent.details);
  if (sent.count) {
    const before = line?.counts ?? { on_hand: 0, free: 0, reserved: 0, pooled: 0 };
    const next: Line = {
      variant: { id: entry.id, label: entry.title },
      condition: sent.condition,
      counts: countsOf(before, sent.count.counted_on_hand),
      version: (line?.version ?? 0) + 1,
      updated_at: world.priceTime,
    };
    world.stock.set(branchId, [...(world.stock.get(branchId) ?? []).filter((one) => one !== line), next]);
  }
  if (sent.price) {
    const next = priced ?? priceAt(branchId, entry, null);
    next.version += 1;
    next.availability = "in_stock";
    next.amount_xof = sent.price.amount_xof;
    next.confirmed_at = world.priceTime;
    delete next.withdrawal;
  }
  const availability = sent.count
    ? sent.count.counted_on_hand > 0
      ? ("available" as const)
      : ("unavailable" as const)
    : // A price alone says there are some, but for a product counted at none.
      (sent.availability ?? (sent.price && line?.counts.on_hand !== 0 ? ("available" as const) : undefined));
  const row =
    held ?? registered(branchId, entry, { condition: sent.condition, version: 0, registered_at: world.priceTime });
  Object.assign(row, {
    version: row.version + 1,
    confirmed_at: world.priceTime,
    updated_at: world.priceTime,
    ...(availability === undefined ? {} : { availability }),
  });
  return json(201, {
    product: listedAt(branchId, { ...row }),
    ...pricesHiddenAt(branchId),
    server_time: world.priceTime,
    ...planted,
  });
}

/** A shop's own photo of a product (ADR-104), as its staff read it. */
export const ownPhoto = (uploadId: string) => ({
  upload_id: uploadId,
  url: `https://${STORAGE}/own/${uploadId}.jpg`,
  small_url: `https://${STORAGE}/own/${uploadId}-small.jpg`,
  url_expires_at: "2026-12-09T09:00:00.000Z",
  width: 1200,
  height: 900,
});

/** What a shop tells the buyers about its product (ADR-092): kept by branch, product and condition, whole at each save. */
export type OwnDetailsHeld = {
  id: string;
  note?: string;
  voice?: { recording_id: string; seconds: number };
  photos?: ReturnType<typeof ownPhoto>[];
  saved_at: string;
  taken_off_at?: string;
};
const detailsKey = (branchId: string, variantId: string, condition: string) =>
  [branchId, variantId, condition].join(" ");
export const detailsAt = (branchId: string, variantId: string, condition: string) =>
  world.details.get(detailsKey(branchId, variantId, condition));
export function holdDetails(branchId: string, variantId: string, condition: string, held: Partial<OwnDetailsHeld>) {
  const next = { id: `det_${String(world.details.size + 1)}`, saved_at: world.priceTime, ...held };
  world.details.set(detailsKey(branchId, variantId, condition), next);
  return next;
}
type SentDetails = { note?: string; recording_id?: string; photo_upload_ids?: string[] };
/** Why a save's details can't be kept, or null: a product's, or a shop's own words about itself, where a phone number is
 * refused too. */
function detailsRefused(
  branchId: string,
  sent: SentDetails,
  had: OwnDetailsHeld | undefined,
  of: "details" | "presentation" = "details",
  condition = "none",
): Response | null {
  if (sent.note !== undefined && (holdsLink(sent.note) || (of === "presentation" && givesPhoneNumber(sent.note))))
    return refusal(422, "INVALID_REQUEST", { param: `${of}.note` });
  const kept = had?.taken_off_at === undefined ? (had?.photos ?? []).map((one) => one.upload_id) : [];
  const photos = sent.photo_upload_ids ?? [];
  if (photos.length > (condition === "new" ? 3 : 0))
    return refusal(422, "INVALID_REQUEST", { param: `${of}.photo_upload_ids` });
  for (const [at, id] of photos.entries()) {
    if (kept.includes(id)) continue;
    const photo = world.uploads.get(id);
    const param = `${of}.photo_upload_ids.${String(at)}`;
    if (photo?.purpose !== "product_photo") return refusal(404, "NOT_FOUND", { param });
    if (photo.status !== "ready") return refusal(409, "MEDIA_NOT_READY", { param });
  }
  if (sent.recording_id === undefined) return null;
  const param = `${of}.recording_id`;
  if (had?.voice?.recording_id === sent.recording_id && had.taken_off_at === undefined) return null;
  const upload = world.uploads.get(sent.recording_id);
  if (upload?.purpose !== `recording ${branchId}` || upload.status === "rejected")
    return refusal(404, "NOT_FOUND", { param });
  return upload.status === "ready" ? null : refusal(409, "MEDIA_NOT_READY", { param });
}
/** What's kept of a save: nothing, what there was when it's the same, taken off or not, or new ones under their own id. */
function keptDetails(sent: SentDetails, had: OwnDetailsHeld | undefined): OwnDetailsHeld | undefined {
  const before = had?.taken_off_at === undefined ? (had?.photos ?? []) : [];
  const photos = sent.photo_upload_ids?.map(ownPhoto) ?? before;
  if (sent.note === undefined && sent.recording_id === undefined && photos.length === 0) return undefined;
  if (
    had &&
    sent.note === had.note &&
    sent.recording_id === had.voice?.recording_id &&
    photos.map((one) => one.upload_id).join() === before.map((one) => one.upload_id).join()
  )
    return had;
  world.recordings += 1;
  return {
    id: `det_s${String(world.recordings)}`,
    saved_at: world.priceTime,
    ...(sent.note === undefined ? {} : { note: sent.note }),
    ...(photos.length === 0 ? {} : { photos }),
    ...(sent.recording_id === undefined
      ? {}
      : {
          voice:
            had?.voice?.recording_id === sent.recording_id
              ? had.voice
              : { recording_id: sent.recording_id, seconds: 14 },
        }),
  };
}
function keepDetails(branchId: string, variantId: string, condition: string, sent: SentDetails) {
  const kept = keptDetails(sent, detailsAt(branchId, variantId, condition));
  if (kept) world.details.set(detailsKey(branchId, variantId, condition), kept);
  else world.details.delete(detailsKey(branchId, variantId, condition));
}
/** `createShopRecording`, `getShopRecordingUpload`, `getShopRecording` and `reportShopDetails`. */
function shopDetailsAnswer(method: string, path: string, body: unknown): Response | null {
  const recording = /^\/v1\/branches\/([^/]+)\/recordings(?:\/([^/]+))?$/u.exec(path);
  if (recording) {
    const branchId = recording[1] ?? "";
    const access = accessAt(branchId);
    if (!access) return refusal(404, "NOT_FOUND");
    if (!access.capabilities.some((one) => CATALOG_TASK_LIST.includes(one))) return refusal(403, "FORBIDDEN");
    if (method === "POST" && recording[2] === undefined) {
      const sent = body as { content_type: string; byte_size: number };
      if (sent.content_type !== "audio/mp4" || sent.byte_size < 1 || sent.byte_size > 1_000_000)
        return refusal(422, "INVALID_REQUEST", { param: "byte_size" });
      const id = `rec_${String(world.uploads.size + 1)}`;
      world.uploads.set(id, { id, ...sent, purpose: `recording ${branchId}`, status: "pending" });
      return json(201, {
        recording_id: id,
        upload_url: `https://${STORAGE}/upload/sign/pending/${id}?token=ticket-sentinel-${id}`,
        headers: [
          { name: "Content-Type", value: sent.content_type },
          { name: "Cache-Control", value: "no-store" },
        ],
        expires_at: "2026-12-09T08:15:00.000Z",
        server_time: SERVER_TIME,
      });
    }
    const upload = world.uploads.get(recording[2] ?? "");
    if (method !== "GET" || upload?.purpose !== `recording ${branchId}`) return refusal(404, "NOT_FOUND");
    return json(200, {
      id: upload.id,
      status: upload.status,
      ...(upload.status === "ready" ? { seconds: 14 } : {}),
      ...(upload.rejection ? { rejection: upload.rejection } : {}),
      created_at: SERVER_TIME,
      server_time: SERVER_TIME,
    });
  }
  const heard = /^\/v1\/product-details\/([^/]+)\/(recording|reports)$/u.exec(path);
  const id = heard?.[1] ?? "";
  if (!heard || world.detailsGone.has(id)) return heard ? refusal(404, "NOT_FOUND") : null;
  if (method === "GET" && heard[2] === "recording")
    return json(200, {
      url: `https://${STORAGE}/voices/${id}.m4a?token=voice-sentinel`,
      url_expires_at: "2026-12-09T08:50:00.000Z",
      seconds: 14,
      server_time: SERVER_TIME,
    });
  if (method !== "POST" || heard[2] !== "reports") return null;
  const asked = body as { reason?: string; note?: string } | undefined;
  if (!REPORT_REASONS.includes(asked?.reason ?? "")) return refusal(422, "INVALID_REQUEST", { param: "reason" });
  return json(201, { id: `rpt_${id}`, received_at: world.priceTime, note: THREAD_SENTINELS.staff });
}

function productsAnswer(method: string, path: string, query: URLSearchParams, body: unknown): Response | null {
  const page = productPageAnswer(method, path, body);
  if (page) return page;
  if (method === "GET" && path === "/v1/shop-types") return json(200, { items: world.shopTypes });
  if (method === "GET" && (path === "/v1/catalog/entries" || path === "/v1/catalog/brands")) {
    const words = fold(query.get("q") ?? "")
      .split(/\s+/)
      .filter(Boolean);
    const type = world.shopTypes.find((one) => one.id === query.get("shop_type_id"));
    const category = query.get("category_id");
    const brand = path === "/v1/catalog/entries" ? query.get("brand") : null;
    const items = world.entries.filter(
      (entry) =>
        entry.status === "published" &&
        words.every((word) => fold(entry.title).includes(word)) &&
        (type === undefined || type.category_ids.includes(entry.category_id)) &&
        (category === null || entry.category_id === category) &&
        (brand === null || fold(entry.brand ?? "") === fold(brand)),
    );
    if (path === "/v1/catalog/entries") {
      // A search for families and variants (B05) gives the families first; M07's asks variants only.
      const families =
        query.get("kind") === "variant" || type !== undefined || category !== null || brand !== null
          ? []
          : world.families.filter(
              (family) => family.status === "published" && words.every((word) => fold(family.title).includes(word)),
            );
      // A list has the main photo alone.
      const found = [...families, ...items].map((one) => ({ ...one, images: undefined }));
      return json(200, { ...paged(found, query), total: found.length });
    }
    const brands = new Map<string, { name: string; entries: number }>();
    for (const entry of items) {
      if (!entry.brand) continue;
      const held = brands.get(fold(entry.brand)) ?? { name: entry.brand, entries: 0 };
      brands.set(fold(entry.brand), { ...held, entries: held.entries + 1 });
    }
    const sorted = [...brands.values()].sort((a, b) => fold(a.name).localeCompare(fold(b.name), "fr"));
    return json(200, paged(sorted, query));
  }
  const entry = /^\/v1\/catalog\/entries\/([^/]+)$/.exec(path);
  if (method === "GET" && entry) {
    const family = world.families.find((one) => one.id === entry[1]);
    if (family) {
      // An archived family lists no variants; they stay published and readable alone (api PR #108).
      const variants = world.entries
        .filter((one) => family.status === "published" && one.family.id === family.id && one.status === "published")
        .map(cardOfEntry)
        .sort((a, b) => a.title.localeCompare(b.title, "fr"));
      return json(200, { ...family, variants });
    }
    const found = world.entries.find((one) => one.id === entry[1]);
    return found ? json(200, found) : refusal(404, "NOT_FOUND", { param: "entry_id" });
  }
  const products = /^\/v1\/branches\/([^/]+)\/(products|product-changes)$/.exec(path);
  if (!products) return null;
  const [, branchId = "", sub] = products;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  const rows = world.products.get(branchId) ?? [];
  if (method === "GET" && sub === "products") {
    const state = query.get("state");
    const availability = query.get("availability");
    const items = sortedProducts(rows).filter(
      (one) => (state === null || one.state === state) && (availability === null || one.availability === availability),
    );
    return json(200, {
      ...paged(
        items.map((one) => listedAt(branchId, one)),
        query,
      ),
      ...pricesHiddenAt(branchId),
      server_time: world.priceTime,
    });
  }
  if (method !== "POST") return null;
  if (!access.capabilities.some((capability) => CATALOG_TASK_LIST.includes(capability)))
    return refusal(403, "FORBIDDEN");
  const batch = (results: unknown[]) =>
    json(201, { id: `bpb_${String(world.calls.length)}`, branch: access.branch, results, server_time: SERVER_TIME });
  if (sub === "products") {
    const sent = body as {
      selections: { variant_id: string; condition: "new" | "used"; availability?: Registration["availability"] }[];
      confirmed?: unknown;
    };
    if (sent.confirmed !== true || sent.selections.length === 0)
      return refusal(422, "INVALID_REQUEST", { param: "confirmed" });
    const results = sent.selections.map(({ variant_id, condition, availability = "unknown" }) => {
      const found = world.entries.find((one) => one.id === variant_id);
      if (!found) return { outcome: "rejected", variant_id, condition, reason: "not_published" };
      if (found.status === "archived") return { outcome: "rejected", variant_id, condition, reason: "archived" };
      if (!found.conditions.includes(condition))
        return { outcome: "rejected", variant_id, condition, reason: "condition_not_allowed" };
      const now = world.products.get(branchId) ?? [];
      const held = now.find(
        (one) => one.variant.id === variant_id && one.condition === condition && one.state !== "removed",
      );
      if (held) return { outcome: "unchanged", variant_id, condition, registration: held };
      const row = registered(branchId, found, {
        condition,
        availability,
        registered_at: SERVER_TIME,
        confirmed_at: SERVER_TIME,
        updated_at: SERVER_TIME,
      });
      return { outcome: "registered", variant_id, condition, registration: row };
    });
    return batch(results);
  }
  const sent = body as {
    changes: { action: string; registration_id: string; expected_version: number; availability?: string }[];
    confirmed: boolean;
  };
  const ids = sent.changes.map((one) => one.registration_id);
  if (new Set(ids).size !== ids.length) return refusal(422, "INVALID_REQUEST", { param: "changes" });
  const results = sent.changes.map((change) => {
    const row = rows.find((one) => one.id === change.registration_id);
    const id = change.registration_id;
    if (!row) return { outcome: "rejected", registration_id: id, reason: "not_published" };
    if (row.version !== change.expected_version)
      return { outcome: "rejected", registration_id: id, reason: "version_conflict" };
    if (row.state === "removed") return { outcome: "rejected", registration_id: id, reason: "removed" };
    if (row.variant_status === "archived" && change.action !== "remove")
      return { outcome: "rejected", registration_id: id, reason: "archived" };
    const next: Partial<Registration> =
      change.action === "pause"
        ? { state: "paused" }
        : change.action === "resume"
          ? { state: "active" }
          : change.action === "remove"
            ? { state: "removed" }
            : change.action === "confirm"
              ? { confirmed_at: SERVER_TIME }
              : { availability: change.availability as Registration["availability"] };
    const same = Object.entries(next).every(([name, value]) => row[name as keyof Registration] === value);
    if (same && change.action !== "confirm") return { outcome: "unchanged", registration_id: id, registration: row };
    Object.assign(row, next, { version: row.version + 1, updated_at: SERVER_TIME });
    return { outcome: "changed", registration_id: id, registration: { ...row } };
  });
  return batch(results);
}

function saved(change: Partial<Profile>): Response {
  const profile = { ...world.profile, ...change, version: world.profile.version + 1 };
  profile.profile_complete = Boolean(profile.display_name && profile.locality && profile.zones.length > 0);
  world.profile = profile;
  return json(200, profile);
}

const zonesOf = (localityId: string) => (localityId === bobo.id ? BOBO_ZONES : world.openZones);

/** The fake API: the contract's answers for the routes B02, B03 and B29 use. */
/** Part 4d: a buyer's suggestion of a missing product, as `CatalogSuggestion` describes it. */
export type FakeSuggestion = {
  id: string;
  suggested: { product_name: string; brand?: string; details?: string };
  /** Where it was made from; absent, Trouve-moi ça. */
  feature?: "daily_prices" | "buying_plans";
  current?: { product_name: string; brand?: string; details?: string };
  status: "submitted" | "needs_information" | "resolved" | "rejected";
  exchanges: { kind: "request" | "answer"; message: string; at: string }[];
  entry?: Record<string, unknown>;
  reason?: string;
  version: number;
  created_at: string;
  decided_at?: string;
};

/** A suggestion already sent, as a test sets it up: Ben's television, in review by default. */
export function suggested(more: Partial<FakeSuggestion> = {}): FakeSuggestion {
  const suggestion: FakeSuggestion = {
    id: `sug_${String(world.suggestions.length + 1)}`,
    suggested: { product_name: "Téléviseur 43 pouces", brand: "TCL", details: "Smart TV de 43 pouces." },
    status: "submitted",
    exchanges: [],
    version: 1,
    created_at: "2026-12-08T10:10:00.000Z",
    ...more,
  };
  world.suggestions.unshift(suggestion);
  return suggestion;
}

/** The text fields of a description sent, with the first that holds an address: the server refuses
 * it by name (FQ80). */
function addressIn(sent: Record<string, unknown>, prefix = ""): string | null {
  for (const field of ["product_name", "brand", "details"])
    if (typeof sent[field] === "string" && holdsContactAddress(sent[field])) return `${prefix}${field}`;
  return null;
}

function suggestionsAnswer(
  method: string,
  path: string,
  query: URLSearchParams,
  ifMatch: string | undefined,
  body: unknown,
): Response | null {
  if (method === "POST" && path === "/v1/catalog/suggestions") {
    const sent = body as {
      product_name?: unknown;
      brand?: string;
      details?: string;
      feature?: FakeSuggestion["feature"];
    };
    if (typeof sent.product_name !== "string" || sent.product_name === "" || sent.product_name.length > 80)
      return refusal(422, "INVALID_REQUEST", { param: "product_name" });
    const address = addressIn(sent);
    if (address) return refusal(422, "INVALID_REQUEST", { param: address });
    const suggestion: FakeSuggestion = {
      id: `sug_${String(world.suggestions.length + 1)}`,
      suggested: {
        product_name: sent.product_name,
        ...(sent.brand ? { brand: sent.brand } : {}),
        ...(sent.details ? { details: sent.details } : {}),
      },
      ...(sent.feature ? { feature: sent.feature } : {}),
      status: "submitted",
      exchanges: [],
      version: 1,
      created_at: world.intentTime,
    };
    world.suggestions.unshift(suggestion);
    return json(201, suggestion);
  }
  if (method === "GET" && path === "/v1/me/catalog-suggestions") return json(200, paged(world.suggestions, query));
  const one = /^\/v1\/catalog\/suggestions\/([^/]+)(\/answers)?$/.exec(path);
  const suggestion = one ? world.suggestions.find((each) => each.id === one[1]) : undefined;
  if (method === "GET" && one && !one[2]) return suggestion ? json(200, suggestion) : refusal(404, "NOT_FOUND");
  if (method === "POST" && one?.[2]) {
    if (!suggestion) return refusal(404, "NOT_FOUND");
    if (ifMatch !== `"${String(suggestion.version)}"`)
      return refusal(409, "VERSION_CONFLICT", { current_version: suggestion.version });
    if (suggestion.status !== "needs_information") return refusal(409, "STATE_CONFLICT");
    const sent = body as { message?: unknown };
    if (typeof sent.message !== "string" || sent.message === "")
      return refusal(422, "INVALID_REQUEST", { param: "message" });
    if (holdsContactAddress(sent.message)) return refusal(422, "INVALID_REQUEST", { param: "message" });
    suggestion.exchanges.push({ kind: "answer", message: sent.message, at: world.intentTime });
    suggestion.status = "submitted";
    suggestion.version += 1;
    return json(201, suggestion);
  }
  return null;
}

// Stage 2A slice 3 (B05): the buyer's Trouve-moi ça session, as the contract describes it
// (packages/contracts/src/schemas/ai.ts `IntentGuidance`), in this fake's catalog: one session at a
// time, `If-Match` checked, a message answered by the turn a test lined up, a tap applied to the
// terms as the server would (the same value confirms it, another replaces it as explicit).
export type GuidanceStep = Record<string, unknown> & { component: string; question: string; skippable: boolean };
type Sourced = { source: string; confirmation_required: boolean };
export type GuidanceTerms = {
  category?: { category: { id: string; name: string; parent_id?: string } } & Sourced;
  product?: { entry: Record<string, unknown> & { id: string } } & Sourced;
  requirements: ({ value: Record<string, unknown> & { key: string }; importance: string } & Sourced)[];
  unknown_keys: string[];
  condition?: { value: string } & Sourced;
  quantity?: { value: number } & Sourced;
  max_total_xof?: { value: number } & Sourced;
};
/** What a message answers: the session's terms, step and candidates after it. */
export type GuidanceTurn = {
  status?: string;
  step: GuidanceStep;
  terms: GuidanceTerms;
  candidates?: { entry: Record<string, unknown>; registrations: number }[];
};
export type FakeGuidance = GuidanceTurn & {
  id: string;
  mode: "individual_search";
  version: number;
  status: string;
  voice_available: boolean;
  messages_left: number;
  created_at: string;
  expires_at: string;
  server_time: string;
  candidates: { entry: Record<string, unknown>; registrations: number }[];
  extra_zones: Place[];
};

export const guidanceStep = (component: string, question: string, extra: object = {}): GuidanceStep => ({
  component,
  question,
  skippable: false,
  ...extra,
});
const inferred = { source: "inferred", confirmation_required: true };
const explicit = { source: "explicit", confirmation_required: false };
const TV_CATEGORY = { id: "cat_tv", name: "Téléviseurs", parent_id: "cat_electronique" };
const fullHdValue = {
  type: "choice",
  key: "resolution",
  label: "Résolution",
  value: "full_hd",
  display: "Full HD",
  on_card: true,
};
/** « télé 43 pouces smart wifi, full hd si possible, 150 000 maximum »: the family inferred, a
 * preference and the condition to confirm, the quantity by default, and the budget as read, which
 * waits for a tap whatever its source (T8, T67). */
export const understoodTurn = (): GuidanceTurn => ({
  status: "awaiting_clarification",
  step: guidanceStep("confirm_values", "confirm_values"),
  terms: {
    category: { category: TV_CATEGORY, ...explicit },
    product: { entry: { ...TV_FAMILY }, ...inferred },
    requirements: [{ value: fullHdValue, importance: "preferred", ...inferred }],
    unknown_keys: [],
    condition: { value: "new", ...inferred },
    quantity: { value: 1, source: "default", confirmation_required: false },
    max_total_xof: { value: 150_000, source: "explicit", confirmation_required: true },
  },
  candidates: [
    { entry: { ...TV_FAMILY }, registrations: 3 },
    { entry: { ...HISENSE }, registrations: 2 },
    { entry: { ...TCL }, registrations: 0 },
  ],
});
/** The question of a preference: the resolution, with the schema's choices and "Je ne sais pas". */
export const resolutionTurn = (): GuidanceTurn => ({
  status: "awaiting_clarification",
  step: guidanceStep("choose_value", "choose_attribute", {
    attribute_key: "resolution",
    option_values: ["hd", "full_hd", "uhd_4k"],
    skippable: true,
  }),
  terms: { category: { category: TV_CATEGORY, ...explicit }, requirements: [], unknown_keys: [] },
  candidates: [],
});

const GUIDANCE_DAY = 24 * 60 * 60 * 1000;
const guidanceNow = () => SERVER_TIME;
const pendingIn = (terms: GuidanceTerms) =>
  [terms.category, terms.product, terms.condition, terms.quantity, terms.max_total_xof, ...terms.requirements].some(
    (one) => one?.confirmation_required === true,
  );
/** A value tapped: the same as one held confirms it; another replaces it as the buyer's own. */
const tapped = (held: { value: unknown } | undefined, value: unknown) =>
  held !== undefined && JSON.stringify(held.value) === JSON.stringify(value)
    ? { source: "confirmed", confirmation_required: false }
    : { source: "explicit", confirmation_required: false };

function guidanceTap(session: FakeGuidance, body: Record<string, unknown>): Response | null {
  const terms = session.terms;
  switch (body.kind) {
    case "category": {
      const category = CATEGORIES.find((one) => one.id === body.category_id);
      if (!category) return refusal(404, "NOT_FOUND", { param: "category_id" });
      terms.category = { category, ...tapped(terms.category && { value: terms.category.category.id }, category.id) };
      return null;
    }
    case "product": {
      const entry =
        world.families.find((one) => one.id === body.entry_id) ?? world.entries.find((one) => one.id === body.entry_id);
      if (!entry || entry.status !== "published" || entry.version !== body.version)
        return refusal(404, "NOT_FOUND", { param: "entry_id" });
      terms.product = { entry: { ...entry }, ...tapped(terms.product && { value: terms.product.entry.id }, entry.id) };
      return null;
    }
    case "requirement": {
      const value = body.value as { type: string; key: string; value: unknown };
      const schema = TV_SCHEMA.attributes.find((one) => one.key === value.key);
      if (!schema || schema.type !== value.type) return refusal(422, "INVALID_REQUEST", { param: "value" });
      const held = terms.requirements.find((one) => one.value.key === value.key);
      const display =
        value.type === "choice"
          ? (schema.choices?.find((one) => one.value === value.value)?.label ?? String(value.value))
          : value.type === "boolean"
            ? value.value === true
              ? "Oui"
              : "Non"
            : `${String(value.value)} ${schema.unit ?? ""}`.trim();
      const next = {
        value: { ...value, label: schema.label, display, on_card: schema.on_card },
        importance: String(body.importance),
        ...tapped(held && { value: held.value.value }, value.value),
      };
      terms.requirements = [...terms.requirements.filter((one) => one.value.key !== value.key), next];
      terms.unknown_keys = terms.unknown_keys.filter((key) => key !== value.key);
      return null;
    }
    case "unknown":
      terms.requirements = terms.requirements.filter((one) => one.value.key !== body.key);
      terms.unknown_keys = [...new Set([...terms.unknown_keys, String(body.key)])];
      return null;
    case "clear":
      if (body.field === "requirement")
        terms.requirements = terms.requirements.filter((one) => one.value.key !== body.key);
      else if (body.field === "category") delete terms.category;
      else if (body.field === "product") delete terms.product;
      else if (body.field === "condition") delete terms.condition;
      else if (body.field === "quantity") delete terms.quantity;
      else if (body.field === "max_total_xof") delete terms.max_total_xof;
      else return refusal(422, "INVALID_REQUEST", { param: "field" });
      return null;
    case "condition":
      terms.condition = { value: String(body.condition), ...tapped(terms.condition, body.condition) };
      return null;
    case "quantity":
      terms.quantity = { value: Number(body.quantity), ...tapped(terms.quantity, body.quantity) };
      return null;
    case "max_total_xof":
      terms.max_total_xof = { value: Number(body.max_total_xof), ...tapped(terms.max_total_xof, body.max_total_xof) };
      return null;
    default:
      return refusal(422, "INVALID_REQUEST", { param: "kind" });
  }
}

/** What a transcription heard when a test lined nothing up: the contract example's words. */
export const HEARD = "télé 43 pouces avec wifi";

function newVoice(): (typeof world)["voice"] {
  return { on: false, disclosure: 1, consent: { state: "none" }, recordings: new Map(), heard: [], issued: new Map() };
}

const consentBody = () => {
  const { consent, disclosure } = world.voice;
  return {
    ...consent,
    disclosure_version: disclosure,
    current: consent.state === "given" && consent.given_version === disclosure,
    server_time: SERVER_TIME,
  };
};

/** The voice consent and a session's recordings, as the contract describes them (slice 4). */
function voiceAnswer(method: string, path: string, body: unknown): Response | null {
  if (path === "/v1/me/voice-consent" && method === "GET") return json(200, consentBody());
  if (path === "/v1/me/voice-consent" && method === "POST") {
    const shown = (body as { disclosure_version?: unknown } | undefined)?.disclosure_version;
    if (shown !== world.voice.disclosure) return refusal(409, "STATE_CONFLICT");
    world.voice.consent = { state: "given", given_version: world.voice.disclosure, given_at: SERVER_TIME };
    return json(201, consentBody());
  }
  if (path === "/v1/me/voice-consent/withdrawal" && method === "POST") {
    if (world.voice.consent.state === "given")
      world.voice.consent = { ...world.voice.consent, state: "withdrawn", withdrawn_at: SERVER_TIME };
    return json(201, consentBody());
  }
  // B05's recordings, M07's on the shop's session (slice 5), or B10's: the same rules on each session's paths.
  const intent = /^\/v1\/intent-guidance\/([^/]+)\/recordings(?:\/([^/]+)\/transcription)?$/.exec(path);
  const shop = /^\/v1\/branches\/([^/]+)\/product-guidance\/([^/]+)\/recordings(?:\/([^/]+)\/transcription)?$/.exec(
    path,
  );
  const day = /^\/v1\/daily-price-guidance\/([^/]+)\/recordings(?:\/([^/]+)\/transcription)?$/.exec(path);
  const buyers = intent ?? day;
  if ((!buyers && !shop) || method !== "POST") return null;
  const id = buyers ? buyers[1] : shop?.[2];
  const recordingId = buyers ? buyers[2] : shop?.[3];
  const session = intent
    ? world.guidance.session
    : day
      ? world.dayGuide.session
      : world.selection.session?.branch.id === shop?.[1]
        ? world.selection.session
        : null;
  if (!session || session.id !== id) return refusal(404, "NOT_FOUND");
  if (!world.voice.on) return refusal(409, "AI_UNAVAILABLE");
  if (!consentBody().current) return refusal(409, "VOICE_CONSENT_REQUIRED");
  if (session.status === "expired") return refusal(409, "SESSION_EXPIRED");
  if (["completed", "discarded", "failed"].includes(session.status)) return refusal(409, "STATE_CONFLICT");
  if (recordingId === undefined) {
    const sent = body as { content_type?: string; byte_size?: number; duration_ms?: number };
    if (sent.content_type !== "audio/mp4") return refusal(422, "INVALID_REQUEST", { param: "content_type" });
    if (typeof sent.byte_size !== "number" || sent.byte_size < 1 || sent.byte_size > 1_000_000)
      return refusal(422, "INVALID_REQUEST", { param: "byte_size" });
    if (typeof sent.duration_ms !== "number" || sent.duration_ms < 1)
      return refusal(422, "INVALID_REQUEST", { param: "duration_ms" });
    if (sent.duration_ms > 30_000) return refusal(422, "AUDIO_TOO_LONG");
    const recording = `rec_${String(world.voice.recordings.size + 1)}`;
    world.voice.recordings.set(recording, { byte_size: sent.byte_size, stored: false });
    world.voice.last = recording;
    return json(201, {
      recording_id: recording,
      upload_url: `https://${STORAGE}/upload/sign/voice/${recording}?token=ticket-sentinel-${recording}`,
      headers: [
        { name: "Content-Type", value: "audio/mp4" },
        { name: "Cache-Control", value: "no-store" },
      ],
      expires_at: "2026-12-09T08:15:00.000Z",
      server_time: SERVER_TIME,
    });
  }
  const recording = world.voice.recordings.get(recordingId);
  if (!recording) return refusal(404, "NOT_FOUND");
  if (recording.text !== undefined) return refusal(409, "STATE_CONFLICT");
  if (!recording.stored) return refusal(409, "MEDIA_NOT_READY", { param: "recording_id" });
  const heard = world.voice.heard.shift() ?? HEARD;
  const status: Record<string, number> = { RATE_LIMITED: 429, AUDIO_TOO_LONG: 422, AUDIO_UNCLEAR: 422 };
  if (/^[A-Z_]+$/.test(heard)) return refusal(status[heard] ?? 409, heard);
  recording.text = heard;
  return json(201, { recording_id: recordingId, text: heard, server_time: SERVER_TIME });
}

function guidanceAnswer(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  if (method === "POST" && path === "/v1/intent-guidance") {
    if (!world.guidance.on) return refusal(409, "AI_UNAVAILABLE");
    const extra = ((body as { extra_zone_ids?: string[] } | undefined)?.extra_zone_ids ?? []).map(
      (id) => world.openZones.find((zone) => zone.id === id) as Place,
    );
    const now = guidanceNow();
    world.guidance.session = {
      id: `aig_${String(world.calls.filter((call) => call.path === "/v1/intent-guidance").length)}`,
      mode: "individual_search",
      version: 1,
      status: "created",
      step: guidanceStep("describe", "describe_need"),
      terms: { requirements: [], unknown_keys: [] },
      candidates: [],
      voice_available: world.voice.on,
      messages_left: 30,
      created_at: now,
      expires_at: new Date(Date.parse(now) + GUIDANCE_DAY).toISOString(),
      server_time: now,
      extra_zones: extra,
    };
    return json(201, world.guidance.session);
  }
  const route = /^\/v1\/intent-guidance\/([^/]+)(?:\/(messages|answers|discard))?$/.exec(path);
  if (!route) return null;
  const [, id, sub] = route;
  const session = world.guidance.session;
  if (!session || session.id !== id) return refusal(404, "NOT_FOUND");
  if (method === "GET" && sub === undefined) return json(200, session);
  if (method !== "POST" || sub === undefined) return null;
  if (sub === "discard") {
    if (session.status === "completed") return refusal(409, "STATE_CONFLICT");
    Object.assign(session, { status: "discarded", version: session.version + 1 });
    return json(201, session);
  }
  if (ifMatch !== `"${String(session.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: session.version });
  if (session.status === "expired") return refusal(409, "SESSION_EXPIRED");
  if (["completed", "discarded", "failed"].includes(session.status)) return refusal(409, "STATE_CONFLICT");
  if (sub === "messages") {
    if (!world.guidance.on) {
      session.status = "failed";
      return refusal(409, "AI_UNAVAILABLE");
    }
    if (session.messages_left === 0) return refusal(409, "STATE_CONFLICT");
    const text = (body as { text?: unknown }).text;
    if (typeof text !== "string" || text.trim() === "" || text.length > 500)
      return refusal(422, "INVALID_REQUEST", { param: "text" });
    const turn = world.guidance.next.shift() ?? understoodTurn();
    Object.assign(session, {
      status: turn.status ?? "awaiting_clarification",
      step: turn.step,
      terms: structuredClone(turn.terms),
      candidates: turn.candidates ?? [],
      version: session.version + 1,
      messages_left: session.messages_left - 1,
    });
    return json(201, session);
  }
  const refused = guidanceTap(session, body as Record<string, unknown>);
  if (refused) return refused;
  const pending = pendingIn(session.terms);
  Object.assign(session, {
    status: pending ? "awaiting_clarification" : "ready_for_review",
    step:
      world.guidance.afterTaps.shift() ??
      (pending ? guidanceStep("confirm_values", "confirm_values") : guidanceStep("review", "review_request")),
    version: session.version + 1,
  });
  return json(201, session);
}

// Stage 2A slice 5 (M07): a shop's Mes produits session, as the contract describes it
// (packages/contracts/src/schemas/ai.ts `ProductSelectionGuidance`), in this fake's catalog: one
// session at a time, bound to its branch, for its staff holding a catalog task (T20), `If-Match`
// checked, a message answered by the turn a test lined up, a tap applied to the filters.
export type SelectionFilters = {
  category?: { category: { id: string; name: string; parent_id?: string } } & Sourced;
  brand?: { value: string } & Sourced;
  attributes: ({ value: Record<string, unknown> & { key: string } } & Sourced)[];
  unknown_keys: string[];
  condition?: { value: string } & Sourced;
};
/** What a message or a tap answers: the session's filters, step and candidates after it. */
export type SelectionTurn = {
  status?: string;
  step: GuidanceStep;
  filters?: SelectionFilters;
  candidates?: { entry: Record<string, unknown>; registered: boolean }[];
};
export type FakeSelection = {
  id: string;
  mode: "merchant_product_selection";
  branch: { id: string; merchant_id: string; name: string; zone: Place };
  version: number;
  status: string;
  step: GuidanceStep;
  filters: SelectionFilters;
  candidates: { entry: Record<string, unknown>; registered: boolean }[];
  voice_available: boolean;
  messages_left: number;
  created_at: string;
  expires_at: string;
  server_time: string;
};
/** « télé hisense 43 smart »: the televisions understood, the screen said, the two models to tick
 * and nothing ticked. */
export const selectionFoundTurn = (): SelectionTurn => ({
  status: "ready_for_review",
  step: guidanceStep("choose_product", "choose_product", { entry_ids: [HISENSE.id, TCL.id] }),
  filters: {
    category: { category: TV_CATEGORY, ...inferred },
    attributes: [{ value: screen43(43), ...explicit }],
    unknown_keys: [],
  },
  candidates: [
    { entry: { ...HISENSE }, registered: false },
    { entry: { ...TCL }, registered: false },
  ],
});
/** The question of a preference: the resolution, with the schema's choices and « Je ne sais pas »,
 * the two televisions under it. */
export const selectionResolutionTurn = (): SelectionTurn => ({
  status: "awaiting_clarification",
  step: guidanceStep("choose_value", "choose_attribute", {
    attribute_key: "resolution",
    option_values: ["hd", "full_hd", "uhd_4k"],
    skippable: true,
  }),
  filters: { category: { category: TV_CATEGORY, ...inferred }, attributes: [], unknown_keys: [] },
  candidates: [
    { entry: { ...HISENSE }, registered: false },
    { entry: { ...TCL }, registered: false },
  ],
});

function selectionAnswer(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  const route = /^\/v1\/branches\/([^/]+)\/product-guidance(?:\/([^/]+)(?:\/(messages|answers|discard))?)?$/.exec(path);
  if (!route) return null;
  const [, branchId = "", id, sub] = route;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.some((capability) => CATALOG_TASK_LIST.includes(capability)))
    return refusal(403, "FORBIDDEN");
  if (id === undefined) {
    if (method !== "POST") return null;
    if (!world.selection.on) return refusal(409, "AI_UNAVAILABLE");
    const now = guidanceNow();
    world.selection.session = {
      id: `aig_sel_${String(world.calls.filter((call) => call.method === "POST" && call.path === path).length)}`,
      mode: "merchant_product_selection",
      branch: access.branch,
      version: 1,
      status: "created",
      step: guidanceStep("describe", "describe_product"),
      filters: { attributes: [], unknown_keys: [] },
      candidates: [],
      voice_available: world.voice.on,
      messages_left: 30,
      created_at: now,
      expires_at: new Date(Date.parse(now) + GUIDANCE_DAY).toISOString(),
      server_time: now,
    };
    return json(201, world.selection.session);
  }
  const session = world.selection.session;
  if (!session || session.id !== id || session.branch.id !== branchId) return refusal(404, "NOT_FOUND");
  if (method === "GET" && sub === undefined) return json(200, session);
  if (method !== "POST" || sub === undefined) return null;
  if (sub === "discard") {
    if (session.status === "completed") return refusal(409, "STATE_CONFLICT");
    Object.assign(session, { status: "discarded", version: session.version + 1 });
    return json(201, session);
  }
  if (ifMatch !== `"${String(session.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: session.version });
  if (session.status === "expired") return refusal(409, "SESSION_EXPIRED");
  if (["completed", "discarded", "failed"].includes(session.status)) return refusal(409, "STATE_CONFLICT");
  const turnOf = (turn: SelectionTurn) => ({
    status: turn.status ?? "awaiting_clarification",
    step: turn.step,
    filters: structuredClone(turn.filters ?? session.filters),
    candidates: turn.candidates ?? session.candidates,
    version: session.version + 1,
  });
  if (sub === "messages") {
    if (!world.selection.on) {
      session.status = "failed";
      return refusal(409, "AI_UNAVAILABLE");
    }
    if (session.messages_left === 0) return refusal(409, "STATE_CONFLICT");
    const { text, recording_id: recording } = body as { text?: unknown; recording_id?: unknown };
    if (typeof text !== "string" || text.trim() === "" || text.length > 500)
      return refusal(422, "INVALID_REQUEST", { param: "text" });
    // A transcript names the session's own recording, once (T70).
    if (recording !== undefined && (typeof recording !== "string" || !world.voice.recordings.has(recording)))
      return refusal(404, "NOT_FOUND", { param: "recording_id" });
    Object.assign(session, turnOf(world.selection.next.shift() ?? selectionFoundTurn()), {
      messages_left: session.messages_left - 1,
    });
    return json(201, session);
  }
  const tap = body as Record<string, unknown>;
  if (!["category", "brand", "attribute", "unknown", "condition", "clear"].includes(String(tap.kind)))
    return refusal(422, "INVALID_REQUEST", { param: "kind" });
  Object.assign(session, turnOf(world.selection.afterTaps.shift() ?? selectionFoundTurn()));
  return json(201, session);
}

// Stage 3, slice 10 (B10): a buyer's search in Le Prix du Jour, as the contract describes it
// (packages/contracts/src/schemas/ai.ts `DailyPriceGuidance`): one session at a time, for the zones it was
// started with, `If-Match` checked, a message or a tap answered by the turn a test lined up.
export type DayFilters = {
  category?: { category: { id: string; name: string; parent_id?: string } } & Sourced;
  name?: { value: string } & Sourced;
  brand?: { value: string } & Sourced;
  grade?: { value: string } & Sourced;
  size?: { value: { value: number; unit: string } } & Sourced;
  attributes: ({ value: Record<string, unknown> & { key: string } } & Sourced)[];
  unknown_keys: string[];
};
export type DayTurn = {
  status?: string;
  step: GuidanceStep & { names?: string[]; sizes?: { value: number; unit: string }[] };
  filters?: Partial<DayFilters>;
  /** Among the packs a test follows. */
  packs?: FakePack[];
};
export type FakeDayGuide = {
  id: string;
  mode: "daily_price_search";
  version: number;
  status: string;
  step: DayTurn["step"];
  filters: DayFilters;
  zones: Place[];
  candidates: Record<string, unknown>[];
  voice_available: boolean;
  messages_left: number;
  created_at: string;
  expires_at: string;
  server_time: string;
};

function dayGuideAnswer(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  const route = /^\/v1\/daily-price-guidance(?:\/([^/]+)(?:\/(messages|answers|discard))?)?$/.exec(path);
  if (!route) return null;
  const [, id, sub] = route;
  const guide = world.dayGuide;
  if (id === undefined) {
    if (method !== "POST") return null;
    if (!guide.on) return refusal(409, "AI_UNAVAILABLE");
    const zones = (body as { zone_ids: string[] }).zone_ids.map(
      (zone) => world.openZones.find((one) => one.id === zone) as Place,
    );
    const now = guidanceNow();
    guide.session = {
      id: `aig_day_${String(world.calls.filter((call) => call.method === "POST" && call.path === path).length)}`,
      mode: "daily_price_search",
      version: 1,
      status: "created",
      step: guidanceStep("describe", "describe_product"),
      filters: { attributes: [], unknown_keys: [] },
      zones: zones.map((zone) => ({ id: zone.id, name: zone.name })),
      candidates: [],
      voice_available: world.voice.on,
      messages_left: 30,
      created_at: now,
      expires_at: new Date(Date.parse(now) + GUIDANCE_DAY).toISOString(),
      server_time: world.priceTime,
    };
    return json(201, guide.session);
  }
  const { session } = guide;
  if (session?.id !== id) return refusal(404, "NOT_FOUND");
  // Its prices are read with each answer (T2).
  session.server_time = world.priceTime;
  if (method === "GET" && sub === undefined) return json(200, session);
  if (method !== "POST" || sub === undefined) return null;
  if (sub === "discard") {
    Object.assign(session, { status: "discarded", version: session.version + 1 });
    return json(201, session);
  }
  if (ifMatch !== `"${String(session.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: session.version });
  if (session.status === "expired") return refusal(409, "SESSION_EXPIRED");
  if (["discarded", "failed"].includes(session.status)) return refusal(409, "STATE_CONFLICT");
  if (sub === "messages") {
    if (!guide.on) {
      session.status = "failed";
      return refusal(409, "AI_UNAVAILABLE");
    }
    if (session.messages_left === 0) return refusal(409, "STATE_CONFLICT");
    const { recording_id: recording } = body as { recording_id?: unknown };
    if (recording !== undefined && (typeof recording !== "string" || !world.voice.recordings.has(recording)))
      return refusal(404, "NOT_FOUND", { param: "recording_id" });
  }
  // Nothing lined up: nothing followed matches.
  const turn: DayTurn = (sub === "messages" ? guide.next : guide.afterTaps).shift() ?? {
    step: guidanceStep("no_match", "no_match"),
    packs: [],
  };
  const zones = session.zones.map((zone) => zone.id);
  Object.assign(session, {
    status: turn.status ?? "awaiting_clarification",
    step: turn.step,
    filters: turn.filters ? { attributes: [], unknown_keys: [], ...structuredClone(turn.filters) } : session.filters,
    candidates: turn.packs?.map((pack) => dayProductOf(pack, dayPricesOf(pack, zones))) ?? session.candidates,
    version: session.version + 1,
    messages_left: session.messages_left - (sub === "messages" ? 1 : 0),
  });
  return json(201, session);
}

/** What a message answers on M06's session: its status, step and draft after it. */
export type OfferGuideTurn = { status?: string; step: GuidanceStep; draft?: Record<string, unknown> };
export type FakeOfferGuide = {
  id: string;
  mode: "merchant_private_offer";
  branch: { id: string; merchant_id: string; name: string; zone: Place };
  intent_id: string;
  intent_revision: number;
  version: number;
  status: string;
  step: GuidanceStep;
  draft: Record<string, unknown>;
  voice_available: boolean;
  messages_left: number;
  created_at: string;
  expires_at: string;
  server_time: string;
};
/** « 145 000 l'unité, garantie 6 mois, valable jusqu'au 11 décembre 18 h » on the lead's TCL: each
 * value to confirm, never a fee or a note (the contract's `offerDrafted`). */
export const offerDraftedTurn = (registrationId: string): OfferGuideTurn => ({
  status: "ready_for_review",
  step: guidanceStep("confirm_values", "confirm_values"),
  draft: {
    registration_id: { value: registrationId, source: "inferred", confirmation_required: true },
    unit_price_xof: { value: 145_000, source: "explicit", confirmation_required: true },
    warranty_months: { value: 6, source: "explicit", confirmation_required: false },
    valid_until: { value: "2026-12-11T18:00:00Z", source: "explicit", confirmation_required: true },
  },
});
/** The shop asks what the Wi-Fi requirement means: M06 / Explication, the values kept. */
export const offerExplainTurn = (registrationId: string): OfferGuideTurn => ({
  ...offerDraftedTurn(registrationId),
  status: "awaiting_clarification",
  step: guidanceStep("explain", "explain_requirement", { attribute_key: "wifi" }),
});

function offerGuideAnswer(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  const create = /^\/v1\/branches\/([^/]+)\/leads\/([^/]+)\/offer-guidance$/.exec(path);
  const route = /^\/v1\/branches\/([^/]+)\/offer-guidance\/([^/]+)(?:\/(messages|answers|discard))?$/.exec(path);
  if (!create && !route) return null;
  const branchId = (create ?? route)?.[1] ?? "";
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("answer_requests")) return refusal(403, "FORBIDDEN");
  if (create) {
    if (method !== "POST") return null;
    const lead = (world.leads.get(branchId) ?? []).find((one) => one.id === create[2]);
    if (!lead) return refusal(404, "NOT_FOUND");
    if (lead.state !== "open") return refusal(409, "STATE_CONFLICT");
    if (!world.offerGuide.on) return refusal(409, "AI_UNAVAILABLE");
    const now = guidanceNow();
    world.offerGuide.session = {
      id: `aig_offer_${String(world.calls.filter((call) => call.method === "POST" && call.path === path).length)}`,
      mode: "merchant_private_offer",
      branch: access.branch,
      intent_id: lead.id,
      intent_revision: lead.revision,
      version: 1,
      status: "created",
      step: guidanceStep("describe", "describe_offer"),
      draft: {},
      voice_available: false,
      messages_left: 30,
      created_at: now,
      expires_at: new Date(Date.parse(now) + GUIDANCE_DAY).toISOString(),
      server_time: now,
    };
    return json(201, world.offerGuide.session);
  }
  const [, , id, sub] = route ?? [];
  const session = world.offerGuide.session;
  if (!session || session.id !== id || session.branch.id !== branchId) return refusal(404, "NOT_FOUND");
  if (method === "GET" && sub === undefined) return json(200, session);
  if (method !== "POST" || sub === undefined) return null;
  if (sub === "discard") {
    if (session.status === "completed") return refusal(409, "STATE_CONFLICT");
    Object.assign(session, { status: "discarded", version: session.version + 1 });
    return json(201, session);
  }
  if (ifMatch !== `"${String(session.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: session.version });
  if (session.status === "expired") return refusal(409, "SESSION_EXPIRED");
  if (["completed", "discarded", "failed"].includes(session.status)) return refusal(409, "STATE_CONFLICT");
  if (sub === "messages") {
    if (!world.offerGuide.on) {
      session.status = "failed";
      return refusal(409, "AI_UNAVAILABLE");
    }
    if (session.messages_left === 0) return refusal(409, "STATE_CONFLICT");
    const { text } = body as { text?: unknown };
    if (typeof text !== "string" || text.trim() === "" || text.length > 500)
      return refusal(422, "INVALID_REQUEST", { param: "text" });
    const lead = (world.leads.get(branchId) ?? []).find((one) => one.id === session.intent_id);
    const turn = world.offerGuide.next.shift() ?? offerDraftedTurn(lead?.matches[0]?.registration_id ?? "");
    Object.assign(session, {
      status: turn.status ?? "ready_for_review",
      step: turn.step,
      draft: structuredClone(turn.draft ?? session.draft),
      version: session.version + 1,
      messages_left: session.messages_left - 1,
    });
    return json(201, session);
  }
  // The form's values: the same as proposed confirms it, another replaces it as explicit.
  const values = body as Record<string, unknown>;
  const fields = ["registration_id", "unit_price_xof", "warranty_months", "valid_until"];
  if (!fields.some((field) => values[field] !== undefined)) return refusal(422, "INVALID_REQUEST", { param: "body" });
  const draft = { ...session.draft };
  for (const field of fields) {
    if (values[field] === undefined) continue;
    const held = draft[field] as { value?: unknown } | undefined;
    draft[field] = {
      value: values[field],
      source: held?.value === values[field] ? "confirmed" : "explicit",
      confirmation_required: false,
    };
  }
  Object.assign(session, {
    draft,
    status: "ready_for_review",
    step: guidanceStep("review", "review_offer"),
    version: session.version + 1,
  });
  return json(201, session);
}

// Stage 6, slice 12 (M13; ai §10.1): a plan's terms in the shop's own words, as the contract's `createCampaignGuidance`
// and its messages describe them: a session for a branch, each message standing by itself.
export type PlanGuideTurn = {
  status?: string;
  step?: GuidanceStep;
  heard?: Record<string, unknown>;
  unsure?: string[];
};
export type FakePlanGuide = Omit<FakeOfferGuide, "mode" | "intent_id" | "intent_revision" | "draft"> & {
  mode: "merchant_offering_plan_creation";
  heard: Record<string, unknown>;
  unsure: string[];
};
/** The contract's own example, said in one sentence, its minimum under its second price (ADR-085). */
export const PLAN_HEARD = {
  places: 30,
  minimum: 5,
  warranty_months: 6,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 10, unit_xof: 13_500 },
    { from: 20, unit_xof: 12_000 },
  ],
  upfront: "deposit",
  deposit_xof: 3_000,
  closes_on: "2026-12-11",
  closes_time: "18:00",
  pickup_from: "2026-12-12",
  pickup_until: "2026-12-18",
};

function planGuideAnswer(method: string, path: string, ifMatch: string | undefined, body: unknown): Response | null {
  const route = /^\/v1\/branches\/([^/]+)\/campaign-guidance(?:\/([^/]+)(?:\/(messages|discard))?)?$/.exec(path);
  if (!route) return null;
  const [, branchId = "", id, sub] = route;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("publish_offers")) return refusal(403, "FORBIDDEN");
  const { planGuide } = world;
  if (id === undefined) {
    if (method !== "POST") return null;
    if (!planGuide.on) return refusal(409, "AI_UNAVAILABLE");
    const now = guidanceNow();
    const session: FakePlanGuide = {
      id: `aig_plan_${String(planGuide.sessions.size + 1)}`,
      mode: "merchant_offering_plan_creation",
      branch: access.branch,
      version: 1,
      status: "created",
      step: guidanceStep("describe", "describe_terms"),
      heard: {},
      unsure: [],
      voice_available: false,
      messages_left: 30,
      created_at: now,
      expires_at: new Date(Date.parse(now) + GUIDANCE_DAY).toISOString(),
      server_time: now,
    };
    planGuide.sessions.set(session.id, session);
    return json(201, session);
  }
  const session = planGuide.sessions.get(id);
  if (session?.branch.id !== branchId) return refusal(404, "NOT_FOUND");
  if (method === "GET" && sub === undefined) return json(200, session);
  if (method !== "POST" || sub === undefined) return null;
  if (sub === "discard") {
    Object.assign(session, { status: "discarded", version: session.version + 1 });
    return json(201, session);
  }
  if (ifMatch !== `"${String(session.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: session.version });
  if (session.status === "expired") return refusal(409, "SESSION_EXPIRED");
  if (["understanding", "discarded", "failed"].includes(session.status) || session.messages_left === 0)
    return refusal(409, "STATE_CONFLICT");
  if (!planGuide.on) {
    session.status = "failed";
    return refusal(409, "AI_UNAVAILABLE");
  }
  const { text } = body as { text?: unknown };
  if (typeof text !== "string" || text.trim() === "" || text.length > 500)
    return refusal(422, "INVALID_REQUEST", { param: "text" });
  const turn: PlanGuideTurn = planGuide.next.shift() ?? { heard: PLAN_HEARD };
  Object.assign(session, {
    status: turn.status ?? "ready_for_review",
    step: turn.step ?? guidanceStep("confirm_values", "confirm_values"),
    heard: structuredClone(turn.heard ?? {}),
    unsure: turn.unsure ?? [],
    version: session.version + 1,
    messages_left: session.messages_left - 1,
  });
  return json(201, session);
}

// Stage 6, slice 7 (M13): a shop's own plans, as the contract's second part describes them
// (`getBranchCampaignReadiness`, `previewBranchCampaign`, `publishBranchCampaign`; spec §10, §18; T23, T31, T54): the
// checks FQ131 to FQ133 and FQ141 default to, and one publication for each key.
export type FakePlanDesk = {
  status: "eligible" | "pending" | "suspended";
  missing: string[];
  /** The address's own check (FQ146). */
  check?: "submitted" | "approved";
  /** Entries Mon Bro has no approved photo of (FQ67). */
  noPhoto: string[];
  /** What the branch sells its products for today in Le Prix du Jour; null while it says no price (FQ175). */
  dayPrice: number | null;
  /** The partner's money is made up (T44). */
  simulated: boolean;
  fees: number;
  /** Raised by a test to change what a plan would say between the check and « Publier ». */
  revision: number;
  /** The plans there are, each as its page has it (`BranchCampaign`). */
  published: Record<string, unknown>[];
};
/** A shop that may publish, with nothing published yet. */
function openDesk(): FakePlanDesk {
  return {
    status: "eligible",
    missing: [],
    noPhoto: [],
    dayPrice: null,
    simulated: true,
    fees: 0,
    revision: 1,
    published: [],
  };
}
export const PLAN_LIMITS = {
  places_min: 2,
  places_max: 1_000,
  tiers_min: 2,
  tiers_max: 4,
  runs_days_min: 1,
  runs_days_max: 14,
  pickup_within_days: 7,
  pickup_days_min: 3,
  pickup_days_max: 14,
  pickup_days_usual: 7,
  max_each: 50,
};
type SentPlan = {
  places?: number;
  max_each?: number;
  minimum?: number;
  warranty_months?: number;
  tiers?: { from?: number; unit_xof?: number }[];
  starting_xof?: number;
  upfront?: "deposit" | "full";
  deposit_xof?: number;
  closes_at?: string;
  pickup_from?: string;
  pickup_until?: string;
};
const startsAt = (day: string) => `${day}T00:00:00.000Z`;
const inDays = (at: string, days: number) => new Date(Date.parse(at) + days * DAY_MS).toISOString();

/** Every reason these terms can't be published, in the order of the page's fields. */
function planProblems(terms: SentPlan, free: number, hours: readonly { day: string }[] | null) {
  const found: Record<string, unknown>[] = [];
  const say = (field: string, problem: string, more: object = {}) => found.push({ field, problem, ...more });
  const { places = 0, max_each = 1, minimum = 1, tiers = [], closes_at, pickup_from, pickup_until } = terms;
  const most = places || PLAN_LIMITS.places_max;
  if (!places) say("places", "missing");
  else if (places < PLAN_LIMITS.places_min) say("places", "too_low", { least: PLAN_LIMITS.places_min });
  else if (places > PLAN_LIMITS.places_max) say("places", "too_high", { most: PLAN_LIMITS.places_max });
  else if (places > free) say("places", "not_enough_stock", { most: free });
  // One each without it, and at least one piece reserved (ADR-095).
  const mostEach = Math.min(PLAN_LIMITS.max_each, most);
  if (max_each < 1) say("max_each", "too_low", { least: 1 });
  else if (max_each > mostEach) say("max_each", "too_high", { most: mostEach });
  if (minimum >= most) say("minimum", "too_high", { most: most - 1 });
  if (terms.warranty_months === undefined) say("warranty_months", "missing");
  tiers.forEach(({ from, unit_xof }, index) => {
    const row = index + 1;
    const [before] = tiers.slice(0, index).slice(-1);
    if (!from || !unit_xof) say("tiers", "missing", { row });
    else if (from > most) say("tiers", "too_high", { row, most });
    else if (before?.from && from <= before.from) say("tiers", "not_rising", { row });
    // The first price is the one from the minimum (ADR-085).
    else if (row > 1 && minimum < most && from <= minimum) say("tiers", "too_low", { row, least: minimum + 1 });
    if (unit_xof && before?.unit_xof && unit_xof >= before.unit_xof) say("tiers", "not_falling", { row });
    const { dayPrice } = world.planDesk;
    if (row === 1 && dayPrice !== null && (unit_xof ?? 0) > dayPrice)
      say("tiers", "above_day_price", { row, most: dayPrice });
  });
  const highest = tiers[0]?.unit_xof;
  if (highest && terms.starting_xof !== undefined) {
    if (terms.starting_xof <= highest) say("starting_xof", "too_low", { least: highest + 1 });
    else if (terms.starting_xof > 2 * highest) say("starting_xof", "too_high", { most: 2 * highest });
  }
  const lowest = tiers.at(-1)?.unit_xof ?? 0;
  const deposit = {
    least_xof: Math.ceil((lowest * 0.2) / 500) * 500,
    most_xof: Math.floor((lowest * 0.3) / 500) * 500,
    step_xof: 500,
  };
  const depositable = deposit.least_xof > 0 && deposit.least_xof <= deposit.most_xof;
  if (!terms.upfront) say("upfront", "missing");
  else if (terms.upfront === "deposit" && lowest > 0) {
    const asked = terms.deposit_xof;
    if (!depositable) say("upfront", "full_only");
    else if (asked === undefined) say("deposit_xof", "missing");
    else if (asked < deposit.least_xof) say("deposit_xof", "too_low", { least: deposit.least_xof });
    else if (asked > deposit.most_xof) say("deposit_xof", "too_high", { most: deposit.most_xof });
    else if (asked % 500 !== 0) say("deposit_xof", "wrong_step");
  }
  const now = world.priceTime;
  const earliest = inDays(now, PLAN_LIMITS.runs_days_min);
  const latest = inDays(now, PLAN_LIMITS.runs_days_max);
  if (!closes_at) say("closes_at", "missing");
  else if (Date.parse(closes_at) < Date.parse(earliest)) say("closes_at", "too_early", { earliest });
  else if (Date.parse(closes_at) > Date.parse(latest)) say("closes_at", "too_late", { latest });
  if (!pickup_from) say("pickup_from", "missing");
  if (!pickup_until) say("pickup_until", "missing");
  else if (pickup_from) {
    const from = startsAt(pickup_from);
    const weekday = WEEKDAYS[new Date(startsAt(pickup_until)).getUTCDay()];
    const first = inDays(from, PLAN_LIMITS.pickup_days_min - 1);
    const last = inDays(from, PLAN_LIMITS.pickup_days_max - 1);
    if (startsAt(pickup_until) < first) say("pickup_until", "too_early", { earliest: first });
    else if (startsAt(pickup_until) > last) say("pickup_until", "too_late", { latest: last });
    else if (hours !== null && !hours.some((one) => one.day === weekday)) say("pickup_until", "shop_closed");
  }
  return { found, deposit: depositable ? deposit : null };
}
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function planPreview(branchId: string, registrationId: string, terms: SentPlan) {
  const desk = world.planDesk;
  const row = (world.products.get(branchId) ?? []).find((one) => one.id === registrationId);
  if (!row) return null;
  const line = (world.stock.get(branchId) ?? []).find(
    (one) => one.variant.id === row.variant.id && one.condition === row.condition,
  );
  const free = line?.counts.free ?? 0;
  const { found, deposit } = planProblems(terms, free, world.branches.get(branchId)?.hours ?? null);
  const problems = [
    ...(row.state !== "active"
      ? [{ field: "product", problem: "not_sold" }]
      : // One plan at a time for a product at an address (FQ175).
        desk.published.some(
            (one) => one.registration_id === registrationId && ["scheduled", "open"].includes(String(one.state)),
          )
        ? [{ field: "product", problem: "already_planned" }]
        : desk.noPhoto.includes(String(row.variant.id))
          ? [{ field: "product", problem: "no_photo" }]
          : []),
    ...found,
  ];
  const tiers = terms.tiers ?? [];
  const priced = !problems.some((one) => ["tiers", "upfront", "deposit_xof"].includes(String(one.field)));
  const online = (unit: number) => (terms.upfront === "deposit" ? (terms.deposit_xof ?? 0) : unit);
  const steps = tiers.map(({ from = 0, unit_xof = 0 }) => ({ from, unit_xof }));
  const good = problems.length === 0;
  return {
    product: {
      variant: row.variant,
      catalog_version: 1,
      condition: row.condition,
    },
    simulated: desk.simulated,
    currency: "XOF",
    free_units: free,
    problems,
    ...(deposit ? { deposit } : {}),
    yields: priced
      ? steps.map((one) => ({
          ...one,
          online_xof: online(one.unit_xof),
          counter_xof: one.unit_xof - online(one.unit_xof),
        }))
      : [],
    ...(good
      ? {
          will_say: {
            places: terms.places,
            minimum: terms.minimum ?? 1,
            max_each: terms.max_each ?? 1,
            warranty_months: terms.warranty_months,
            ...(terms.starting_xof === undefined ? {} : { starting_xof: terms.starting_xof }),
            tiers: steps.map((one, index) => ({
              ...one,
              to: (steps[index + 1]?.from ?? (terms.places ?? 0) + 1) - 1,
              current: index === 0,
            })),
            upfront: {
              kind: terms.upfront,
              amount_xof: online(steps[0]?.unit_xof ?? 0),
              fees_xof: desk.fees,
              total_xof: online(steps[0]?.unit_xof ?? 0) + desk.fees,
            },
            closes_at: terms.closes_at,
            cancel_before: terms.closes_at,
            pickup: {
              place: {
                ...row.branch,
                address: world.branches.get(branchId)?.address,
                hours: world.branches.get(branchId)?.hours,
                ...planted,
              },
              from: `${terms.pickup_from ?? ""}T08:00:00Z`,
              until: `${terms.pickup_until ?? ""}T18:00:00Z`,
            },
          },
          terms_hash: hashOf(JSON.stringify([terms, desk.revision, row.variant.id])),
        }
      : {}),
    server_time: world.priceTime,
  };
}
/** 64 hexadecimal digits that change with the text. */
const hashOf = (text: string) => {
  let sum = 7;
  for (const char of text) sum = (sum * 31 + char.charCodeAt(0)) % 4_294_967_291;
  return sum.toString(16).padStart(8, "0").repeat(8);
};

/** What a line of Offres has of a plan (`BranchCampaignSummary`). */
const PLAN_CARD =
  "id state simulated currency product confirmed being_paid free places minimum max_each provisional_xof maximum_xof final_xof opens_at stops closes_at".split(
    " ",
  );
const planCard = (plan: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(plan).filter(([key]) => PLAN_CARD.includes(key)));

/** The branch's plans, one of them, its cancellation and its new address (M14, M15; FQ176): read by whoever may publish or
 * see the money. */
function ownPlansAnswer(method: string, path: string, body: unknown): Response | null {
  const [, branchId = "", planId = "", act = ""] =
    /^\/v1\/branches\/([^/]+)\/campaigns(?:\/([^/]+)(\/cancellation|\/address)?)?$/u.exec(path) ?? [];
  if (!branchId || (method === "POST" && !act)) return null;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  const may = access.capabilities.includes("publish_offers");
  if (!may && (act || !access.capabilities.includes("view_settlements"))) return refusal(403, "FORBIDDEN");
  const { published } = world.planDesk;
  // As the server says it now: each read has its own time.
  const now = { server_time: world.priceTime };
  const own = published.filter(({ pickup }) => (pickup as { place: { id: string } }).place.id === branchId);
  if (!planId) return json(200, { items: own.map(planCard), ...now });
  const plan = own.find(({ id }) => id === planId);
  if (!plan) return refusal(404, "NOT_FOUND");
  if (!act) return json(200, { ...plan, ...now });
  if (act === "/address") {
    const { place } = plan.pickup as { place: { address: string; moved_to?: { address: string } } };
    if (!(plan.stops as string[]).includes("address_changed")) return refusal(409, "STATE_CONFLICT");
    if ((body as { address: string }).address !== (place.moved_to ?? place).address)
      return refusal(409, "PREVIEW_STALE");
    plan.stops = (plan.stops as string[]).filter((stop) => stop !== "address_changed");
    return json(201, { ...plan, ...now });
  }
  const back = plan.if_cancelled as { back_xof: number; buyers: number } | undefined;
  if (!back) return refusal(409, "STATE_CONFLICT");
  Object.assign(plan, {
    state: "cancelled",
    being_paid: 0,
    free: 0,
    stops: [],
    tiers: (plan.tiers as Record<string, unknown>[]).map((tier) => ({ ...tier, current: false })),
    back_xof: back.back_xof,
    back_buyers: back.buyers,
    cancelled: { at: world.priceTime, by: "shop" },
  });
  for (const gone of ["if_cancelled", "provisional_xof", "next"]) Reflect.deleteProperty(plan, gone);
  return json(201, { ...plan, ...now });
}

function shopPlansAnswer(method: string, path: string, body: unknown): Response | null {
  const own = ownPlansAnswer(method, path, body);
  if (own) return own;
  const [, branchId = "", rest = ""] =
    /^\/v1\/branches\/([^/]+)\/(campaign-readiness|campaigns|campaign-previews)$/u.exec(path) ?? [];
  if (!rest) return null;
  const access = accessAt(branchId);
  if (!access) return refusal(404, "NOT_FOUND");
  if (!access.capabilities.includes("publish_offers")) return refusal(403, "FORBIDDEN");
  const desk = world.planDesk;
  const may = desk.status === "eligible" && (desk.check === undefined || desk.check === "approved");
  if (method === "GET" && rest === "campaign-readiness")
    return json(200, {
      can_publish: may,
      eligibility: { status: desk.status, missing: desk.missing },
      ...(desk.check === undefined ? {} : { check_state: desk.check }),
      limits: PLAN_LIMITS,
      server_time: world.priceTime,
    });
  const sent = body as {
    registration_id: string;
    terms: SentPlan;
    terms_hash?: string;
    buying_plan_id?: string;
  };
  if (method !== "POST") return null;
  const said = planPreview(branchId, sent.registration_id, sent.terms);
  if (rest === "campaign-previews")
    return said ? json(200, said) : refusal(422, "INVALID_REQUEST", { param: "registration_id" });
  if (!said) return refusal(422, "INVALID_REQUEST", { param: "registration_id" });
  // Judged before the shop's own standing, its units and the terms, as the server does.
  const answering = world.wanted.find((one) => one.id === sent.buying_plan_id);
  if (sent.buying_plan_id !== undefined) {
    const param = { param: "buying_plan_id" };
    if (!answering || !matchesAt(branchId, answering).some((one) => one.registration_id === sent.registration_id))
      return refusal(404, "NOT_FOUND", param);
    if (answerAt(branchId, answering)) return refusal(409, "STATE_CONFLICT", param);
  }
  if (!may) return refusal(409, "STATE_CONFLICT");
  if (said.problems.some((one) => one.problem === "not_enough_stock")) return refusal(409, "STOCK_CONFLICT");
  if (said.terms_hash !== sent.terms_hash) return refusal(409, "PREVIEW_STALE");
  const id = `pl_shop_${String(desk.published.length + 1)}`;
  if (answering) answering.answers = [...(answering.answers ?? []), { campaign_id: id, answered_at: world.priceTime }];
  const plan = {
    id,
    state: "open",
    simulated: desk.simulated,
    currency: "XOF",
    product: said.product,
    confirmed: 0,
    being_paid: 0,
    free: sent.terms.places,
    ...said.will_say,
    maximum_xof: sent.terms.tiers?.[0]?.unit_xof,
    provisional_xof: sent.terms.tiers?.[0]?.unit_xof,
    opens_at: world.priceTime,
    stops: [],
    registration_id: sent.registration_id,
    result_expected_at: new Date(Date.parse(String(sent.terms.closes_at)) + 600_000).toISOString(),
    if_cancelled: { buyers: 0, pieces: 0, back_xof: 0 },
    next: { missing: sent.terms.tiers?.[1]?.from, unit_xof: sent.terms.tiers?.[1]?.unit_xof },
    server_time: world.priceTime,
  };
  desk.published.push(plan);
  return json(201, plan);
}

export function answer(
  method: string,
  path: string,
  query: URLSearchParams,
  ifMatch: string | undefined,
  body: unknown,
): Response {
  const pro =
    staffAnswer(method, path, body) ??
    productsAnswer(method, path, query, body) ??
    shopDetailsAnswer(method, path, body) ??
    catalogAnswer(method, path, query, ifMatch, body) ??
    proAnswer(method, path, ifMatch, body) ??
    uploadAnswer(method, path, body) ??
    intentsAnswer(method, path, query, ifMatch, body) ??
    seenAnswer(method, path, body) ??
    suggestionsAnswer(method, path, query, ifMatch, body) ??
    offersAnswer(method, path, ifMatch, body) ??
    theirOffersAnswer(method, path, query, ifMatch) ??
    reservationsAnswer(method, path, query, ifMatch, body) ??
    casesAnswer(method, path, query, body) ??
    threadsAnswer(method, path, query, body) ??
    dashboardAnswer(method, path) ??
    moneyAnswer(method, path, query) ??
    accountAnswer(path, body) ??
    shopCasesAnswer(method, path, query, body) ??
    pricesAnswer(method, path, query, body) ??
    branchAskedAnswer(method, path, query, ifMatch, body) ??
    dayAnswer(method, path, query) ??
    listedAnswer(method, path, body) ??
    plansAnswer(method, path, query, body) ??
    wantedAnswer(method, path, query) ??
    branchWantedAnswer(path, body) ??
    membershipAnswer(method, path, ifMatch, body) ??
    wantedCommand(method, path, body) ??
    shopPlansAnswer(method, path, body) ??
    askedAnswer(method, path, query, body) ??
    alertsAnswer(method, path, ifMatch, body) ??
    savedAnswer(method, path, query, body) ??
    paymentsAnswer(method, path, query) ??
    leadsAnswer(method, path, query) ??
    voiceAnswer(method, path, body) ??
    shopAnswer(method, path, query) ??
    guidanceAnswer(method, path, ifMatch, body) ??
    selectionAnswer(method, path, ifMatch, body) ??
    dayGuideAnswer(method, path, ifMatch, body) ??
    offerGuideAnswer(method, path, ifMatch, body) ??
    planGuideAnswer(method, path, ifMatch, body) ??
    buyerAnswer(method, path, body);
  if (pro) return pro;
  const versioned = (method === "PATCH" || method === "PUT") && path.startsWith("/v1/me");
  if (versioned && ifMatch !== `"${String(world.profile.version)}"`)
    return refusal(409, "VERSION_CONFLICT", { current_version: world.profile.version });
  switch (`${method} ${path}`) {
    case "POST /v1/auth/code":
      return json(202, {
        challenge_id: "00000000-0000-4000-8000-000000000001",
        phone_suffix: "27",
        expires_at: "2099-12-08T08:10:00.000Z",
        resend_available_at: "2026-12-08T08:00:42.000Z",
        server_time: "2026-12-08T08:00:00.000Z",
      });
    case "POST /v1/auth/verify":
      return json(200, { step: "signed_in", session });
    case "GET /v1/me":
      return json(200, world.profile);
    case "GET /v1/localities":
      return json(200, {
        items: [ouaga, bobo]
          .map((one) => ({ ...one, country_code: "BF", time_zone: "Africa/Ouagadougou", active: world.open[one.id] }))
          .sort((a, b) => Number(b.active) - Number(a.active)),
      });
    case "GET /v1/zones": {
      const locality = query.get("locality_id") ?? "";
      if (!world.open[locality]) return refusal(422, "LOCALITY_NOT_ACTIVE", { param: "locality_id" });
      return json(200, {
        locality_id: locality,
        geography_version: 1,
        items: zonesOf(locality).map((zone) => ({ ...zone, locality_id: locality })),
      });
    }
    case "GET /v1/categories":
      return json(200, { items: CATEGORIES });
    case "PATCH /v1/me":
      return saved(body as Partial<Profile>);
    case "PUT /v1/me/zones": {
      const { locality_id, zone_ids } = body as { locality_id: string; zone_ids: string[] };
      if (!world.open[locality_id]) return refusal(422, "LOCALITY_NOT_ACTIVE", { param: "locality_id" });
      const zones = zone_ids.map((id) => zonesOf(locality_id).find((zone) => zone.id === id));
      if (zones.some((zone) => zone === undefined)) return refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" });
      const locality = [ouaga, bobo].find((one) => one.id === locality_id) ?? ouaga;
      // The next save of Mes zones drops the archived ones (the contract's `archived_zones`).
      return saved({ locality, zones: zones as Place[], archived_zones: [] });
    }
    default:
      return new Response(null, { status: 204 });
  }
}

const urlOf = (input: string | URL | Request) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const backs: Parameters<typeof BackHandler.addEventListener>[1][] = [];

export async function installFakeApi(): Promise<void> {
  SecureStore.__items.clear();
  await AsyncStorage.clear();
  queryClient.clear();
  onlineManager.setOnline(true);
  world.profile = newAccount();
  world.open = { [ouaga.id]: true, [bobo.id]: false };
  world.openZones = [...ZONES];
  world.calls = [];
  world.replies = new Map();
  world.pro = { merchants: [], branches: [], invitations: [] };
  world.merchants = new Map();
  world.branches = new Map();
  world.missing = [];
  world.receipts = new Map();
  world.uploads = new Map();
  world.details = new Map();
  world.detailsGone = new Set();
  world.recordings = 0;
  world.verdicts = [];
  world.variants = VARIANTS.map((one) => ({ ...one }));
  world.proposals = [];
  world.stock = new Map();
  world.movements = [];
  world.preview = {};
  world.audience = { ...NOBODY_YET };
  world.shops = new Map();
  world.shopReviews = new Map();
  world.grants = [];
  world.entries = ENTRIES.map((one) => ({ ...one }));
  world.shopTypes = SHOP_TYPES.map((one) => ({ ...one }));
  world.products = new Map();
  world.prices = new Map();
  world.hiddenPrices = new Map();
  world.unpriced = new Map();
  world.packs = [];
  world.plans = [];
  world.wanted = [];
  world.planDesk = openDesk();
  world.placeQuotes = new Map();
  world.networks = 2;
  world.inquiries = [];
  world.alerts = [];
  world.alertLimit = 10;
  world.favourites = [];
  world.shopNews = [];
  world.savings = [];
  world.savingsTotal = null;
  world.payments = [];
  world.money = new Map();
  world.accounts = new Map();
  world.shopCases = new Map();
  world.partner = { reply: "answered" };
  world.askers = new Map();
  world.priceTime = SERVER_TIME;
  world.families = FAMILIES.map((one) => ({ ...one }));
  world.schemas = { cat_tv: TV_SCHEMA };
  world.intents = [];
  world.eligible = 3;
  world.inCategory = 0;
  world.intentTime = SERVER_TIME;
  world.editOffers = { reconfirm: [], withdrawn: [] };
  world.suggestions = [];
  world.leads = new Map();
  world.offers = new Map();
  world.offerRegistrations = new Map();
  world.theirOffers = [];
  world.seen = { offers: {}, threads: {} };
  world.threads = [];
  world.reports = [];
  world.intentReports = [];
  world.reservations = [];
  world.units = {};
  world.holdUntil = null;
  world.pickupCodes = {};
  world.reissues = [];
  world.handedOver = {};
  world.redemptions = [];
  world.counterReceipts = {};
  world.reservedWarranty = {};
  world.reviews = {};
  world.notReviewable = [];
  world.cases = [];
  world.guidance = { on: false, session: null, next: [], afterTaps: [] };
  world.selection = { on: false, session: null, next: [], afterTaps: [] };
  world.dayGuide = { on: false, session: null, next: [], afterTaps: [] };
  world.offerGuide = { on: false, session: null, next: [] };
  world.planGuide = { on: false, sessions: new Map(), next: [] };
  world.voice = newVoice();
  sentCount = 0;
  resetFiles();
  backs.length = 0;
  // Expo Router's testing library fakes the timers, and TanStack tells its observers through a
  // timer: told at once, every screen sees each answer as it would on a phone.
  notifyManager.setScheduler((tell) => {
    tell();
  });
  watchConsole();
  const listen = BackHandler.addEventListener.bind(BackHandler);
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((name, handler) => {
    backs.push(handler);
    const sub = listen(name, handler);
    return {
      remove: () => {
        backs.splice(backs.indexOf(handler), 1);
        sub.remove();
      },
    };
  });
  jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = new URL(urlOf(input));
    const method = init?.method ?? "GET";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    const bytes = init?.body instanceof Uint8Array ? init.body.byteLength : undefined;
    world.calls.push({
      method,
      host: url.host,
      path: url.pathname,
      query: url.search,
      ifMatch: headers["If-Match"],
      key: headers["Idempotency-Key"],
      body,
      headers: { ...headers },
      ...(bytes === undefined ? {} : { bytes }),
    });
    if (url.host === STORAGE) {
      const queuedPut = world.replies.get(`${method} ${STORAGE}`)?.shift();
      const put = () => storageAnswer(method, url.pathname, headers, bytes ?? 0);
      const answered = typeof queuedPut === "function" ? queuedPut(put) : (queuedPut ?? put());
      return answered instanceof Error ? Promise.reject(answered) : Promise.resolve(answered);
    }
    const queued = world.replies.get(`${method} ${url.pathname}`)?.shift();
    const key = headers["Idempotency-Key"];
    const next = () => {
      if (key === undefined) return answer(method, url.pathname, url.searchParams, headers["If-Match"], body);
      // The same key again: the first answer if the body is the same, else IDEMPOTENCY_MISMATCH.
      const id = `${method} ${url.pathname} ${key}`;
      const stored = world.receipts.get(id);
      if (stored) {
        if (stored.body !== JSON.stringify(body)) return refusal(409, "IDEMPOTENCY_MISMATCH");
        // createIntentGuidanceRecording's replay signs again until the file arrived, then answers
        // STATE_CONFLICT (the contract).
        const recording = world.voice.issued.get(id);
        if (recording !== undefined && world.voice.recordings.get(recording)?.stored)
          return refusal(409, "STATE_CONFLICT");
        return stored.response.clone();
      }
      const response = answer(method, url.pathname, url.searchParams, headers["If-Match"], body);
      if (response.ok) world.receipts.set(id, { body: JSON.stringify(body), response: response.clone() });
      if (response.ok && /\/recordings$/u.test(url.pathname) && world.voice.last !== undefined)
        world.voice.issued.set(id, world.voice.last);
      return response;
    };
    const reply = typeof queued === "function" ? queued(next) : (queued ?? next());
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  });
}

export function removeFakeApi(): void {
  notifyManager.setScheduler((tell) => setTimeout(tell, 0));
  // The cache's timers too: told at once, a query a screen left can set a real one as it unmounts.
  queryClient.clear();
  onlineManager.setOnline(true);
  // Nor the pickup code (T13): no log, warning or error ever says it.
  expectNothingSaid([
    "00000027",
    "482916",
    session.access_token,
    session.refresh_token,
    "ticket-sentinel",
    EVIDENCE_SENTINEL,
    PICKUP_CODE,
    REISSUED_CODE,
  ]);
  jest.restoreAllMocks();
}

/** Queues answers for a route, ahead of the fake's own. */
export const reply = (route: string, ...answers: Reply[]) => {
  world.replies.set(route, [...(world.replies.get(route) ?? []), ...answers]);
};
/** The server's clock goes on with the phone's from here (`intentTime`), for a page read again as time passes; until a
 * test sets it. */
export function serverClockRuns() {
  const ahead = Date.parse(world.intentTime) - Date.now();
  Object.defineProperty(world, "intentTime", {
    configurable: true,
    enumerable: true,
    get: () => new Date(Date.now() + ahead).toISOString(),
    set: (value: string) => {
      Object.defineProperty(world, "intentTime", { configurable: true, enumerable: true, writable: true, value });
    },
  });
}
/** An answer held until `release()`, so a test can act while a save is under way. */
export function held(slow: "request" | "answer" = "request"): { reply: Reply; release: () => Promise<void> } {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    // The server has it once released, or at once with its answer on the way until then.
    reply: (next) => {
      if (slow === "request") return gate.then(next);
      const answer = next();
      return gate.then(() => answer);
    },
    release: async () => {
      await act(async () => {
        open();
        await gate;
      });
    },
  };
}
export const sent = (method: string, path: string) =>
  world.calls.filter((call) => call.method === method && call.path === path);
/** The writes sent, as `[method path, If-Match, body]`. */
export const writes = () =>
  world.calls
    .filter((call) => call.method !== "GET" && call.path.startsWith("/v1/me"))
    .map(({ method, path, ifMatch, body }) => [`${method} ${path}`, ifMatch, body]);
export const signedIn = () => {
  SecureStore.__items.set("mb.session", JSON.stringify(session));
};

export async function signInThroughB02() {
  await fireEvent.changeText(await screen.findByTestId("signin-phone"), "00 00 00 27");
  await fireEvent.press(screen.getByTestId("signin-number-submit"));
  await fireEvent.changeText(await screen.findByTestId("signin-code"), "482916");
  await fireEvent.press(screen.getByTestId("signin-code-submit"));
}

/** Android's Back: the last handler listening answers first, as on a phone. */
export async function pressBack() {
  let handled: boolean | null | undefined;
  await act(() => {
    handled = backs.at(-1)?.({ type: "hardwareBackPress", timeStamp: 0 });
  });
  return handled;
}

export const checked = (testID: string) =>
  (screen.getByTestId(testID).props.accessibilityState as { checked: boolean }).checked;
