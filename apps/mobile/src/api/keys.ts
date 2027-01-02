// Every query's key starts with its kind, so the cache can find everything of one branch or merchant
// to remove it, and tell by the key's whole shape what it may keep on the phone (PERSISTED;
// src/api/cache.ts).
// Espace Pro's data is always under its branch or its merchant: `["branch", id, …]`,
// `["merchant", id, …]`.
export const keys = {
  me: () => ["me"] as const,
  /** The account's voice consent (slice 4; FQ96): memory only, never persisted (src/api/cache.ts). */
  voiceConsent: () => ["voiceConsent"] as const,
  pro: () => ["pro"] as const,
  localities: () => ["localities"] as const,
  zones: (localityId: string) => ["zones", localityId] as const,
  categories: () => ["categories"] as const,
  /** A guest's choices, read from the phone (src/prefs/guest.ts): already on it, never persisted. */
  guest: () => ["guest"] as const,
  branch: (branchId: string, ...rest: string[]) => ["branch", branchId, ...rest] as const,
  merchant: (merchantId: string, ...rest: string[]) => ["merchant", merchantId, ...rest] as const,
  /** One variant of the shared catalog, by its id (M11: a product counted from a link, and what a merged
   * one became): memory only. */
  variant: (variantId: string) => ["variant", variantId] as const,
  /** Catalog v2's variants a shop's words match, page after page (M07): kept in memory only. */
  entries: (words: string) => ["entries", words] as const,
  /** One catalog v2 variant (F06): memory only. */
  entry: (entryId: string) => ["entry", entryId] as const,
  /** Trouve-moi ça's catalog search (B05), by the buyer's words: kept in memory only. */
  findSearch: (words: string) => ["find-search", words] as const,
  /** A catalog family read with its models (B05 / Modèle à préciser): memory only. */
  family: (familyId: string) => ["family", familyId] as const,
  /** What shops list for a search (B05; ADR-094), by a mark of what it asks: what the buyer would pay is in no key
   * (T8). Memory only. */
  listed: (mark: string) => ["listed", mark] as const,
  /** One of them opened: its prices in its shop's zone, read again. Its own, apart from Le Prix du Jour's (T66), and in
   * memory only. */
  listedPrices: (variantId: string, zoneId: string) => ["listed-prices", variantId, zoneId] as const,
  /** Trouve-moi ça's draft, read from the phone (src/requests/draft.ts): never persisted. */
  findDraft: (tag: string) => ["find-draft", tag] as const,
  /** The entry a draft names, read again for the composer (B06): memory only. */
  composeEntry: (entryId: string) => ["compose-entry", entryId] as const,
  /** A category's attribute schema (B06): public, memory only. */
  categorySchema: (categoryId: string) => ["category-schema", categoryId] as const,
  /** Where the buyer's own photo upload stands (B06), by its id: memory only (T14). */
  myUpload: (uploadId: string) => ["my-upload", uploadId] as const,
  /** Part 4c (B07): how many branches a draft's terms reach now, by those terms (no budget, T8):
   * memory only, of the moment. */
  intentPreview: (terms: string) => ["intent-preview", terms] as const,
  /** The buyer's requests (B08), their fields whitelisted (src/api/intents.ts `ownIntent`): kept
   * on the phone for reading offline; no budget, no photo. */
  myIntents: () => ["my-intents"] as const,
  /** What's new on each of them (B08 / Nouvelle offre; src/api/news.ts `NewsKept`), as the list or a mark
   * last answered it: of the moment, memory only (T14). */
  requestNews: () => ["request-news"] as const,
  /** What was on the buyer's pages of one request, as the server was told (src/requests/seen.ts): ids and
   * versions, memory only, emptied with the cache at sign-out. */
  seen: (intentId: string) => ["seen", intentId] as const,
  /** One request of the buyer's (B08): its budget and signed photo URLs, memory only (T8, T14). */
  intent: (intentId: string) => ["intent", intentId] as const,
  /** Part 4d (B08): the buyer's suggestions of missing products, their fields whitelisted
   * (src/api/suggestions.ts `ownSuggestion`): kept on the phone for reading offline, each with the feature it was
   * made from; no details, no message. */
  mySuggestions: () => ["my-suggestions"] as const,
  /** One suggestion of the buyer's, with its exchanges and the catalog's entry: memory only. */
  suggestion: (suggestionId: string) => ["suggestion", suggestionId] as const,
  /** Since `app/st2a-frames-suggestions` (part 4's F40): an answer to that suggestion with no answer
   * back, its key, what it sent and its words, kept when its screen closes so the suggestion opened
   * again holds it under the same notice: memory only (not one of PERSISTED's shapes, T14), emptied
   * with the cache at sign-out. */
  suggestionAnswer: (suggestionId: string) => ["suggestion-answer", suggestionId] as const,
  /** Le Prix du Jour's « Proposer ce produit »: one sent with no answer seen, its key and what it sent, for
   * the same words typed again: memory only too, and never Trouve-moi ça's draft (T54, T66). */
  proposing: (feature: string) => ["proposing", feature] as const,
  /** Slice 6b (B09): a request's offers in one order, and one offer: their prices and the signed URLs
   * of their photos stay in memory only (T14, T71). */
  matches: (intentId: string, sort: string) => ["matches", intentId, sort] as const,
  /** Every order of one request's offers, to read them all again after a decline. */
  matchesOf: (intentId: string) => ["matches", intentId] as const,
  theirOffer: (offerId: string) => ["their-offer", offerId] as const,
  /** Slice 6c (B09): a private thread's messages as the buyer reads them, page by page: the buyer's
   * and the shop's own words, memory only (T10, T14). Espace Pro reads its side under its branch,
   * `branch(branchId, "thread", threadId)`, so it goes with the branch's access (`purgeLostAccess`). */
  thread: (threadId: string) => ["thread", threadId] as const,
  /** Part 6d, part 2 (B08): a request's threads as its buyer reads them (which branches it talks with,
   * and when): memory only, as a thread is (T14). Its own kind, so that cancelling a read of the
   * request (`keys.intent`) never cancels the list's. */
  intentThreads: (intentId: string) => ["intent-threads", intentId] as const,
  /** Part 6d: the messages of a thread this session reported, under the thread's own key (the
   * buyer's, or the branch's under its branch, so it goes with the access), and a request a shop
   * reported, under its lead's: ids only, memory only, never a reason, a note or a receipt (T14). */
  reported: (subject: readonly unknown[]) => [...subject, "reported"] as const,
  /** What shops say about their products (ADR-092): only the ids of those this session reported live under it. */
  shopDetails: () => ["shop-details"] as const,
  /** Slice 7a (B22): one of the buyer's reservations, its amounts, deadline and branch: memory only
   * (T14), never a code (T13). */
  reservation: (reservationId: string) => ["reservation", reservationId] as const,
  /** Every one of them read this session: a payment's page doesn't know which it paid for (Stage 6). */
  reservations: () => ["reservation"] as const,
  /** Slice 7a (B22): what reserving one offer would hold now (amounts, deadline, pickup), by the
   * terms read: memory only (T14). */
  reservationPreview: (terms: string) => ["reservation-preview", terms] as const,
  /** Slice 7b (B22 / Mes réservations, B04 / Retrait du jour): the buyer's reservations, their fields
   * whitelisted (src/api/reservations.ts `ownReservation`): kept on the phone for reading offline;
   * no code (T13), no pickup place; the product's catalog photo by its public derivatives alone
   * (ADR-046). */
  myReservations: () => ["my-reservations"] as const,
  /** Slice 8a (B23): the buyer's pickup code, read only on « Ma réservation » once the product and
   * the amount were checked: memory only, and removed as soon as the page closes (`gcTime: 0`; T13, FQ50). Its own kind,
   * so that reading a reservation again (`keys.reservation`) never reads or cancels the code. */
  pickupCode: (reservationId: string) => ["pickup-code", reservationId] as const,
  /** Slice 8c (a collected reservation, B24): the buyer's purchase, its receipt and review
   * (src/api/receipt.ts `ownPurchase`): memory only (T14). */
  purchase: (purchaseId: string) => ["purchase", purchaseId] as const,
  /** Slice 9 (B31): a branch's public storefront, by its public id: memory only. The page is public;
   * the list of the shops this buyer opened isn't, so no answer is kept on the phone. Its photos, public copies, go
   * through the phone's own image cache as every product's do, under addresses that name no shop; sign-out can't empty
   * it (docs/LIMITATIONS.md, 2026-12-29). */
  shop: (publicId: string) => ["shop", publicId] as const,
  /** « Les boutiques » (ADR-100): the shops of those zones: memory only. */
  shops: (zones: string) => ["shops", zones] as const,
  /** All of those, to read again. */
  anyShops: () => ["shops"] as const,
  /** What changed at the shops this buyer follows: memory only, as what they follow is. */
  shopNews: () => ["shop-news"] as const,
  /** The same branch's reviews, their own kind so that reading the page again never cancels them. */
  shopReviews: (publicId: string) => ["shop-reviews", publicId] as const,
  /** Slice 10 (B30): one of the buyer's support cases, and their list (src/api/support.ts): what they
   * wrote, and what was decided. Memory only (T14). */
  supportCase: (caseId: string) => ["support-case", caseId] as const,
  supportCases: () => ["support-cases"] as const,
  /** Slice 10 (F51's « garder le brouillon »): what was written about a reservation, a purchase or a
   * request, or about nothing in particular (""), and not sent, with its photo's upload, kept when the form
   * closes; and, about nothing in particular, the try whose answer isn't known: memory only, emptied with
   * the cache at sign-out. */
  caseDraft: (aboutId: string) => ["case-draft", aboutId] as const,
  /** What was written to one of a request's branches and not sent, or sent with no answer (src/requests/keptWords.ts):
   * memory only, emptied with the cache at sign-out. */
  threadDraft: (intentId: string, branchId: string) => ["thread-draft", intentId, branchId] as const,
  /** « Mon avis » as it was left, not published: its scores and words, and the try whose answer isn't
   * known: memory only, emptied with the cache at sign-out. */
  reviewDraft: (purchaseId: string) => ["review-draft", purchaseId] as const,
  /** Stage 3, slice 4a (B10): the packs Le Prix du Jour follows with their lowest price in some zones
   * (`zonesKey`): public, the same for everyone in those zones. */
  dailyPacks: (zones: string) => ["daily-packs", zones] as const,
  /** Slice 4b (B04): the first of them, for Accueil: a read of its own, so Home asks for little. */
  dailyHome: (zones: string) => ["daily-home", zones] as const,
  /** Slice 4a (B11): one pack's prices in some zones. */
  dailyPrices: (variantId: string, zones: string) => ["daily-prices", variantId, zones] as const,
  /** Slice 5 (B12, B08): the prices the buyer asked for, with the shops' private answers: memory only (T11,
   * T14), read again together after a request. Whether there are any and how many answers hold (Recherches,
   * Accueil), the list, a pack's (B11) and one with its answers. */
  asked: () => ["asked"] as const,
  askedCount: () => ["asked", "count"] as const,
  askedList: () => ["asked", "list"] as const,
  askedPack: (variantId: string) => ["asked", "pack", variantId] as const,
  askedOne: (inquiryId: string) => ["asked", "one", inquiryId] as const,
  /** How many shops a request for a pack would reach in some zones (B11): memory only. */
  askedShops: (variantId: string, zones: string) => ["asked-shops", variantId, zones] as const,
  /** Slice 8 (B25): the buyer's price alerts, all in one read, with their targets: memory only (T8, T14). */
  alerts: () => ["alerts"] as const,
  /** Slice 9 (B26): what the buyer keeps, whether they keep anything, and whether they keep one pack or one
   * shop; and (B27) what they saved. What someone keeps, buys and pays is theirs: memory only (T14). */
  favourites: () => ["favourites"] as const,
  favouriteList: () => ["favourites", "list"] as const,
  anyFavourite: () => ["favourites", "any"] as const,
  favouriteOf: (type: "pack" | "shop", id: string) => ["favourites", "of", type, id] as const,
  savings: () => ["savings", "list"] as const,
  savedTotal: () => ["savings", "total"] as const,
  /** Stage 4, slice 2 (B28, B04 / Paiement en attente): the buyer's payments, whether there's any, those being
   * checked (Accueil), and one with its sums and refunds: memory only (T14). */
  payments: () => ["payments"] as const,
  paymentList: () => ["payments", "list"] as const,
  anyPayment: () => ["payments", "any"] as const,
  paymentsChecked: () => ["payments", "checked"] as const,
  payment: (paymentId: string) => ["payments", "one", paymentId] as const,
  /** What finds those being checked again without a connection (src/api/payments.ts `Unsettled`): kept on the
   * phone (ux §26; T52). */
  unsettledPayments: () => ["unsettled-payments"] as const,
  /** Stage 6, slice 2 (B15, B16): the Plans d'offre of some zones (`zonesKey`), and one: what anyone reads. */
  plans: (zones: string) => ["plans", zones] as const,
  plan: (planId: string) => ["plan", planId] as const,
  /** Slice 5 (B04, B15): the plans the buyer takes part in that aren't decided yet. */
  myPlans: () => ["my-plans"] as const,
  /** Stage 7 (B15, B33, B34): the Plans d'achat of some zones, those the buyer started or joined, and one with its
   * shops' offers. */
  buyingPlans: (zones: string) => ["buying-plans", zones] as const,
  myBuyingPlans: () => ["my-buying-plans"] as const,
  buyingPlan: (planId: string) => ["buying-plan", planId] as const,
  buyingSeen: () => ["buying-seen"] as const,
  /** Slice 4 (B32): the open plans for one product in some zones, « Un plan existe déjà »: what anyone reads, memory only. */
  buyingLike: (entryId: string, zones: string) => ["buying-like", entryId, zones] as const,
  /** The Plan d'achat being written and not published yet (src/plans/buyingDraft.ts). */
  buyingDraft: () => ["buying-draft"] as const,
  /** Slice 3 (B17): what joining one commits to, for this buyer: in memory while its page is open. */
  placeQuote: (planId: string, quantity: number) => ["place-quote", planId, quantity] as const,
  /** An upload's ticket holds its signed URL: never persisted (T14). */
  upload: (uploadId: string) => ["upload", uploadId] as const,
};

/** Those of the phone's copies that hold prices, each counting 24 hours at most (T2): their age matters, so
 * src/api/cache.ts drops one it can't tell the age of. A new read of prices is added here. */
export const PERSISTED_PRICES: readonly (readonly string[])[] = [
  // Stage 3, slice 3 (M08): the branch's price list, read offline with the time of its last refresh; its
  // fields whitelisted (src/api/prices.ts `ownPrice`): the product with its catalog photo, the amount the shop last said, its
  // end, and why buyers don't see it. Whether one still counts is judged again when it's read (T2).
  ["branch", "*", "prices"],
  // Mes produits (M07; ADR-089): the branch's products, each with its price for whoever may give one, and its count,
  // read offline with the time of their last refresh; their fields whitelisted (src/api/products.ts `listedProduct`).
  ["branch", "*", "products"],
  // Slices 4a and 4b (B04, B10, B11): Le Prix du Jour's packs and a pack's prices, read offline with the
  // time of their last refresh (ux §08), their fields whitelisted (src/api/daily.ts): what anyone reads in
  // those zones, never a private answer (T11). A price past its last instant leaves whatever the copy
  // says (T2).
  ["daily-packs", "*"],
  ["daily-home", "*"],
  ["daily-prices", "*", "*"],
  // Stage 6, slice 2 (B15, B16): the Plans d'offre of some zones and those opened, read offline with the time of
  // their last refresh (T52), their fields whitelisted (src/api/plans.ts): of a buyer's place, where it
  // stands alone (`keptPlan`; T14). One past its end
  // takes nobody whatever the copy says (T1).
  ["plans", "*"],
  ["plan", "*"],
  // Slice 5 (B04, B15): the running plans the buyer takes part in, read offline: each as anyone reads it in a list, and
  // where their place stands alone (`MyPlan`): no payment, no amount paid (T14).
  ["my-plans"],
  // Stage 7 (B15, B33, B34): the Plans d'achat of some zones, the buyer's own and those opened, read offline with the time of
  // their last refresh (T52), their fields whitelisted (src/api/buyingPlans.ts). Of the buyer: whether they started or
  // joined it, their zones for it, and that they take part in one of its offers; no payment, no amount paid (T14).
  ["buying-plans", "*"],
  ["my-buying-plans"],
  ["buying-plan", "*"],
  // Until when they've seen the shops' answers to each of theirs (src/plans/answered.ts): plan ids and the server's times.
  ["buying-seen"],
];

/** The prices asked of a branch (M09) are under it, `["branch", id, "asked"]`, and one pack's
 * `["branch", id, "asked", variantId]`, with what the shop answered one buyer alone: memory only (T11). */

/** The queries kept on the phone for reading offline (T52), by the whole shape of their key, "*"
 * standing for one id: the account's own profile and Espace Pro access, the market's lists, and an
 * owner's own merchant and branch as M02 and M01 / Dossier incomplet read them (slice 5: the
 * verification's status, Studio's reason to the owner). Staff never read the merchant; the branch, whose
 * copy says its address, its hours and where its own check stands, never why, is read by whoever works
 * there. cache.ts drops both when the access goes.
 * Nothing else is saved, whatever its kind: an Espace Pro list under a branch or a merchant is added
 * here by its own slice, by its full shape (slice 6's `["branch", "*", "stock"]`), with its screen and a test,
 * never as a whole kind; never an upload's signed URL, a document, a code, a token or a thread
 * (T13, T14). tests/api-cache.test.ts lists them. */
export const PERSISTED: readonly (readonly string[])[] = [
  ["me"],
  ["pro"],
  ["localities"],
  ["zones", "*"],
  ["categories"],
  ["merchant", "*"],
  ["branch", "*"],
  // Slice 6 (M07, M11): the branch's stock lines and each line's history (by variant and condition,
  // ADR-052), read offline with the time of their last refresh.
  ["branch", "*", "stock"],
  ["branch", "*", "movements", "*", "*"],
  // Slice 3b (M07): the branch's proposals that Mes produits lists (`listedOf`), for its cards offline;
  // their fields whitelisted and their photos by id alone (src/api/proposals.ts `ownProposal`). One read
  // alone (`["merchant", id, "proposal", id]`) stays in memory.
  ["branch", "*", "proposals"],
  // Part 4c (B08): the buyer's requests, read offline with the time of their last refresh; their
  // fields whitelisted (src/api/intents.ts `ownIntent`): no budget, no photo (T8, T14).
  ["my-intents"],
  // Part 4d (B08): the buyer's suggestions, read offline with the time of their last refresh; their
  // fields whitelisted (src/api/suggestions.ts `ownSuggestion`): the product's name and brand, the
  // status and times, never the details or a message.
  ["my-suggestions"],
  // Slice 5 (M05): the branch's leads, read offline with the time of their last refresh; their
  // fields whitelisted (src/api/leads.ts `ownLead`): no budget, buyer name or phone (T8), no
  // reference photo (T14). Each answer replaces the copy (T65). One lead
  // (`["branch", id, "lead", id]`) and the branch's offer (`["branch", id, "offer", id]`) stay in
  // memory.
  ["branch", "*", "leads"],
  // Stage 7, slice 6 (Accueil): the Plans d'achat this branch could answer, with how many people and never one of them
  // but the first name its creator agreed to show (src/api/branchWanted.ts).
  ["branch", "*", "wanteds"],
  // Slice 7b (B22 / Mes réservations, B04 / Retrait du jour): the buyer's reservations, read offline
  // with the time of their last refresh, so a pickup due today shows without a connection; their
  // fields whitelisted (src/api/reservations.ts `ownReservation`): the reference, state, branch,
  // title, quantity, amount due, deadline and when it ended, and since the api lane's PR #184 the
  // product's condition and catalog photo (the variant's id, title and public image, ADR-046), and
  // with one a plan made whether its last day has passed and its money is simulated (T44), never
  // a code (T13). One reservation read alone
  // (`["reservation", id]`) stays in memory.
  ["my-reservations"],
  // Slice 7c (M12): the branch's reservations, so the counter reads them offline with the time of
  // their last refresh; their fields whitelisted (src/api/reservations.ts `shopReservation`): the
  // reference, state, variant, condition, quantity, amount, deadline and, since slice 8b, the
  // purchase's id (M12's reserved card opens M17), and with one a plan made whether its last day has
  // passed and its money is simulated (T44), and since Stage 6 its product's catalog photo: one public
  // address with its words, kind and shape (src/api/products.ts `soldCard`), as Mes réservations keeps it. Never a
  // code, a buyer's name or phone (T13). Under the branch, they go with its access.
  ["branch", "*", "reservations"],
  // Slice 8d (M04): the branch's counts, so Accueil reads offline with the time of its last refresh:
  // numbers and that time alone (src/api/dashboard.ts `shopCounts`). Shown only for a right held now
  // (src/pro/homeWords.ts `todosOf`, T20).
  ["branch", "*", "dashboard"],
  // Stage 4, slice 2 (B28): of each payment being checked, its id, its reference and whether it's a simulation, so
  // the buyer finds it again without a connection and never pays twice (ux §26; T33). No amount, shop or product;
  // it goes once the server says what became of the payment, and at sign-out.
  ["unsettled-payments"],
  // Stage 7, slice 4 (B32): the Plan d'achat being written (src/plans/buyingDraft.ts `BuyingDraft`): what everyone will read
  // once it's published, and the key it was last sent under. It goes once published, and at sign-out.
  ["buying-draft"],
  ...PERSISTED_PRICES,
];

const hasShape = (shapes: readonly (readonly string[])[], key: readonly unknown[]): boolean =>
  shapes.some(
    (shape) =>
      shape.length === key.length &&
      shape.every((part, index) => {
        const segment = key[index];
        return typeof segment === "string" && segment !== "" && (part === "*" || part === segment);
      }),
  );

/** Whether a query's key is one of PERSISTED's shapes, segment for segment. */
export const isPersistedKey = (key: readonly unknown[]): boolean => hasShape(PERSISTED, key);
/** Whether it's one of the prices kept. */
export const isPersistedPriceKey = (key: readonly unknown[]): boolean => hasShape(PERSISTED_PRICES, key);
