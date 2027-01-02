// The app's guards on the answers it reads (src/api/shapes.ts), checked against the contract's own
// examples, as openapi.json publishes them: every example the contract gives passes, and an answer
// missing what the screens rely on is refused, never trusted.
import openapi from "@monbro/contracts/openapi.json";

import { checkPlan, readinessQuery } from "../src/api/branchPlans.ts";
import { PAYMENT_CASES } from "../../../packages/contracts/src/fixtures/payments.ts";
import { alertsQuery, createAlert, updateAlert } from "../src/api/alerts.ts";
import { beingCheckedQuery, checkPayment, paymentQuery, paymentsQuery } from "../src/api/payments.ts";
import { joinPlan, quotePlace } from "../src/api/joining.ts";
import { leavePlan, myPlansQuery, planQuery, plansQuery } from "../src/api/plans.ts";
import { buyingPlanQuery, buyingPlansQuery, myBuyingPlansQuery } from "../src/api/buyingPlans.ts";
import { favouritesQuery, savingsQuery } from "../src/api/saved.ts";
import { accountQuery } from "../src/api/payoutAccount.ts";
import { shopCase, shopCaseQuery, shopCasesQuery } from "../src/api/shopCases.ts";
import { blockedMoneyQuery, shopMoneyQuery } from "../src/api/shopMoney.ts";
import { askedPacksQuery } from "../src/api/branch-inquiries.ts";
import { ownLine, ownMovement } from "../src/api/catalog.ts";
import { ownPrice } from "../src/api/prices.ts";
import { shopPurchase } from "../src/api/purchases.ts";
import type { BranchBody } from "../src/api/shapes.ts";
import { ownDetails, shownDetails } from "../src/api/shopDetails.ts";
import { branchPurchaseQuery } from "../src/api/purchases.ts";

import {
  isBranch,
  isBranchOffer,
  isBranchBlockedSalePage,
  isBranchCase,
  isBranchCasePage,
  isBranchFinances,
  isBranchOfferPage,
  isBranchPayoutPage,
  isBuyerOffer,
  isIntentMatchPage,
  isLead,
  isLeadPage,
  isBuyerUpload,
  isBranchCampaign,
  isBranchPlan,
  isBranchPlanPage,
  isBuyingPlan,
  isBuyingPlanPage,
  isBuyingPlanProposalPage,
  isMyBuyingPlan,
  isMyBuyingPlanPage,
  isMyBuyingPlanProposalPage,
  isCampaign,
  isCampaignJoined,
  isMyParticipationPage,
  isParticipationCancelled,
  isCampaignPage,
  isCampaignPreview,
  isCampaignQuote,
  isCampaignReadiness,
  isCategorySchema,
  isBranchProductBatch,
  isBranchListedProductPage,
  isBranchProductSaved,
  isBranchProductSheet,
  isCatalogEntry,
  isCatalogEntryPage,
  isCatalogProposal,
  isCatalogSuggestion,
  isCatalogSuggestionPage,
  isCatalogProposalPage,
  isCategoryList,
  isIntent,
  isIntentPage,
  isIntentPreview,
  isSeenMarked,
  isLocalityList,
  isMe,
  isMerchant,
  isMyCampaign,
  isPayoutAccountCode,
  isPayoutAccountView,
  isProContext,
  isStaffGrant,
  isStaffGrantList,
  isStockMovement,
  isStockMovementPage,
  isStockPage,
  isPublicStorefront,
  isStorefrontPage,
  isStorefrontPreview,
  isStorefrontReviews,
  isReportReceipt,
  isThread,
  isThreadList,
  isThreadMessage,
  isThreadMessagePage,
  isTicket,
  isUpload,
  isVariant,
  isVerification,
  isZoneList,
  type MovementBody,
  type StockLineBody,
  isListedProducts,
  isReservation,
  isReservationPage,
  isBranchReservationPage,
  isReservationPreview,
  isPayment,
  isPaymentCheck,
  isPaymentPage,
  isPickupCode,
  isPickupCodeReissue,
  isPurchase,
  isMyReview,
  isSupportCase,
  isSupportCasePage,
  isBranchDashboard,
  isBranchPriceInquiryPage,
  isBranchPriceList,
  isBranchPriceResults,
  isDailyPriceComparison,
  isDailyProductPage,
  isBranchPurchasePage,
  isBranchPurchase,
  isDailyPriceGuidance,
  isIntentGuidance,
  isProductSelectionGuidance,
  isCampaignGuidance,
  isOfferGuidance,
  isVoiceConsent,
  isShopRecording,
  isShopRecordingUpload,
  isVoiceTicket,
  isVoiceTranscript,
  isFavouritePage,
  isFavouriteResult,
  isPriceAlertList,
  isPriceAlertResult,
  isSavings,
  isShopAudience,
  isShopCard,
  isShopNews,
  isShopNewsPage,
  isPriceAnswerResult,
  isPriceInquiry,
  isPriceInquiryCount,
  isPriceInquiryPage,
  REFUND_REASONS,
} from "../src/api/shapes.ts";
import { myReservationsQuery, reservationQuery } from "../src/api/reservations.ts";
import { ownCase } from "../src/api/support.ts";

type Content = { examples?: Record<string, { value: unknown }> };
type Operation = { operationId?: string; responses?: Record<string, { content?: Record<string, Content> }> };

function examples(operationId: string): unknown[] {
  for (const methods of Object.values(openapi.paths as unknown as Record<string, Record<string, Operation>>))
    for (const operation of Object.values(methods))
      if (operation.operationId === operationId) {
        const ok = Object.entries(operation.responses ?? {}).find(([status]) => status.startsWith("2"))?.[1];
        return Object.values(ok?.content?.["application/json"]?.examples ?? {}).map((example) => example.value);
      }
  return [];
}

test("every example of GET /v1/me and GET /v1/me/pro passes its guard", () => {
  expect(examples("getMe").length).toBeGreaterThan(0);
  for (const value of [...examples("getMe"), ...examples("updateMe"), ...examples("replaceMyZones")])
    expect(isMe(value)).toBe(true);
  expect(examples("getMyPro").length).toBeGreaterThan(0);
  for (const value of examples("getMyPro")) expect(isProContext(value)).toBe(true);
});

test("an answer missing what the screens rely on is refused", () => {
  const [me] = examples("getMe") as Record<string, unknown>[];
  expect(isMe({ ...me, id: undefined })).toBe(false);
  expect(isMe({ ...me, zones: "Gounghin" })).toBe(false);
  expect(isMe({ ...me, zones: [{ id: "zone_gounghin" }] })).toBe(false);
  expect(isMe({ ...me, archived_zones: undefined })).toBe(false);
  expect(isMe({ ...me, version: "3" })).toBe(false);
  expect(isMe({ ...me, profile_complete: "yes" })).toBe(false);
  expect(isMe(null)).toBe(false);
  const [pro] = examples("getMyPro") as Record<string, unknown>[];
  expect(isProContext({ ...pro, branches: undefined })).toBe(false);
  expect(isProContext({ ...pro, merchants: [{ business_name: "Maison Awa" }] })).toBe(false);
  expect(isProContext({ ...pro, branches: [{ branch: { id: "br_1" }, roles: [], capabilities: [] }] })).toBe(false);
  expect(isProContext("<html>")).toBe(false);
});

test("a field the app doesn't know yet is accepted: answers may gain fields (the contract's rule)", () => {
  const [me] = examples("getMe") as Record<string, unknown>[];
  expect(isMe({ ...me, something_new: true })).toBe(true);
});

test("every example of B03's lists passes its guard; one missing what B03 relies on is refused", () => {
  for (const [operation, guard] of [
    ["listLocalities", isLocalityList],
    ["listZones", isZoneList],
    ["listCategories", isCategoryList],
  ] as const) {
    expect(examples(operation).length).toBeGreaterThan(0);
    for (const value of examples(operation)) expect(guard(value)).toBe(true);
  }
  const [cities] = examples("listLocalities") as { items: Record<string, unknown>[] }[];
  expect(isLocalityList({ items: [{ ...cities?.items[0], active: "yes" }] })).toBe(false);
  expect(isLocalityList({ items: [{ id: "loc_ouagadougou" }] })).toBe(false);
  const [zones] = examples("listZones") as { locality_id: string; items: Record<string, unknown>[] }[];
  // A zone of another city in a city's list is no answer to the question.
  expect(isZoneList({ ...zones, items: [{ ...zones?.items[0], locality_id: "loc_bobo_dioulasso" }] })).toBe(false);
  expect(isZoneList({ items: zones?.items })).toBe(false);
  expect(isCategoryList({ items: [{ id: "cat_tv", name: "TV", parent_id: 3 }] })).toBe(false);
  expect(isCategoryList(null)).toBe(false);
});

test("every example of Espace Pro's merchant, branch and verification answers passes its guard (M01 to M03)", () => {
  for (const [operations, guard] of [
    [["getMerchant", "createMerchant", "updateMerchant"], isMerchant],
    [["getBranch", "updateBranch", "createBranch"], isBranch],
    [["submitVerification"], isVerification],
  ] as const)
    for (const operation of operations) {
      expect(examples(operation).length).toBeGreaterThan(0);
      for (const value of examples(operation)) expect(guard(value)).toBe(true);
    }
});

test("a merchant, branch or verification answer missing what M01 to M03 rely on is refused", () => {
  const [merchant] = examples("getMerchant") as Record<string, unknown>[];
  // The number shows only by its last two digits (T13): a full number is no answer the app reads.
  expect(isMerchant({ ...merchant, business_phone_suffix: "70000003" })).toBe(false);
  expect(isMerchant({ ...merchant, branches: [{ id: "br_1" }] })).toBe(false);
  expect(isMerchant({ ...merchant, verification: { ...(merchant?.verification as object), status: "pending" } })).toBe(
    false,
  );
  expect(isMerchant({ ...merchant, campaign_eligibility: { status: "maybe", missing: [] } })).toBe(false);
  expect(isMerchant({ ...merchant, version: undefined })).toBe(false);
  const [branch] = examples("getBranch") as Record<string, unknown>[];
  expect(isBranch({ ...branch, hours: [{ day: "monday", opens: "8 h", closes: "18:00" }] })).toBe(false);
  expect(isBranch({ ...branch, hours: [{ day: "lundi", opens: "08:00", closes: "18:00" }] })).toBe(false);
  expect(isBranch({ ...branch, zone: undefined })).toBe(false);
  expect(isBranch({ ...branch, address: 12 })).toBe(false);
  const [verification] = examples("submitVerification") as Record<string, unknown>[];
  expect(isVerification({ ...verification, requested_items: ["selfie"] })).toBe(false);
  expect(isVerification({ ...verification, submitted_at: "hier" })).toBe(false);
  expect(isVerification(null)).toBe(false);
});

test("what a shop says of itself is read from the contract's examples, and is off the page once Mon Bro took it off", () => {
  const told = (examples("getBranch") as BranchBody[]).flatMap(({ presentation }) =>
    presentation ? [ownDetails(presentation)] : [],
  );
  expect(told.map((one) => [one.voice?.recordingId, shownDetails(one)?.voice?.seconds])).toEqual([
    ["upl_maison_awa_voix_page", 18],
    ["upl_maison_awa_voix_page", undefined],
  ]);
  const [branch] = examples("getBranch") as BranchBody[];
  expect(isBranch({ ...branch, presentation: { id: 7 } })).toBe(false);
});

test("every example of POST /v1/uploads and GET /v1/uploads/{id} passes its guard; one missing what the app relies on is refused", () => {
  expect(examples("createUpload").length).toBeGreaterThan(0);
  for (const value of examples("createUpload")) expect(isTicket(value)).toBe(true);
  expect(examples("getUpload").length).toBeGreaterThan(1);
  for (const value of examples("getUpload")) expect(isUpload(value)).toBe(true);
  const [ticket] = examples("createUpload") as Record<string, unknown>[];
  expect(isTicket({ ...ticket, upload_id: undefined })).toBe(false);
  expect(isTicket({ ...ticket, headers: undefined })).toBe(false);
  expect(isTicket({ ...ticket, upload_url: "ftp://storage.example.invalid/x" })).toBe(false);
  const [upload] = examples("getUpload") as Record<string, unknown>[];
  expect(isUpload({ ...upload, status: undefined })).toBe(false);
  expect(isUpload({ ...upload, content_type: "image/gif" })).toBe(false);
  expect(isUpload({ ...upload, something_new: 1 })).toBe(true);
});

test("every example of the catalog's and the stock's answers passes its guard (slice 6)", () => {
  const cases: [string, (value: unknown) => boolean][] = [
    ["getVariant", isVariant],
    ["proposeVariant", isCatalogProposal],
    ["listCatalogProposals", isCatalogProposalPage],
    ["getCatalogProposal", isCatalogProposal],
    ["answerCatalogProposal", isCatalogProposal],
    ["withdrawCatalogProposal", isCatalogProposal],
    ["listBranchStock", isStockPage],
    ["recordStockMovement", isStockMovement],
    ["listStockMovements", isStockMovementPage],
  ];
  for (const [operation, guard] of cases) {
    expect([operation, examples(operation).length > 0]).toEqual([operation, true]);
    for (const value of examples(operation)) expect([operation, guard(value)]).toEqual([operation, true]);
  }
});

test("a proposal passes in each of slice 2d's statuses; an unknown status or condition, an exchange without its kind, or a registration without its outcome is refused (app/st2-submissions)", () => {
  const [proposal] = examples("getCatalogProposal") as Record<string, unknown>[];
  expect(proposal).toBeDefined();
  for (const status of ["submitted", "needs_information", "accepted", "matched", "rejected", "withdrawn"])
    expect([status, isCatalogProposal({ ...proposal, status })]).toEqual([status, true]);
  expect(isCatalogProposal({ ...proposal, status: "archived" })).toBe(false);
  expect(isCatalogProposal({ ...proposal, condition: "refurbished" })).toBe(false);
  expect(
    isCatalogProposal({ ...proposal, exchanges: [{ message: "Précisez.", at: "2026-12-09T08:00:00.000Z" }] }),
  ).toBe(false);
  expect(isCatalogProposal({ ...proposal, registration: { branch_product_id: "bpr_1" } })).toBe(false);
  expect(isCatalogProposal({ ...proposal, decided_at: "hier" })).toBe(false);
});

test("an attribute's value must be its type's: nothing else is kept on the phone (T9)", () => {
  const [proposal] = examples("getCatalogProposal") as { proposed: Record<string, unknown> }[];
  expect(proposal).toBeDefined();
  if (!proposal) return;
  const stated = (type: string, value: unknown) => ({
    ...proposal,
    proposed: {
      ...proposal.proposed,
      attributes: [{ type, key: "taille", label: "Taille", display: "L", on_card: true, value }],
    },
  });
  expect(isCatalogProposal(stated("choice", "l"))).toBe(true);
  expect(isCatalogProposal(stated("number", 43))).toBe(true);
  expect(isCatalogProposal(stated("boolean", false))).toBe(true);
  expect(isCatalogProposal(stated("choice", { nested: "sentinel" }))).toBe(false);
  expect(isCatalogProposal(stated("choice", "Une phrase entière"))).toBe(false);
  expect(isCatalogProposal(stated("number", "43"))).toBe(false);
  expect(isCatalogProposal(stated("number", Number.NaN))).toBe(false);
  expect(isCatalogProposal(stated("boolean", "oui"))).toBe(false);
});

test("a stock line whose counts don't add up, or a variant without its pack, is refused", () => {
  const [page] = examples("listBranchStock") as { items: { counts: { free: number } }[] }[];
  const line = page?.items[0];
  expect(line).toBeDefined();
  if (!line) return;
  expect(isStockPage({ items: [{ ...line, counts: { ...line.counts, free: line.counts.free + 1 } }] })).toBe(false);
  const [variant] = examples("getVariant") as Record<string, unknown>[];
  expect(isVariant({ ...variant, pack: undefined })).toBe(false);
  expect(isVariant({ ...variant, status: "deleted" })).toBe(false);
  const [movement] = examples("recordStockMovement") as Record<string, unknown>[];
  expect(isStockMovement({ ...movement, reason: "gift" })).toBe(false);
  // A reservation's hold and release (the api lane's slice 5): Mon Bro moved them, naming no one.
  const held = { ...movement, reason: "reserve", recorded_by: { source: "reservation" } };
  expect(isStockMovement(held)).toBe(true);
  expect(isStockMovement({ ...held, reason: "release" })).toBe(true);
  expect(isStockMovement({ ...held, recorded_by: { source: "buyer" } })).toBe(false);
  // A reservation handed over at the counter (the api lane's slice 6): the branch's own movement, by
  // the person who confirmed it, its units off the shelf and out of the reserved ones.
  const handedOver = {
    ...movement,
    reason: "handover",
    on_hand_delta: -2,
    free_delta: 0,
    reserved_delta: -2,
    recorded_by: { source: "branch", display_name: "Awa" },
  };
  expect(isStockMovement(handedOver)).toBe(true);
  expect(ownMovement(handedOver as MovementBody)).toMatchObject({
    reason: "handover",
    recorded_by: { source: "branch", display_name: "Awa" },
  });
  expect(isStockMovement({ ...handedOver, reason: "handed_over" })).toBe(false);
  // A Plan d'offre's units (Stage 6): one word the app couldn't read would refuse the whole history. The plan is the
  // branch's own; no buyer is named (FQ48).
  const pooled = {
    ...movement,
    reason: "pool",
    pooled_delta: 30,
    recorded_by: { source: "campaign" },
    campaign_id: "plan_1",
  };
  for (const reason of ["pool", "allot", "unpool"]) expect(isStockMovement({ ...pooled, reason })).toBe(true);
  expect(ownMovement(pooled as unknown as MovementBody)).toMatchObject({
    reason: "pool",
    pooled_delta: 30,
    campaign_id: "plan_1",
  });
  expect(isStockMovement({ ...pooled, campaign_id: 7 })).toBe(false);
  expect(isStockMovement({ ...pooled, reason: "pooled" })).toBe(false);
});

test("slice 5 part 2: counts with reserved units missing pass while on hand + uncovered = free + reserved + pooled, kept only above zero", () => {
  const [page] = examples("listBranchStock") as { items: Record<string, unknown>[] }[];
  const line = page?.items[0];
  if (!line) throw new Error("no example");
  const short = { on_hand: 3, free: 0, reserved: 5, pooled: 0, uncovered: 2 };
  const withCounts = (counts: Record<string, unknown>) => ({ items: [{ ...line, counts }] });
  expect(isStockPage(withCounts(short))).toBe(true);
  expect(isStockPage(withCounts({ ...short, uncovered: 1 }))).toBe(false);
  expect(isStockPage(withCounts({ ...short, on_hand: 7, uncovered: -2 }))).toBe(false);
  // The sum holds (4 + true is 5): only the type refuses it.
  expect(isStockPage(withCounts({ ...short, on_hand: 4, uncovered: true }))).toBe(false);
  // Free stock while reserved units are missing contradicts itself.
  expect(isStockPage(withCounts({ on_hand: 5, free: 2, reserved: 5, pooled: 0, uncovered: 2 }))).toBe(false);
  const [movement] = examples("recordStockMovement") as Record<string, unknown>[];
  const uncovering = {
    ...movement,
    reason: "discrepancy",
    on_hand_delta: -4,
    free_delta: -2,
    reserved_delta: 0,
    pooled_delta: 0,
    uncovered_delta: 2,
    counts_after: short,
  };
  expect(isStockMovement(uncovering)).toBe(true);
  expect(isStockMovement({ ...uncovering, uncovered_delta: 0.5 })).toBe(false);
  expect(isStockMovement({ ...uncovering, uncovered_delta: "2" })).toBe(false);
  expect(isStockMovement({ ...uncovering, counts_after: { ...short, uncovered: 3 } })).toBe(false);
  // The whitelist keeps uncovered units only above zero, and never a movement's uncovered_delta.
  expect(ownLine({ ...line, counts: short } as StockLineBody).counts).toEqual(short);
  const covered = ownLine({ ...line, counts: { ...short, on_hand: 5, uncovered: 0 } } as StockLineBody);
  expect(covered.counts).not.toHaveProperty("uncovered");
  const kept = ownMovement(uncovering as MovementBody);
  expect(kept).not.toHaveProperty("uncovered_delta");
  expect(kept.counts_after).toEqual(short);
});

test("slice 9: the public storefront's and its reviews' examples pass their guards, and an answer missing what B31 shows is refused", () => {
  expect(examples("getPublicStorefront").length).toBeGreaterThan(1);
  for (const value of examples("getPublicStorefront")) expect(isPublicStorefront(value)).toBe(true);
  const [page] = examples("getPublicStorefront") as {
    storefront: Record<string, unknown>;
    other_branches: Record<string, unknown>[];
  }[];
  if (!page) throw new Error("no example");
  const [other] = page.other_branches;
  expect(isPublicStorefront({ ...page, storefront: { ...page.storefront, standing: "suspended" } })).toBe(false);
  expect(isPublicStorefront({ ...page, storefront: { ...page.storefront, locality: undefined } })).toBe(false);
  expect(isPublicStorefront({ ...page, other_branches: undefined })).toBe(false);
  expect(isPublicStorefront({ ...page, other_branches: [{ ...other, zone: undefined }] })).toBe(false);
  expect(isPublicStorefront({ ...page, other_branches: [{ ...other, standing: "gone" }] })).toBe(false);
  expect(isPublicStorefront({ ...page, server_time: undefined })).toBe(false);
  // What it sells (ADR-100): each product whole, and its price whole or not there, or the page is no answer.
  type Sold = { variant: object; price?: object };
  const sells = (examples("getPublicStorefront") as { products?: Sold[] }[]).find((one) => one.products?.length);
  const [sold] = sells?.products ?? [];
  if (!sells || !sold?.price) throw new Error("no example with products");
  const { price } = sold;
  expect(isPublicStorefront({ ...sells, products: [{ variant: sold.variant }] })).toBe(true);
  for (const wrong of [{ expires_at: undefined }, { confirmed_at: "hier" }, { amount_xof: 0 }, { id: undefined }])
    expect(isPublicStorefront({ ...sells, products: [{ ...sold, price: { ...price, ...wrong } }] })).toBe(false);
  expect(isPublicStorefront({ ...sells, products: [{ price }] })).toBe(false);

  expect(examples("listStorefrontReviews").length).toBeGreaterThan(1);
  for (const value of examples("listStorefrontReviews")) expect(isStorefrontReviews(value)).toBe(true);
  const [reviews] = examples("listStorefrontReviews") as { items: Record<string, unknown>[] }[];
  const review = reviews?.items[0];
  if (!review) throw new Error("no example");
  expect(isStorefrontReviews({ items: [{ ...review, service: 6 }] })).toBe(false);
  expect(isStorefrontReviews({ items: [{ ...review, service: undefined }] })).toBe(false);
  expect(isStorefrontReviews({ items: [{ ...review, purchase_month: "2026-12-03" }] })).toBe(false);
  expect(isStorefrontReviews({ items: [{ ...review, response: {} }] })).toBe(false);
  expect(isStorefrontReviews({ items: undefined })).toBe(false);
});

test("Mes boutiques is read as the contract gives it: every shop, every news and the four counts; one this version can't read is left out alone (ADR-100, T2, T9)", () => {
  type Items = { items: Record<string, unknown>[] };
  const shops = examples("listStorefronts") as Items[];
  const news = examples("listMyShopNews") as Items[];
  expect([shops, news].map((one) => one.length > 1)).toEqual([true, true]);
  for (const value of shops) expect([isStorefrontPage(value), value.items.every(isShopCard)]).toEqual([true, true]);
  for (const value of news) expect([isShopNewsPage(value), value.items.every(isShopNews)]).toEqual([true, true]);
  const card = shops.flatMap(({ items }) => items).find((one) => one.photo) ?? {};
  // A photo that can't be drawn is no photo, never no shop.
  expect(isShopCard({ ...card, photo: { url: "http://photos.example/a.jpg" } })).toBe(true);
  for (const wrong of [{ public_id: "" }, { zone: undefined }, { standing: "suspended" }, { categories: undefined }])
    expect(isShopCard({ ...card, ...wrong })).toBe(false);
  // The page stays, whatever one of its lines is; it's no page without its time.
  expect(isStorefrontPage({ ...shops[0], items: [card, { ...card, zone: undefined }] })).toBe(true);
  expect(isStorefrontPage({ ...shops[0], server_time: undefined })).toBe(false);
  const all = news.flatMap(({ items }) => items);
  const of = (type: string) => all.find((one) => one.type === type) ?? {};
  const drop = of("price_drop");
  const { amount_xof: now } = drop.price as { amount_xof: number };
  for (const wrong of [
    // Raised back since: no price put down.
    { ...drop, before_xof: now },
    { ...drop, price: undefined },
    { ...drop, at: "hier" },
    { ...drop, more: 0 },
    { ...drop, shop: undefined },
    { ...drop, type: "post" },
    { ...of("new_product"), available: undefined },
    { ...of("back_in_stock"), price: { ...(drop.price as object), expires_at: undefined } },
    { ...of("new_plan"), campaign: undefined },
  ])
    expect([wrong, isShopNews(wrong)]).toEqual([wrong, false]);
  expect(isShopNewsPage({ ...news[0], items: [{ ...drop, type: "post" }] })).toBe(true);
  expect(isShopNewsPage({ ...news[0], server_time: undefined })).toBe(false);

  const audiences = examples("getShopAudience") as Record<string, unknown>[];
  expect(audiences.length).toBeGreaterThan(0);
  for (const value of audiences) expect(isShopAudience(value)).toBe(true);
  for (const wrong of [{ followers: -1 }, { visits: "12" }, { product_views: undefined }, { since: undefined }])
    expect(isShopAudience({ ...audiences[0], ...wrong })).toBe(false);
});

test("slice 7a: the storefront preview's examples pass its guard, and one missing what F42 shows is refused", () => {
  expect(examples("getStorefrontPreview").length).toBeGreaterThan(0);
  for (const value of examples("getStorefrontPreview")) expect(isStorefrontPreview(value)).toBe(true);
  const [preview] = examples("getStorefrontPreview") as { storefront: Record<string, unknown>; published: boolean }[];
  if (!preview) throw new Error("no example");
  const front = preview.storefront;
  expect(isStorefrontPreview({ ...preview, published: "yes" })).toBe(false);
  expect(isStorefrontPreview({ ...preview, storefront: { ...front, standing: "suspended" } })).toBe(false);
  expect(isStorefrontPreview({ ...preview, storefront: { ...front, zone: undefined } })).toBe(false);
  expect(isStorefrontPreview({ ...preview, storefront: { ...front, category_ids: [12] } })).toBe(false);
  expect(isStorefrontPreview({ ...preview, server_time: undefined })).toBe(false);
});

test("slice 7b: the staff grants' examples pass their guards, and one missing what M21 shows is refused", () => {
  expect(examples("listStaffGrants").length).toBeGreaterThan(0);
  for (const value of examples("listStaffGrants")) expect(isStaffGrantList(value)).toBe(true);
  for (const id of ["inviteStaff", "acceptStaffGrant", "revokeStaffGrant"]) {
    expect(examples(id).length).toBeGreaterThan(0);
    for (const value of examples(id)) expect(isStaffGrant(value)).toBe(true);
  }
  const [grant] = examples("inviteStaff") as Record<string, unknown>[];
  expect(isStaffGrant({ ...grant, status: "paused" })).toBe(false);
  expect(isStaffGrant({ ...grant, member: { phone_suffix: "1" } })).toBe(false);
  expect(isStaffGrant({ ...grant, member: undefined })).toBe(false);
  expect(isStaffGrant({ ...grant, capabilities: "confirm_pickups" })).toBe(false);
  expect(isStaffGrant({ ...grant, branch: { id: "brn_1" } })).toBe(false);
  expect(isStaffGrant({ ...grant, invited_at: "yesterday" })).toBe(false);
  expect(isStaffGrantList({ items: [{ ...grant, id: "" }] })).toBe(false);
  // An invitation to the caller carries what it would give (the api lane's slice 7a), a list.
  const pro = (examples("getMyPro") as { invitations: Record<string, unknown>[] }[]).find(
    (one) => one.invitations.length > 0,
  );
  const invitation = pro?.invitations[0];
  if (!pro || !invitation) throw new Error("no example with an invitation");
  expect(isProContext({ ...pro, invitations: [{ ...invitation, capabilities: ["confirm_pickups"] }] })).toBe(true);
  expect(isProContext({ ...pro, invitations: [{ ...invitation, capabilities: "confirm_pickups" }] })).toBe(false);
  expect(isProContext({ ...pro, invitations: [{ ...invitation, capabilities: undefined }] })).toBe(false);
  expect(isProContext({ ...pro, invitations: [{ ...invitation, invited_at: undefined }] })).toBe(false);
});

test("every example of catalog v2's reads and Mes produits passes its guard (slice 3a)", () => {
  const cases: [string, (value: unknown) => boolean][] = [
    ["searchCatalog", isCatalogEntryPage],
    ["getCatalogEntry", isCatalogEntry],
    ["listBranchProducts", isBranchListedProductPage],
    ["updateBranchProducts", isBranchProductBatch],
    ["getBranchProduct", isBranchProductSheet],
    ["saveBranchProduct", isBranchProductSaved],
  ];
  for (const [operation, guard] of cases) {
    expect(examples(operation).length).toBeGreaterThan(0);
    for (const value of examples(operation)) expect([operation, guard(value)]).toEqual([operation, true]);
  }
});

test("a registration or a catalog entry missing what Mes produits relies on is refused", () => {
  const [page] = examples("listBranchProducts") as { items: Record<string, unknown>[] }[];
  const [row] = page?.items ?? [];
  expect(row).toBeDefined();
  const pageOf = (item: Record<string, unknown>) => ({ items: [item] });
  expect(isBranchListedProductPage(pageOf({ ...row }))).toBe(true);
  expect(isBranchListedProductPage(pageOf({ ...row, state: "pending" }))).toBe(false);
  expect(isBranchListedProductPage(pageOf({ ...row, availability: "maybe" }))).toBe(false);
  expect(isBranchListedProductPage(pageOf({ ...row, condition: "refurbished" }))).toBe(false);
  expect(isBranchListedProductPage(pageOf({ ...row, version: 0 }))).toBe(false);
  expect(isBranchListedProductPage(pageOf({ ...row, variant: { ...(row?.variant as object), title: "" } }))).toBe(
    false,
  );
  expect(
    isBranchListedProductPage(
      pageOf({
        ...row,
        variant: { ...(row?.variant as object), image: { id: "i", kind: "exact", alt_text: "", sizes: [] } },
      }),
    ),
  ).toBe(false);
  // A photograph's own pixels, whole when they're said (its shape, src/ui/CatalogPhoto.tsx); a server that doesn't say
  // them yet is read too.
  const pictured = (pixels: Record<string, unknown>) =>
    isBranchListedProductPage(
      pageOf({ ...row, variant: { ...(row?.variant as object), image: { ...PLANTED, ...pixels } } }),
    );
  expect(pictured({})).toBe(true);
  expect(pictured({ width: 1600, height: 1000 })).toBe(true);
  for (const wrong of [0, -1, 1.5, "1600", null]) {
    expect([wrong, pictured({ width: wrong, height: 1000 })]).toEqual([wrong, false]);
    expect([wrong, pictured({ width: 1600, height: wrong })]).toEqual([wrong, false]);
  }
  const [batch] = examples("updateBranchProducts") as Record<string, unknown>[];
  expect(isBranchProductBatch({ ...batch, results: [{ outcome: "rejected", reason: "maybe" }] })).toBe(false);
  expect(isBranchProductBatch({ ...batch, results: [{ outcome: "registered" }] })).toBe(false);
  expect(isBranchProductBatch({ ...batch, server_time: undefined })).toBe(false);
  const entries = examples("getCatalogEntry") as Record<string, unknown>[];
  const variant = entries.find((one) => one.kind === "variant");
  expect(variant).toBeDefined();
  expect(isCatalogEntry({ ...variant, conditions: [] })).toBe(false);
  expect(isCatalogEntry({ ...variant, status: "draft" })).toBe(false);
  expect(isCatalogEntry({ ...variant, kind: "submission" })).toBe(false);
});

test("a search page without its count is refused (F05)", () => {
  const [search] = examples("searchCatalog") as Record<string, unknown>[];
  expect(isCatalogEntryPage(search)).toBe(true);
  expect(isCatalogEntryPage({ ...search, total: undefined })).toBe(false);
  expect(isCatalogEntryPage({ ...search, total: -1 })).toBe(false);
  expect(isCatalogEntryPage({ ...search, total: 1.5 })).toBe(false);
});

test("a product's price, count and page missing what they stand on are refused (ADR-090)", () => {
  const pages = examples("listBranchProducts") as { items: Record<string, unknown>[] }[];
  const page = pages.find((one) => one.items.some((item) => "price" in item && "stock" in item));
  const row = page?.items.find((one) => "price" in one && "stock" in one);
  if (!page || !row) throw new Error("no example with a price and a count");
  const listed = (more: object) => isBranchListedProductPage({ ...page, items: [{ ...row, ...more }] });
  const { price, stock } = row as { price: Record<string, unknown>; stock: Record<string, unknown> };
  expect(listed({})).toBe(true);
  // Neither for whoever gives no price or has no part in the stock.
  expect(listed({ price: undefined, stock: undefined })).toBe(true);
  expect(listed({ price: { ...price, version: -1 } })).toBe(false);
  expect(listed({ price: { ...price, amount_xof: 12.5 } })).toBe(false);
  expect(listed({ price: { ...price, expires_at: "tomorrow" } })).toBe(false);
  expect(listed({ stock: { ...stock, counts: { on_hand: "3" } } })).toBe(false);
  expect(listed({ stock: { ...stock, version: undefined } })).toBe(false);
  expect(isBranchListedProductPage({ ...page, prices_hidden_reason: "because" })).toBe(false);
  expect(isBranchListedProductPage({ ...page, server_time: "now" })).toBe(false);

  const [sheet] = examples("getBranchProduct") as { lines: Record<string, unknown>[] }[];
  if (!sheet) throw new Error("no example of a product's page");
  const [line] = sheet.lines;
  expect(isBranchProductSheet({ ...sheet, lines: [{ ...line, condition: "worn" }] })).toBe(false);
  expect(isBranchProductSheet({ ...sheet, lines: undefined })).toBe(false);
  expect(isBranchProductSheet({ ...sheet, server_time: undefined })).toBe(false);
  expect(isBranchProductSheet({ ...sheet, branch: undefined })).toBe(false);

  const [saved] = examples("saveBranchProduct") as Record<string, unknown>[];
  expect(isBranchProductSaved({ ...saved, product: undefined })).toBe(false);
  expect(isBranchProductSaved({ ...saved, server_time: undefined })).toBe(false);
});

test("what a shop tells of its product, and its recording's way, pass their guards; without what they stand on, refused (ADR-092)", () => {
  type Sheet = { lines: (Record<string, unknown> & { details?: Record<string, unknown> })[] };
  const sheet = (examples("getBranchProduct") as Sheet[]).find((one) => one.lines.some((line) => line.details));
  const line = sheet?.lines.find((one) => one.details);
  if (!sheet || !line) throw new Error("no example of a shop's own details");
  const own = (more: object) =>
    isBranchProductSheet({ ...sheet, lines: [{ ...line, details: { ...line.details, ...more } }] });
  expect(own({})).toBe(true);
  expect(own({ note: undefined })).toBe(true);
  expect(own({ taken_off_at: "2026-12-02T08:35:00Z" })).toBe(true);
  expect(own({ id: undefined })).toBe(false);
  expect(own({ voice: { seconds: 14 } })).toBe(false);
  expect(own({ taken_off_at: "today" })).toBe(false);

  const [told] = (examples("compareDailyPrices") as { prices: Record<string, unknown>[] }[]).filter((one) =>
    one.prices.some((price) => price.details),
  );
  const said = (details: object) =>
    isDailyPriceComparison({
      ...told,
      prices: told?.prices.map((price) => (price.details ? { ...price, details } : price)),
    });
  expect(said({ id: "sdt_1", voice: { seconds: 14 } })).toBe(true);
  expect(said({ voice: { seconds: 14 } })).toBe(false);
  expect(said({ id: "sdt_1", voice: { seconds: "14" } })).toBe(false);

  for (const value of examples("createShopRecording")) expect(isVoiceTicket(value)).toBe(true);
  expect(examples("getShopRecordingUpload").length).toBeGreaterThan(2);
  for (const value of examples("getShopRecordingUpload")) expect(isShopRecordingUpload(value)).toBe(true);
  const [upload] = examples("getShopRecordingUpload") as Record<string, unknown>[];
  expect(isShopRecordingUpload({ ...upload, status: "sent" })).toBe(false);
  const [heard] = examples("getShopRecording") as Record<string, unknown>[];
  expect(isShopRecording(heard)).toBe(true);
  expect(isShopRecording({ ...heard, url: "http://storage.example.invalid/x" })).toBe(false);
  // One address, a server's own: no user, no space, no bare host.
  for (const url of [
    "https://",
    "https://awa@storage.example/x",
    "https://storage.example/a b",
    "https://storage.example",
  ])
    expect(isShopRecording({ ...heard, url })).toBe(false);
  expect(isShopRecording({ ...heard, url_expires_at: undefined })).toBe(false);
});

test("a category's schema and the buyer's own upload are read as the contract gives them (B06)", () => {
  const schemas = examples("getCategorySchema") as Record<string, unknown>[];
  expect(schemas.length).toBeGreaterThan(0);
  for (const value of schemas) expect(isCategorySchema(value)).toBe(true);
  const [schema] = schemas as { attributes: Record<string, unknown>[] }[];
  const [attribute] = schema?.attributes ?? [];
  expect(isCategorySchema({ ...schema, attributes: [{ ...attribute, type: "date" }] })).toBe(false);
  expect(isCategorySchema({ ...schema, version: 0 })).toBe(false);
  expect(isCategorySchema({ ...schema, something_new: 1 })).toBe(true);
  const uploads = examples("getMyUpload") as Record<string, unknown>[];
  expect(uploads.length).toBeGreaterThan(0);
  for (const value of uploads) expect(isBuyerUpload(value)).toBe(true);
  const [upload] = uploads;
  // A merchant's purpose, or a PDF, isn't the buyer's photo.
  expect(isBuyerUpload({ ...upload, purpose: "branch_photo" })).toBe(false);
  expect(isBuyerUpload({ ...upload, content_type: "application/pdf" })).toBe(false);
  expect(isBuyerUpload({ ...upload, status: undefined })).toBe(false);
  for (const value of examples("createMyUpload")) expect(isTicket(value)).toBe(true);
});

test("a request's count, publish, detail and list are read as the contract gives them (B07, B08)", () => {
  const previews = examples("previewIntent");
  expect(previews.length).toBeGreaterThan(1);
  for (const value of previews) expect(isIntentPreview(value)).toBe(true);
  expect(isIntentPreview({ eligible_branches: -1, server_time: "2026-12-02T08:40:00Z" })).toBe(false);
  expect(isIntentPreview({ eligible_branches: 3 })).toBe(false);
  // Nobody has the product: the category whose shops could be asked, by its id, its name and how many (ADR-094).
  const tvs = { id: "cat_tv", name: "Télévisions" };
  const toCategory = (category: unknown) => ({
    eligible_branches: 0,
    server_time: "2026-12-02T08:40:00Z",
    category,
  });
  expect(isIntentPreview(toCategory({ ...tvs, eligible_branches: 4 }))).toBe(true);
  for (const wrong of ["cat_tv", tvs, { ...tvs, eligible_branches: 0 }, { id: "cat_tv", eligible_branches: 4 }])
    expect([wrong, isIntentPreview(toCategory(wrong))]).toEqual([wrong, false]);
  const intents = [...examples("createIntent"), ...examples("getIntent")] as Record<string, unknown>[];
  expect(intents.length).toBeGreaterThan(2);
  for (const value of intents) expect(isIntent(value)).toBe(true);
  const [intent] = intents;
  const product = intent?.product as Record<string, unknown>;
  expect(isIntent({ ...intent, state: "draft" })).toBe(false);
  expect(isIntent({ ...intent, max_total_xof: 1.5 })).toBe(false);
  expect(isIntent({ ...intent, server_time: undefined })).toBe(false);
  expect(isIntent({ ...intent, revision: 0 })).toBe(false);
  expect(isIntent({ ...intent, product: { ...product, archived: undefined } })).toBe(false);
  expect(isIntent({ ...intent, product: { ...product, kind: "submission" } })).toBe(false);
  // The category a request went to, by its id and its name, and nothing else in its place (ADR-094).
  expect(isIntent({ ...intent, category: { id: "cat_tv", name: "Télévisions" } })).toBe(true);
  for (const wrong of ["cat_tv", { id: "cat_tv" }, { name: "Télévisions" }])
    expect([wrong, isIntent({ ...intent, category: wrong })]).toEqual([wrong, false]);
  // A photo's URL over plain http isn't one the server signs (T14).
  const [photo] = intent?.photos as Record<string, unknown>[];
  expect(isIntent({ ...intent, photos: [{ ...photo, url: "http://storage.example.invalid/x" }] })).toBe(false);
  const [requirement] = intent?.requirements as Record<string, unknown>[];
  expect(isIntent({ ...intent, requirements: [{ ...requirement, importance: "maybe" }] })).toBe(false);
  expect(isIntent({ ...intent, requirements: [{ ...requirement, value: "43" }] })).toBe(false);
  // A newer contract's field is read past, never kept (src/api/intents.ts keeps the list's by name).
  expect(isIntent({ ...intent, something_new: 1 })).toBe(true);
  const pages = examples("listMyIntents") as { items: Record<string, unknown>[] }[];
  expect(pages.length).toBeGreaterThan(1);
  for (const value of pages) expect(isIntentPage(value)).toBe(true);
  const [page] = pages;
  const [summary] = page?.items ?? [];
  expect(summary).toBeDefined();
  expect(isIntentPage({ ...page, server_time: undefined })).toBe(false);
  expect(isIntentPage({ ...page, items: [{ ...summary, offers_received: -1 }] })).toBe(false);
  expect(isIntentPage({ ...page, items: [{ ...summary, state: "open" }] })).toBe(false);
  expect(isIntentPage({ ...page, items: [{ ...summary, quantity: 0 }] })).toBe(false);
});

test("what's new on a request, and what's left once its pages were seen, as the contract gives them (B08 / Nouvelle offre)", () => {
  type News = { offers?: Record<string, unknown>; messages?: Record<string, unknown> };
  const pages = examples("listMyIntents") as { items: { news?: News }[] }[];
  const page = pages.find((one) => one.items.some((item) => item.news));
  const [summary] = page?.items ?? [];
  const { offers, messages } = summary?.news ?? {};
  expect(offers && messages).toBeDefined();
  const reads = (news: unknown) => isIntentPage({ ...page, items: [{ ...summary, news }] });
  const marks = examples("markIntentSeen") as { news?: News; server_time: string }[];
  expect(marks.length).toBeGreaterThan(1);
  for (const value of marks) expect(isSeenMarked(value)).toBe(true);
  const marked = (news: unknown) => isSeenMarked({ server_time: marks[0]?.server_time, news });
  for (const guard of [reads, marked]) {
    expect(guard(undefined)).toBe(true);
    // Each part is there only when it holds something; its branch and thread, when one sent it all.
    expect(guard({ offers: { count: 2, revised: 0 } })).toBe(true);
    expect(guard({ messages: { count: 3 } })).toBe(true);
    for (const bad of [
      "2 offres",
      { offers: { ...offers, count: 0 } },
      { offers: { ...offers, revised: undefined } },
      { offers: { ...offers, revised: -1 } },
      { offers: { ...offers, branch: { id: "br_1", name: "Boutique A" } } },
      { messages: { ...messages, count: 0 } },
      { messages: { ...messages, count: 1.5 } },
      { messages: { ...messages, branch: "Boutique A" } },
    ])
      expect(guard(bad)).toBe(false);
  }
  expect(isSeenMarked({})).toBe(false);
});

test("a buyer's suggestion is read in each status, with its exchanges and its entry, as the contract gives it (B06, B08; app/st2-requests-suggestions)", () => {
  const suggestions = [...examples("getMyCatalogSuggestion"), ...examples("answerCatalogSuggestion")] as Record<
    string,
    unknown
  >[];
  expect(suggestions.length).toBeGreaterThan(2);
  for (const value of suggestions) expect(isCatalogSuggestion(value)).toBe(true);
  const pages = examples("listMyCatalogSuggestions");
  expect(pages.length).toBeGreaterThan(1);
  for (const value of pages) expect(isCatalogSuggestionPage(value)).toBe(true);
  const [suggestion] = suggestions;
  for (const status of ["submitted", "needs_information", "resolved", "rejected"])
    expect([status, isCatalogSuggestion({ ...suggestion, status })]).toEqual([status, true]);
  expect(isCatalogSuggestion({ ...suggestion, status: "withdrawn" })).toBe(false);
  expect(isCatalogSuggestion({ ...suggestion, version: 0 })).toBe(false);
  expect(isCatalogSuggestion({ ...suggestion, created_at: "hier" })).toBe(false);
  expect(isCatalogSuggestion({ ...suggestion, exchanges: undefined })).toBe(false);
  const [exchange] = suggestion?.exchanges as Record<string, unknown>[];
  expect(isCatalogSuggestion({ ...suggestion, exchanges: [{ ...exchange, kind: "note" }] })).toBe(false);
  expect(isCatalogSuggestion({ ...suggestion, suggested: { brand: "TCL" } })).toBe(false);
  // The feature it was made from, when it says one (T66).
  expect(isCatalogSuggestion({ ...suggestion, feature: "daily_prices" })).toBe(true);
  expect(isCatalogSuggestion({ ...suggestion, feature: 1 })).toBe(false);
  // A resolved one's entry is read as B05 reads one: an entry it can't trust refuses the answer.
  const resolved = suggestions.find((one) => one.status === "resolved");
  expect(resolved?.entry).toBeDefined();
  expect(isCatalogSuggestion({ ...resolved, entry: { id: "x" } })).toBe(false);
});

test("a branch's leads, one lead and its own offer are read as the contract gives them (M05; app/st2-pro-demandes)", () => {
  const pages = examples("listLeads") as { items: Record<string, unknown>[] }[];
  expect(pages.length).toBeGreaterThan(0);
  for (const value of pages) expect(isLeadPage(value)).toBe(true);
  const [page] = pages;
  const [summary] = page?.items ?? [];
  expect(summary).toBeDefined();
  expect(isLeadPage({ ...page, server_time: undefined })).toBe(false);
  expect(isLeadPage({ ...page, items: [{ ...summary, state: "active" }] })).toBe(false);
  expect(isLeadPage({ ...page, items: [{ ...summary, quantity: 0 }] })).toBe(false);
  expect(isLeadPage({ ...page, items: [{ ...summary, branch: undefined }] })).toBe(false);
  expect(isLeadPage({ ...page, items: [{ ...summary, matches: [{ registration_id: "bpr_1" }] }] })).toBe(false);
  expect(isLeadPage({ ...page, items: [{ ...summary, offer_state: "active" }] })).toBe(false);
  // A newer contract's field is read past, never kept (src/api/leads.ts keeps a lead's by name).
  expect(isLeadPage({ ...page, items: [{ ...summary, something_new: 1 }] })).toBe(true);

  const leads = examples("getLead") as Record<string, unknown>[];
  expect(leads.length).toBeGreaterThan(0);
  for (const value of leads) expect(isLead(value)).toBe(true);
  const [lead] = leads;
  expect(isLead({ ...lead, revision: 0 })).toBe(false);
  expect(isLead({ ...lead, server_time: undefined })).toBe(false);
  expect(
    isLead({
      ...lead,
      photos: [{ id: "upl_1", url: "http://example.invalid/x", url_expires_at: "2026-12-02T10:30:00Z" }],
    }),
  ).toBe(false);
  // The small copy's address, when there is one (T14), is held to the same.
  const photo = { id: "upl_1", url: "https://example.invalid/x", url_expires_at: "2026-12-02T10:30:00Z" };
  expect(isLead({ ...lead, photos: [photo] })).toBe(true);
  expect(isLead({ ...lead, photos: [{ ...photo, small_url: "https://example.invalid/s" }] })).toBe(true);
  expect(isLead({ ...lead, photos: [{ ...photo, small_url: "http://example.invalid/s" }] })).toBe(false);
  expect(isLead({ ...lead, offers: [{ id: "off_1", version: 1, state: "active" }] })).toBe(false);
  expect(isLead({ ...lead, warranty: "maybe" })).toBe(false);
  // Sent to a category's shops, or because the buyer looks for cheaper: said as the contract says it, never as a sum (T8).
  expect(isLead({ ...lead, category: { id: "cat_tv", name: "Télévisions" }, wants_cheaper: true })).toBe(true);
  for (const wrong of [
    { category: "cat_tv" },
    { category: { id: "cat_tv" } },
    { wants_cheaper: "oui" },
    { wants_cheaper: 90_000 },
  ])
    expect([wrong, isLead({ ...lead, ...wrong })]).toEqual([wrong, false]);

  const offers = [...examples("getBranchOffer"), ...examples("createOffer")] as Record<string, unknown>[];
  expect(offers.length).toBeGreaterThan(1);
  for (const value of offers) expect(isBranchOffer(value)).toBe(true);
  const [offer] = offers;
  expect(isBranchOffer({ ...offer, total_xof: 1.5 })).toBe(false);
  expect(isBranchOffer({ ...offer, state: "active" })).toBe(false);
  expect(isBranchOffer({ ...offer, product: { ...(offer?.product as object), condition: "either" } })).toBe(false);
  expect(isBranchOffer({ ...offer, fees: [{ label: "Installation", amount_xof: -1 }] })).toBe(false);
  // When its buyer accepted it, and the version before (F24): each there or left out, never half there.
  const reserved = offers.find((one) => (one as { state: string }).state === "reserved") as Record<string, unknown>;
  expect(reserved.accepted_at).toBeDefined();
  expect(isBranchOffer({ ...reserved, accepted_at: undefined, previous: undefined })).toBe(true);
  expect(isBranchOffer({ ...reserved, accepted_at: "hier" })).toBe(false);
  expect(isBranchOffer({ ...reserved, previous: { version: 1 } })).toBe(false);
  expect(isBranchOffer({ ...offer, photo_ids: undefined })).toBe(false);
  expect(isBranchOffer({ ...offer, photo_ids: [7] })).toBe(false);
});

test("Offres's page of the branch's offers is read as the contract gives it (M06; app/st2-offers)", () => {
  const pages = examples("listBranchOffers") as Record<string, unknown>[];
  expect(pages.length).toBeGreaterThan(0);
  for (const value of pages) expect(isBranchOfferPage(value)).toBe(true);
  const page = pages[0] as { items: Record<string, unknown>[] };
  const [summary] = page.items;
  expect(summary).toBeDefined();
  expect(isBranchOfferPage({ ...page, server_time: undefined })).toBe(false);
  expect(isBranchOfferPage({ ...page, items: [{ ...summary, state: "active" }] })).toBe(false);
  expect(isBranchOfferPage({ ...page, items: [{ ...summary, total_xof: 1.5 }] })).toBe(false);
  expect(isBranchOfferPage({ ...page, items: [{ ...summary, branch: undefined }] })).toBe(false);
  expect(isBranchOfferPage({ ...page, next_cursor: 3 })).toBe(false);
  // A field the contract adds later is no reason to refuse the page.
  expect(isBranchOfferPage({ ...page, items: [{ ...summary, something_new: 1 }] })).toBe(true);
});

test("a request's short reference is read on the buyer's request, its list and a branch's lead when it's as the contract draws it, and refused otherwise (FQ48)", () => {
  const intent = examples("getIntent")[0] as Record<string, unknown>;
  const page = examples("listMyIntents")[0] as { items: Record<string, unknown>[] };
  const leads = examples("listLeads")[0] as { items: Record<string, unknown>[] };
  const lead = examples("getLead")[0] as Record<string, unknown>;
  const [summary] = page.items;
  const [leadSummary] = leads.items;
  // The contract's examples carry one.
  for (const value of [intent, summary, leadSummary, lead])
    expect(value?.reference).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const without = (value: Record<string, unknown>) => {
    const copy: Record<string, unknown> = { ...value };
    delete copy.reference;
    return copy;
  };
  const reads = [
    (reference: unknown) => isIntent({ ...intent, reference }),
    (reference: unknown) => isIntentPage({ ...page, items: [{ ...summary, reference }] }),
    (reference: unknown) => isLeadPage({ ...leads, items: [{ ...leadSummary, reference }] }),
    (reference: unknown) => isLead({ ...lead, reference }),
  ];
  for (const read of reads) {
    expect(read("P3VN-8JRC")).toBe(true);
    // No 0, O, 1 or I; capitals only; two groups of four.
    for (const wrong of [
      "P3VN-8JR0",
      "P3VO-8JRC",
      "P3V1-8JRC",
      "P3VI-8JRC",
      "p3vn-8jrc",
      "P3VN8JRC",
      "P3VN-8JR",
      "",
      42,
      null,
    ])
      expect(read(wrong)).toBe(false);
  }
  // Required since the api lane's PR #153: an answer without one is refused.
  expect(isIntent(without(intent))).toBe(false);
  expect(isIntentPage({ ...page, items: [without(summary ?? {})] })).toBe(false);
  expect(isLeadPage({ ...leads, items: [without(leadSummary ?? {})] })).toBe(false);
  expect(isLead(without(lead))).toBe(false);
});

test("the buyer's offers are read as the contract gives them, and one missing what B09 shows is refused (app/st2-offers-compare)", () => {
  const pages = examples("listIntentMatches") as { items: Record<string, unknown>[] }[];
  expect(pages.length).toBeGreaterThan(1);
  for (const value of pages) expect(isIntentMatchPage(value)).toBe(true);
  const offers = [...examples("getOffer"), ...examples("declineOffer")] as Record<string, unknown>[];
  expect(offers.length).toBeGreaterThan(2);
  for (const value of offers) expect(isBuyerOffer(value)).toBe(true);
  const revised = offers.find((one) => one.previous !== undefined);
  expect(revised).toBeDefined();
  // The earlier version's quantity (the api lane's PR #161): optional, a whole number of at least 1.
  const before = (revised as { previous: Record<string, unknown> }).previous;
  expect(isBuyerOffer({ ...revised, previous: { ...before, quantity: undefined } })).toBe(true);
  expect(isBuyerOffer({ ...revised, previous: { ...before, quantity: 0 } })).toBe(false);
  expect(isBuyerOffer({ ...revised, previous: { ...before, quantity: 1.5 } })).toBe(false);
  const [offer] = offers as [Record<string, unknown>];
  const page = pages.find((one) => one.items.length > 0) as { items: Record<string, unknown>[] };
  const [card] = page.items as [Record<string, unknown>];
  // What B09's card and page show, each one required.
  for (const field of [
    "branch",
    "product",
    "total_xof",
    "valid_until",
    "warranty_months",
    "state",
    "received_at",
    "server_time",
  ]) {
    expect([field, isBuyerOffer({ ...offer, [field]: undefined })]).toEqual([field, false]);
    expect([field, isIntentMatchPage({ ...page, items: [{ ...card, [field]: undefined }] })]).toEqual([field, false]);
  }
  expect(isBuyerOffer({ ...offer, total_xof: 1.5 })).toBe(false);
  expect(isBuyerOffer({ ...offer, state: "sent" })).toBe(false);
  expect(isBuyerOffer({ ...offer, product: { ...(offer.product as object), condition: "either" } })).toBe(false);
  expect(isBuyerOffer({ ...offer, fees: [{ label: "Livraison", amount_xof: -1 }] })).toBe(false);
  expect(
    isBuyerOffer({
      ...offer,
      photos: [{ id: "upl_1", url: "http://example.invalid/x", url_expires_at: "2026-12-02T10:30:00Z" }],
    }),
  ).toBe(false);
  // F33's earlier version must state its terms, or there is nothing to compare.
  expect(isBuyerOffer({ ...revised, previous: { version: 1 } })).toBe(false);
  expect(isBuyerOffer({ ...revised, previous: { ...(revised?.previous as object), total_xof: "160000" } })).toBe(false);
  expect(isIntentMatchPage({ ...page, server_time: undefined })).toBe(false);
  expect(isIntentMatchPage({ ...page, next_cursor: 3 })).toBe(false);
  // A field the contract adds later is no reason to refuse the page.
  expect(isIntentMatchPage({ ...page, items: [{ ...card, something_new: 1 }] })).toBe(true);
});

test("a thread, its messages and a message sent are read as the contract gives them; one missing what B09's and M06's conversations show is refused (app/st2-offers-threads)", () => {
  const threads = [...examples("openLeadThread"), ...examples("openOfferThread")] as Record<string, unknown>[];
  expect(threads.length).toBeGreaterThan(1);
  for (const value of threads) expect(isThread(value)).toBe(true);
  const pages = examples("listThreadMessages") as {
    items: Record<string, unknown>[];
    thread: Record<string, unknown>;
  }[];
  expect(pages.length).toBeGreaterThan(1);
  for (const value of pages) expect(isThreadMessagePage(value)).toBe(true);
  const sent = examples("sendThreadMessage") as Record<string, unknown>[];
  expect(sent.length).toBeGreaterThan(0);
  for (const value of sent) expect(isThreadMessage(value)).toBe(true);
  // A hidden message comes with an empty body, never its words (spec §19).
  const hidden = pages.flatMap((page) => page.items).find((one) => one.hidden === true);
  expect(hidden?.body).toBe("");
  const [thread] = threads as [Record<string, unknown>];
  const [message] = sent as [Record<string, unknown>];
  const page = pages.find((one) => one.items.length > 0) as (typeof pages)[number];
  for (const field of ["id", "intent_id", "branch", "state", "created_at"])
    expect([field, isThread({ ...thread, [field]: undefined })]).toEqual([field, false]);
  for (const field of ["id", "author", "body", "hidden", "sent_at"])
    expect([field, isThreadMessage({ ...message, [field]: undefined })]).toEqual([field, false]);
  // A message names its side alone, never a person or a role (FQ48).
  expect(isThreadMessage({ ...message, author: "staff" })).toBe(false);
  expect(isThread({ ...thread, state: "closed" })).toBe(false);
  expect(isThread({ ...thread, branch: { id: "br_1" } })).toBe(false);
  expect(isThreadMessagePage({ ...page, thread: undefined })).toBe(false);
  expect(isThreadMessagePage({ ...page, server_time: undefined })).toBe(false);
  expect(isThreadMessagePage({ ...page, items: [{ ...page.items[0], hidden: "no" }] })).toBe(false);
  // A field the contract adds later is no reason to refuse the page.
  expect(isThreadMessagePage({ ...page, items: [{ ...page.items[0], something_new: 1 }] })).toBe(true);
});

test("a request's threads are read as the contract gives them; a list with a thread missing what B08 shows is refused (app/st2-threads-list)", () => {
  const lists = examples("listIntentThreads") as { items: Record<string, unknown>[] }[];
  expect(lists.length).toBeGreaterThan(0);
  for (const value of lists) expect(isThreadList(value)).toBe(true);
  const [list] = lists as [{ items: Record<string, unknown>[] }];
  const [thread] = list.items as [Record<string, unknown>];
  expect(isThreadList({ items: [] })).toBe(true);
  expect(isThreadList({})).toBe(false);
  expect(isThreadList({ items: thread })).toBe(false);
  for (const field of ["id", "intent_id", "branch", "state", "created_at"])
    expect([field, isThreadList({ items: [{ ...thread, [field]: undefined }] })]).toEqual([field, false]);
  // A thread with no message yet has no last message's time; a field the contract adds later is no
  // reason to refuse the list.
  expect(isThreadList({ items: [{ ...thread, last_message_at: undefined }] })).toBe(true);
  expect(isThreadList({ items: [{ ...thread, something_new: 1 }] })).toBe(true);
});

test("a report's receipt is read as the contract gives it: its id and when it was received, nothing else kept (app/st2-threads-report)", () => {
  const receipts = examples("reportThreadMessage") as Record<string, unknown>[];
  expect(receipts.length).toBeGreaterThan(0);
  for (const value of receipts) expect(isReportReceipt(value)).toBe(true);
  const [receipt] = receipts as [Record<string, unknown>];
  for (const field of ["id", "received_at"])
    expect([field, isReportReceipt({ ...receipt, [field]: undefined })]).toEqual([field, false]);
  expect(isReportReceipt({ ...receipt, received_at: "hier" })).toBe(false);
  // A field the contract adds later is no reason to refuse the receipt.
  expect(isReportReceipt({ ...receipt, something_new: 1 })).toBe(true);
});

test("a reservation's preview and the reservation are read as the contract gives them; one missing what B22 shows is refused (app/st2-reservations)", () => {
  const previews = examples("previewReservation") as Record<string, unknown>[];
  expect(previews.length).toBeGreaterThan(0);
  for (const value of previews) expect(isReservationPreview(value)).toBe(true);
  const reservations = [
    ...examples("createReservation"),
    ...examples("getReservation"),
    ...examples("cancelReservation"),
  ] as Record<string, unknown>[];
  expect(reservations.length).toBeGreaterThan(2);
  for (const value of reservations) expect(isReservation(value)).toBe(true);
  expect(new Set(reservations.map((one) => one.state))).toEqual(new Set(["reserved", "expired", "cancelled"]));
  const [preview] = previews as [Record<string, unknown>];
  const [reservation] = reservations as [Record<string, unknown>];
  // What F37's review shows, each one required.
  for (const field of [
    "branch",
    "product",
    "quantity",
    "total_xof",
    "amount_due_xof",
    "deadline",
    "pickup",
    "server_time",
  ])
    expect([field, isReservationPreview({ ...preview, [field]: undefined })]).toEqual([field, false]);
  // What the reservation's page shows and sends back, each one required.
  for (const field of [
    "id",
    "reference",
    "state",
    "branch",
    "product",
    "quantity",
    "total_xof",
    "amount_due_xof",
    "deadline",
    "on_hold",
    "version",
    "intent_id",
    "offer_id",
    "offer_version",
    "pickup",
    "branch_standing",
    "server_time",
  ])
    expect([field, isReservation({ ...reservation, [field]: undefined })]).toEqual([field, false]);
  expect(isReservation({ ...reservation, total_xof: 1.5 })).toBe(false);
  expect(isReservation({ ...reservation, amount_due_xof: -1 })).toBe(false);
  expect(isReservation({ ...reservation, state: "held" })).toBe(false);
  expect(isReservation({ ...reservation, reference: "k7qm-4txd" })).toBe(false);
  expect(isReservation({ ...reservation, branch_standing: "closed" })).toBe(false);
  expect(
    isReservation({
      ...reservation,
      pickup: { address: "x", hours: [{ day: "lundi", opens: "08:00", closes: "18:00" }] },
    }),
  ).toBe(false);
  // Made at a day's price or a private answer (Stage 3): no offer and no request, the three absent together.
  const offerless = { ...reservation, intent_id: undefined, offer_id: undefined, offer_version: undefined };
  expect(isReservation(offerless)).toBe(true);
  expect(isReservation({ ...offerless, offer_id: reservation.offer_id })).toBe(false);
  expect(isReservation({ ...offerless, intent_id: null })).toBe(false);
  // No thread yet, no landmark: still a reservation.
  expect(isReservation({ ...reservation, thread_id: undefined })).toBe(true);
  expect(isReservation({ ...reservation, pickup: { ...(reservation.pickup as object), landmark: undefined } })).toBe(
    true,
  );
  // A field the contract adds later is no reason to refuse it.
  expect(isReservation({ ...reservation, something_new: 1 })).toBe(true);
});

test("the buyer's reservations are read as the contract gives them; one missing what a card shows is refused (app/st2-my-reservations)", () => {
  const pages = examples("listMyReservations") as { items: Record<string, unknown>[] }[];
  expect(pages.length).toBeGreaterThan(1);
  for (const value of pages) expect(isReservationPage(value)).toBe(true);
  const page = pages.find((one) => one.items.length > 0) as { items: Record<string, unknown>[] };
  const [summary] = page.items as [Record<string, unknown>];
  const one = (fields: Record<string, unknown>) => isReservationPage({ ...page, items: [{ ...summary, ...fields }] });
  // What Mes réservations' and Accueil's cards show, each one required.
  for (const field of [
    "id",
    "reference",
    "state",
    "branch",
    "title",
    "product",
    "quantity",
    "amount_due_xof",
    "deadline",
    "on_hold",
  ])
    expect([field, one({ [field]: undefined })]).toEqual([field, false]);
  expect(isReservationPage({ ...page, server_time: undefined })).toBe(false);
  expect(one({ state: "held" })).toBe(false);
  // When it ended, absent while it's reserved: an instant or nothing.
  expect(one({ state: "collected", ended_at: "2026-12-03T09:12:00Z" })).toBe(true);
  expect(one({ state: "collected", ended_at: "hier" })).toBe(false);
  expect(one({ state: "collected", ended_at: null })).toBe(false);
  // The reserved product (the api lane's PR #184), its photo and condition on the card (F38, F01).
  const product = summary.product as Record<string, unknown>;
  expect(one({ product: { ...product, condition: "refurbished" } })).toBe(false);
  expect(one({ product: { ...product, variant: undefined } })).toBe(false);
  expect(one({ quantity: 0 })).toBe(false);
  expect(one({ amount_due_xof: 1.5 })).toBe(false);
  expect(one({ reference: "k7qm-4txd" })).toBe(false);
  expect(isReservationPage({ ...page, next_cursor: 3 })).toBe(false);
  // A field the contract adds later is no reason to refuse it.
  expect(one({ something_new: 1 })).toBe(true);
});

test("the branch's reservations are read as the contract gives them; one missing what M12's card shows is refused (app/st2-branch-reservations)", () => {
  const pages = examples("listBranchReservations") as { items: Record<string, unknown>[] }[];
  expect(pages.length).toBeGreaterThan(0);
  for (const value of pages) expect(isBranchReservationPage(value)).toBe(true);
  const page = pages.find((one) => one.items.length > 0) as { items: Record<string, unknown>[] };
  const [reservation] = page.items as [Record<string, unknown>];
  const one = (fields: Record<string, unknown>) =>
    isBranchReservationPage({ ...page, items: [{ ...reservation, ...fields }] });
  // What M12's card and M12 / Libérée show, each one required.
  for (const field of [
    "id",
    "reference",
    "state",
    "branch",
    "product",
    "quantity",
    "amount_due_xof",
    "deadline",
    "on_hold",
    "stock_exception",
    "purchase_id",
  ])
    expect([field, one({ [field]: undefined })]).toEqual([field, false]);
  // The total isn't shown: it isn't required. The purchase is what a reserved card opens (M17, slice 8b).
  expect(one({ total_xof: undefined })).toBe(true);
  expect(isBranchReservationPage({ ...page, server_time: undefined })).toBe(false);
  expect(one({ state: "held" })).toBe(false);
  expect(one({ quantity: 0 })).toBe(false);
  expect(one({ amount_due_xof: -1 })).toBe(false);
  expect(one({ reference: "k7qm-4txd" })).toBe(false);
  const product = reservation.product as Record<string, unknown>;
  expect(one({ product: { ...product, condition: "refurbished" } })).toBe(false);
  expect(one({ product: { ...product, variant: undefined } })).toBe(false);
  expect(isBranchReservationPage({ ...page, next_cursor: 3 })).toBe(false);
  expect(one({ something_new: 1 })).toBe(true);
});

test("the pickup code, a new one and the purchase are read as the contract gives them; a code that isn't six digits is refused (app/st2-pickup-code)", () => {
  const codes = examples("getPickupCode") as Record<string, unknown>[];
  expect(codes.length).toBeGreaterThan(0);
  for (const value of codes) expect(isPickupCode(value)).toBe(true);
  const [code] = codes as [Record<string, unknown>];
  for (const field of ["reservation_id", "code", "expires_at", "server_time"])
    expect([field, isPickupCode({ ...code, [field]: undefined })]).toEqual([field, false]);
  for (const wrong of ["58310", "5831040", "58 31 04", "５８３１０４", "abcdef", 583104])
    expect([wrong, isPickupCode({ ...code, code: wrong })]).toEqual([wrong, false]);
  expect(isPickupCode({ ...code, something_new: 1 })).toBe(true);

  const reissues = examples("reissuePickupCode");
  expect(reissues.length).toBeGreaterThan(0);
  for (const value of reissues) expect(isPickupCodeReissue(value)).toBe(true);
  const [reissue] = reissues as [Record<string, unknown>];
  expect(isPickupCodeReissue({ ...reissue, reissued_at: undefined })).toBe(false);

  const purchases = examples("getPurchase") as Record<string, unknown>[];
  expect(purchases.length).toBeGreaterThan(0);
  for (const value of purchases) expect(isPurchase(value)).toBe(true);
  const collected = purchases.find((one) => one.state === "collected");
  expect(collected?.receipt).toBeDefined();
  const purchase = collected as Record<string, unknown>;
  const receipt = purchase.receipt as Record<string, unknown>;
  expect(isPurchase({ ...purchase, receipt: { ...receipt, handed_over_at: undefined } })).toBe(false);
  expect(isPurchase({ ...purchase, receipt: { ...receipt, paid_at_counter_xof: 1.5 } })).toBe(false);
  // The warranty and the fees of the version reserved (the api lane's PR #203): none of either is a receipt
  // like any other, and a shop that said nothing of a warranty (a day's price, a private answer: Stage 3) too.
  expect(isPurchase({ ...purchase, receipt: { ...receipt, warranty_months: 0, fees: [] } })).toBe(true);
  expect(isPurchase({ ...purchase, receipt: { ...receipt, warranty_months: undefined } })).toBe(true);
  for (const warranty of [-1, 1.5, "12", null])
    expect([warranty, isPurchase({ ...purchase, receipt: { ...receipt, warranty_months: warranty } })]).toEqual([
      warranty,
      false,
    ]);
  for (const fees of [undefined, null, {}, [{ label: "", amount_xof: 5_000 }], [{ label: "Installation" }]])
    expect(isPurchase({ ...purchase, receipt: { ...receipt, fees } })).toBe(false);
  expect(isPurchase({ ...purchase, receipt: { ...receipt, fees: [{ label: "Installation", amount_xof: -1 }] } })).toBe(
    false,
  );
  // Slice 8c: "collected: handed over, with its receipt" (the contract's `PurchaseState`): one collected
  // without it is refused; one still to collect has none.
  expect(isPurchase({ ...purchase, receipt: undefined })).toBe(false);
  expect(isPurchase({ ...purchase, state: "ready", receipt: undefined })).toBe(true);
  expect(isPurchase({ ...purchase, state: "reserved" })).toBe(false);
  expect(isPurchase({ ...purchase, server_time: undefined })).toBe(false);
  expect(isPurchase({ ...purchase, something_new: 1 })).toBe(true);
});

test("a purchase's review and the review made are read as the contract gives them; one missing a rating, or out of 1 to 5, is refused (app/st2-receipt)", () => {
  const made = examples("createReview") as Record<string, unknown>[];
  expect(made.length).toBeGreaterThan(0);
  for (const value of made) expect(isMyReview(value)).toBe(true);
  const purchases = examples("getPurchase") as Record<string, unknown>[];
  const reviewed = purchases.find((one) => one.review !== undefined) as Record<string, unknown>;
  expect(isPurchase(reviewed)).toBe(true);
  const review = reviewed.review as Record<string, unknown>;
  expect(review.response).toBeDefined();
  expect(isMyReview(review)).toBe(true);
  for (const aspect of ["price_compliance", "accuracy", "availability", "service", "collection"]) {
    expect(isMyReview({ ...review, [aspect]: undefined })).toBe(false);
    expect(isMyReview({ ...review, [aspect]: 0 })).toBe(false);
    expect(isMyReview({ ...review, [aspect]: 6 })).toBe(false);
    expect(isMyReview({ ...review, [aspect]: 4.5 })).toBe(false);
  }
  expect(isMyReview({ ...review, hidden: undefined })).toBe(false);
  expect(isMyReview({ ...review, created_at: undefined })).toBe(false);
  expect(isMyReview({ ...review, purchase_month: "2026-13" })).toBe(false);
  expect(isMyReview({ ...review, response: { text: "Merci" } })).toBe(false);
  expect(isMyReview({ ...review, text: undefined, response: undefined })).toBe(true);
  expect(isPurchase({ ...reviewed, review: { ...review, service: 6 } })).toBe(false);
});

test("the buyer's support cases are read as the contract gives them; one that can't say what was decided, or a step Studio keeps to itself, is refused (app/st2-support)", () => {
  const all = ["createSupportCase", "getSupportCase", "addSupportCaseMessage", "appealSupportCase"].flatMap(
    (operation) => examples(operation),
  ) as Record<string, unknown>[];
  expect(all.length).toBeGreaterThan(3);
  for (const value of all) expect(isSupportCase(value)).toBe(true);
  const pages = examples("listMySupportCases");
  expect(pages.length).toBeGreaterThan(0);
  for (const value of pages) expect(isSupportCasePage(value)).toBe(true);
  const resolved = all.find((one) => one.state === "resolved") as Record<string, unknown>;
  const resolution = resolved.resolution as Record<string, unknown>;
  expect(isSupportCase({ ...resolved, resolution: undefined })).toBe(false);
  expect(isSupportCase({ ...resolved, resolution: { ...resolution, outcome: "refunded" } })).toBe(false);
  expect(
    isSupportCase({
      ...resolved,
      resolution: { ...resolution, money: { ...(resolution.money as object), refund_due_xof: 0.5 } },
    }),
  ).toBe(false);
  const appealed = all.find((one) => one.state === "appealed") as Record<string, unknown>;
  expect(isSupportCase({ ...appealed, appeal: undefined })).toBe(false);
  const history = resolved.history as Record<string, unknown>[];
  expect(isSupportCase({ ...resolved, history: [...history, { kind: "note", at: resolved.opened_at }] })).toBe(false);
  for (const field of ["id", "reference", "kind", "state", "statement", "on_hold", "opened_at", "server_time"])
    expect([field, isSupportCase({ ...resolved, [field]: undefined })]).toEqual([field, false]);
  expect(isSupportCase({ ...resolved, subject: undefined })).toBe(true);
  expect(isSupportCase({ ...resolved, something_new: 1 })).toBe(true);
  // What the app keeps of it: how many photos, never an address (T14).
  const signed = all.find((one) => Array.isArray(one.evidence) && one.evidence.length > 0) as Parameters<
    typeof ownCase
  >[0];
  const kept = ownCase(signed);
  expect(kept.photos).toBe(1);
  expect(JSON.stringify(kept)).not.toContain("https://");
});

test("a case about a payment is read as the contract writes it; one that can't say which payment is refused (app/st4-payment-help)", () => {
  // Written and checked by the contract, and served by its mock once this app reads them.
  const { opened, open, waiting, summary } = PAYMENT_CASES as unknown as Record<string, Record<string, unknown>>;
  for (const value of [opened, open, waiting]) expect(isSupportCase(value)).toBe(true);
  expect(isSupportCasePage({ items: [summary], server_time: open?.server_time })).toBe(true);
  const payment = waiting?.payment as Record<string, unknown>;
  const about = (more: Record<string, unknown>) => isSupportCase({ ...waiting, payment: { ...payment, ...more } });
  expect(isSupportCase({ ...waiting, payment: undefined })).toBe(false);
  for (const field of [
    "payment_id",
    "reference",
    "problem",
    "product_title",
    "branch",
    "simulated",
    "awaiting_recovery",
  ])
    expect([field, about({ [field]: undefined })]).toEqual([field, false]);
  // A problem or a decision a later version adds is read, and says nothing: never that money goes back, or waits.
  const later = { ...waiting, payment: { ...payment, problem: "later", decision: "later" } };
  expect(isSupportCase(later)).toBe(true);
  expect(ownCase(later as never).payment).toMatchObject({ problem: null, givenBack: false, waits: false });
  expect(ownCase(waiting as never).payment).toMatchObject({ problem: "defective", givenBack: true, waits: true });
});

test("the branch's counts are read as the contract gives them, each absent for a role that can't act on it (app/st2-pro-dashboard)", () => {
  const answers = examples("getBranchDashboard") as Record<string, unknown>[];
  expect(answers.length).toBeGreaterThan(1);
  for (const value of answers) expect(isBranchDashboard(value)).toBe(true);
  const [owner] = answers as [Record<string, unknown>];
  for (const count of [
    "pickups_due",
    "on_hold",
    "stock_exceptions",
    "unanswered_leads",
    "offers_to_reconfirm",
    "prices_to_confirm",
    "price_inquiries",
    "case_questions",
  ]) {
    expect([count, isBranchDashboard({ ...owner, [count]: undefined })]).toEqual([count, true]);
    expect([count, isBranchDashboard({ ...owner, [count]: -1 })]).toEqual([count, false]);
    expect([count, isBranchDashboard({ ...owner, [count]: "2" })]).toEqual([count, false]);
  }
  expect(isBranchDashboard({ ...owner, server_time: undefined })).toBe(false);
  expect(isBranchDashboard({ ...owner, branch: undefined })).toBe(false);
});

/** A catalog photo as the server sends it, with its id and every size. */
const PLANTED = {
  id: "img_sentinel",
  kind: "exact",
  alt_text: "Un sac de riz",
  sizes: [
    { width: 480, url: "https://storage.example/480.jpg" },
    { width: 1200, url: "https://storage.example/1200.jpg" },
  ],
};

test("a sale keeps of its product's photo one public address with its words and kind, never its id or its other sizes (M16; T9, T14)", () => {
  const [sale] = (examples("listBranchPurchases") as { items: Record<string, unknown>[] }[]).flatMap(
    ({ items }) => items,
  );
  const { product } = sale as { product: { variant: object } };
  const pictured = (image: object) =>
    shopPurchase({
      ...sale,
      product: { ...product, variant: { ...product.variant, image } },
    } as unknown as Parameters<typeof shopPurchase>[0]);
  const kept = pictured(PLANTED);
  expect(kept.image).toEqual({ kind: "exact", alt: "Un sac de riz", url: "https://storage.example/480.jpg" });
  // And how wide it is for its height, once the server says its pixels.
  expect(pictured({ ...PLANTED, width: 1600, height: 1000 }).image).toEqual({ ...kept.image, shape: 1.6 });
  expect(JSON.stringify(kept)).not.toContain("img_sentinel");
});

test("the shop's price list and its confirmation are read as the contract gives them; a line that doesn't agree with itself is refused (M08, app/st3-shop-prices)", () => {
  const lists = examples("listBranchPrices") as { items: Record<string, unknown>[] }[];
  expect(lists.length).toBeGreaterThan(1);
  for (const value of lists) expect(isBranchPriceList(value)).toBe(true);
  const results = examples("confirmBranchPrices") as { results: Record<string, unknown>[] }[];
  expect(results.length).toBeGreaterThan(1);
  for (const value of results) expect(isBranchPriceResults(value)).toBe(true);

  const lines = lists.flatMap((one) => one.items);
  // The contract's examples hold every case the page tells apart.
  expect(new Set(lines.map((one) => one.not_current_reason).filter(Boolean))).toEqual(
    new Set(["product_unavailable", "never_priced", "expired", "unavailable", "withdrawn", "no_free_unit"]),
  );
  const withLine = (line: Record<string, unknown>) => isBranchPriceList({ ...lists[0], items: [line] });
  const priced = lines.find((one) => one.not_current_reason === "expired") ?? {};
  const seen = { ...priced, current: true, not_current_reason: undefined };
  const never = lines.find((one) => one.not_current_reason === "never_priced") ?? {};
  expect([withLine(priced), withLine(seen), withLine(never)]).toEqual([true, true, true]);
  // What the shop last said comes whole or not at all.
  for (const field of ["availability", "amount_xof", "confirmed_at", "expires_at"]) {
    expect([field, withLine({ ...priced, [field]: undefined })]).toEqual([field, false]);
    expect([field, withLine({ ...never, [field]: priced[field] })]).toEqual([field, false]);
  }
  // A price that doesn't count says why, one that counts was said in stock, and a withdrawal needs a price.
  expect(withLine({ ...priced, not_current_reason: undefined })).toBe(false);
  expect(withLine({ ...seen, not_current_reason: "expired" })).toBe(false);
  expect(withLine({ ...seen, availability: "unavailable" })).toBe(false);
  const withdrawal = { reason: "different_amount", withdrawn_at: "2026-12-02T09:00:00Z" };
  expect(withLine({ ...priced, withdrawal })).toBe(true);
  expect(withLine({ ...never, withdrawal })).toBe(false);
  expect(withLine({ ...priced, withdrawal: { ...withdrawal, reason: "other" } })).toBe(false);
  for (const wrong of [{ amount_xof: 0 }, { amount_xof: 14.5 }, { version: -1 }, { variant: undefined }])
    expect([wrong, withLine({ ...priced, ...wrong })]).toEqual([wrong, false]);
  expect(isBranchPriceList({ ...lists[0], hidden_reason: "other" })).toBe(false);
  expect(isBranchPriceList({ ...lists[0], server_time: undefined })).toBe(false);

  // Nothing of a line is kept but what the page reads (T9), its times never the phone's.
  const kept = ownPrice({ ...priced, buyer: "x", note: "y" } as unknown as Parameters<typeof ownPrice>[0]);
  expect(Object.keys(kept).sort()).toEqual(["last", "reason", "variant", "version"]);
  expect(Object.keys(kept.last ?? {}).sort()).toEqual(["amount", "availability", "expiresAt"]);
  expect(Object.keys(kept.variant).sort()).toEqual(["attributes", "id", "title"]);
  // Of the catalog's photo, one public address with its words and kind: never its id or its other sizes.
  const pictured = ownPrice({
    ...priced,
    variant: { ...(priced as { variant: object }).variant, image: PLANTED },
  } as unknown as Parameters<typeof ownPrice>[0]);
  expect(pictured.variant.image).toEqual({
    kind: "exact",
    alt: "Un sac de riz",
    url: "https://storage.example/480.jpg",
  });

  const refused = results.flatMap((one) => one.results).find((one) => one.outcome === "refused") ?? {};
  const withRow = (row: Record<string, unknown>) => isBranchPriceResults({ ...results[0], results: [row] });
  expect(withRow(refused)).toBe(true);
  expect(withRow({ ...refused, reason: "other" })).toBe(false);
  expect(withRow({ ...refused, outcome: "confirmed", price: undefined })).toBe(false);
  expect(withRow({ ...refused, outcome: "later" })).toBe(false);
});

test("the prices asked of a branch and its answers are read as the contract gives them (M09): one that names more than it may is refused or left out (app/st3-answer-price)", async () => {
  const pages = examples("listBranchPriceInquiries") as { items: Record<string, unknown>[] }[];
  expect(pages.length).toBeGreaterThan(2);
  for (const value of pages) expect(isBranchPriceInquiryPage(value)).toBe(true);
  const given = [...examples("answerPriceInquiry"), ...examples("withdrawPriceAnswer")] as {
    answer: Record<string, unknown>;
  }[];
  expect(given.length).toBeGreaterThan(2);
  for (const value of given) expect(isPriceAnswerResult(value)).toBe(true);

  const [row] = (pages.find((one) => one.items.length > 0) as { items: Record<string, unknown>[] }).items;
  const withRow = (change: Record<string, unknown>) =>
    isBranchPriceInquiryPage({ ...pages[0], items: [{ ...row, ...change }] });
  const [asker] = row?.askers as Record<string, unknown>[];
  const answer = given[0]?.answer;
  expect(withRow({})).toBe(true);
  expect(withRow({ askers: [{ ...asker, answer }], asker_count: 1 })).toBe(true);
  const refused: Record<string, unknown>[] = [
    { askers: [{ ...asker, expires_at: undefined }] },
    { askers: [{ ...asker, inquiry_id: undefined }] },
    { askers: [{ ...asker, answer: { ...answer, state: "sent" } }] },
    { askers: [{ ...asker, answer: { ...answer, amount_xof: 0 } }] },
    // Fewer who ask than the row names.
    { asker_count: 1 },
    { waiting: undefined },
    { price: undefined },
    { variant: undefined },
  ];
  for (const change of refused) expect([change, withRow(change)]).toEqual([change, false]);
  expect(isBranchPriceInquiryPage({ ...pages[0], branch: undefined })).toBe(false);
  expect(isBranchPriceInquiryPage({ ...pages[0], server_time: undefined })).toBe(false);
  expect(isPriceAnswerResult({ ...given[0], answer: { ...answer, version: 0 } })).toBe(false);

  // What the phone reads of a buyer: an id to answer, and their times (T8, T9).
  const planted = { ...asker, answer: { ...answer, note: "x" }, name: "Debby", phone: "+22670000000", zones: ["x"] };
  const body = { ...pages[0], items: [{ ...row, askers: [planted], asker_count: 1, buyer: "x" }] };
  const read = askedPacksQuery(
    () => Promise.resolve({ kind: "ok", status: 200, body, serverTime: null }),
    (body as unknown as { branch: { id: string } }).branch.id,
  );
  const [kept] = (await read()).data.items;
  expect(Object.keys(kept ?? {}).sort()).toEqual(["askers", "count", "moreWaiting", "price", "variant"]);
  expect(Object.keys(kept?.askers[0] ?? {}).sort()).toEqual(["answer", "askedAt", "expiresAt", "id"]);
  expect(Object.keys(kept?.askers[0]?.answer ?? {}).sort()).toEqual(["amount", "expiresAt", "held", "id", "version"]);
});

test("a plan's purchase and reservation, at the counter: sums that don't hold are refused, and why it ended only as this caller may read it (Stage 6, slice 9)", async () => {
  type Sale = Record<string, unknown> & { campaign?: Record<string, unknown> };
  type Planned = Sale & { campaign: Record<string, unknown> };
  const all = [...examples("getBranchPurchase"), ...examples("redeemPurchase")] as Sale[];
  const sales = all.filter((one): one is Planned => one.campaign !== undefined);
  expect(sales.length).toBeGreaterThan(4);
  for (const one of sales) expect(isBranchPurchase(one)).toBe(true);
  const due = sales.find((one) => one.state === "ready" && (one.amount_due_xof as number) > 0);
  if (!due) throw new Error("no example");
  const said = (fields: Record<string, unknown>, more: Record<string, unknown> = {}) =>
    isBranchPurchase({ ...due, ...more, campaign: { ...due.campaign, ...fields } });
  expect(said({})).toBe(true);
  // What's left is the final price less what was paid online, or nothing: never another sum (T39).
  expect(said({ paid_online_xof: 2_999 })).toBe(false);
  expect(said({ final_xof: 12_000 })).toBe(false);
  // 0 only once it's over: still to hand over with 7 000 left, « Rien à encaisser » would give the piece away.
  expect(said({}, { amount_due_xof: 0 })).toBe(false);
  expect(said({}, { state: "cancelled", amount_due_xof: 0 })).toBe(true);
  expect(said({ ended_because: "dispute" })).toBe(false);
  // A buyer may take several pieces, all in the same sums, and never none (ADR-095).
  expect(sales.some((one) => one.quantity === 2)).toBe(true);
  for (const quantity of [0, -1, 1.5, "2", undefined])
    expect([quantity, said({}, { quantity })]).toEqual([quantity, false]);
  // Where one piece's price is said too, on its buyer's page, the plan's is that many times it.
  const [mine] = (examples("getReservation") as Sale[]).filter((one) => one.campaign !== undefined);
  const unit = mine?.unit_price_xof as number;
  const forTwo = (final: number) => {
    const { paid_online_xof: paid, ...plan } = mine?.campaign as { paid_online_xof: number };
    const campaign = { ...plan, final_xof: final, paid_online_xof: 2 * paid };
    return isReservation({ ...mine, quantity: 2, campaign, amount_due_xof: final - 2 * paid });
  };
  expect([isReservation(mine), forTwo(2 * unit), forTwo(unit)]).toEqual([true, true, false]);
  for (const field of ["campaign_id", "final_xof", "paid_online_xof", "late"])
    expect([field, said({ [field]: undefined })]).toEqual([field, false]);
  // A reason this app doesn't know yet doesn't hide the sale: it's over, and the page says no more.
  expect(said({ ended_because: "later_word" }, { state: "cancelled", amount_due_xof: 0 })).toBe(true);
  const read = (body: unknown) =>
    branchPurchaseQuery(
      () => Promise.resolve({ kind: "ok", status: 200, body, serverTime: null }) as never,
      (due.branch as { id: string }).id,
      due.id as string,
    )();
  const over = { ...due, state: "cancelled", amount_due_xof: 0 };
  const kept = await read({ ...over, campaign: { ...due.campaign, ended_because: "later_word", payer: "SENTINEL" } });
  expect(kept.data.plan).toEqual({
    id: due.campaign.campaign_id,
    finalPrice: due.campaign.final_xof,
    paidOnline: due.campaign.paid_online_xof,
    late: due.campaign.late,
    simulated: true,
    ended: null,
  });
  // Its receipt's two payments are the plan's own.
  const done = sales.find((one) => one.state === "collected") as
    (Planned & { receipt: Record<string, unknown> }) | undefined;
  if (!done) throw new Error("no example");
  expect(isBranchPurchase({ ...done, receipt: { ...done.receipt, paid_online_xof: 0 } })).toBe(false);
  expect(isBranchPurchase({ ...done, receipt: { ...done.receipt, paid_at_counter_xof: 1 } })).toBe(false);
  // On the board and in M12, only that a plan made it and whether its last day has passed.
  for (const [operation, isPage] of [
    ["listBranchPurchases", isBranchPurchasePage],
    ["listBranchReservations", isBranchReservationPage],
  ] as const) {
    const page = (examples(operation) as { items: Sale[] }[]).find((one) =>
      one.items.some((item) => item.campaign !== undefined),
    );
    expect([operation, page !== undefined && isPage(page)]).toEqual([operation, true]);
    const broken = page?.items.map((item) => ({ ...item, campaign: { ...item.campaign, late: "non" } }));
    expect([operation, isPage({ ...page, items: broken })]).toEqual([operation, false]);
  }
});

test("the branch's purchases, one at the counter and its handover are read as the contract gives them; one missing what M16 or M17 shows is refused (app/st2-counter)", () => {
  const pages = examples("listBranchPurchases") as { items: Record<string, unknown>[] }[];
  expect(pages.length).toBeGreaterThan(0);
  for (const value of pages) expect(isBranchPurchasePage(value)).toBe(true);
  const page = pages.find((one) => one.items.length > 0) as { items: Record<string, unknown>[] };
  const [card] = page.items as [Record<string, unknown>];
  const onBoard = (fields: Record<string, unknown>) =>
    isBranchPurchasePage({ ...page, items: [{ ...card, ...fields }] });
  // What M16's card shows, each one required; when it was handed over only once it was.
  for (const field of [
    "id",
    "reference",
    "state",
    "title",
    "product",
    "quantity",
    "amount_due_xof",
    "on_hold",
    "deadline",
  ])
    expect([field, onBoard({ [field]: undefined })]).toEqual([field, false]);
  // Its product as reserved (the api lane's PR #198): its variant and its condition.
  const product = card.product as Record<string, unknown>;
  expect(onBoard({ product: { ...product, condition: undefined } })).toBe(false);
  expect(onBoard({ product: { ...product, variant: undefined } })).toBe(false);
  expect(onBoard({ handed_over_at: "2026-12-03T09:00:00Z" })).toBe(true);
  expect(onBoard({ handed_over_at: "hier" })).toBe(false);
  expect(onBoard({ state: "reserved" })).toBe(false);
  expect(onBoard({ quantity: 0 })).toBe(false);
  expect(onBoard({ amount_due_xof: 1.5 })).toBe(false);
  expect(onBoard({ reference: "k7qm-4txd" })).toBe(false);
  expect(isBranchPurchasePage({ ...page, server_time: undefined })).toBe(false);
  expect(onBoard({ something_new: 1 })).toBe(true);

  const purchases = [...examples("getBranchPurchase"), ...examples("redeemPurchase")] as Record<string, unknown>[];
  expect(purchases.length).toBeGreaterThan(2);
  for (const value of purchases) expect(isBranchPurchase(value)).toBe(true);
  const [ready] = purchases as [Record<string, unknown>];
  // What M17 shows and sends, each one required.
  for (const field of [
    "id",
    "reference",
    "state",
    "branch",
    "product",
    "quantity",
    "amount_due_xof",
    "on_hold",
    "reservation_id",
    "deadline",
    "server_time",
  ])
    expect([field, isBranchPurchase({ ...ready, [field]: undefined })]).toEqual([field, false]);
  const collected = purchases.find((one) => one.state === "collected" && one.receipt !== undefined);
  expect(collected).toBeDefined();
  const handed = collected as Record<string, unknown>;
  const receipt = handed.receipt as Record<string, unknown>;
  expect(isBranchPurchase({ ...handed, receipt: { ...receipt, handed_over_at: undefined } })).toBe(false);
  // M17 keeps neither the warranty nor the fees, but reads a receipt only in the contract's shape.
  expect(isBranchPurchase({ ...handed, receipt: { ...receipt, warranty_months: 0, fees: [] } })).toBe(true);
  expect(isBranchPurchase({ ...handed, receipt: { ...receipt, warranty_months: undefined } })).toBe(true);
  expect(isBranchPurchase({ ...handed, receipt: { ...receipt, warranty_months: -1 } })).toBe(false);
  expect(isBranchPurchase({ ...handed, receipt: { ...receipt, fees: undefined } })).toBe(false);
  // Handed over comes with its receipt (the contract's PurchaseState); one to hand over has none yet.
  expect(isBranchPurchase({ ...handed, receipt: undefined })).toBe(false);
  expect(isBranchPurchase({ ...ready, receipt: undefined })).toBe(true);
  expect(isBranchPurchase({ ...handed, handed_over_by: "manager" })).toBe(false);
  expect(isBranchPurchase({ ...handed, handed_over_by: undefined })).toBe(true);
  expect(isBranchPurchase({ ...handed, something_new: 1 })).toBe(true);
});

test("what shops list for a search in Trouve-moi ça is read as the contract gives it; a figure that doesn't hold is refused, and a product to ask for is never named beside one that's found (ADR-094)", () => {
  type Found = Record<string, unknown> & { items: Record<string, unknown>[]; matches: unknown[]; count: number };
  const all = examples("searchListedProducts") as Found[];
  for (const value of all) expect(isListedProducts(value)).toBe(true);
  const found = all.find((one) => one.items.length > 1);
  const above = all.find((one) => one.items.length === 0 && one.matches.length > 0 && one.above !== undefined);
  if (!found || !above) throw new Error("no example");
  const [first] = found.items;
  const price = first?.price as Record<string, unknown>;
  for (const wrong of [
    { items: undefined },
    { items: [{ ...first, total_xof: 0 }] },
    // A total is one's price as many times as asked, never another sum.
    { items: [{ ...first, total_xof: (price.amount_xof as number) + 5 }] },
    { items: [{ ...first, variant: undefined }] },
    { items: [{ ...first, price: { ...price, shop: undefined } }] },
    { items: [{ ...first, price: { ...price, expires_at: "bientôt" } }] },
    { count: found.items.length - 1 },
    { matches: above.matches },
    { above: { count: 0, lowest_total_xof: 16_500 } },
    { above: { count: 1 } },
    { in_catalog: undefined },
    { server_time: undefined },
    // What's counted holds until an instant (T2).
    { counted_until: undefined },
    { counted_until: "ce soir" },
  ])
    expect([wrong, isListedProducts({ ...found, ...wrong })]).toEqual([wrong, false]);
  expect(isListedProducts({ ...above, matches: [{}] })).toBe(false);
  expect(isListedProducts({ ...above, counted_until: undefined })).toBe(false);
  // Nothing counted, nothing to hold.
  const nothing = all.find((one) => one.count === 0 && one.above === undefined);
  if (!nothing) throw new Error("no example with nothing listed");
  expect(isListedProducts({ ...nothing, counted_until: found.counted_until })).toBe(false);
});

test("a search in Le Prix du Jour is read as the contract gives it, in its own mode alone; one missing what B10 shows is refused (app/st3-price-guidance)", () => {
  const sessions = [
    "createDailyPriceGuidance",
    "getDailyPriceGuidance",
    "sendDailyPriceGuidanceMessage",
    "answerDailyPriceGuidance",
    "discardDailyPriceGuidance",
  ].flatMap((operation) => {
    const found = examples(operation);
    expect([operation, found.length > 0]).toEqual([operation, true]);
    return found;
  }) as (Record<string, unknown> & { step: Record<string, unknown>; filters: Record<string, unknown> })[];
  for (const value of sessions) expect(isDailyPriceGuidance(value)).toBe(true);
  const asked = (question: string) => {
    const found = sessions.find((one) => one.step.question === question);
    if (!found) throw new Error(`no example that asks ${question}`);
    return found;
  };
  const session = asked("choose_size");
  // What B10 draws and sends, each one required.
  for (const field of [
    "id",
    "version",
    "status",
    "step",
    "filters",
    "candidates",
    "zones",
    "messages_left",
    "server_time",
  ])
    expect([field, isDailyPriceGuidance({ ...session, [field]: undefined })]).toEqual([field, false]);
  // Another feature's session is never this one, nor this one another's (T66).
  for (const mode of ["individual_search", "merchant_product_selection"])
    expect(isDailyPriceGuidance({ ...session, mode })).toBe(false);
  expect(isIntentGuidance(session)).toBe(false);
  expect(isProductSelectionGuidance(session)).toBe(false);
  expect(isDailyPriceGuidance({ ...session, status: "paused" })).toBe(false);
  expect(isDailyPriceGuidance({ ...session, messages_left: 31 })).toBe(false);
  const { step } = session;
  for (const wrong of [
    { component: "chat" },
    { question: "free_text" },
    { sizes: [{ value: 5, unit: "sacs" }] },
    { sizes: "5 kg" },
    { names: [5] },
  ])
    expect([wrong, isDailyPriceGuidance({ ...session, step: { ...step, ...wrong } })]).toEqual([wrong, false]);
  // Every value says where it came from (ai §5.1).
  const { filters } = asked("confirm_values");
  const { name, size } = filters as Record<"name" | "size", Record<string, unknown>>;
  const withFilters = (fields: Record<string, unknown>) =>
    isDailyPriceGuidance({ ...session, filters: { ...filters, ...fields } });
  expect(withFilters({})).toBe(true);
  for (const fields of [
    { name: { ...name, source: "guessed" } },
    { name: { ...name, confirmation_required: undefined } },
    { size: { ...size, value: { value: "25", unit: "kg" } } },
    { brand: { ...name, value: undefined } },
    { category: { ...name } },
    { unknown_keys: undefined },
    { attributes: undefined },
  ])
    expect([fields, withFilters(fields)]).toEqual([fields, false]);
  // Its packs are B10's own, a price whole or the session is no answer (T2).
  const [candidate] = session.candidates as Record<string, unknown>[];
  expect(isDailyPriceGuidance({ ...session, candidates: [{ ...candidate, shops: undefined }] })).toBe(false);
});

test("B10's list says whether words and the microphone are served, each time (T69)", () => {
  const pages = examples("listDailyProducts") as Record<string, unknown>[];
  for (const page of pages) {
    expect(isDailyProductPage(page)).toBe(true);
    for (const field of ["words_served", "voice_served"])
      expect([field, isDailyProductPage({ ...page, [field]: undefined })]).toEqual([field, false]);
  }
});

test("a guided session is read as the contract gives it, in Trouve-moi ça's mode alone; one missing what B05 shows is refused (app/st2a-guidance)", () => {
  const sessions = [
    "createIntentGuidance",
    "getIntentGuidance",
    "sendIntentGuidanceMessage",
    "answerIntentGuidance",
    "discardIntentGuidance",
  ].flatMap((operation) => {
    const found = examples(operation);
    expect([operation, found.length > 0]).toEqual([operation, true]);
    return found;
  }) as Record<string, unknown>[];
  for (const value of sessions) expect(isIntentGuidance(value)).toBe(true);
  const understood = sessions.find((one) => (one.terms as { product?: unknown }).product !== undefined);
  expect(understood).toBeDefined();
  const session = understood as Record<string, unknown>;
  const terms = session.terms as Record<string, unknown> & { requirements: Record<string, unknown>[] };
  const step = session.step as Record<string, unknown>;
  // What B05 draws and sends, each one required.
  for (const field of ["id", "version", "status", "step", "messages_left", "expires_at", "server_time", "terms"])
    expect([field, isIntentGuidance({ ...session, [field]: undefined })]).toEqual([field, false]);
  // Another feature's session is never this one (T66).
  expect(isIntentGuidance({ ...session, mode: "merchant_product_selection" })).toBe(false);
  expect(isIntentGuidance({ ...session, status: "paused" })).toBe(false);
  expect(isIntentGuidance({ ...session, step: { ...step, component: "chat" } })).toBe(false);
  expect(isIntentGuidance({ ...session, step: { ...step, question: "free_text" } })).toBe(false);
  expect(isIntentGuidance({ ...session, step: { ...step, skippable: undefined } })).toBe(false);
  expect(isIntentGuidance({ ...session, step: { ...step, entry_ids: [] } })).toBe(false);
  expect(isIntentGuidance({ ...session, messages_left: 31 })).toBe(false);
  expect(isIntentGuidance({ ...session, messages_left: -1 })).toBe(false);
  expect(isIntentGuidance({ ...session, expires_at: "demain" })).toBe(false);
  // Every value says where it came from (ai §5.1).
  const [requirement] = terms.requirements as [Record<string, unknown>];
  expect(requirement).toBeDefined();
  const withRequirement = (fields: Record<string, unknown>) =>
    isIntentGuidance({ ...session, terms: { ...terms, requirements: [{ ...requirement, ...fields }] } });
  expect(withRequirement({ importance: "maybe" })).toBe(false);
  expect(withRequirement({ source: "guessed" })).toBe(false);
  expect(withRequirement({ confirmation_required: undefined })).toBe(false);
  expect(withRequirement({ value: { type: "number", key: "screen_size_in", value: "43" } })).toBe(false);
  expect(isIntentGuidance({ ...session, terms: { ...terms, unknown_keys: undefined } })).toBe(false);
  expect(
    isIntentGuidance({
      ...session,
      terms: { ...terms, quantity: { value: 0, source: "explicit", confirmation_required: false } },
    }),
  ).toBe(false);
  expect(
    isIntentGuidance({
      ...session,
      terms: { ...terms, max_total_xof: { value: 1.5, source: "explicit", confirmation_required: false } },
    }),
  ).toBe(false);
  expect(isIntentGuidance({ ...session, candidates: [{ entry: { id: "ent_1" }, registrations: 2 }] })).toBe(false);
  expect(isIntentGuidance({ ...session, something_new: true })).toBe(true);
  expect(isIntentGuidance({ ...session, step: { ...step, something_new: 1 } })).toBe(true);
});

test("slice 5: a Mes produits session is read as the contract gives it, in its own mode and bound to its branch (M07; app/st2a-pro-search)", () => {
  const sessions = [
    "createProductSelectionGuidance",
    "getProductSelectionGuidance",
    "sendProductSelectionGuidanceMessage",
    "answerProductSelectionGuidance",
    "discardProductSelectionGuidance",
  ].flatMap((operation) => {
    const found = examples(operation);
    expect([operation, found.length > 0]).toEqual([operation, true]);
    return found;
  }) as Record<string, unknown>[];
  for (const value of sessions) expect(isProductSelectionGuidance(value)).toBe(true);
  const found = sessions.find((one) => (one.candidates as unknown[]).length > 1);
  expect(found).toBeDefined();
  const session = found as Record<string, unknown>;
  const filters = session.filters as Record<string, unknown> & { attributes: Record<string, unknown>[] };
  const step = session.step as Record<string, unknown>;
  const [candidate] = session.candidates as [Record<string, unknown>];
  // What M07 draws and sends, each one required.
  for (const field of ["id", "version", "status", "step", "messages_left", "branch", "filters", "candidates"])
    expect([field, isProductSelectionGuidance({ ...session, [field]: undefined })]).toEqual([field, false]);
  // Another feature's session is never this one (T66), nor this one another's.
  expect(isProductSelectionGuidance({ ...session, mode: "individual_search" })).toBe(false);
  expect(isIntentGuidance(session)).toBe(false);
  expect(isProductSelectionGuidance({ ...session, status: "paused" })).toBe(false);
  expect(isProductSelectionGuidance({ ...session, step: { ...step, question: "free_text" } })).toBe(false);
  expect(isProductSelectionGuidance({ ...session, messages_left: 31 })).toBe(false);
  expect(isProductSelectionGuidance({ ...session, branch: { id: "brn_1" } })).toBe(false);
  // Every filter says where it came from (ai §5.1); the condition is new or used, never either.
  expect(isProductSelectionGuidance({ ...session, filters: { ...filters, unknown_keys: undefined } })).toBe(false);
  expect(
    isProductSelectionGuidance({
      ...session,
      filters: { ...filters, condition: { value: "either", source: "explicit", confirmation_required: false } },
    }),
  ).toBe(false);
  expect(
    isProductSelectionGuidance({
      ...session,
      filters: { ...filters, attributes: [{ ...filters.attributes[0], source: "guessed" }] },
    }),
  ).toBe(false);
  // A candidate is a catalog entry with whether the branch registered it.
  expect(isProductSelectionGuidance({ ...session, candidates: [{ ...candidate, registered: "oui" }] })).toBe(false);
  expect(isProductSelectionGuidance({ ...session, candidates: [{ entry: { id: "ent_1" }, registered: true }] })).toBe(
    false,
  );
  expect(isProductSelectionGuidance({ ...session, something_new: true })).toBe(true);
});

test("slice 6: a shop's offer session is read as the contract gives it, in its own mode and bound to its branch and lead (M06; app/st2a-offer-guidance)", () => {
  const sessions = [
    "createOfferGuidance",
    "getOfferGuidance",
    "sendOfferGuidanceMessage",
    "answerOfferGuidance",
    "discardOfferGuidance",
  ].flatMap((operation) => {
    const found = examples(operation);
    expect([operation, found.length > 0]).toEqual([operation, true]);
    return found;
  }) as Record<string, unknown>[];
  for (const value of sessions) expect(isOfferGuidance(value)).toBe(true);
  const found = sessions.find((one) => Object.keys(one.draft as object).length === 4);
  expect(found).toBeDefined();
  const session = found as Record<string, unknown>;
  const draft = session.draft as Record<string, Record<string, unknown>>;
  for (const field of [
    "id",
    "version",
    "status",
    "step",
    "messages_left",
    "branch",
    "intent_id",
    "intent_revision",
    "draft",
  ])
    expect([field, isOfferGuidance({ ...session, [field]: undefined })]).toEqual([field, false]);
  // Another feature's session is never this one (T66), nor this one another's.
  expect(isOfferGuidance({ ...session, mode: "merchant_product_selection" })).toBe(false);
  expect(isProductSelectionGuidance(session)).toBe(false);
  expect(isIntentGuidance(session)).toBe(false);
  // Each value says where it came from, in the contract's ranges.
  const with_ = (field: string, value: unknown) => isOfferGuidance({ ...session, draft: { ...draft, [field]: value } });
  expect(with_("unit_price_xof", { ...draft.unit_price_xof, value: 0 })).toBe(false);
  expect(with_("unit_price_xof", { ...draft.unit_price_xof, value: 12.5 })).toBe(false);
  expect(with_("warranty_months", { ...draft.warranty_months, value: 61 })).toBe(false);
  expect(with_("valid_until", { ...draft.valid_until, value: "demain" })).toBe(false);
  expect(with_("registration_id", { value: draft.registration_id?.value })).toBe(false);
  expect(with_("registration_id", { ...draft.registration_id, source: "guessed" })).toBe(false);
  expect(isOfferGuidance({ ...session, draft: {} })).toBe(true);
  expect(isOfferGuidance({ ...session, something_new: true })).toBe(true);
});

test("Stage 6, slice 12: a shop's session on its plan's terms is read as the contract gives it, in its own mode (M13; app/st6-guided-terms)", () => {
  const sessions = [
    "createCampaignGuidance",
    "getCampaignGuidance",
    "sendCampaignGuidanceMessage",
    "discardCampaignGuidance",
  ].flatMap((operation) => {
    const found = examples(operation);
    expect([operation, found.length > 0]).toEqual([operation, true]);
    return found;
  }) as Record<string, unknown>[];
  for (const value of sessions) expect(isCampaignGuidance(value)).toBe(true);
  const found = sessions.find((one) => Object.keys(one.heard as object).length === 10);
  expect(found).toBeDefined();
  const session = found as Record<string, unknown>;
  const heard = session.heard as Record<string, unknown>;
  for (const field of ["id", "version", "status", "step", "messages_left", "branch", "heard", "unsure"])
    expect([field, isCampaignGuidance({ ...session, [field]: undefined })]).toEqual([field, false]);
  // Another feature's session is never this one (T66), nor this one another's.
  expect(isCampaignGuidance({ ...session, mode: "merchant_private_offer" })).toBe(false);
  expect(isOfferGuidance(session)).toBe(false);
  // Each field heard on its own: none is due, and each is of its kind.
  for (const field of Object.keys(heard)) {
    expect([field, isCampaignGuidance({ ...session, heard: { ...heard, [field]: undefined } })]).toEqual([field, true]);
    for (const wrong of [-1, 1.5, "vendredi", {}, []])
      expect([field, wrong, isCampaignGuidance({ ...session, heard: { ...heard, [field]: wrong } })]).toEqual([
        field,
        wrong,
        false,
      ]);
  }
  expect(isCampaignGuidance({ ...session, heard: { ...heard, tiers: [{ from: 1 }] } })).toBe(false);
  // A field named later says nothing of the others.
  expect(isCampaignGuidance({ ...session, unsure: ["colour"], heard: { ...heard, colour: "bleu" } })).toBe(true);
  expect(isCampaignGuidance({ ...session, unsure: [1] })).toBe(false);
  expect(isCampaignGuidance({ ...session, something_new: true })).toBe(true);
});

test("slice 4: the consent, a recording's ticket and its transcript are read as the contract gives them (B05, B29; app/st2a-voice)", () => {
  const consents = ["getVoiceConsent", "recordVoiceConsent", "withdrawVoiceConsent"].flatMap((operation) => {
    const found = examples(operation);
    expect([operation, found.length > 0]).toEqual([operation, true]);
    return found;
  }) as Record<string, unknown>[];
  for (const value of consents) expect(isVoiceConsent(value)).toBe(true);
  const [consent] = consents as [Record<string, unknown>];
  for (const field of ["state", "disclosure_version", "current"])
    expect([field, isVoiceConsent({ ...consent, [field]: undefined })]).toEqual([field, false]);
  expect(isVoiceConsent({ ...consent, state: "maybe" })).toBe(false);
  expect(isVoiceConsent({ ...consent, disclosure_version: 0 })).toBe(false);
  expect(isVoiceConsent({ ...consent, something_new: true })).toBe(true);

  const tickets = examples("createIntentGuidanceRecording") as Record<string, unknown>[];
  expect(tickets.length).toBeGreaterThan(0);
  for (const value of tickets) expect(isVoiceTicket(value)).toBe(true);
  const [ticket] = tickets as [Record<string, unknown>];
  for (const field of ["recording_id", "upload_url", "headers", "expires_at"])
    expect([field, isVoiceTicket({ ...ticket, [field]: undefined })]).toEqual([field, false]);
  // Only an https address, with no one's name in it (T15).
  expect(isVoiceTicket({ ...ticket, upload_url: "http://storage.example/voice/rec_1" })).toBe(false);
  expect(isVoiceTicket({ ...ticket, upload_url: "https://user@storage.example/voice/rec_1" })).toBe(false);

  const heard = examples("transcribeIntentGuidanceRecording") as Record<string, unknown>[];
  expect(heard.length).toBeGreaterThan(0);
  for (const value of heard) expect(isVoiceTranscript(value)).toBe(true);
  const [transcript] = heard as [Record<string, unknown>];
  expect(isVoiceTranscript({ ...transcript, text: undefined })).toBe(false);
  expect(isVoiceTranscript({ ...transcript, recording_id: undefined })).toBe(false);
  // A message's 500 characters at most, so it can go back unedited.
  expect(isVoiceTranscript({ ...transcript, text: "a".repeat(501) })).toBe(false);
});

test("the packs followed and one pack's prices are read as the contract gives them; a count, a range and prices that disagree are refused (B10, B11, app/st3-compare)", () => {
  const pages = examples("listDailyProducts") as { items: Record<string, unknown>[] }[];
  expect(pages.length).toBeGreaterThan(0);
  for (const value of pages) expect(isDailyProductPage(value)).toBe(true);
  const priced = pages.flatMap((one) => one.items).find((one) => one.lowest) as { lowest: object };
  const withItem = (item: Record<string, unknown>) => isDailyProductPage({ ...pages[0], items: [item] });
  expect(withItem(priced as Record<string, unknown>)).toBe(true);
  expect(withItem({ ...priced, shops: 0 })).toBe(false);
  expect(withItem({ ...priced, counted_until: "demain" })).toBe(false);
  expect(withItem({ ...priced, lowest: undefined })).toBe(false);
  expect(withItem({ ...priced, lowest: { ...priced.lowest, expires_at: undefined } })).toBe(false);
  expect(isDailyProductPage({ ...pages[0], server_time: undefined })).toBe(false);

  const comparisons = examples("compareDailyPrices") as {
    shops: number;
    followed: boolean;
    prices: { amount_xof: number }[];
  }[];
  expect(comparisons.length).toBeGreaterThan(0);
  for (const value of comparisons) expect(isDailyPriceComparison(value)).toBe(true);
  const several = comparisons.find((one) => one.prices.length > 1);
  if (!several) throw new Error("the contract gives no example with several prices");
  const range = { lowest_xof: several.prices[0]?.amount_xof, highest_xof: several.prices.at(-1)?.amount_xof };
  const refused: Record<string, unknown>[] = [
    // Fewer shops than prices, none at all, or a price while none is followed (CAT-07).
    { shops: 1 },
    { shops: 0, prices: [] },
    { shops: several.prices.length + 1 },
    { followed: false },
    // A range that isn't the prices', and prices out of order.
    { range: undefined },
    { range: { ...range, lowest_xof: 1 } },
    { range: { ...range, highest_xof: range.lowest_xof } },
    { range: { ...range, highest_xof: 99_000 } },
    { prices: [...several.prices].reverse() },
    { prices: several.prices.map((one) => ({ ...one, confirmed_at: undefined })) },
    { variant_version: 0 },
    { counted_until: "demain" },
    { server_time: undefined },
  ];
  for (const change of refused) expect(isDailyPriceComparison({ ...several, ...change })).toBe(false);
});

test("a price asked for is read as the contract gives it; a public price is never read as a private answer, nor the reverse (B12, T11, app/st3-ask-price)", () => {
  const ones = [...examples("getPriceInquiry"), ...examples("createPriceInquiry")] as Record<string, unknown>[];
  expect(ones.length).toBeGreaterThan(0);
  for (const value of ones) expect(isPriceInquiry(value)).toBe(true);
  const answered = ones.find((one) => (one.answers as unknown[]).length > 0) as Record<string, unknown>;
  const [answer] = answered.answers as Record<string, unknown>[];
  const daily = (examples("compareDailyPrices") as { prices: Record<string, unknown>[] }[]).flatMap(
    (one) => one.prices,
  );
  const refused: Record<string, unknown>[] = [
    { answers: [daily[0]] },
    { lowest: answer },
    { answers: [{ ...answer, expires_at: undefined }] },
    { answers: [{ ...answer, amount_xof: 13_800.5 }] },
    { answers: undefined },
    { state: "accepted" },
    { zones: [{ id: "zon_1" }] },
    { expires_at: "demain" },
    { variant: undefined },
    { server_time: undefined },
  ];
  for (const change of refused) expect(isPriceInquiry({ ...answered, ...change })).toBe(false);

  const pages = examples("listMyPriceInquiries") as { items: Record<string, unknown>[] }[];
  expect(pages.length).toBeGreaterThan(0);
  for (const value of pages) expect(isPriceInquiryPage(value)).toBe(true);
  const [item] = pages.flatMap((one) => one.items);
  // The list says how many hold, never whose or how much.
  expect(isPriceInquiryPage({ ...pages[0], items: [{ ...item, answers: [answer] }] })).toBe(false);
  expect(isPriceInquiryPage({ ...pages[0], answers: undefined })).toBe(false);
  // Until when each count holds (T2): an instant, or nothing.
  expect(isPriceInquiryPage({ ...pages[0], answers_until: "demain" })).toBe(false);
  for (const until of [{ answers_until: "demain" }, { counted_until: 1 }])
    expect(isPriceInquiryPage({ ...pages[0], items: [{ ...item, ...until }] })).toBe(false);

  const counted = examples("countPriceInquiryShops") as Record<string, unknown>[];
  expect(counted.length).toBeGreaterThan(0);
  for (const value of counted) expect(isPriceInquiryCount(value)).toBe(true);
  expect(isPriceInquiryCount({ ...counted[0], shops: -1 })).toBe(false);
});

test("Favoris and Mes économies are read as the contract gives them: a price only on a pack still followed, and a saving that is its reference less what was paid (B26, B27, T9, T45, app/st3-favourites-savings)", async () => {
  const lists = examples("listMyFavourites") as { items: Record<string, unknown>[] }[];
  expect(lists.length).toBeGreaterThan(0);
  for (const value of lists) expect(isFavouritePage(value)).toBe(true);
  const kept = examples("saveFavourite") as Record<string, unknown>[];
  expect(kept.length).toBeGreaterThan(0);
  for (const value of kept) expect(isFavouriteResult(value)).toBe(true);
  expect(isFavouriteResult({ ...kept[0], server_time: undefined })).toBe(false);

  const items = lists.flatMap((one) => one.items);
  const pack = items.find((one) => one.type === "pack" && one.lowest !== undefined) as Record<string, unknown>;
  const shop = items.find((one) => one.type === "shop") as Record<string, unknown>;
  expect([pack, shop].every(Boolean)).toBe(true);
  const withOne = (one: Record<string, unknown>) => isFavouritePage({ ...lists[0], items: [one] });
  const none = { ...pack, shops: 0, lowest: undefined, counted_until: undefined };
  for (const one of [pack, shop, none, { ...none, followed: false }]) expect([one, withOne(one)]).toEqual([one, true]);
  for (const one of [
    { ...pack, followed: false },
    { ...pack, shops: 0 },
    { ...none, shops: 1 },
    { ...pack, type: "plan" },
    { ...pack, id: undefined },
    { ...shop, shop: { ...(shop.shop as object), public_id: undefined } },
    { ...shop, standing: "gone" },
    { ...shop, saved_at: "hier" },
    { ...shop, categories: ["Alimentation"] },
  ])
    expect([one, withOne(one)]).toEqual([one, false]);

  const savings = examples("getMySavings") as { items: Record<string, unknown>[] }[];
  expect(savings.length).toBeGreaterThan(0);
  for (const value of savings) expect(isSavings(value)).toBe(true);
  const purchases = savings.flatMap((one) => one.items);
  const proved = purchases.find((one) => one.reference !== undefined) as Record<string, unknown>;
  const bare = purchases.find((one) => one.reference === undefined) as Record<string, unknown>;
  expect([proved, bare].every(Boolean)).toBe(true);
  const total = (proved.reference as { total_xof: number }).total_xof;
  const withPurchase = (one: Record<string, unknown>) => isSavings({ ...savings[0], items: [one] });
  // Paid more than the reference: nothing saved, never less than nothing.
  for (const one of [proved, bare, { ...proved, paid_xof: total + 500, saved_xof: 0 }])
    expect([one, withPurchase(one)]).toEqual([one, true]);
  for (const one of [
    { ...proved, saved_xof: (proved.saved_xof as number) + 1 },
    { ...proved, paid_xof: total + 500, saved_xof: -500 },
    { ...proved, saved_xof: undefined },
    { ...bare, saved_xof: 500 },
    { ...proved, paid_xof: 13_800.5 },
    { ...proved, quantity: 0 },
    { ...proved, collected_at: "hier" },
    { ...proved, branch: undefined },
    // Nothing saved at all is only for one given back since.
    { ...proved, saved_xof: 0 },
    { ...proved, refunded_xof: 0 },
    {
      ...proved,
      refunded_xof: 1_000,
      corrected_at: proved.collected_at,
      saved_xof: (proved.saved_xof as number) + 1_000,
    },
    // Given back, a part or all of it, it saved nothing; and never more comes back than was paid.
    { ...proved, refunded_xof: 1_000, saved_xof: total - (proved.paid_xof as number) },
    { ...proved, refunded_xof: proved.paid_xof },
    { ...proved, refunded_xof: (proved.paid_xof as number) + 200, saved_xof: 0 },
  ])
    expect([one, withPurchase(one)]).toEqual([one, false]);
  // Given back since, a part as the whole: it saved nothing, fees in it or not (A13).
  const since = { refunded_xof: proved.paid_xof, corrected_at: proved.collected_at };
  for (const one of [
    { ...proved, ...since, refunded_xof: 1_000, saved_xof: 0 },
    { ...proved, ...since, saved_xof: 0 },
    { ...proved, ...since, refunded_xof: (proved.paid_xof as number) - 200, saved_xof: 0 },
    { ...bare, ...since },
    // Bought in a Plan d'offre: whether it was the simulated partner's money (T44).
    { ...proved, simulated: true },
    { ...bare, simulated: false },
  ])
    expect([one, withPurchase(one)]).toEqual([one, true]);
  expect(withPurchase({ ...proved, simulated: "oui" })).toBe(false);
  expect(isSavings({ ...savings[0], total_xof: -1 })).toBe(false);
  expect(isSavings({ ...savings[0], server_time: undefined })).toBe(false);

  // Nothing is kept but what the pages read (T9).
  const read = async (body: unknown, query: typeof favouritesQuery | typeof savingsQuery) =>
    JSON.stringify((await query(() => Promise.resolve({ kind: "ok", status: 200, body, serverTime: null }))()).data);
  const more = { buyer: "SENTINEL", budget_xof: 765_432 };
  const all = [
    await read(
      { ...lists[0], next_cursor: undefined, items: items.map((one) => ({ ...one, ...more })) },
      favouritesQuery,
    ),
    await read(
      { ...savings[0], next_cursor: undefined, items: purchases.map((one) => ({ ...one, ...more })) },
      savingsQuery,
    ),
  ];
  for (const one of all) expect(one).not.toMatch(/SENTINEL|765432/u);
});

test("a shop's money is read as the contract gives it: whole sums as sent, a payout paid only with the partner's own time, and nothing of a buyer's, the partner's or the account's (M18, T9, T34, T38)", async () => {
  type Body = Record<string, unknown>;
  const sums = examples("getBranchFinances") as Body[];
  const blocked = examples("listBranchBlockedSales") as { items: Body[] }[];
  const payouts = examples("listBranchPayouts") as { items: Body[] }[];
  expect([sums.length > 2, blocked.length > 1, payouts.length > 2]).toEqual([true, true, true]);
  for (const value of sums) expect(isBranchFinances(value)).toBe(true);
  for (const value of blocked) expect(isBranchBlockedSalePage(value)).toBe(true);
  for (const value of payouts) expect(isBranchPayoutPage(value)).toBe(true);
  const [some] = sums;
  for (const field of Object.keys(some ?? {}).filter((name) => name.endsWith("_xof"))) {
    for (const bad of [undefined, -1, 0.5, "0"])
      expect([field, bad, isBranchFinances({ ...some, [field]: bad })]).toEqual([field, bad, false]);
  }
  for (const bad of [
    { simulated: undefined },
    { currency: "EUR" },
    { branch: undefined },
    { blocked_for_all: undefined },
    { blocked_for_all: [1] },
    { debts: undefined },
    { debts: [{ reference: "R6YB-2KVN", owed_xof: 10_000, left_xof: 10_000 }] },
    // A debt of nothing, though the day it came back is there: only its own amount is wrong.
    {
      debts: [
        {
          reference: "R6YB-2KVN",
          sale_reference: "V5KD-8HWN",
          owed_xof: 0,
          left_xof: 0,
          returned_at: "2026-12-04T10:00:00Z",
        },
      ],
    },
    ...[undefined, -1, 0, 10_001].map((left) => ({
      debts: [{ reference: "R6YB-2KVN", sale_reference: "V5KD-8HWN", owed_xof: 10_000, left_xof: left }],
    })),
    { server_time: undefined },
  ])
    expect([bad, isBranchFinances({ ...some, ...bad })]).toEqual([bad, false]);
  const [sale] = blocked[0]?.items ?? [];
  const one = (items: unknown[]) => ({ items, server_time: some?.server_time });
  for (const bad of [
    { reasons: [] },
    { reasons: undefined },
    { reasons: [1] },
    { amount_xof: 0 },
    { reference: "" },
    { product_title: undefined },
    { simulated: undefined },
    { collected_at: "hier" },
    { blocked_since: undefined },
    { quantity: 0 },
    { quantity: 1.5 },
  ])
    expect([bad, isBranchBlockedSalePage(one([{ ...sale, ...bad }]))]).toEqual([bad, false]);
  const paid = payouts.flatMap(({ items }) => items).find(({ state }) => state === "paid");
  const sent = payouts.flatMap(({ items }) => items).find(({ state }) => state === "to_verify");
  for (const bad of [
    { ...paid, paid_at: undefined },
    { ...sent, paid_at: paid?.paid_at },
    { ...paid, amount_xof: 0 },
    { ...paid, simulated: undefined },
    { ...paid, state: 1 },
  ])
    expect([bad, isBranchPayoutPage(one([bad]))]).toEqual([bad, false]);
  for (const guard of [isBranchBlockedSalePage, isBranchPayoutPage]) expect(guard({ items: [] })).toBe(false);

  // Reasons and states a later version adds are read, and say that Mon Bro is checking; nothing else is kept (T9).
  const more = { buyer_name: "SENTINEL", phone: "SENTINEL", provider_reference: "SENTINEL", number: "SENTINEL" };
  const answering = (bodies: Record<string, unknown>) => (request: { path: string }) =>
    Promise.resolve({
      kind: "ok" as const,
      status: 200,
      body: bodies[request.path.split("/").at(-1) ?? ""],
      serverTime: null,
    });
  const send = answering({
    finances: {
      ...some,
      blocked_for_all: ["later"],
      to_return_xof: 14_000,
      debts: [
        { reference: "R6YB-2KVN", sale_reference: "V5KD-8HWN", owed_xof: 10_000, left_xof: 4_000, ...more },
        { reference: "K8PM-4TCX", sale_reference: "H6WN-2PQD", owed_xof: 10_000, left_xof: 10_000, ...more },
      ],
      ...more,
    },
    payouts: one([
      { ...paid, ...more },
      { ...sent, state: "later", ...more },
    ]),
    "blocked-sales": one([{ ...sale, reasons: ["later", "dispute"], ...more }]),
  }) as never;
  const read = [(await shopMoneyQuery(send, "br_1")()).data, (await blockedMoneyQuery(send, "br_1")()).data] as const;
  expect(JSON.stringify(read)).not.toContain("SENTINEL");
  expect(read[0].sums.wide).toEqual([null]);
  expect(read[0].sums.debts).toEqual([
    { reference: "R6YB-2KVN", sale: "V5KD-8HWN", left: 4_000 },
    { reference: "K8PM-4TCX", sale: "H6WN-2PQD", left: 10_000 },
  ]);
  expect(read[0].payouts.map(({ amount }) => amount)).toEqual([paid?.amount_xof]);
  expect(read[1].sales.map(({ reasons }) => reasons)).toEqual([[null, "dispute"]]);
});

test("a shop's cases are read as the contract gives them: what Mon Bro asks and decides, the shop's own words, and nothing of the customer's (M19, T9, T14, T34)", async () => {
  type Body = Record<string, unknown>;
  const lists = examples("listBranchCases") as { items: Body[] }[];
  const read = examples("getBranchCase") as Body[];
  expect([lists.length > 2, read.length > 10]).toEqual([true, true]);
  for (const value of lists) expect(isBranchCasePage(value)).toBe(true);
  for (const value of ["addBranchCaseMessage", "appealBranchCase"].flatMap((op) => examples(op) as Body[]).concat(read))
    expect(isBranchCase(value)).toBe(true);
  const [asked] = read;
  const decided = read.find((one) => one.state === "resolved");
  const owing = read.find((one) => one.debt !== undefined);
  const owes = { ...(owing?.debt as Body), returned_at: undefined } as Body;
  const about = examples("createBranchCase") as Body[];
  const payout = about.find((one) => one.payout !== undefined);
  const question = asked?.question as Body;
  for (const [good, bad] of [
    [asked, { id: "" }],
    [asked, { reference: "w8dn" }],
    [asked, { kind: undefined }],
    [asked, { state: "later" }],
    [asked, { branch: undefined }],
    [asked, { simulated: undefined }],
    [asked, { sale: { reference: "V5KD-8HWN" } }],
    [asked, { held_xof: 0 }],
    [asked, { held_xof: "10000" }],
    [asked, { question: { ...question, answer_by: "demain" } }],
    [asked, { question: { ...question, text: "" } }],
    [asked, { question: { ...question, waits: undefined } }],
    [asked, { evidence: undefined }],
    [asked, { history: undefined }],
    [asked, { history: [{ kind: "opened" }] }],
    [asked, { can_add: undefined }],
    [asked, { can_appeal: undefined }],
    [asked, { server_time: undefined }],
    // Undecided, and it says what was decided; decided, and it doesn't.
    [asked, { decision: decided?.decision }],
    [decided, { decision: undefined }],
    [decided, { decision: { ...(decided?.decision as Body), not_paid_xof: 0 } }],
    [decided, { decision: { ...(decided?.decision as Body), decided_at: undefined } }],
    [owing, { debt: { ...owes, owed_xof: 0, left_xof: 0, returned_at: asked?.server_time } }],
    [owing, { debt: { ...(owing?.debt as Body), left_xof: 0.5 } }],
    [owing, { debt: { ...owes, left_xof: undefined } }],
    // Nothing left without the day it all came back, or that day with something left; more left than was owed.
    [owing, { debt: { ...owes, left_xof: 0 } }],
    [owing, { debt: { ...owes, left_xof: 1, returned_at: asked?.server_time } }],
    [owing, { debt: { ...owes, left_xof: Number(owes.owed_xof) + 1 } }],
    [owing, { debt: { ...owes, left_xof: 0, returned_at: "hier" } }],
    [payout, { payout: { ...(payout?.payout as Body), amount_xof: 0 } }],
  ] as const) {
    expect(isBranchCase(good)).toBe(true);
    expect([bad, isBranchCase({ ...good, ...bad })]).toEqual([bad, false]);
  }
  const [first] = lists[0]?.items ?? [];
  expect(isBranchCasePage({ items: [first] })).toBe(false);
  expect(isBranchCasePage({ items: [{ ...first, state: "later" }], server_time: asked?.server_time })).toBe(false);

  // A kind, a problem, an end or a step a later version adds is read and named for none of ours; nothing else is kept.
  const more = {
    statement: "SENTINEL",
    customer_statement: "SENTINEL",
    evidence: [{ id: "SENTINEL", url: "https://storage.example.invalid/SENTINEL", url_expires_at: asked?.server_time }],
    buyer: { name: "SENTINEL" },
    refund: { reference: "SENTINEL" },
  };
  const later = {
    ...decided,
    kind: "later",
    problem: "later",
    decision: { ...(decided?.decision as Body), outcome: "later", decided_by: "SENTINEL" },
    history: [...(decided?.history as Body[]), { kind: "later", at: asked?.server_time, text: "SENTINEL" }],
    ...more,
  };
  expect(isBranchCase(later)).toBe(true);
  const kept = shopCase(later as never);
  expect(kept).toMatchObject({ kind: null, problem: null, decision: { outcome: null } });
  expect(JSON.stringify(kept)).not.toContain("SENTINEL");
  // A plan's buyer who didn't come (FQ135): read for what it is.
  expect(shopCase({ ...later, kind: "not_collected" } as never).kind).toBe("not_collected");
  // The shop's photos are a count, never an address (T14).
  const answered = read.find((one) => (one.evidence as unknown[]).length > 0);
  expect(JSON.stringify(shopCase(answered as never))).not.toMatch(/https?:|upl_/u);
  expect(shopCase(answered as never).history.some(({ photos }) => photos > 0)).toBe(true);

  // Every page of the list, in the server's order, each once; another branch's answer is no answer (T7).
  const pages = (branch: { id: string }) => {
    const all = lists.flatMap(({ items }) => items.map((item) => ({ ...item, branch, ...more })));
    return (request: { query?: { cursor?: string } }) => {
      const at = Number(request.query?.cursor ?? 0);
      return Promise.resolve({
        kind: "ok" as const,
        status: 200,
        body: {
          items: all.slice(at, at + 2),
          server_time: asked?.server_time,
          ...(at + 2 < all.length ? { next_cursor: String(at + 1) } : {}),
        },
        serverTime: null,
      });
    };
  };
  const shop = asked?.branch as { id: string };
  const list = (await shopCasesQuery(pages(shop), shop.id)()).data;
  expect(list?.items.map(({ id }) => id)).toEqual([
    ...new Set(lists.flatMap(({ items }) => items.map(({ id }) => id))),
  ]);
  expect(JSON.stringify(list)).not.toContain("SENTINEL");
  await expect(shopCasesQuery(pages(shop) as never, "br_other")()).rejects.toThrow();
  const one = (body: unknown) => () =>
    Promise.resolve({ kind: "ok" as const, status: 200, body, serverTime: null }) as never;
  expect((await shopCaseQuery(one(asked) as never, shop.id, String(asked?.id))()).data?.reference).toBe(
    asked?.reference,
  );
  await expect(shopCaseQuery(one(asked) as never, "br_other", String(asked?.id))()).rejects.toThrow();
  await expect(shopCaseQuery(one(asked) as never, shop.id, "cas_other")()).rejects.toThrow();
});

test("a buyer's payments are read as the contract gives them: money taken or given back only with the partner's own time, and nothing of the partner's or the journal's (B28, T9, T34, T35)", async () => {
  type Body = Record<string, unknown>;
  const lists = examples("listMyPayments") as { items: Body[] }[];
  const pages = examples("getPaymentAttempt") as (Body & { refunds: Body[] })[];
  const checks = examples("checkPaymentAttempt") as Body[];
  expect([lists.length > 1, pages.length > 5, checks.length > 0]).toEqual([true, true, true]);
  for (const value of lists) expect(isPaymentPage(value)).toBe(true);
  for (const value of pages) expect([value, isPayment(value)]).toEqual([value, true]);
  for (const value of checks) expect(isPaymentCheck(value)).toBe(true);
  // The contract's examples hold every state the page tells apart.
  expect(new Set(pages.map((one) => one.state))).toEqual(
    new Set(["pending", "to_verify", "confirmed", "failed", "reversed"]),
  );
  expect(new Set(pages.flatMap((one) => one.refunds.map((it) => it.state)))).toEqual(
    new Set(["due", "in_progress", "confirmed", "to_verify"]),
  );
  const found = <T>(one: T | undefined): T => {
    if (one === undefined) throw new Error("no such example");
    return one;
  };
  const confirmed = found(pages.find((one) => one.state === "confirmed" && one.has_place === true));
  const checking = found(pages.find((one) => one.state === "to_verify"));
  const paid = found(pages.find((one) => one.refunds.some((it) => it.state === "confirmed")));
  const given = found(paid.refunds.find((it) => it.state === "confirmed"));
  const waiting = found(pages.flatMap((one) => one.refunds).find((it) => it.awaiting_recovery === true));
  const back = (one: Body) => ({ ...paid, refunds: [one] });
  for (const one of [
    { ...confirmed, confirmed_at: undefined },
    { ...checking, confirmed_at: confirmed.confirmed_at },
    { ...checking, has_place: true },
    { ...confirmed, state: "" },
    { ...confirmed, kind: "loan" },
    { ...confirmed, simulated: undefined },
    { ...confirmed, currency: "EUR" },
    { ...confirmed, amount_xof: 0 },
    { ...confirmed, amount_xof: 1_000.5 },
    { ...confirmed, fees_xof: -1 },
    { ...confirmed, received_xof: "1000" },
    { ...confirmed, final_price_xof: 0 },
    { ...confirmed, pickup_balance_xof: -1 },
    { ...confirmed, reference: "" },
    { ...confirmed, for: undefined },
    { ...confirmed, started_at: "hier" },
    { ...confirmed, can_check: undefined },
    { ...confirmed, problems: undefined },
    { ...confirmed, problems: [1] },
    { ...confirmed, server_time: undefined },
    back({ ...given, confirmed_at: undefined }),
    back({ ...given, state: "in_progress" }),
    back({ ...given, reason: undefined }),
    back({ ...given, late: undefined }),
    back({ ...given, amount_xof: 0 }),
    back({ ...waiting, state: "in_progress" }),
  ])
    expect([one, isPayment(one)]).toEqual([one, false]);
  const [row] = found(lists[0]).items;
  for (const one of [
    { ...row, refund_state: 1 },
    { ...row, confirmed_at: undefined, state: "confirmed" },
  ])
    expect([one, isPaymentPage({ ...lists[0], items: [one] })]).toEqual([one, false]);
  expect(isPaymentPage({ ...lists[0], server_time: undefined })).toBe(false);
  expect(isPaymentCheck({ ...checks[0], reply: "perhaps" })).toBe(false);

  // Nothing is kept but what the pages read (T9).
  const more = { provider_reference: "SENTINEL", account: "SENTINEL", phone: "SENTINEL" };
  const answering = (body: unknown) => () =>
    Promise.resolve({ kind: "ok" as const, status: 200, body, serverTime: null });
  const idOf = (one: Body) => String(one.id);
  const items = lists.flatMap((one) => one.items.map((it) => ({ ...it, ...more })));
  const all: unknown[] = [
    (await paymentsQuery(answering({ ...lists[0], next_cursor: undefined, items }))()).data,
    (await beingCheckedQuery(answering({ ...lists[0], next_cursor: undefined, items }))()).data,
  ];
  for (const one of pages) {
    const body = { ...one, ...more, refunds: one.refunds.map((it) => ({ ...it, ...more })) };
    const id = idOf(one);
    all.push((await paymentQuery(answering(body), id)()).data);
    const check = answering({ reply: "answered", payment: body, ...more });
    all.push((await checkPayment(check, id)).payment.data);
    // Another payment is never shown as the one asked for.
    await expect(paymentQuery(answering(body), "pay_autre")()).rejects.toThrow();
    await expect(checkPayment(check, "pay_autre")).rejects.toThrow();
  }
  expect(JSON.stringify(all)).not.toContain("SENTINEL");
  // The refund beside a line: what's still owed until it's confirmed, then what went back.
  const lineOf = async (one: Body) =>
    (await paymentsQuery(answering({ ...lists[0], next_cursor: undefined, items: [{ ...row, ...one }] }))()).data
      .items[0]?.refund;
  const sums = { refund_owed_xof: 700, refunded_xof: 300 };
  expect([
    await lineOf({ ...sums, refund_state: "due" }),
    await lineOf({ ...sums, refund_state: "confirmed" }),
    await lineOf({ ...sums, refund_state: "cancelled" }),
    await lineOf(sums),
  ]).toEqual([{ state: "due", amount: 700 }, { state: "confirmed", amount: 300 }, null, null]);
  // Every reason of the contract is one the app knows, so none of them is ever read as another.
  for (const reason of openapi.components.schemas.RefundReason.enum) expect(REFUND_REASONS).toContain(reason);
  // Mon Bro cancelled the plan: read for what it is.
  const cancelled = { ...paid, refunds: [{ ...given, reason: "plan_cancelled" }] };
  expect((await paymentQuery(answering(cancelled), idOf(cancelled))()).data.refunds).toMatchObject([
    { reason: "plan_cancelled" },
  ]);
  // What this version of the app doesn't know yet is read as still being checked: never as confirmed, with no
  // place, no time and no reason of its own (T34).
  const later = { ...paid, state: "settled", has_place: true, refunds: [{ ...given, state: "sent", reason: "gift" }] };
  expect(isPayment(later)).toBe(true);
  expect((await paymentQuery(answering(later), idOf(later))()).data).toMatchObject({
    state: "to_verify",
    hasPlace: false,
    refunds: [{ state: "to_verify", reason: "not_asked", confirmedAt: null }],
  });
  expect(await lineOf({ ...sums, refund_state: "sent" })).toEqual({ state: "to_verify", amount: 700 });
  // One closed with nothing given back isn't there.
  const closed = { ...given, state: "cancelled", confirmed_at: undefined };
  expect((await paymentQuery(answering(back(closed)), idOf(back(closed)))()).data.refunds).toEqual([]);
});

test("a buyer's alerts are read as the contract gives them: a price only on one that watches, at or under its target, and never a private answer (B25, T11, T27, app/st3-alerts)", async () => {
  const lists = examples("listMyPriceAlerts") as { items: Record<string, unknown>[] }[];
  expect(lists.length).toBeGreaterThan(1);
  for (const value of lists) expect(isPriceAlertList(value)).toBe(true);
  const made = [...examples("createPriceAlert"), ...examples("updatePriceAlert")] as {
    alert: Record<string, unknown>;
  }[];
  expect(made.length).toBeGreaterThan(1);
  for (const value of made) expect(isPriceAlertResult(value)).toBe(true);

  const items = lists.flatMap((one) => one.items);
  // The contract's examples hold every state the page tells apart.
  expect(new Set(items.map((one) => one.state))).toEqual(new Set(["active", "paused", "expired", "not_followed"]));
  const hit = items.find((one) => one.reached !== undefined) as { reached: Record<string, unknown> } & Record<
    string,
    unknown
  >;
  const still = items.find((one) => one.state === "paused") as Record<string, unknown>;
  const withOne = (one: Record<string, unknown>) => isPriceAlertList({ ...lists[0], items: [one] });
  expect([withOne(hit), withOne(still)]).toEqual([true, true]);
  const target = hit.target_xof as number;
  const [answer] = (examples("getPriceInquiry") as { answers: Record<string, unknown>[] }[]).flatMap(
    (one) => one.answers,
  );
  expect(answer).toBeTruthy();
  const refused: Record<string, unknown>[] = [
    { ...still, reached: hit.reached },
    { ...hit, reached: { ...hit.reached, amount_xof: target + 1 } },
    { ...hit, reached: { ...answer, amount_xof: target } },
    { ...hit, state: "over" },
    { ...hit, target_xof: 0 },
    { ...hit, target_xof: 13_500.5 },
    { ...hit, zones: undefined },
    { ...hit, expires_at: "demain" },
    { ...hit, version: 0 },
    { ...hit, variant: undefined },
  ];
  for (const one of refused) expect([one, withOne(one)]).toEqual([one, false]);
  expect(isPriceAlertList({ ...lists[0], limit: undefined })).toBe(false);
  expect(isPriceAlertList({ ...lists[0], server_time: undefined })).toBe(false);
  expect(isPriceAlertResult({ ...made[0], server_time: undefined })).toBe(false);

  // Nothing of an alert is kept but what its page reads (T9).
  const planted = { ...hit, buyer: "x", phone: "y" };
  const body = { ...lists[0], items: [planted], members: 3 };
  const { data } = await alertsQuery(() => Promise.resolve({ kind: "ok", status: 200, body, serverTime: null }))();
  expect(Object.keys(data).sort()).toEqual(["items", "limit", "serverTime"]);
  // An answer about another pack, or another alert, isn't this command's.
  const [one] = made;
  const answers = () => Promise.resolve({ kind: "ok", status: 200, body: one, serverTime: null } as const);
  const { id, variant } = one?.alert as { id: string; variant: { id: string } };
  const terms = { target: 13_500, zones: "zon_1" };
  await expect(createAlert(answers, "k", { variantId: variant.id, ...terms })).resolves.toMatchObject({
    alert: { id },
  });
  await expect(createAlert(answers, "k", { variantId: "var_other", ...terms })).rejects.toThrow();
  await expect(updateAlert(answers, { id, version: 1 }, { paused: true })).resolves.toMatchObject({ alert: { id } });
  await expect(updateAlert(answers, { id: "alr_other", version: 1 }, { paused: true })).rejects.toThrow();
  expect(Object.keys(data.items[0] ?? {}).sort()).toEqual(
    ["entry", "expiresAt", "id", "reached", "state", "target", "version", "zones"].sort(),
  );
});

test("the payout account: its network, two digits and whose it is, and nothing more of it is kept (T9, T13, FQ129)", async () => {
  type Body = Record<string, unknown>;
  const views = examples("getPayoutAccount") as Body[];
  const codes = examples("requestPayoutAccountCode") as Body[];
  expect([views.length > 3, codes.length > 0]).toEqual([true, true]);
  for (const value of [...views, ...(examples("changePayoutAccount") as Body[])])
    expect(isPayoutAccountView(value)).toBe(true);
  for (const value of codes) expect(isPayoutAccountCode(value)).toBe(true);
  const given = views.find(({ account }) => (account as Body | undefined)?.state === "verified");
  const account = given?.account as Body;
  for (const bad of [
    { network: "" },
    { number_suffix: "5" },
    { number_suffix: "70000042" },
    { number_suffix: undefined },
    { state: undefined },
    { verified_at: undefined },
    { state: "checking" },
    { changed_at: "hier" },
    { payouts_wait_until: "demain" },
  ])
    expect([bad, isPayoutAccountView({ ...given, account: { ...account, ...bad } })]).toEqual([bad, false]);
  for (const bad of [
    { networks: undefined },
    { networks: [{ id: "", name: "Réseau A" }] },
    { holders: undefined },
    { holders: [1] },
    { simulated: undefined },
    { server_time: undefined },
  ])
    expect([bad, isPayoutAccountView({ ...given, ...bad })]).toEqual([bad, false]);
  for (const bad of [
    { challenge_id: "" },
    { phone_suffix: "+22670000027" },
    { expires_at: undefined },
    { resend_available_at: undefined },
    { server_time: undefined },
  ])
    expect([bad, isPayoutAccountCode({ ...codes[0], ...bad })]).toEqual([bad, false]);

  // A state a later version adds reads as being checked, never as verified; a holder it adds isn't offered; and nothing
  // the contract doesn't name is kept, were it sent.
  const more = { phone: "SENTINEL", number: "SENTINEL", holder_name: "SENTINEL", provider_reference: "SENTINEL" };
  const read = await accountQuery(
    () =>
      Promise.resolve({
        kind: "ok" as const,
        status: 200,
        body: {
          ...given,
          ...more,
          account: { ...account, ...more, state: "asleep", verified_at: undefined },
          networks: [{ id: "net_a", name: "Réseau A", ...more }],
          holders: ["cousin", "shop"],
        },
        serverTime: null,
      }),
    "mer_1",
  )();
  expect(read.data.account?.state).toBe("checking");
  expect(read.data.holders).toEqual(["shop"]);
  expect(JSON.stringify(read)).not.toContain("SENTINEL");
});

test("every example of a Plan d'achat passes its guard, and one that doesn't hold together is refused (B15, B33, B34)", async () => {
  type Body = Record<string, unknown>;
  const pages = examples("listBuyingPlans") as Body[];
  const plans = examples("getBuyingPlan") as Body[];
  const mine = examples("getMyBuyingPlan") as Body[];
  const mines = examples("listMyBuyingPlans") as Body[];
  const answers = examples("listBuyingPlanProposals") as Body[];
  const mineAnswers = examples("listMyBuyingPlanProposals") as Body[];
  for (const some of [pages, plans, mine, mines, answers, mineAnswers]) expect(some.length).toBeGreaterThan(1);
  for (const value of pages) expect(isBuyingPlanPage(value)).toBe(true);
  for (const value of plans) expect(isBuyingPlan(value)).toBe(true);
  for (const value of mine) expect(isMyBuyingPlan(value)).toBe(true);
  for (const value of mines) expect(isMyBuyingPlanPage(value)).toBe(true);
  for (const value of answers) expect(isBuyingPlanProposalPage(value)).toBe(true);
  for (const value of mineAnswers) expect(isMyBuyingPlanProposalPage(value)).toBe(true);

  const [plan] = plans as [Body];
  for (const bad of [
    { id: undefined },
    { state: "asleep" },
    { product: undefined },
    { details: undefined },
    { condition: "any" },
    { desired_xof: "110000" },
    { desired_xof: 110_000.5 },
    { desired_xof: 0 },
    { interested: -1 },
    { proposals: undefined },
    { takes_members: undefined },
    // Nobody joins one that has ended.
    { state: "closed", takes_members: true },
    { ends_at: "demain" },
    { zones: undefined },
    { zones: [{ id: "zone_gounghin" }] },
    { server_time: undefined },
  ])
    expect([bad, isBuyingPlan({ ...plan, ...bad })]).toEqual([bad, false]);
  const inIt = mine.find((one) => one.role !== undefined) as Body;
  for (const bad of [{ role: "admin" }, { zones: undefined }, { role: undefined }, { version: 0 }, { plan: undefined }])
    expect([bad, isMyBuyingPlan({ ...inIt, ...bad })]).toEqual([bad, false]);
  const [three] = answers as [Body];
  expect(isBuyingPlanProposalPage({ ...three, total: undefined })).toBe(false);
  expect(isBuyingPlanProposalPage({ ...three, items: [{ ...(three.items as Body[])[0], state: "asleep" }] })).toBe(
    false,
  );

  // What's kept of each holds its own fields alone (T9): nothing a later server adds, at any depth.
  const deep = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(deep)
      : typeof value === "object" && value !== null
        ? { ...Object.fromEntries(Object.entries(value).map(([key, one]) => [key, deep(one)])), members: "SENTINELLE" }
        : value;
  const send = (byPath: Record<string, unknown>) => (request: { path: string }) =>
    Promise.resolve({ kind: "ok" as const, status: 200, body: deep(byPath[request.path]), serverTime: null });
  const paths = {
    "/v1/buying-plans": pages[0],
    "/v1/me/buying-plans": mines[0],
    "/v1/buying-plans/{buying_plan_id}": plan,
    "/v1/buying-plans/{buying_plan_id}/proposals": three,
    "/v1/me/buying-plans/{buying_plan_id}": inIt,
    "/v1/me/buying-plans/{buying_plan_id}/proposals": mineAnswers[0],
  };
  const answering = send(paths);
  const kept = [
    await buyingPlansQuery(answering, "zone_gounghin")(),
    await myBuyingPlansQuery(answering)(),
    await buyingPlanQuery(answering, plan.id as string, false)(),
    await buyingPlanQuery(answering, (inIt.plan as Body).id as string, true)(),
  ];
  for (const one of kept) {
    expect(one.data).not.toBeNull();
    expect(JSON.stringify(one)).not.toContain("SENTINELLE");
  }
});

test("the lowest a plan's price can go is an amount, no higher than its price, and its last step's (T28)", () => {
  type Body = Record<string, unknown>;
  const [page] = examples("listCampaigns") as Body[];
  const line = (page?.items as Body[]).find((one) => one.state === "open") as Body;
  const listed = (lowest_xof: unknown) => isCampaignPage({ ...page, items: [{ ...line, lowest_xof }] });
  expect([undefined, 5_000, line.provisional_xof].map(listed)).toEqual([true, true, true]);
  const above = (line.provisional_xof as number) + 1;
  expect(["5000", 0, 5_000.5, null, above].map(listed)).toEqual([false, false, false, false, false]);
  const plan = (examples("getCampaign") as Body[]).find((one) => one.state === "open") as Body;
  const last = (plan.tiers as Body[]).at(-1)?.unit_xof as number;
  const opened = (lowest_xof: unknown) => isCampaign({ ...plan, lowest_xof });
  expect([undefined, last, last - 1, last + 1].map(opened)).toEqual([true, true, false, false]);
});

test("a plan's steps start at one buyer, or at the fewest it needs, and may be a single one (T31, T36)", () => {
  type Body = Record<string, unknown>;
  type Step = { from: number; to: number; unit_xof: number; current: boolean };
  const fan = (examples("getCampaign") as Body[]).find(
    (one) => one.state === "open" && (one.upfront as Body).kind === "deposit",
  ) as Body;
  const { amount_xof: deposit } = fan.upfront as { amount_xof: number };
  const step = (from: number, to: number, unit_xof: number, current = false): Step => ({ from, to, unit_xof, current });
  /** The fan's plan, 10 buyers of 30 at the fewest, with these steps and this many who have paid. */
  const plan = (tiers: Step[], confirmed: number, next?: Body): Body => {
    const now = tiers.find((one) => one.current)?.unit_xof ?? 0;
    const maximum = tiers[0]?.unit_xof ?? 0;
    return {
      ...fan,
      minimum: 10,
      places: 30,
      confirmed,
      tiers,
      full_for_now: confirmed === 30,
      maximum_xof: maximum,
      lowest_xof: tiers.at(-1)?.unit_xof,
      provisional_xof: now,
      balance: { now_xof: now - deposit, most_xof: maximum - deposit },
      next,
    };
  };
  const six = { missing: 6, unit_xof: 13_500 };
  const fourteen = { missing: 14, unit_xof: 12_000 };
  expect(isCampaign(plan([step(1, 9, 15_000, true), step(10, 30, 13_500)], 4, six))).toBe(true);
  // Until the fewest have paid, the first step is the price now, and the next is counted from those who have.
  expect(isCampaign(plan([step(10, 17, 13_500, true), step(18, 30, 12_000)], 4, fourteen))).toBe(true);
  expect(isCampaign(plan([step(10, 30, 13_500, true)], 4))).toBe(true);
  expect(isCampaign(plan([step(10, 30, 13_500, true)], 30))).toBe(true);
  // From any other number, with places after its last step, or with a next price it doesn't have.
  expect(isCampaign(plan([step(5, 17, 13_500, true), step(18, 30, 12_000)], 4, fourteen))).toBe(false);
  expect(isCampaign(plan([step(10, 29, 13_500, true)], 4))).toBe(false);
  expect(isCampaign(plan([step(10, 30, 13_500, true)], 4, fourteen))).toBe(false);
  expect(isCampaign(plan([step(10, 17, 13_500), step(18, 30, 12_000, true)], 4, fourteen))).toBe(false);
  expect(isCampaign(plan([], 4))).toBe(false);
  // One alone is for the fewest the plan needs, and never what a shop publishes.
  expect(isCampaign(plan([step(1, 30, 13_500, true)], 4))).toBe(false);
});

test("every example of a Plan d'offre passes its guard, and one whose money doesn't hold together is refused (B15, B16)", async () => {
  type Body = Record<string, unknown>;
  const pages = examples("listCampaigns") as Body[];
  const plans = examples("getCampaign") as Body[];
  const own = examples("getMyCampaign") as Body[];
  expect([pages.length > 1, plans.length > 5, own.length > 5]).toEqual([true, true, true]);
  for (const value of pages) expect(isCampaignPage(value)).toBe(true);
  for (const value of plans) expect(isCampaign(value)).toBe(true);
  for (const value of own) expect(isMyCampaign(value)).toBe(true);
  const named = (wanted: (plan: Body) => boolean) => plans.find(wanted) as Body;
  const fan = named((one) => one.state === "open" && (one.upfront as Body).kind === "deposit");
  const full = named((one) => (one.upfront as Body).kind === "full");
  const over = named((one) => one.state === "successful");
  const tiers = fan.tiers as Body[];
  const upfront = fan.upfront as Body;
  const balance = fan.balance as { now_xof: number; most_xof: number };
  for (const bad of [
    // The price now is there, under the maximum, and final only once decided (T28, T37).
    { provisional_xof: undefined },
    { provisional_xof: 15_001 },
    { maximum_xof: undefined },
    { final_xof: 10_000 },
    { state: "successful" },
    { state: "asleep" },
    { simulated: undefined },
    { full_for_now: undefined },
    { suspended: undefined },
    { currency: "EUR" },
    { confirmed: 31 },
    { minimum: 0 },
    { minimum: 31 },
    // What's paid now, its fees apart (T38).
    { upfront: { ...upfront, total_xof: 3_100 } },
    { upfront: { ...upfront, fees_xof: undefined } },
    { upfront: { ...upfront, kind: "full" } },
    { upfront: { ...upfront, amount_xof: 15_000, total_xof: 15_000 } },
    // The deposit is never above the lowest price, and the counter's part is the rest (T31, T39).
    { upfront: { ...upfront, amount_xof: 10_001, total_xof: 10_001 }, balance: { now_xof: 3_499, most_xof: 4_999 } },
    { balance: undefined },
    { balance: { now_xof: 1, most_xof: 12_000 } },
    { balance: { ...balance, most_xof: balance.most_xof + 1 } },
    // The ladder is whole, each step cheaper than the one before, one of them the price now (T31).
    { tiers: undefined },
    { tiers: tiers.slice(1) },
    { tiers: tiers.slice(0, -1) },
    { tiers: [...tiers].reverse() },
    { tiers: tiers.map((one) => ({ ...one, current: false })) },
    { tiers: tiers.map((one) => ({ ...one, current: true })) },
    { tiers: tiers.map((one, index) => ({ ...one, current: index === tiers.length - 1 })) },
    { confirmed: 20 },
    { next: { missing: 2, unit_xof: 12_000 } },
    { next: { missing: 3, unit_xof: 10_000 } },
    { next: undefined },
    // Its instants, in their order (T1).
    { closes_at: "vendredi" },
    { opens_at: fan.closes_at },
    { cancel_before: undefined },
    { cancel_before: fan.result_expected_at },
    { result_expected_at: undefined },
    { result_expected_at: fan.closes_at },
    { pickup: { ...(fan.pickup as Body), from: fan.opens_at } },
    { pickup: { ...(fan.pickup as Body), until: (fan.pickup as Body).from } },
    { pickup: undefined },
    { server_time: undefined },
  ])
    expect([bad, isCampaign({ ...fan, ...bad })]).toEqual([bad, false]);
  for (const bad of [
    { final_xof: undefined },
    { provisional_xof: 10_000 },
    { balance: { now_xof: 0, most_xof: 0 } },
    { decided_at: undefined },
    { decided_at: over.opens_at },
    { confirmed: 9 },
    { full_for_now: true },
    { next: { missing: 3, unit_xof: 9_000 } },
  ])
    expect([bad, isCampaign({ ...over, ...bad })]).toEqual([bad, false]);
  const missed = named((one) => one.state === "unsuccessful");
  for (const bad of [{ minimum: missed.confirmed }, { decided_at: undefined }])
    expect([bad, isCampaign({ ...missed, ...bad })]).toEqual([bad, false]);
  // Every place confirmed is « full », on the list as on the page; and a deposit above the price now is no price.
  const line = pages.flatMap((one) => one.items as Body[]).find((one) => one.state === "open") as Body;
  const listed = (more: Body) => isCampaignPage({ ...pages[0], items: [{ ...line, ...more }] });
  expect(listed({})).toBe(true);
  expect(listed({ confirmed: line.places, full_for_now: false })).toBe(false);
  const over15 = { kind: "deposit", amount_xof: 14_999, fees_xof: 0, total_xof: 14_999 };
  expect(listed({ maximum_xof: 15_000, provisional_xof: 13_500, upfront: over15 })).toBe(false);
  expect(isCampaign({ ...full, upfront: { ...(full.upfront as Body), amount_xof: 1, total_xof: 1 } })).toBe(false);
  expect(isCampaign({ ...full, balance: { now_xof: 1, most_xof: 1 } })).toBe(false);
  expect(isMyCampaign({ ...own[0], outside_my_zones: undefined })).toBe(false);
  expect(isCampaignPage({ ...pages[0], server_time: undefined })).toBe(false);

  // Nothing the contract doesn't name is kept, were it sent, at any depth (T9).
  const more = { members: ["SENTINEL"], phone: "SENTINEL", stock: "SENTINEL" };
  const deep = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(deep)
      : value && typeof value === "object"
        ? { ...Object.fromEntries(Object.entries(value).map(([key, one]) => [key, deep(one)])), ...more }
        : value;
  const answering = (body: unknown) => () =>
    Promise.resolve({ kind: "ok" as const, status: 200, body, serverTime: null });
  const reads = [
    await plansQuery(answering(deep(pages[0])), "zone_gounghin")(),
    await planQuery(answering(deep(fan)), String(fan.id), false)(),
  ];
  for (const mine of own) {
    const read = await planQuery(answering(deep(mine)), String((mine.campaign as Body).id), true)();
    expect(read.data?.outside).toBe(mine.outside_my_zones);
    const place = mine.participation as Body | undefined;
    expect(read.data?.place).toEqual(
      place
        ? {
            state: place.state,
            ended: place.ended_because ?? null,
            paymentId: place.payment_id,
            checking:
              !["confirmed", "counted"].includes(place.state as string) &&
              ["pending", "to_verify"].includes(place.payment_state as string),
            // What the partner said last, as long as it has said.
            settled: ["pending", "to_verify"].includes(place.payment_state as string) ? null : place.payment_state,
            paid: place.paid_xof,
            id: place.id,
            quantity: place.quantity,
            canLeave: place.can_cancel,
            balance: place.pickup_balance_xof ?? null,
            pickupId: place.reservation_id ?? null,
            back: place.back_if_cancelled_xof ?? null,
            withFees: Number(place.fees_xof) > 0,
            refund: place.refund_state
              ? {
                  state: place.refund_state,
                  amount: place.refund_state === "confirmed" ? place.refunded_xof : place.refund_owed_xof,
                }
              : null,
          }
        : null,
    );
    reads.push(read);
  }
  expect(JSON.stringify(reads)).not.toContain("SENTINEL");
});

test("a shop's new address is a place to go to, or the answer is none (FQ176)", () => {
  const plan = (examples("getCampaign") as { pickup: { place: Record<string, unknown> } }[]).find(
    ({ pickup }) => pickup.place.moved_to !== undefined,
  );
  if (!plan) throw new Error("no plan whose shop moved");
  const at = (moved_to: unknown) =>
    isCampaign({ ...plan, pickup: { ...plan.pickup, place: { ...plan.pickup.place, moved_to } } });
  expect([at(plan.pickup.place.moved_to), at({ address: "Rue 40" }), at(undefined)]).toEqual([true, true, true]);
  for (const bad of ["Rue 40", {}, { address: 7 }, { address: "Rue 40", landmark: 7 }, null])
    expect([bad, at(bad)]).toEqual([bad, false]);
});

test("a place is a participant's only with its money confirmed; what isn't known is still being checked (T34, T35)", async () => {
  type Body = Record<string, unknown>;
  const own = examples("getMyCampaign") as Body[];
  const mine = own.find((one) => (one.participation as Body | undefined)?.state === "confirmed") as Body;
  const place = mine.participation as Body;
  const with_ = (more: Body) => ({ ...mine, participation: { ...place, ...more } });
  for (const bad of [
    { payment_state: "pending" },
    { payment_state: "failed" },
    { paid_xof: 0 },
    { paid_xof: undefined },
    { reservation_id: 7 },
    { payment_id: undefined },
    { campaign_id: "pl_autre" },
    { refund_owed_xof: -1 },
  ])
    expect([bad, isMyCampaign(with_(bad))]).toEqual([bad, false]);
  // Collected, then its payment taken back by the partner: the place still counts, with nothing paid (T34, T36). Before
  // that, or with a sum still said to be paid, it's no answer.
  const reversed = { payment_state: "reversed", paid_xof: 0 };
  expect(isMyCampaign(with_({ ...reversed, state: "counted" }))).toBe(true);
  expect(isMyCampaign(with_({ ...reversed, state: "counted", pickup_balance_xof: 11_000 }))).toBe(false);
  expect(isMyCampaign(with_({ ...reversed, state: "confirmed" }))).toBe(false);
  expect(isMyCampaign(with_({ ...reversed, state: "counted", paid_xof: 3_000 }))).toBe(false);
  // As many pieces as one buyer may take there, and paid for each of them: what's left is worked out from how many
  // (ADR-095, T38).
  const plan = mine.campaign as Body;
  const each = (plan.upfront as Body).amount_xof as number;
  const of = (max_each: number, more: Body) =>
    isMyCampaign({ ...mine, campaign: { ...plan, max_each }, participation: { ...place, ...more } });
  for (const [most, quantity, paid_xof, read] of [
    [3, 1, each, true],
    [3, 3, 3 * each, true],
    [2, 3, 3 * each, false],
    [3, 3, 2 * each, false],
    [3, 2, 3 * each, false],
    [3, 0, 0, false],
  ] as const)
    expect([most, quantity, paid_xof, of(most, { quantity, paid_xof })]).toEqual([most, quantity, paid_xof, read]);
  // Nothing is paid before the partner says so, nor once it took the money back (T34).
  expect(
    of(3, { quantity: 3, state: "ended", ended_because: "payment_taken_back", payment_state: "reversed", paid_xof: 0 }),
  ).toBe(true);
  const read = async (body: unknown) =>
    (
      await planQuery(
        () => Promise.resolve({ kind: "ok" as const, status: 200, body, serverTime: null }),
        String((mine.campaign as Body).id),
        true,
      )()
    ).data?.place;
  expect(await read(with_({ state: "asleep", payment_state: "confirmed" }))).toMatchObject({
    state: "checking",
    checking: true,
  });
  expect(await read(with_({ state: "ended", ended_because: "bored", payment_state: "asleep" }))).toMatchObject({
    state: "ended",
    ended: null,
    checking: true,
  });
});

test("every example of the plans a buyer takes part in, and of leaving one, passes its guard (B04, B20)", async () => {
  type Body = Record<string, unknown>;
  const pages = examples("listMyParticipations") as { items: Body[] }[];
  const left = examples("cancelParticipation") as Body[];
  expect([pages.length > 1, left.length > 0]).toEqual([true, true]);
  for (const value of pages) expect(isMyParticipationPage(value)).toBe(true);
  for (const value of left) expect(isParticipationCancelled(value)).toBe(true);
  const page = pages.find((one) => one.items.length > 0) as { items: Body[] };
  const [one] = page.items as [Body];
  const read = (await myPlansQuery(() => Promise.resolve({ kind: "ok", status: 200, body: page, serverTime: null }))())
    .data;
  // Of the place, where it stands, and nothing else: it's kept on the phone (T14).
  expect(read.items.map(({ place }) => place)).toEqual([{ state: "confirmed", checking: false }]);
  for (const bad of [
    { campaign: undefined },
    { participation: undefined },
    // Another plan's place.
    { participation: { ...(one.participation as Body), campaign_id: "pl_autre" } },
    { participation: { ...(one.participation as Body), can_cancel: undefined } },
    { participation: { ...(one.participation as Body), back_if_cancelled_xof: 0 } },
    { participation: { ...(one.participation as Body), refund_state: 1 } },
    // More pieces than its plan lets each take, or another sum paid than theirs, as on the plan's own page.
    { participation: { ...(one.participation as Body), quantity: 51 } },
    { participation: { ...(one.participation as Body), paid_xof: 1 } },
  ])
    expect([bad, isMyParticipationPage({ ...page, items: [{ ...one, ...bad }] })]).toEqual([bad, false]);
  expect(isMyParticipationPage({ ...page, server_time: undefined })).toBe(false);
  const answered = (body: unknown) => () =>
    Promise.resolve({ kind: "ok" as const, status: 200, body, serverTime: null });
  // One that ended isn't one they take part in, were the server to list it.
  const over = { ...(one.participation as Body), state: "ended", ended_because: "buyer_cancelled" };
  expect((await myPlansQuery(answered({ ...page, items: [{ ...one, participation: over }] }))()).data.items).toEqual(
    [],
  );
  // Another place's answer says nothing of this one.
  const [gone] = left as [Body];
  const id = String((gone.participation as Body).id);
  expect((await leavePlan(answered(gone), id, "key")).state).toBe("ended");
  await expect(leavePlan(answered(gone), "par_autre", "key")).rejects.toBeInstanceOf(Error);
  expect(isParticipationCancelled({ ...left[0], participation: undefined })).toBe(false);
});

test("every example of a shop's plan passes its guard, and one that doesn't hold together is refused (M13)", async () => {
  type Body = Record<string, unknown>;
  const ready = examples("getBranchCampaignReadiness") as Body[];
  const checks = examples("previewBranchCampaign") as Body[];
  const published = examples("publishBranchCampaign") as Body[];
  expect([ready.length > 4, checks.length > 8, published.length > 0]).toEqual([true, true, true]);
  for (const value of ready) expect(isCampaignReadiness(value)).toBe(true);
  for (const value of checks) expect(isCampaignPreview(value)).toBe(true);
  for (const value of [...published, ...(examples("getBranchCampaign") as Body[])])
    expect(isBranchCampaign(value)).toBe(true);

  const [may] = ready.filter((one) => one.can_publish === true) as [Body];
  const limits = may.limits as Body;
  for (const bad of [
    // « Yes » while something is missing, or while the address waits for its own check (FQ146).
    { eligibility: { status: "pending", missing: ["settlement_identity"] } },
    { check_state: "submitted" },
    { can_publish: false },
    { limits: { ...limits, tiers_max: 1 } },
    { limits: { ...limits, pickup_days_usual: 30 } },
    { limits: undefined },
    { server_time: undefined },
  ])
    expect([bad, isCampaignReadiness({ ...may, ...bad })]).toEqual([bad, false]);

  const [good] = checks.filter((one) => (one.problems as unknown[]).length === 0) as [Body];
  const says = good.will_say as Body;
  const [first, ...others] = says.tiers as [Body, ...Body[]];
  const [line] = good.yields as [Body];
  const say = (more: Body) => ({ will_say: { ...says, ...more } });
  for (const bad of [
    // Nothing wrong, and nothing to publish; or something wrong, and a hash to publish it by.
    { will_say: undefined },
    { terms_hash: undefined },
    { terms_hash: "9C1E" },
    { problems: [{ field: "places", problem: "missing" }] },
    { simulated: undefined },
    { free_units: -1 },
    { yields: [] },
    { yields: [{ ...line, counter_xof: 1 }] },
    // A ladder that doesn't start at one buyer, that rises, or that leaves places without a price (T31).
    say({ tiers: [{ ...first, from: 2 }, ...others] }),
    say({ tiers: [{ ...first, unit_xof: 1 }, ...others] }),
    say({ places: 31 }),
    say({ tiers: [first] }),
    say({ minimum: 31 }),
    // A deposit above the lowest price, or fees that aren't counted (T38).
    say({ upfront: { ...(says.upfront as Body), amount_xof: 10_001, total_xof: 10_001 } }),
    say({ upfront: { ...(says.upfront as Body), fees_xof: 100 } }),
    // Collected before the end; left after it.
    say({ pickup: { ...(says.pickup as Body), from: says.closes_at } }),
    say({ cancel_before: "2027-01-01T00:00:00Z" }),
  ] as Body[])
    expect([bad, isCampaignPreview({ ...good, ...bad })]).toEqual([bad, false]);
  // A reason of a later version still reads: the page says it in general words.
  const later = checks.find((one) => (one.problems as unknown[]).length > 0) as Body;
  expect(isCampaignPreview({ ...later, problems: [{ field: "opens_at", problem: "on_a_holiday" }] })).toBe(true);
  expect(isBranchCampaign({ ...published[0], places: undefined })).toBe(false);
  expect(isBranchCampaign({ ...published[0], state: "draft" })).toBe(false);

  const answering =
    (body: unknown, status = 200) =>
    () =>
      Promise.resolve({ kind: "ok" as const, status, body, serverTime: null });
  const { data } = await checkPlan(answering(good), "brn_1", "bpr_1", { places: 30 });
  expect(data).toMatchObject({
    free: 38,
    problems: [],
    deposit: { least: 2_000, most: 3_000, step: 500 },
    // The highest price is the server's to say: the preview's own.
    edition: {
      places: 30,
      highest: (says.tiers as Body[])[0]?.unit_xof,
      lowest: 10_000,
      online: 3_000,
      counter: 7_000,
    },
  });
  // What the shop lacks is said by its own word; an address that waits, by another.
  const waits = await Promise.all(
    ready.map(async (one) => (await readinessQuery(answering(one), "brn_1")()).data.waits),
  );
  expect(new Set(waits)).toEqual(new Set([null, "checks", "suspended", "address"]));
});

type Body = Record<string, unknown>;
test("a shop's own plans: every example passes, and a figure that doesn't hold is refused (M14, M15; T28, T36, T37)", () => {
  const pages = examples("listBranchCampaigns") as Body[];
  const plans = examples("getBranchCampaign") as Body[];
  expect(pages.length).toBeGreaterThan(0);
  expect(plans.length).toBeGreaterThan(0);
  for (const value of pages) expect(isBranchPlanPage(value)).toBe(true);
  for (const value of [...plans, ...(examples("cancelBranchCampaign") as Body[])])
    expect(isBranchPlan(value)).toBe(true);
  const by = (state: string) => {
    const found = plans.find((one) => one.state === state && one.stopped === undefined);
    if (!found) throw new Error(`no example ${state}`);
    return found;
  };
  const open = by("open");
  const sold = by("successful");
  const missed = by("unsuccessful");
  const gone = by("cancelled");
  // Its three figures are its places; a price is provisional or final, never both, and never without its maximum.
  for (const wrong of [
    { free: 4 },
    { confirmed: 23 },
    { final_xof: 10_000 },
    { provisional_xof: undefined },
    { provisional_xof: 13_500 },
    { maximum_xof: undefined },
    { if_cancelled: undefined },
    { if_cancelled: { buyers: 23, pieces: 23, back_xof: 69_000 } },
    { if_cancelled: { buyers: open.confirmed, back_xof: (open.if_cancelled as Body).back_xof } },
    { back_xof: 72_000 },
    { state: "draft" },
    { server_time: "hier" },
    { stops: undefined },
    { currency: "EUR" },
  ])
    expect([wrong, isBranchPlan({ ...open, ...wrong })]).toEqual([wrong, false]);
  // Being checked, one whose payment the partner took back still counts, and has their money already (T36).
  const checked = by("verifying");
  const buyers = checked.confirmed as number;
  const each = (checked.upfront as Body).amount_xof as number;
  for (const [back, read] of [
    [buyers, true],
    [buyers - 1, true],
    [0, true],
    [buyers + 1, false],
    [-1, false],
  ] as const)
    expect([
      back,
      isBranchPlan({ ...checked, if_cancelled: { buyers: back, pieces: back, back_xof: back * each } }),
      // Any other state has them all.
      isBranchPlan({ ...open, if_cancelled: { buyers: back, pieces: back, back_xof: back * each } }),
    ]).toEqual([back, read, back === open.confirmed]);
  // What goes back is what was paid for each piece, never another sum, and nobody has bought nothing (ADR-095).
  for (const wrong of [
    { buyers, pieces: buyers, back_xof: (buyers - 1) * each },
    { buyers: buyers - 1, pieces: buyers - 1, back_xof: buyers * each },
    { buyers: 0, pieces: 0, back_xof: each },
    { buyers: 0, pieces: buyers, back_xof: buyers * each },
    { buyers: 1, pieces: 0, back_xof: 0 },
    { buyers, pieces: buyers - 1, back_xof: (buyers - 1) * each },
  ])
    expect([wrong, isBranchPlan({ ...checked, if_cancelled: wrong })]).toEqual([wrong, false]);
  // Fewer buyers than pieces, once each may take several: never fewer than it takes at that many each.
  for (const [some, most, read] of [
    [1, buyers, true],
    [buyers - 1, 2, true],
    [buyers, 2, true],
    [1, buyers - 1, false],
    [buyers - 1, 1, false],
    [buyers, 1, true],
  ] as const)
    expect([
      some,
      most,
      isBranchPlan({
        ...checked,
        max_each: most,
        if_cancelled: { buyers: some, pieces: buyers, back_xof: buyers * each },
      }),
    ]).toEqual([some, most, read]);
  const [few, paid] = [missed.confirmed as number, (missed.upfront as Body).amount_xof as number];
  expect(missed.back_xof).toBe(few * paid);
  for (const [back, read] of [
    [few * paid, true],
    [(few - 1) * paid, true],
    [few * paid - 1, false],
    [(few + 1) * paid, false],
  ] as const)
    expect([back, isBranchPlan({ ...missed, max_each: undefined, back_xof: back, back_buyers: undefined })]).toEqual([
      back,
      read,
    ]);
  // Whose money it was: as many as could have had those pieces, and said once each may take several.
  for (const [most, back, read] of [
    [1, few, true],
    [1, few - 1, false],
    [few, 1, true],
    [few, 0, false],
    [few, few + 1, false],
    [few, undefined, false],
    [1, undefined, true],
  ] as const)
    expect([most, back, isBranchPlan({ ...missed, max_each: most, back_buyers: back })]).toEqual([most, back, read]);
  expect(isBranchPlan({ ...open, back_buyers: 1 })).toBe(false);
  // One buyer never takes more than there are.
  expect([open.places, (open.places as number) + 1].map((most) => isBranchPlan({ ...open, max_each: most }))).toEqual([
    true,
    false,
  ]);
  // A reason this version doesn't know still stops it.
  expect(isBranchPlan({ ...open, stops: ["another_word"] })).toBe(true);
  const result = sold.result as Body;
  for (const wrong of [
    { result: undefined },
    { result: { ...result, final_xof: 12_000 } },
    { result: { ...result, buyers: 29 } },
    { result: { ...result, pieces: 29 } },
    { result: { ...result, pieces: undefined } },
    { max_each: 1 },
    { result: { ...result, buyers: 31, handed_over: 31 - (result.to_hand_over as number) } },
    { result: { ...result, buyers: 0, to_hand_over: 0, handed_over: 0, ended: 0, late: 0, on_hold: 0 } },
    { result: { ...result, handed_over: 1 } },
    { result: { ...result, left_to_collect_xof: 210_001 } },
    { result: { ...result, late: 31 } },
    { final_xof: undefined },
    { free: 1 },
    { if_cancelled: { buyers: 30, pieces: 30, back_xof: 90_000 } },
    { decided_at: undefined },
  ])
    expect([wrong, isBranchPlan({ ...sold, ...wrong })]).toEqual([wrong, false]);
  // Its 30 pieces went to fewer buyers, each with one purchase; or to 30, one each.
  expect([result.pieces, result.buyers]).toEqual([30, 17]);
  const each30 = { ...result, buyers: 30, handed_over: 30 - (result.to_hand_over as number) };
  expect(isBranchPlan({ ...sold, result: each30 })).toBe(true);
  for (const wrong of [{ back_xof: undefined }, { final_xof: 6_000 }, { confirmed: 20 }])
    expect([wrong, isBranchPlan({ ...missed, ...wrong })]).toEqual([wrong, false]);
  expect(isBranchPlan({ ...gone, cancelled: undefined })).toBe(false);
  // Why Mon Bro stopped it comes with when, or not at all.
  const at = open.server_time;
  expect(isBranchPlan({ ...open, stopped: { at, reason: "Nous vérifions la garantie." } })).toBe(true);
  for (const stopped of [{}, { at }, { at, reason: 3 }, "arrêté"])
    expect(isBranchPlan({ ...open, stopped })).toBe(false);
  expect(isBranchPlan({ ...gone, provisional_xof: 12_000 })).toBe(false);
  expect(isBranchPlanPage({ ...pages[0], server_time: undefined })).toBe(false);
});

test("every example of a quote and of joining passes its guard, and one whose sums don't hold is refused (B17)", async () => {
  type Body = Record<string, unknown>;
  const quotes = examples("createCampaignQuote") as Body[];
  const joined = examples("joinCampaign") as Body[];
  expect([quotes.length > 3, joined.length > 0]).toEqual([true, true]);
  for (const value of quotes) expect(isCampaignQuote(value)).toBe(true);
  for (const value of joined) expect(isCampaignJoined(value)).toBe(true);
  const fan = quotes.find((one) => one.kind === "deposit") as Body;
  for (const bad of [
    { terms_hash: "abc" },
    { simulated: undefined },
    { quantity: undefined },
    { quantity: 0 },
    { kind: "half" },
    // What the partner asks for is the deposit and its fees, never more (T38).
    { total_now_xof: 3_100 },
    { fees_now_xof: undefined },
    { due_now_xof: 0, total_now_xof: 0 },
    { due_now_xof: 13_501, total_now_xof: 13_501 },
    { maximum_xof: 13_499 },
    { balance: { now_xof: 10_500, most_xof: 10_499 } },
    { balance: undefined },
    { networks: [] },
    { networks: [{ id: "net_a" }] },
    { pickup: undefined },
    { outside_my_zones: undefined },
    { cancel_before: undefined },
    { expires_at: "bientôt" },
    { server_time: undefined },
  ])
    expect([bad, isCampaignQuote({ ...fan, ...bad })]).toEqual([bad, false]);
  expect(isCampaignJoined({ ...joined[0], participation: undefined })).toBe(false);
  // Without its word on whose press started it, nothing is opened by itself (T35).
  expect(isCampaignJoined({ ...joined[0], resumed: undefined })).toBe(false);

  const answering = (body: unknown) => () =>
    Promise.resolve({ kind: "ok" as const, status: 201, body, serverTime: null });
  const id = String(fan.campaign_id);
  const many = Number(fan.quantity);
  const read = await quotePlace(answering({ ...fan, members: ["SENTINEL"] }), id, many, "key");
  expect(JSON.stringify(read)).not.toContain("SENTINEL");
  // Another plan's terms, another number's amounts, or another plan's place, are never this one's.
  await expect(quotePlace(answering(fan), "pl_autre", many, "key")).rejects.toThrow();
  await expect(quotePlace(answering(fan), id, many + 1, "key")).rejects.toThrow();
  await expect(
    joinPlan(answering(joined[0]), "pl_autre", { quote: read.data, network: "net_a" }, "key"),
  ).rejects.toThrow();
});

test("the partner's page is read only over https, and never from a list (B18, T14)", async () => {
  type Body = Record<string, unknown>;
  const one = (examples("getPaymentAttempt") as Body[]).find((it) => it.state === "pending") as Body;
  expect(isPayment({ ...one, pay_url: "https://partenaire.example/p/1" })).toBe(true);
  for (const pay_url of ["http://partenaire.example/p/1", "javascript:alert(1)", "https://a b", "", 3])
    expect([pay_url, isPayment({ ...one, pay_url })]).toEqual([pay_url, false]);
  // Nor is one with somebody's name in it, nor any once the partner may have taken something (T35).
  const kept = async (more: Body) => {
    const body = { ...one, ...more };
    const send = () => Promise.resolve({ kind: "ok" as const, status: 200, body, serverTime: null });
    return (await paymentQuery(send, String(one.id))()).data.payUrl;
  };
  const pay_url = "https://partenaire.example/p/1?a=b@c";
  expect(await kept({ pay_url })).toBe(pay_url);
  expect(await kept({ pay_url: "https://awa:1234@partenaire.example/p/1" })).toBeNull();
  expect(await kept({ pay_url: "https://partenaire.example\\@autre.example/p/1" })).toBeNull();
  expect(await kept({ pay_url, state: "to_verify" })).toBeNull();
});

test("a reservation a plan made: sums that don't hold are refused, and the phone keeps none of its money (B22, B23; T9, T14, T39)", async () => {
  type Sale = Record<string, unknown> & { campaign?: Record<string, unknown> };
  const made = (examples("getReservation") as Sale[]).filter((one) => one.campaign !== undefined);
  expect(made.length).toBeGreaterThan(2);
  for (const one of made) expect(isReservation(one)).toBe(true);
  const due = made.find((one) => (one.amount_due_xof as number) > 0);
  if (!due) throw new Error("no example");
  const with_ = (more: Record<string, unknown>, fields: Record<string, unknown> = {}) => ({
    ...due,
    ...more,
    campaign: { ...due.campaign, ...fields },
  });
  for (const [bad, fields] of [
    // What's left is the final price less what was paid online: never another sum, nor nothing while it's to collect.
    [{ amount_due_xof: 0 }, {}],
    [{}, { paid_online_xof: 2_999 }],
    [{}, { final_xof: 12_000 }],
    [{ quantity: 2 }, {}],
    [{}, { late: undefined }],
    [{}, { simulated: "no" }],
    [{}, { ended_because: "dispute" }],
    // Without its payment, there's no way to its money.
    [{ payment_id: undefined }, {}],
  ] as const)
    expect([bad, fields, isReservation(with_(bad, fields))]).toEqual([bad, fields, false]);
  // One that says a plan made it, and nothing of the plan: never taken for an ordinary one, with a deadline that ends it.
  expect(isReservation({ ...due, campaign: undefined })).toBe(false);

  const read = async (body: Sale) =>
    (
      await reservationQuery(
        () => Promise.resolve({ kind: "ok", status: 200, body, serverTime: null }) as never,
        String(due.id),
      )()
    ).data?.plan;
  const plan = {
    paymentId: due.payment_id,
    finalPrice: 10_000,
    paidOnline: 3_000,
    simulated: true,
    late: false,
    ended: null,
  };
  expect(await read(with_({}, { buyers: "SENTINEL" }))).toEqual(plan);
  // Whether its money is the simulated partner's; not said, it's taken as if it were (T44).
  expect(await read(with_({}, { simulated: false }))).toEqual({ ...plan, simulated: false });
  expect(await read(with_({}, { simulated: undefined }))).toEqual(plan);
  const over = { state: "resolved", amount_due_xof: 0 };
  expect(await read(with_(over, { ended_because: "not_supplied" }))).toEqual({ ...plan, ended: "not_supplied" });
  // A reason this app doesn't know yet: it's over, and the page says no more.
  expect(await read(with_(over, { ended_because: "later_word" }))).toEqual(plan);

  const page = (examples("listMyReservations") as { items: Sale[] }[]).find(({ items }) =>
    items.some((one) => one.campaign !== undefined),
  );
  if (!page) throw new Error("no example");
  expect(isReservationPage(page)).toBe(true);
  const listed = await myReservationsQuery(
    () => Promise.resolve({ kind: "ok", status: 200, body: page, serverTime: null }) as never,
  )();
  const [kept] = listed.data.items.filter((one) => one.plan !== undefined);
  expect(kept?.plan).toEqual({ late: false, simulated: true });
  // The card says no sum of the plan's: one that doesn't hold is its own page's to refuse, never the whole list's.
  const wrong = (campaign: Record<string, unknown>) => ({
    ...page,
    items: page.items.map((one) => (one.campaign ? { ...one, campaign: { ...one.campaign, ...campaign } } : one)),
  });
  expect(isReservationPage(wrong({ paid_online_xof: 1 }))).toBe(true);
  expect(isReservationPage(wrong({ late: undefined }))).toBe(false);
  expect(isReservationPage(wrong({ simulated: 1 }))).toBe(false);
  expect(isReservationPage(wrong({ simulated: undefined }))).toBe(true);

  // Its purchase, for its receipt: the same sums, and a receipt that says them.
  const bought = (examples("getPurchase") as Sale[]).filter((one) => one.campaign !== undefined);
  expect(bought.length).toBeGreaterThan(0);
  for (const one of bought) {
    expect(isPurchase(one)).toBe(true);
    // Over without a handover, nothing is due and there's no receipt: no sum to hold it to.
    if (one.state === "ready" || one.receipt)
      expect(isPurchase({ ...one, campaign: { ...one.campaign, paid_online_xof: 1 } })).toBe(false);
  }
  type Receipt = { total_xof: number; paid_online_xof: number; paid_at_counter_xof: number };
  const handed = bought.find((one) => one.receipt) as (Sale & { receipt: Receipt }) | undefined;
  if (!handed) throw new Error("no example");
  const { total_xof, paid_online_xof, paid_at_counter_xof } = handed.receipt;
  for (const wrongSum of [
    { total_xof: total_xof + 1 },
    { paid_online_xof: paid_online_xof - 1 },
    { paid_at_counter_xof: paid_at_counter_xof + 1 },
    { outstanding_xof: 1 },
  ])
    expect(isPurchase({ ...handed, receipt: { ...handed.receipt, ...wrongSum } })).toBe(false);
  // Without its payment, there's no way to its money; and nothing is paid online but through a plan.
  expect(isPurchase({ ...handed, payment_id: undefined })).toBe(false);
  expect(isPurchase({ ...handed, campaign: undefined })).toBe(false);
});

test("a product's photos, on what's read about it alone: 1 to 5 in order, the first the main one; one that isn't a photo is refused (T71)", () => {
  type Read = { image?: unknown; variant?: { image?: unknown }; images?: { id: string }[] };
  const photographed = (operation: string) =>
    (examples(operation) as Read[]).filter((one) => (one.images?.length ?? 0) > 1);
  const refusesOthers = (guard: (value: unknown) => boolean, one: Read) => {
    expect(guard(one)).toBe(true);
    expect(guard({ ...one, images: undefined })).toBe(true);
    expect(guard({ ...one, images: "photos" })).toBe(false);
    expect(guard({ ...one, images: [...(one.images ?? []), { id: "img_1" }] })).toBe(false);
  };
  const [entry] = photographed("getCatalogEntry");
  const [prices] = photographed("compareDailyPrices");
  if (!entry || !prices) throw new Error("no example");
  expect(entry.images?.[0]).toEqual(entry.image);
  expect(prices.images?.[0]).toEqual(prices.variant?.image);
  refusesOthers(isCatalogEntry, entry);
  refusesOthers(isDailyPriceComparison, prices);
  // A plan's have no example of their own: the entry's, on each plan's.
  const plans = examples("getCampaign") as Read[];
  expect(plans.length).toBeGreaterThan(0);
  for (const plan of plans) refusesOthers(isCampaign, { ...plan, images: entry.images ?? [] });
});
