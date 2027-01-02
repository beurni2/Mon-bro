// What each Lab state renders (states.json lists them for the `app` workflow; registry.test.ts
// keeps the two in step). Screens get the fixtures as props and inert callbacks: the Lab shows
// states, it doesn't run flows. A "-bas" state is its screen opened at the foot of its body, as the
// `app` workflow shoots only the first 844 points.
import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";

import { tb, tp } from "../copy/index.ts";
import { buyerTabs, proTabs } from "../nav/tabs.ts";
import { Home } from "../screens/Home.tsx";
import { LostNumber } from "../screens/LostNumber.tsx";
import { Me, type MeProps } from "../screens/Me.tsx";
import { MyCases, type MyCasesProps } from "../screens/MyCases.tsx";
import type { HomePlansProps } from "../screens/MyPlans.tsx";
import { MyReservations } from "../screens/MyReservations.tsx";
import { ShopPlanPage, type ShopPlanPageProps } from "../screens/ShopPlan.tsx";
import { ReleasedReservation, Sales, type SalesFound } from "../screens/ShopReservations.tsx";
import {
  CannotSupply,
  HandoverForm,
  HandoverOver,
  HandoverToRead,
  PlanSalesList,
  HandoverMissing,
  HandoverReceipt,
  HandoverSuspended,
  HandoverUnconfirmed,
} from "../screens/Counter.tsx";
import {
  GuestZones,
  LeaveQuestion,
  Overview,
  Recovery,
  type OverviewProps,
  type ZonesEditor,
} from "../screens/MyPreferences.tsx";
import { Join, type JoinProps } from "../screens/Join.tsx";
import type { LeaveProps } from "../screens/Leave.tsx";
import { PlanZones, type PlanZonesProps } from "../screens/PlanZones.tsx";
import { PlanPage, PlanTerms, type PlanPageProps } from "../screens/Plan.tsx";
import { Plans, type BuyingSide, type PlansProps } from "../screens/Plans.tsx";
import { BuyingPlanPage, type BuyingPlanPageProps } from "../screens/BuyingPlan.tsx";
import type { TheirWanted } from "../api/buyingPlans.ts";
import { wantedLineOf, wantedViewOf, zoneAsked, zonesViewOf } from "../plans/buyingWords.ts";
import {
  InactiveStep,
  InterestsStep,
  NameStep,
  RestoredStep,
  ZonesStep,
  type ZonesStepProps,
} from "../screens/Preferences.tsx";
import { AddressCheck, type OpenCheck } from "../screens/AddressCheck.tsx";
import { Audience, QrCode, type AudienceProps } from "../screens/Audience.tsx";
import { AccessDenied, SwitchBranch, type KeepQuestion } from "../screens/Branches.tsx";
import { requestsOf } from "../pro/requestWords.ts";
import { ProHeader, ProNoShop, ProWaiting, type NoShop } from "../screens/Pro.tsx";
import { CounterDashboard, Dashboard, type RequestsProps } from "../screens/ProHome.tsx";
import { ShopWantedPage, type ShopWantedPageProps } from "../screens/ShopWanted.tsx";
import type { ShopWanted } from "../api/branchWanted.ts";
import { firstChoice, wantedCardsOf, wantedPageOf } from "../pro/wantedWords.ts";
import { BranchStep, BusinessStep, File, type HoursEditor } from "../screens/Register.tsx";
import type { PhotoCardProps } from "../screens/Attachments.tsx";
import { ShopMenu, type ShopMenuProps } from "../screens/ShopMenu.tsx";
import { Verification, type ResendProps } from "../screens/Verification.tsx";
import type { BranchAccess } from "../pro/context.tsx";
import { tabOpens } from "../pro/ProTabBar.tsx";
import { capabilityWords, hoursLine, memberName, notGrantedWords, periodsFor, rolesLine } from "../pro/words.ts";
import { Searches, type SearchesProps } from "../screens/Searches.tsx";
import {
  ContactWarning,
  CountStop,
  Published,
  PublishStop,
  retried,
  ZonesForm,
  type Count,
  type PublishStopped,
} from "../screens/Publish.tsx";
import {
  AskForm,
  ListedOne,
  ListedPage,
  SentPage,
  type AskFormProps,
  type ListedPageProps,
  type ListedStopped,
  type ListedOneProps,
} from "../screens/Listed.tsx";
import {
  askedOf,
  listedViewOf,
  missingOf,
  movedOf,
  requestViewOf,
  sentLine,
  totalFor,
  type Reached,
} from "../requests/listedWords.ts";
import { confirmedWhen } from "../daily/dayWords.ts";
import { formatAmount, spokenAmount } from "@monbro/domain/format";
import { AddZones, ManageAsk, type AddZonesProps, type RequestManage } from "../screens/Manage.tsx";
import { EditBlocked, EditDoneScreen, EditLeave, EditReview, type EditReviewProps } from "../screens/Edit.tsx";
import { changeOf } from "../requests/edit.ts";
import { budgetGrouped, wantedProduct, type ComposeProduct, type Terms } from "../requests/terms.ts";
import { Request, RequestWaiting } from "../screens/Request.tsx";
import {
  CompareOffers,
  itemPhotoWords,
  TheirOfferPage,
  type CompareProps,
  type TheirOfferProps,
} from "../screens/Compare.tsx";
import { ReservationPage, ReservationReview } from "../screens/Reservation.tsx";
import type { CodeProps } from "../screens/Pickup.tsx";
import { codeSpoken, kindOf, refreshedOf, reservationViewOf, type Refund } from "../requests/pickupWords.ts";
import { ReceiptPage, ReviewPage, type PurchaseRead, type ReviewFormProps } from "../screens/Receipt.tsx";
import { ShopPage, type ShopPageProps } from "../screens/Shop.tsx";
import type { PriceAlert } from "../api/alerts.ts";
import { REASON_LENGTH, type CounterPurchase } from "../api/purchases.ts";
import { AlertPage, AlertsPage, type AlertPageProps, type AlertsPageProps } from "../screens/Alerts.tsx";
import { AskedListPage, AskedPage } from "../screens/Asked.tsx";
import { DayList, DayPrices, type DayListProps, type DayPricesProps } from "../screens/Daily.tsx";
import type { DayHelp } from "../screens/DayGuided.tsx";
import type { DayComparison } from "../api/daily.ts";
import type { AskedDetail } from "../api/inquiries.ts";
import { alertsLine, alertViewOf, lowestLine } from "../daily/alertWords.ts";
import { favouriteViewOf, savingViewOf, totalOf, type KeptPack } from "../saved/savedWords.ts";
import type { Saving } from "../api/saved.ts";
import type { ShopCard, ShopNews } from "../api/shops.ts";
import type { HomeShopsProps } from "../screens/HomeShops.tsx";
import { MyShopsPage, type MyShopsPageProps } from "../screens/MyShops.tsx";
import type { StopFollowingProps } from "../screens/ShopRows.tsx";
import { ShopsPage, type ShopsPageProps } from "../screens/Shops.tsx";
import { newsViewOf } from "../shops/newsWords.ts";
import { shopLine, type ShopRowView } from "../shops/shopsWords.ts";
import type { HeartProps } from "../screens/Heart.tsx";
import { FavouritesPage, SavingsPage, type FavouritesPageProps } from "../screens/Saved.tsx";
import type { PaymentLine, PaymentProblem, TheirPayment } from "../api/payments.ts";
import type { MyPurchase } from "../api/receipt.ts";
import { holdsHandover } from "../api/payments.ts";
import type { AccountView } from "../api/payoutAccount.ts";
import type { ShopCase, ShopCaseSummary } from "../api/shopCases.ts";
import type { BlockedMoney, ShopMoney } from "../api/shopMoney.ts";
import {
  keptCardOf,
  paymentCardOf,
  paymentLineOf,
  paymentViewOf,
  referenceRow,
  type PaymentCardView,
} from "../payments/paymentWords.ts";
import { joinViewOf, leftSaid, unpaidSaid, type Wanted } from "../plans/joinWords.ts";
import { homePlanOf, myPlanOf, planLineOf, planTermsOf, planViewOf } from "../plans/planWords.ts";
import type { PlaceQuote } from "../api/joining.ts";
import type { TheirPlan } from "../api/plans.ts";
import { PaymentPage, PaymentsPage, type PaymentPageProps, type PaymentsPageProps } from "../screens/Payments.tsx";
import { askedRowOf, askedViewOf, askWordsOf } from "../daily/askWords.ts";
import { findPacks, homePackViewOf, pricesViewOf, zonesText } from "../daily/dayWords.ts";
import { receiptViewOf } from "../requests/receiptWords.ts";
import { reviewViewOf, shopViewOf } from "../requests/shopWords.ts";
import {
  CaseForm,
  CasePage,
  PhotoPending,
  type AddingProps,
  type CaseFormProps,
  type CasePageProps,
  type EvidenceProps,
} from "../screens/Support.tsx";
import {
  caseLineOf,
  caseListOf,
  caseViewOf,
  intentAbout,
  openedOnOf,
  paymentAbout,
  problemChoices,
  purchaseAbout,
  reservationAbout,
} from "../requests/supportWords.ts";
import type { OwnCase } from "../api/support.ts";
import { changedOf, reviewOf, stockOf } from "../requests/ReserveFlow.tsx";
import {
  priceChangedOf,
  priceEndingWords,
  priceQuantity,
  acceptOf,
  priceReviewOf,
  quantityIn,
  type Priced,
} from "../daily/ReservePriceFlow.tsx";
import { dueToday, productOf, reservationCardOf, splitReservations } from "../requests/reservationWords.ts";
import { releasedOf, salesFound, salesOf, shopCardOf, type SalesView } from "../pro/reservationWords.ts";
import type { ShopCounts } from "../api/dashboard.ts";
import { todosOf } from "../pro/homeWords.ts";
import { accountPageOf } from "../pro/accountWords.ts";
import { caseListOf as shopCaseListOf, newCaseOf, shopCaseViewOf, type NewCaseView } from "../pro/caseWords.ts";
import { blockedViewOf, moneyViewOf } from "../pro/moneyWords.ts";
import {
  cannotOf,
  handoverOf,
  lastTryOf,
  orderOf,
  overOf,
  planCardsOf,
  receiptOf,
  tooManyOf,
} from "../pro/counterWords.ts";
import { ThreadScreen, type ComposerView, type ThreadProps } from "../screens/Thread.tsx";
import {
  buyerCard,
  buyerLine,
  buyerMessages,
  buyerReportWords,
  byLastMessage,
  compareLabel,
  conversationRow,
  requestCard,
  waitingOf,
} from "../requests/threadWords.ts";
import {
  detailsReportView,
  reportView,
  requestReportView,
  type ReportFlow,
  type ReportWords,
} from "../requests/reportFlow.ts";
import { leadThreadCard, proCard, proMessages, proReportWords } from "../pro/threadWords.ts";
import { seemsToHoldContact } from "../requests/contact.ts";
import type { ReportReason, ThreadLine } from "../api/threads.ts";
import { productLine } from "../requests/termWords.ts";
import { buyingReportWords, detailsReportWords } from "../requests/detailsReport.ts";
import { compareOf, isHistory, place, stateAt, type RequestFacts } from "../requests/matchWords.ts";
import type { TheirOffer } from "../api/matches.ts";
import type { PublicReview, Shop } from "../api/storefront.ts";
import type { IntentBody } from "../api/shapes.ts";
import { ComposeForm, ComposeWaiting, type ComposeFormProps, type ComposeStopped } from "../screens/Compose.tsx";
import { FindFamily, FindResults, photosWords, shownPhotos, type FindResultsProps } from "../screens/Find.tsx";
import type { BuyerEntry } from "../api/requests.ts";
import {
  CreateExists,
  CreateFind,
  CreateForm,
  CreateZones,
  NO_ERRORS,
  type CreateFormProps,
} from "../screens/CreatePlan.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { FindGuided, type GuidedView, type TapStop } from "../screens/Guided.tsx";
import { FindVoice, proVoice, VoiceConsentCard, type FindVoiceProps, type VoiceSlot } from "../screens/Voice.tsx";
import { ProGuidedSearch, proVoiceFrame } from "../screens/ProGuided.tsx";
import {
  SuggestContact,
  SuggestForm,
  SuggestionView,
  SuggestionWaiting,
  SuggestSent,
  type SuggestFormProps,
  type SuggestStopped,
  type SuggestionShown,
  type SuggestionViewProps,
} from "../screens/Suggest.tsx";
import { draftShown, suggestionCardOf } from "../requests/SuggestFlow.tsx";
import {
  ProposalAsked,
  ProposalForm,
  ProposalSent,
  ProposalView,
  ProposalWithdraw,
  whenOf,
} from "../screens/Proposals.tsx";
import type { OwnProposal } from "../api/proposals.ts";
import {
  exchangesOf,
  pendingOf,
  proposalCard,
  proposalViewOf,
  proposedName,
  type ProposalActions,
  type RegistrationShown,
  type VariantShown,
} from "../pro/proposalWords.ts";
import {
  FindProduct,
  MyProducts,
  ProductPage,
  type MyProductsProps,
  type ProductPageProps,
} from "../screens/MyProducts.tsx";
import { LONG, ProductChange } from "../screens/Products.tsx";
import { foundLine, shelfLine } from "../pro/shelfWords.ts";
import type { AskedPack } from "../api/branch-inquiries.ts";
import type { OwnPrice } from "../api/prices.ts";
import { BlockedPage, MoneyPage } from "../screens/Money.tsx";
import { CasesPage, NewCasePage, ShopCasePage, type AnsweringProps } from "../screens/ShopCases.tsx";
import { AccountCode, AccountNumber, AccountPage } from "../screens/PayoutAccount.tsx";
import { Prices, type PriceLineView } from "../screens/Prices.tsx";
import {
  confirmWord,
  hiddenTitle,
  mayTick,
  preselected,
  priceLineOf,
  resultWords,
  untilWords,
  wayOf,
} from "../pro/priceWords.ts";
import {
  AllocationRefused,
  StockCount,
  StockGap,
  StockHistory,
  StockList,
  type StockLineItem,
} from "../screens/Stock.tsx";
import { StorefrontFiche, StorefrontHours, StorefrontPreview } from "../screens/Storefront.tsx";
import {
  StaffInvitation,
  StaffInvite,
  StaffInviteSent,
  StaffMember,
  StaffRevokeAsk,
  StaffRevoked,
  StaffTeam,
} from "../screens/Staff.tsx";
import { audienceViewOf } from "../pro/audienceWords.ts";
import { groupsOf, hoursLines } from "../pro/hours.ts";
import { grouped } from "../pro/catalogWords.ts";
import { historyOf } from "../pro/stockHistory.ts";
import { lackingOf } from "../pro/ShopFlow.tsx";
import { stockItems } from "../pro/StockFlow.tsx";
import type { OwnLine } from "../api/catalog.ts";
import { shopSays } from "../requests/shopSays.ts";
import type { OwnDetailsView } from "../screens/OwnDetails.tsx";
import type { OwnPhotosView } from "../screens/OwnPhotos.tsx";
import type { VoiceNoteView } from "../ui/VoiceNote.tsx";
import { SignInCode, type SignInCodeProps } from "../screens/SignInCode.tsx";
import { SignInNumber, type SignInNumberProps } from "../screens/SignInNumber.tsx";
import { Welcome } from "../screens/Welcome.tsx";
import { OpensAtAnchor, OpensAtEnd } from "../ui/Screen.tsx";
import { Segment } from "../ui/Segment.tsx";
import { TabBarView } from "../ui/TabBar.tsx";
import { OpenPhoto } from "../ui/CatalogPhotos.tsx";
import { WholePhoto } from "../ui/PrivatePhoto.tsx";
import { AfterPress } from "./AfterPress.tsx";
import { ComponentsSheet } from "./ComponentsSheet.tsx";
import {
  fixtures,
  labCatalog,
  labCompare,
  labPhoto,
  labPhotos,
  labDayReserve,
  labReserve,
  labPickup,
  labPlanPickup,
  labPlanReceipt,
  labReceipt,
  labShop,
  labSupport,
  labMyReservations,
  labShopReservations,
  labCounter,
  labDashboard,
  labAlerts,
  labAccount,
  labMoney,
  labPaymentCases,
  labPayments,
  labEditor,
  labShopPlans,
  labPlans,
  labShopWanted,
  labWanted,
  labQuotes,
  labSaved,
  labShopCases,
  labAsk,
  labAsked,
  labAudience,
  labDay,
  labShopPrices,
  labShops,
  labShopWithPlans,
  labPrices,
  labThread,
  labCompose,
  labFind,
  labGuide,
  labLeads,
  labMerchant,
  labListed,
  labMine,
  labOffers,
  labPlanSales,
  labOfferGuide,
  labProducts,
  labProposals,
  labPublish,
  labServerTime,
  labSuggest,
  labPlanStock,
  labUncovered,
} from "../../fixtures/lab.ts";
import { cardOf } from "../pro/ProductsFlow.tsx";
import { askerLineOf, heldBy, minesOf, retailOf, sentLineOf, waitingOf as askersWaiting } from "../pro/askedWords.ts";
import {
  toAdd,
  conversable,
  leadPageOf,
  leadReportWords,
  reportable,
  shortCardOf,
  unlisted,
} from "../pro/leadWords.ts";
import { AskedPrice, PublishPrice, type AskedNotice } from "../screens/AskedPrices.tsx";
import type { IntentReportReason, LeadDetail, OwnLead, OwnOffer } from "../api/leads.ts";
import { MOST_AT_A_PRICE, type ShopReservation, type TheirReservation } from "../api/reservations.ts";
import { buyerPhotoWords, Lead } from "../screens/Leads.tsx";
import {
  CURRENCY,
  OfferCompose,
  OfferPage,
  OfferSending,
  AnswersList,
  OffersList,
  type ComposeGuide,
  type OfferErrors,
  type OfferFields,
} from "../screens/Offers.tsx";
import { OfferDescribe, OfferExplain } from "../screens/OfferGuide.tsx";
import { PlanDescribe, type PlanDescribeProps } from "../screens/PlanDescribe.tsx";
import { fillOf, saidOn } from "../pro/planSaid.ts";
import { describeCardOf, explainOf, proposalsOf, proposedViewOf, waitingWords } from "../pro/offerGuided.ts";
import {
  checkOffer,
  composeOf,
  newFields,
  offerListCardOf,
  offerPageOf,
  photoItem,
  sentCardOf,
  warrantyChoices,
} from "../pro/offerWords.ts";
import type { PlanCheck, PlanEdition, PlanProblem, ShopPlan } from "../api/branchPlans.ts";
import { editionView, heldView, publishedView, sum } from "../pro/planEdition.ts";
import { shopPlanLineOf, shopPlanViewOf } from "../pro/shopPlanWords.ts";
import {
  depositWords,
  collectWords,
  endDays,
  errorsOf,
  firstDays,
  lastDays,
  NEW_PLAN,
  pickupOf,
  type PlanFields,
} from "../pro/planForm.ts";
import {
  PlanPieces,
  PlanProducts,
  PlanPublish,
  PlanPublished,
  PlanWaits,
  type PlanPiecesProps,
  type PlanPublishProps,
  type PlanWaitsProps,
} from "../screens/PlanEditor.tsx";
import { conditionWord, exactLine } from "../pro/productWords.ts";
import { isLocal } from "../session/address.ts";
import { API_URL, DEV_API_URL } from "../session/api.ts";
import states from "./states.json";

const noop = () => undefined;
/** The fixtures' "now" (2 December at 08:40), as the time of a failed try ("Dernier essai"). */
const triedAt = Date.parse(labServerTime);

/** `as`: what the person holds at the shop, for a page only their tabs lead to; else all of them. */
function WithTabs({
  children,
  active,
  pro,
  as,
}: {
  children: ReactNode;
  active: string;
  pro?: boolean;
  as?: BranchAccess["capabilities"];
}) {
  return (
    <View style={{ flex: 1 }}>
      {children}
      <TabBarView
        items={pro ? proTabs((tab) => tabOpens(tab, as ? { capabilities: as } : null)) : buyerTabs()}
        active={active}
        onSelect={noop}
      />
    </View>
  );
}

const code = (props: Partial<SignInCodeProps>) => (
  <SignInCode
    suffix={fixtures.phoneSuffix}
    code=""
    busy={false}
    error={null}
    waitLeft={0}
    resending={false}
    resendIn={0}
    resumed={false}
    onCode={noop}
    onSubmit={noop}
    onResend={noop}
    onChangeNumber={noop}
    onHelp={noop}
    autoFocus={false}
    {...props}
  />
);

const number = (props: Partial<SignInNumberProps>) => (
  <SignInNumber
    phone={fixtures.phone}
    busy={false}
    error={null}
    waitLeft={0}
    onPhone={noop}
    onSubmit={noop}
    onBack={noop}
    onLost={noop}
    onTerms={noop}
    onPrivacy={noop}
    {...props}
  />
);

const labHomePacks = labDay.packs.slice(0, 3).map((one) => homePackViewOf(one, Date.parse(labDay.now)));
/** Accueil's Prix du Jour: handoff 6's rice and oil, and a third (B04; ADR-086). */
const homePrices = (
  said: ComponentProps<typeof Home>["prices"]["said"] = {
    kind: "packs",
    packs: labHomePacks,
    older: false,
  },
): ComponentProps<typeof Home>["prices"] => ({
  said,
  onRetry: null,
  onCompare: noop,
  onOpen: noop,
  onZones: noop,
});
const home = (more: Partial<ComponentProps<typeof Home>> = {}) => (
  <WithTabs active="accueil">
    <Home
      name={fixtures.name}
      zones={fixtures.zones}
      onZones={noop}
      onFind={noop}
      shops={homeShops([])}
      prices={homePrices()}
      {...more}
    />
  </WithTabs>
);

const welcome = (variant: "new" | "returning" | "link") => (
  <Welcome variant={variant} choices={fixtures.guestChoices} link={fixtures.link} onSignIn={noop} onBrowse={noop} />
);

const atEnd = (state: ReactNode) => <OpensAtEnd.Provider value>{state}</OpensAtEnd.Provider>;

/** A state whose subject sits in the middle of a long body, opened at it (`OpensAtAnchor`). */
const atAnchor = (state: ReactNode) => <OpensAtAnchor.Provider value>{state}</OpensAtAnchor.Provider>;

/** B03 for Ben in Ouagadougou, as handoff 1's F10 to F15 draw it: Gounghin, Pissy and Patte d'Oie
 * ticked (F11), Électronique among the interests (F12). */
const [ouagadougou, bobo] = fixtures.cities;
const benZones = ["zone_gounghin", "zone_pissy", "zone_patte_doie"];
const zonesStep = (props: Partial<ZonesStepProps>) => (
  <ZonesStep
    onBack={noop}
    city={ouagadougou.name}
    zones={fixtures.cityZones}
    shown={fixtures.cityZones}
    selected={benZones}
    onToggle={noop}
    onAll={noop}
    search=""
    onSearch={noop}
    none={false}
    busy={false}
    onSave={noop}
    {...props}
  />
);

/** Mes préférences for Ben, as handoff 1's F16 and F17 draw it: Ouagadougou, Gounghin, Pissy and
 * Patte d'Oie, Ouaga 2000 the zone F17 adds. */
const editor = (selected: readonly string[]): ZonesEditor => ({
  cities: fixtures.cities.filter((one) => one.active),
  city: ouagadougou,
  open: false,
  onOpen: noop,
  onCity: noop,
  zones: fixtures.cityZones,
  shown: fixtures.cityZones,
  selected,
  onToggle: noop,
  onAll: noop,
  search: "",
  onSearch: noop,
  cityClosed: false,
  noCity: false,
  none: false,
});
const withOuaga2000 = [...fixtures.zones, "Ouaga 2000"];
const overview = (props: Partial<OverviewProps>) => (
  <WithTabs active="moi">
    <Overview
      onBack={noop}
      name={fixtures.name}
      phoneSuffix={fixtures.phoneSuffix}
      nameField={null}
      onEditName={noop}
      city={ouagadougou.name}
      zones={fixtures.zones}
      pending={false}
      archived={null}
      editor={null}
      onEditZones={noop}
      saved={false}
      loading={false}
      busy={false}
      onSave={noop}
      voice={consentCard()}
      {...props}
    />
  </WithTabs>
);

/** Maison Awa · Gounghin's header: on a tab's first page, and on one opened over it. */
const awaTop = <ProHeader business={fixtures.pro.business} branch={fixtures.pro.branch} />;
const awaHeader = <ProHeader business={fixtures.pro.business} branch={fixtures.pro.branch} onBack={noop} />;
/** Its owner's, who adds another shop from there. */
const ownerTop = <ProHeader business={fixtures.pro.business} branch={fixtures.pro.branch} onSwitch={noop} />;
const ownerHeader = (
  <ProHeader business={fixtures.pro.business} branch={fixtures.pro.branch} onSwitch={noop} onBack={noop} />
);
/** A page of the Produits tab. */
const shelf = (children: ReactNode) => (
  <WithTabs active="produits" pro>
    {children}
  </WithTabs>
);
const shop = (children: ReactNode) => (
  <WithTabs active="boutique" pro>
    {children}
  </WithTabs>
);

/** M07 and M11 for Maison Awa · Gounghin (slice 6), as handoff 1's F33 to F39 and handoff 2's F15
 * and F16 draw them. */
const awaPlace = tp("scope", { business: fixtures.pro.business, branch: fixtures.pro.branch });
const shelfNow = Date.parse(labProducts.now);
const mine3 = labProducts.registered.map((one) => shelfLine(one, shelfNow));
/** Produits' two views (src/pro/ShelfFlow.tsx). */
const shelfViews = (chosen: "shop" | "plans") => (
  <Segment
    options={[
      { of: "shop", label: tp("products.views.shop") },
      { of: "plans", label: tp("products.views.plans") },
    ]}
    chosen={chosen}
    onChoose={noop}
    testID="products-view"
  />
);
/** Produits, « En boutique » (ADR-089, ADR-108): `more` puts the list in another of its states. */
const products = (more: Partial<MyProductsProps> = {}) =>
  shelf(
    <MyProducts
      header={awaTop}
      views={shelfViews("shop")}
      onPrices={noop}
      items={mine3}
      none={false}
      find={null}
      onOpen={noop}
      onAdd={noop}
      pending={[pendingOf(labProposals.submitted), pendingOf(labProposals.refused)]}
      onFollow={noop}
      offline={false}
      {...more}
    />,
  );
const { tcl, poloM, poloS, hisense } = labProducts.cards;

/** M13 · a shop writes a Plan d'offre (Stage 6, slice 7), as handoff 8's F12 to F14 draw it, in the Boutique tab. */
const planPage = (fields: PlanFields, problems: readonly PlanProblem[] = [], deposit: PlanCheck["deposit"] = null) => ({
  header: ownerHeader,
  fields,
  onChange: noop,
  errors: errorsOf(problems, {
    fields,
    zone: fixtures.pro.branch,
    deposit,
    maxEach: labEditor.limits.maxEach,
    now: labEditor.now,
  }),
  attempt: 0,
  busy: false,
  stopped: null,
  refusal: undefined,
  offline: false,
  said: null,
  answering: null,
  onAlone: noop,
});
const planWaits = (why: PlanWaitsProps["why"]) =>
  shelf(
    <PlanWaits
      header={ownerHeader}
      why={why}
      missing={why === "checks" ? ["settlement_identity", "operational_readiness"] : []}
      zone={fixtures.pro.branch}
      onAccount={noop}
      onProducts={why === "sold" ? noop : null}
      onPlans={why === "planned" ? noop : null}
    />,
  );
const planPieces = (
  fields: PlanFields,
  problems: readonly PlanProblem[] = [],
  free = labEditor.free,
  more: Partial<PlanPiecesProps> = {},
) =>
  shelf(
    <PlanPieces
      full={false}
      {...planPage(fields, problems)}
      card={cardOf(labEditor.card)}
      condition={conditionWord("new")}
      free={tp("plans.free", { count: free })}
      simulated
      canAdd={fields.rows.length < labEditor.limits.tiersMax}
      canRemove={fields.rows.length > labEditor.limits.tiersMin}
      highest={fields.rows[0]?.price ? sum(15_000) : null}
      depositHint={null}
      onSay={noop}
      focused
      onNext={noop}
      {...more}
    />,
  );
/** What the shop's words filled (slice 12), and what they left it to write. */
const planFilled = fillOf(labEditor.said, NEW_PLAN);
const planDescribe = (more: Partial<PlanDescribeProps> = {}) =>
  shelf(
    <PlanDescribe
      header={ownerHeader}
      title={labEditor.card.title}
      words=""
      onWords={noop}
      busy={false}
      line={null}
      onFill={noop}
      onClose={noop}
      offline={false}
      {...more}
    />,
  );
const labEditorView = (edition: PlanEdition) =>
  editionView(edition, {
    card: labEditor.card,
    condition: "new",
    account: {
      text: tp("account.line", { network: "Réseau A", suffix: "42" }),
      spoken: tp("account.lineSpoken", { network: "Réseau A", suffix: "42" }),
    },
    now: labEditor.now,
  });
const planPublish = (more: Partial<PlanPublishProps> = {}) => {
  const { fields, limits, now } = labEditor;
  const { from, until } = pickupOf(fields, limits, null);
  return shelf(
    <PlanPublish
      {...planPage(fields)}
      place={awaPlace}
      simulated
      open={null}
      onOpen={noop}
      warranties={warrantyChoices(false, fields.warranty)}
      endDays={endDays(limits, now, fields.endDay)}
      collects={{
        from,
        until,
        said: collectWords(from, until, now),
        firstDays: firstDays(limits, fields.endDay, now, from),
        lastDays: lastDays(limits, from, now, until, null),
      }}
      edition={labEditorView(labEditor.edition)}
      checking={false}
      read
      onFix={null}
      held={null}
      onPublish={noop}
      {...more}
    />,
  );
};
/** A report, as a screen holds it (src/requests/reportFlow.ts): the panel open under a message (part 6d)
 * or a request (M05) with a reason chosen, or what was reported, thanked if just now. */
type LabReport<R extends string = ReportReason> = {
  open?: string;
  reason?: R;
  note?: string;
  reported?: readonly string[];
  thanked?: string;
  /** Sent with no answer: the panel held as it was, « Réessayer » in its failure (and, for the buyer,
   * the only way to send it again: part 3's F38). */
  doubt?: boolean;
  failures?: Parameters<typeof reportView>[3];
};
const labReportFlow = <R extends ReportReason | IntentReportReason>(state: LabReport<R>): ReportFlow<R> => ({
  reported: state.reported ?? [],
  // Thanked for the reason it was given.
  thanked:
    state.thanked !== undefined && state.reason !== undefined ? { id: state.thanked, reason: state.reason } : null,
  open: state.open ?? null,
  reason: state.reason ?? null,
  note: state.note ?? "",
  busy: false,
  locked: state.doubt === true,
  openFor: noop,
  choose: noop,
  write: noop,
  cancel: noop,
  submit: () => Promise.resolve(null),
});
const labReport = (words: ReportWords, state: LabReport = {}) =>
  reportView(labReportFlow(state), words, true, state.failures ?? {}, noop, noop);
/** M05 · a client's request at Maison Awa · Gounghin (slice 5; docs/plans/simple-answer.md), from handoff 3's part
 * 2 F17 to F21, seen by a sales clerk; Accueil lists them (`dashboard`). */

const requests = (children: ReactNode) => (
  <WithTabs active="accueil" pro>
    {children}
  </WithTabs>
);
/** M09 · Prix demandés for Maison Awa · Gounghin, as its flow draws it (src/pro/AskedFlow.tsx). */
const askedNow = Date.parse(labAsked.now);
const askedPrice = (
  pack: AskedPack | null,
  id: string | null,
  more: { at?: number; typed?: string; error?: string; over?: boolean; notice?: AskedNotice; offline?: boolean } = {},
) => {
  const now = more.at ?? askedNow;
  const asker = pack?.askers.find((one) => one.id === id);
  const held = asker ? heldBy(asker, now) : null;
  const waits = asker && !held && !more.over;
  const turn = !pack
    ? null
    : held
      ? { kind: "sent" as const, line: sentLineOf(held) }
      : waits
        ? {
            kind: "waiting" as const,
            id: asker.id,
            line: askerLineOf(pack, asker, now),
            field: { value: more.typed ?? "", onChange: noop, error: more.error, attempt: 0 },
            moved: false,
          }
        : id === null
          ? null
          : { kind: "over" as const };
  return requests(
    <AskedPrice
      header={awaHeader}
      card={pack ? shortCardOf(pack.variant) : null}
      turn={turn}
      onNext={pack && (!waits || asker.answer) && askersWaiting(pack, now).some((one) => one.id !== id) ? noop : null}
      mine={pack ? minesOf(pack, held ? id : null, now) : []}
      retail={pack ? retailOf(pack.price, now) : null}
      notice={more.notice ?? null}
      busy={null}
      onAnswer={noop}
      onTakeBack={noop}
      onPublish={noop}
      onList={noop}
      stale={more.offline ? { refreshedAt: labAsked.now, onRetry: noop } : null}
      offline={more.offline ?? false}
    />,
  );
};
const publishPrice = (amount: string, notice: AskedNotice | null = null) =>
  requests(
    <PublishPrice
      header={awaHeader}
      card={shortCardOf(labAsked.two.variant)}
      field={{ value: amount, onChange: noop, attempt: 0 }}
      notice={notice}
      busy={false}
      gone={false}
      onPublish={noop}
      onCancel={noop}
      offline={false}
    />,
  );
const leadReport = (lead: LeadDetail | null, report: LabReport<IntentReportReason> = {}) =>
  lead && reportable(lead)
    ? requestReportView(labReportFlow(report), lead.id, leadReportWords(), true, report.failures ?? {}, noop, noop)
    : null;
/** An open request: M06's form on it, nothing typed yet. */
const answerPage = (report: LabReport<IntentReportReason> = {}) =>
  offerCompose(newFields(labLeads.open.matches), {}, undefined, { report });
const leadPage = (lead: LeadDetail | null, offer: OwnOffer | null) =>
  requests(
    <Lead
      report={leadReport(lead)}
      header={awaHeader}
      view={leadPageOf(lead, offer)}
      onList={noop}
      // The dock and the link as LeadPage gives them (src/pro/LeadsFlow.tsx).
      onOffer={offer ? noop : undefined}
      add={toAdd(lead) ? { onAdd: noop, onReread: noop } : undefined}
      onThread={conversable(lead) ? noop : undefined}
    />,
  );
/** M06 · Votre offre privée for Maison Awa · Gounghin (slice 6a), from handoff 3's part 2 F22, F23,
 * F25 and F26, seen by a sales clerk; its other states built from components. The answer on one page
 * (ADR-108): the form under what the buyer wants, sent from it. */
const labNow = Date.parse(labLeads.open.serverTime);
const offerCompose = (
  fields: OfferFields,
  errors: OfferErrors = {},
  guide?: ComposeGuide,
  {
    lead = labLeads.open,
    revising = false,
    photos = 0,
    report,
  }: { lead?: LeadDetail; revising?: boolean; photos?: number; report?: LabReport<IntentReportReason> } = {},
) =>
  requests(
    <OfferCompose
      header={awaHeader}
      view={composeOf(
        lead,
        labLeads.registrations,
        labOffers.stock,
        fields,
        Array.from({ length: photos }, (_, index) => photoItem(`photo-${String(index)}`, index, false)),
        labNow,
        revising,
      )}
      fields={fields}
      errors={errors}
      refused={Object.keys(errors).length > 0}
      attempt={0}
      open={null}
      onOpen={noop}
      onChange={noop}
      onGallery={noop}
      onCamera={noop}
      onRemovePhoto={noop}
      onSend={noop}
      onReread={noop}
      offline={false}
      guide={guide}
      // As ComposeForm gives them (src/pro/OffersFlow.tsx): nothing of them on a revision.
      onDescribe={guide || revising ? undefined : noop}
      onThread={revising ? undefined : noop}
      onAdd={!revising && unlisted(lead) ? noop : undefined}
      report={revising ? null : leadReport(lead, report)}
    />,
  );
/** F22 sent as typed, its fields left empty: each says what it needs. */
const unfilled = newFields(labLeads.open.matches);
const unfilledErrors = checkOffer(unfilled, { lead: labLeads.open, photos: 0, now: labNow }).errors;
function offerSending(stopped = false) {
  const { terms, match } = checkOffer(labOffers.fields, { lead: labLeads.open, photos: 0, now: labNow });
  if (!terms || !match) throw new Error("The Lab's F22 form doesn't pass its checks.");
  return requests(
    <OfferSending
      header={awaHeader}
      card={sentCardOf(match, terms, labLeads.open.serverTime)}
      photos={0}
      stopped={stopped ? { kind: "offline", retry: noop } : null}
      refusal={stopped ? tp("offers.refusals.lost") : undefined}
      offline={false}
    />,
  );
}
/** M06's guided offer (Stage 2A slice 6), as handoff 4's part 1 F26 to F29 draw it: the shop's words,
 * the form with each proposed value to confirm, a requirement explained, the form as built when the
 * guidance can't serve. */
const offerDescribe = () =>
  requests(
    <OfferDescribe
      header={awaHeader}
      card={describeCardOf(labLeads.open)}
      words={labOfferGuide.words}
      onWords={noop}
      busy={false}
      line={null}
      onPrefill={noop}
      onManual={noop}
      offline={false}
    />,
  );
const guidedViews = proposalsOf(labOfferGuide.draft, labLeads.open, labNow).map((one) =>
  proposedViewOf(one, false, {
    ...composeOf(labLeads.open, labLeads.registrations, labOffers.stock, unfilled, [], labNow),
    conditions: Object.fromEntries(labLeads.open.matches.map((one) => [one.registration, one.condition])),
    serverTime: labLeads.open.serverTime,
  }),
);
const offerGuided = () =>
  offerCompose(
    unfilled,
    {},
    {
      proposals: guidedViews,
      waiting: waitingWords(guidedViews.length),
      onConfirm: noop,
      onModify: noop,
      onRemove: noop,
    },
  );
const offerUnguided = () =>
  offerCompose(
    unfilled,
    {},
    {
      note: tp("offers.guide.unavailable"),
      proposals: [],
      waiting: null,
      onConfirm: noop,
      onModify: noop,
      onRemove: noop,
    },
  );
function offerExplain() {
  const wifi = labLeads.open.requirements.find((one) => one.key === "wifi");
  if (!wifi) throw new Error("The Lab's lead states no Wi-Fi.");
  return requests(<OfferExplain header={awaHeader} view={explainOf(wifi)} onBack={noop} offline={false} />);
}
const offerPage = (
  offer: OwnOffer,
  lead: LeadDetail | null,
  more: { done?: string; asking?: boolean; fromLead?: boolean } = {},
) =>
  (more.fromLead ? requests : shelf)(
    <OfferPage
      header={awaHeader}
      view={offerPageOf(offer, lead)}
      gone={false}
      done={more.done ?? null}
      asking={more.asking ?? false}
      busy={null}
      onRevise={noop}
      onReconfirm={noop}
      onAskWithdraw={noop}
      onWithdraw={noop}
      onKeep={noop}
      onLeads={noop}
      // As OfferPageFlow gives it: an offer that ended has its thread only once one was opened.
      onConversation={offer.state === "ended" ? undefined : noop}
      offline={false}
    />,
  );
const noCancel = {
  asking: false,
  checking: false,
  busy: false,
  notice: null,
  onAsk: noop,
  onConfirm: noop,
  onKeep: noop,
};
const noMove = { busy: false, notice: null, onConfirm: noop };
/** M14 and M15: a plan's page for its shop, as the server says it at its own time. */
const shopPlan = (plan: ShopPlan | null, more: Partial<ShopPlanPageProps> = {}) =>
  shelf(
    <ShopPlanPage
      header={ownerHeader}
      view={plan && shopPlanViewOf(plan, Date.parse(plan.serverTime), { may: true, counts: true })}
      gone={null}
      stopped={null}
      stale={null}
      since={null}
      offline={false}
      onStock={noop}
      onSales={plan?.result && plan.result.toHandOver > 0 ? noop : null}
      onShare={noop}
      again={{ resume: false, full: false, onAgain: noop }}
      cancel={noCancel}
      move={noMove}
      {...more}
    />,
  );
/** Offres: the branch's Plans d'offre. */
const offersWithPlans = (running: ShopPlan = labShopPlans.running) => {
  const { soon, missed } = labShopPlans;
  const { card } = running;
  const now = running.serverTime;
  const other = (plan: ShopPlan, id: string, title: string) =>
    shopPlanLineOf({ ...plan, id, card: { ...card, id: `var_${id}`, title } }, Date.parse(now), now);
  return shelf(
    <OffersList
      header={ownerTop}
      views={shelfViews("plans")}
      plans={{
        items: [
          shopPlanLineOf(running, Date.parse(now), now),
          other(
            { ...soon, opensAt: "2026-12-05T08:00:00Z", closesAt: "2026-12-11T18:00:00Z" },
            "tv",
            "Téléviseur 43 pouces",
          ),
          other(missed, "huile", "Huile végétale 5 L"),
        ],
        simulated: true,
        onOlder: noop,
        onOpen: noop,
      }}
      onPlan={noop}
      offline={false}
    />,
  );
};
/** « Mes réponses »: the branch's offers (ADR-108). */
const answersList = (more: Partial<ComponentProps<typeof AnswersList>> = {}) =>
  requests(
    <AnswersList
      header={awaHeader}
      items={labOffers.list.map((one) => offerListCardOf(one, labLeads.serverTime))}
      onOpen={noop}
      {...more}
    />,
  );
/** M07 · « Quel produit vendez-vous ? » (ADR-089): the catalog's products, one the shop sells already, or none. */
const findProduct = (none: boolean, unguided = false, voice?: VoiceSlot, lost = false) =>
  shelf(
    <FindProduct
      autoFocus={!none && !unguided && !lost && voice?.mic?.kind !== "held"}
      voice={voice}
      note={lost ? "lost" : unguided ? "unguided" : null}
      header={awaHeader}
      words={none ? "Polo en coton · taille L" : unguided ? labGuide.proWords : ""}
      onWords={noop}
      results={
        none
          ? []
          : (unguided ? [hisense, tcl] : [hisense, tcl, poloS, poloM]).map((card) => foundLine(card, card === tcl))
      }
      onOpen={noop}
      onMore={none || unguided ? null : noop}
      reading={false}
      onNotListed={noop}
    />,
  );
const onlyNew = [{ value: "new" as const, label: conditionWord("new") }];
/** What a shop tells the buyers about its product (ADR-092): nothing yet, unless `note` or `voice` says otherwise. */
const ownDetails = (
  note: Partial<OwnDetailsView["note"]> = {},
  voice: Partial<OwnDetailsView["voice"]> = {},
): OwnDetailsView => ({
  note: { value: "", onChange: noop, most: 300, moved: false, takenOff: false, phone: false, ...note },
  voice: {
    kept: null,
    recording: null,
    most: 30,
    removed: false,
    trouble: null,
    stopped: null,
    onSettings: null,
    onRecord: noop,
    onStop: noop,
    onRemove: noop,
    ...voice,
  },
});
/** The shop's own photos: the Lab has none to show, so their places are empty (FQ19). */
const ownPhotos = (count = 0, more: Partial<OwnPhotosView> = {}): OwnPhotosView => ({
  photos: Array.from({ length: count }, (_, index) => ({ key: `upl_lab_${String(index)}`, uri: "", onRemove: noop })),
  full: count >= 3,
  error: null,
  stopped: null,
  picking: false,
  onGallery: noop,
  onCamera: noop,
  ...more,
});
const labNote = { value: "Garantie 1 an. Support mural offert." };
const ownMessage = (more: Partial<VoiceNoteView> = {}): VoiceNoteView => ({
  label: tp("products.page.details.voice"),
  stopSpoken: tp("products.page.details.stopVoice"),
  seconds: 14,
  heard: null,
  failed: null,
  onPress: noop,
  ...more,
});
/** M07 · a product's own page, to add it: both conditions, nothing chosen for the shop but what's typed. */
const productPage = (more: Partial<ProductPageProps> = {}) =>
  shelf(
    <ProductPage
      header={awaHeader}
      card={{ ...cardOf(tcl), exact: exactLine(tcl), photos: [] }}
      conditions={(["new", "used"] as const).map((value) => ({ value, label: conditionWord(value) }))}
      condition="new"
      onCondition={noop}
      price={{ value: "125 000", onChange: noop, hint: tp("products.page.priceShown") }}
      count={{ value: "4", onChange: noop }}
      own={ownPhotos()}
      details={ownDetails()}
      short={null}
      listed={false}
      have={false}
      state={null}
      onSave={noop}
      busy={false}
      attempt={0}
      refusal={null}
      onHistory={null}
      onPlan={null}
      manage={null}
      offline={false}
      {...more}
    />,
  );
/** The same product once the shop sells it, opened from Mes produits. */
const productHeld = (more: Partial<ProductPageProps> = {}) =>
  productPage({
    listed: true,
    price: {
      value: "125 000",
      onChange: noop,
      hint: tp("products.page.priceMore", {
        until: untilWords(labProducts.seenUntil, shelfNow),
      }),
    },
    onHistory: noop,
    onPlan: noop,
    manage: { label: tp("products.page.manage"), onPress: noop },
    ...more,
  });
const productChange = shelf(
  <ProductChange
    header={awaHeader}
    name={tp("products.withCondition", { title: tcl.title, condition: conditionWord("new") })}
    actions={["pause", "remove"]}
    action="pause"
    onAction={noop}
    onGo={noop}
    onCancel={noop}
    busy={false}
    offline={false}
  />,
);
/** M07's proposal of a missing product (slice 3b), as handoff 3's part 2 F12 to F15 draw it, in the
 * Boutique tab. */
const proposalForm = shelf(
  <ProposalForm
    header={awaHeader}
    categories={labProposals.categories}
    fields={labProposals.fields}
    onField={noop}
    errors={{}}
    open={false}
    onOpen={noop}
    photo={{ state: "none", onGallery: noop, onCamera: noop, onRemove: noop }}
    onSend={noop}
    onKeep={noop}
  />,
);
const proposalNow = labProposals.now;
const proposalTimes = (proposal: OwnProposal) => ({
  sentAt: whenOf(proposal.created_at, proposalNow),
  decidedAt: proposal.decided_at ? whenOf(proposal.decided_at, proposalNow) : undefined,
  exchanges: exchangesOf(proposal, proposalNow),
});
const polosName = labProposals.polos;
/** A proposal in one of its states, built by the flow's own `proposalViewOf` (F15's components). */
const proposalView = (
  proposal: OwnProposal,
  actions: Omit<ProposalActions, "onProducts">,
  shown?: RegistrationShown,
  became?: VariantShown,
) =>
  shelf(
    <ProposalView
      header={awaHeader}
      {...proposalTimes(proposal)}
      {...proposalViewOf(proposal, shown, { onProducts: noop, ...actions }, polosName, became)}
    />,
  );
const registered = labProposals.registered;
const movementItems = historyOf(labCatalog.movements, false);
/** The branch's lines, by name; `counts`, the 43-inch television's numbers. */
const soldWith = (counts: OwnLine["counts"]) =>
  stockItems(
    labCatalog.lines.map(({ id, label, ...line }) => ({
      ...line,
      variant: { id, label },
      counts: id === labCatalog.tv.id ? counts : line.counts,
      version: 1,
      updated_at: labServerTime,
    })),
  );
/** M08 · Confirmer mes prix for Alimentation Wend · Pissy, as its flow draws it (src/pro/PricesFlow.tsx). */
const prices = (
  list: readonly OwnPrice[],
  more: {
    ticked?: number;
    open?: { amount: string; last: boolean };
    problem?: boolean;
    result?: string;
    hidden?: string;
    offline?: boolean;
  } = {},
) => {
  const now = Date.parse(labPrices.now);
  const hidden = more.hidden !== undefined;
  const ticked = more.ticked ?? list.length;
  const own = preselected(list, new Map(), now);
  const views = list.map((one, index): PriceLineView => {
    const line = priceLineOf(one, now, hidden);
    return {
      ...line,
      ticked: !hidden && mayTick(line.state) ? index < ticked && own.has(line.id) : null,
      ...(more.problem && index === 0 ? { problem: tp("prices.changed") } : {}),
      way: hidden ? null : wayOf(line.state),
    };
  });
  const count = views.filter((one) => one.ticked).length;
  const id = (more.open?.last ? views.at(0) : views.at(-1))?.id ?? "";
  return shelf(
    <Prices
      header={<ProHeader business={labPrices.business} branch={labPrices.zone} onBack={noop} />}
      lines={views}
      none={list.length === 0}
      find={list.length > LONG ? { value: "", onChange: noop } : null}
      form={
        more.open
          ? {
              id,
              amount: more.open.amount,
              onAmount: noop,
              amountError: more.open.amount === "" ? tp("prices.errors.amount", { currency: CURRENCY }) : undefined,
              attempt: 0,
              availability: "in_stock",
              onAvailability: more.open.last ? noop : undefined,
              busy: false,
              onSave: noop,
              onCancel: noop,
            }
          : null
      }
      onTick={noop}
      onWay={noop}
      onProducts={noop}
      hidden={more.hidden}
      confirm={{ label: confirmWord(count), count, onPress: noop, busy: false }}
      result={more.result}
      stale={more.offline ? { refreshedAt: labPrices.now, onRetry: noop } : null}
      offline={more.offline ?? false}
    />,
  );
};
const stock = (lines: readonly StockLineItem[]) =>
  shelf(<StockList header={awaHeader} lines={lines} onLine={noop} onProducts={noop} />);
/** The TV's new line. */
const history = (offline: boolean) =>
  shelf(
    <StockHistory
      header={awaHeader}
      label={labCatalog.tv.label}
      condition={conditionWord("new")}
      counts={labCatalog.counts}
      movements={movementItems}
      now={labServerTime}
      onCount={noop}
      onGap={noop}
      offline={offline}
      // F30 of part 6: read at 09:30.
      stale={offline ? { refreshedAt: "2026-12-02T09:30:00.000Z", onRetry: noop } : null}
    />,
  );

/** A line a Plan d'offre moved, and the way to older movements: read down to what was set aside for its buyers, or to
 * some of them only. */
const historyPlan = (movements: readonly (typeof labPlanStock.movements)[number][]) =>
  shelf(
    <StockHistory
      header={awaHeader}
      label={labCatalog.tv.label}
      condition={conditionWord("new")}
      counts={labPlanStock.counts}
      movements={historyOf(movements, true)}
      older={{ reading: false, failed: false, offline: false, onMore: noop }}
      now={labServerTime}
      onCount={noop}
      onGap={noop}
      offline={false}
      stale={null}
    />,
  );
/** Part 6's F34: that line with two reserved units missing. */
const historyShort = shelf(
  <StockHistory
    header={awaHeader}
    label={labCatalog.tv.label}
    condition={conditionWord("new")}
    counts={labUncovered.counts}
    movements={historyOf(labUncovered.movements, false)}
    now={labServerTime}
    onCount={noop}
    onGap={noop}
    offline={false}
    stale={null}
  />,
);

/** M20 by state (handoff 2's D3, F18). */
const noShop = (state: NoShop, header: ReactNode) =>
  shop(<ProNoShop state={state} header={header} onStart={noop} onBack={noop} />);

/** M21 for Maison Awa · Gounghin (slice 7b), as handoff 1's F43 to F45 and handoff 2's F19 and F20
 * draw it, and handoff 4's part 6 F51 to F55: the owner, a member who accepted and one invited. */
const awaScope = tp("branches.scope", { business: fixtures.pro.business, zone: fixtures.pro.branch });
const salif = memberName({ display_name: "Salif", phone_suffix: "42" });
const team = (members: Parameters<typeof StaffTeam>[0]["members"]) =>
  shop(<StaffTeam header={ownerHeader} owner members={members} onMember={noop} onInvite={noop} />);
const noBusinessHeader = <ProHeader business={tp("header.noBusiness")} />;

/** M01 for Maison Awa, as handoff 1's F21 and F22 draw it. */
const [electronique, electromenager] = [fixtures.categories[2], fixtures.categories[1]];
const hoursEditor: HoursEditor = {
  open: false,
  onOpen: noop,
  days: [],
  onDay: noop,
  opens: "",
  onOpens: noop,
  closes: "",
  onCloses: noop,
  onDone: noop,
  onClear: noop,
};
const workweek = periodsFor(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"], "08:00", "18:00");
const photoCard = (state: PhotoCardProps["state"], error: PhotoCardProps["error"] = null) => ({
  state,
  error,
  onGallery: noop,
  onCamera: noop,
  onRemove: noop,
});
/** F22, the photo chosen as the frame draws it ("Remplacer"); `more` for the states built from it. */
const branchStepWith = (more: Partial<Parameters<typeof BranchStep>[0]> = {}) => (
  <BranchStep
    // No role before the business has a branch (src/pro/RegisterFlow.tsx).
    header={<ProHeader business={fixtures.pro.business} branch={fixtures.pro.branch} />}
    cities={fixtures.cities.filter((one) => one.active)}
    city={ouagadougou}
    citiesOpen={false}
    onCities={noop}
    onCity={noop}
    zones={fixtures.cityZones}
    zone={fixtures.cityZones[0]}
    zonesOpen={false}
    onZones={noop}
    onZone={noop}
    address={fixtures.address}
    onAddress={noop}
    hours={workweek}
    editor={hoursEditor}
    photo={photoCard("chosen")}
    busy={null}
    onSubmit={noop}
    onSaveLater={noop}
    {...more}
  />
);
const branchStep = branchStepWith();
/** Step 2 once the branch is saved: its place kept, the role there in the header. */
const keptPlace = { header: ownerHeader, kept: { city: ouagadougou.name, zone: fixtures.cityZones[0].name } };
/** Step 2 again from F23, the branch saved: the photo refused by the server's check. */
const photoRefused = branchStepWith({
  ...keptPlace,
  photo: photoCard("none", "unreadable"),
});
/** Step 2 again from F23, the last submission asking for the documents: the photo and one document
 * chosen, one still needed (handoff 4's part 6, F02). */
const piecesAsked = branchStepWith({
  ...keptPlace,
  photo: photoCard("chosen"),
  documents: [
    { kind: "identity_document", chosen: true, onPick: noop, onRemove: noop },
    { kind: "branch_document", chosen: false, error: "needed", onPick: noop, onRemove: noop },
  ],
});

/** M20 for Maison Awa · Gounghin (slice 7a), as handoff 1's F40 and F42 draw it. */
const audience = (more: Partial<AudienceProps> = {}) => (
  <Audience
    header={awaHeader}
    view={audienceViewOf(labAudience.counts)}
    known={{ code: labAudience.code, onQr: noop, onShare: noop }}
    {...more}
  />
);

const qrCode = (lost = false) => (
  <QrCode
    header={awaHeader}
    shop={fixtures.pro.business}
    zone={fixtures.pro.branch}
    code={labAudience.code}
    onPrint={noop}
    onShare={noop}
    lost={lost}
  />
);

/** The shop's photo, none yet unless `more` says otherwise. */
const shopPhoto = (more: Partial<ComponentProps<typeof StorefrontFiche>["photo"]> = {}) => ({
  shown: null,
  had: false,
  chosen: false,
  error: null,
  stopped: null,
  onGallery: noop,
  onCamera: noop,
  onRemove: noop,
  ...more,
});
/** M20 / Fiche: no photo and nothing said yet, unless `more` says otherwise. */
const fiche = (more: Partial<ComponentProps<typeof StorefrontFiche>> = {}) => (
  <StorefrontFiche
    header={awaHeader}
    photo={shopPhoto()}
    known={fixtures.pro.business}
    name={{ value: fixtures.pro.business, onChange: noop }}
    address={{ value: fixtures.address, onChange: noop }}
    zone={fixtures.pro.branch}
    hours={hoursLines(workweek)}
    onHours={noop}
    details={ownDetails()}
    onPreview={noop}
    attempt={0}
    onSave={noop}
    {...more}
  />
);
const labItself =
  "Électroménager neuf et garanti depuis 2015, au grand marché de Gounghin. Livraison possible à Ouagadougou.";
const preview = (
  standing: "verified" | "restricted",
  published: boolean,
  more: Partial<ComponentProps<typeof StorefrontPreview>> = {},
) => (
  <StorefrontPreview
    header={awaHeader}
    published={published}
    name={fixtures.pro.business}
    zone={fixtures.pro.branch}
    city={ouagadougou.name}
    standing={standing}
    address={fixtures.address}
    hours={hoursLines(workweek)}
    categories={["Électronique", "Maison"]}
    onBack={noop}
    {...more}
  />
);

/** M02 for Maison Awa, as handoff 1's F24 to F29 draw it. */
const verification = (merchant: ReturnType<typeof labMerchant>, resend?: ResendProps, onCases?: () => void) =>
  shop(
    <Verification
      header={ownerTop}
      merchant={merchant as Parameters<typeof Verification>[0]["merchant"]}
      now={labServerTime}
      onFile={noop}
      onSupport={noop}
      resend={resend}
      onCases={onCases}
    />,
  );
/** Boutique once the shop is verified (ADR-103): its owner's lines unless told otherwise. */
const shopMenu = (props: Partial<ShopMenuProps> = {}) =>
  shop(
    <ShopMenu
      header={ownerTop}
      onLeave={noop}
      lacking={[]}
      onFiche={noop}
      onAudience={noop}
      onTeam={noop}
      {...props}
    />,
  );
/** F25: Studio asks for a readable photo of the façade and the pickup address confirmed. */
const asking = labMerchant("needs_information", {
  reason: "Remplacez la photo de la façade illisible et confirmez l’adresse de retrait.",
  requested_items: ["branch_photo", "branch_address"],
});
const resendFields = (busy: boolean): ResendProps => ({
  address: { value: fixtures.address, onChange: noop },
  photo: { ...photoCard(busy ? "chosen" : "none"), replace: true },
  documents: [],
  busy,
  offline: false,
  onSend: noop,
});

/** Studio asks about the business and its branch, nothing to photograph: M01's fields and the hours. */
const askingBusiness = labMerchant("needs_information", {
  reason: "Vérifiez le nom, le numéro, les catégories et les horaires de la boutique.",
  requested_items: ["business_name", "business_phone", "categories", "branch_hours"],
});
const businessFields: ResendProps = {
  name: { value: fixtures.pro.business, onChange: noop },
  phone: { value: "", onChange: noop, suffix: "27" },
  categories: { categories: fixtures.categories, chosen: [electronique.id, electromenager.id], onCategory: noop },
  hours: { lines: hoursLines(workweek), onEdit: noop },
  documents: [],
  busy: false,
  offline: false,
  onSend: noop,
};

/** A shop added since the business's file was sent (FQ146): Boutique Awa at Pissy, for its owner. */
const addedHeader = <ProHeader business="Boutique Awa" branch="Pissy" onSwitch={noop} />;
const addedShop = (
  check: Partial<OpenCheck> & Pick<OpenCheck, "state">,
  answers?: ResendProps,
  more: Partial<ComponentProps<typeof AddressCheck>> = {},
) =>
  shop(
    <AddressCheck
      header={addedHeader}
      check={{
        branch: {
          id: "br_boutique_awa_pissy",
          merchant_id: "mer_maison_awa",
          name: "Boutique Awa",
          zone: { id: "zone_pissy", name: "Pissy" },
        },
        requested_items: [],
        submitted_at: "2026-12-02T08:40:00.000Z",
        ...check,
      }}
      now={labServerTime}
      answers={answers}
      onSupport={noop}
      onFiche={noop}
      onTeam={noop}
      {...more}
    />,
  );
const addedZone = {
  zones: [
    { id: "zone_gounghin", name: "Gounghin" },
    { id: "zone_pissy", name: "Pissy" },
  ],
  zone: { id: "zone_pissy", name: "Pissy" },
  open: false,
  onOpen: noop,
  onZone: noop,
};
const toSendFields: ResendProps = {
  address: { value: "Adresse de démonstration · Pissy", onChange: noop },
  zone: addedZone,
  hours: { lines: hoursLines(workweek), onEdit: noop },
  photo: { ...photoCard("none"), state: "saved", replace: true },
  documents: [],
  busy: false,
  offline: false,
  onSend: noop,
};
const toSend = addedShop({ state: "to_send" }, toSendFields);
/** Its zone has closed, the picker is open, and it has no photo: said on each, after a press. */
const toSendRefused = addedShop(
  { state: "to_send" },
  {
    ...toSendFields,
    zone: { ...addedZone, zones: addedZone.zones.slice(0, 1), open: true, error: tp("register.errors.zoneClosed") },
    photo: { ...photoCard("none"), replace: false, error: "needed" },
  },
);
const addedAsked = addedShop(
  {
    state: "needs_information",
    requested_items: ["branch_zone", "branch_document"],
    reason: "Vérifiez la zone de la boutique et ajoutez un justificatif de l’adresse.",
    decided_at: "2026-12-02T09:05:00.000Z",
  },
  {
    zone: addedZone,
    documents: [{ kind: "branch_document", chosen: false, onPick: noop, onRemove: noop }],
    busy: false,
    offline: false,
    onSend: noop,
  },
);

/** M03 for someone at Wend Électronique · Pissy and Maison Awa · Gounghin (handoff 1's F30 to F32). */
const wendHeader = <ProHeader business="Wend Électronique" branch="Pissy" onSwitch={noop} onBack={noop} />;
const switchBranch = (question: KeepQuestion | null) =>
  shop(
    <SwitchBranch
      header={wendHeader}
      businesses={[
        {
          business: "Wend Électronique",
          branches: [{ id: "br_wend_pissy", zone: "Pissy", roles: rolesLine(["sales_clerk"]), active: true }],
        },
        {
          business: fixtures.pro.business,
          branches: [{ id: "br_maison_awa_gounghin", zone: "Gounghin", roles: rolesLine(["manager"]), active: false }],
        },
      ]}
      picked="br_maison_awa_gounghin"
      onPick={noop}
      target={{ business: fixtures.pro.business, zone: fixtures.pro.branch }}
      onOpen={noop}
      question={question}
    />,
  );
/** B05 for Ben, as handoff 3's part 1 F02, F04 and F05 draw it; a guest's results (built from
 * components) count nothing. */
const findResults = (props: Partial<FindResultsProps>) => (
  <FindResults
    onBack={noop}
    words={labFind.words}
    onWords={noop}
    onSearch={noop}
    zones={fixtures.zones}
    results={labFind.results}
    onRetry={noop}
    counts={labFind.counts}
    onChoose={noop}
    onKeepDraft={noop}
    now={labFind.now}
    // The catalog's search draws « Rechercher » beside the words, held while it's read (handoff 4's
    // part 3, F01 to F04), as src/requests/FindFlow.tsx passes it; the edit draws none (part 4's F34).
    search={props.edit ? undefined : { held: Boolean(props.loading) }}
    {...props}
  />
);
/** B05 / Modèle à préciser, as F03 draws it. */
const findFamily = () => (
  <FindFamily onBack={noop} family={labFind.family} onRetry={noop} onChoose={noop} onKeepAll={noop} />
);

/** B05 guided by the buyer's words (Stage 2A slice 3), as src/requests/FindFlow.tsx draws it. */
const guided = (view: GuidedView, more: { voice?: VoiceSlot; tapStop?: TapStop } = {}) => (
  <FindGuided
    onBack={noop}
    words={labGuide.words}
    onWords={noop}
    onSearch={noop}
    zones={fixtures.zones}
    view={view}
    onCancel={noop}
    onRetry={noop}
    onTapRetry={noop}
    onAnswer={noop}
    onConfirm={noop}
    onClear={noop}
    onContinue={noop}
    onManual={noop}
    onContinueExpired={noop}
    {...more}
  />
);
const guideReview: GuidedView = { kind: "review", rows: labGuide.rows, ready: false };
/** B05's voice (Stage 2A slice 4), as src/requests/FindFlow.tsx draws it. */
const voiceSlot = (mic: VoiceSlot["mic"], refused = false): VoiceSlot => ({
  mic,
  refused,
  onMic: noop,
  onSettings: noop,
});
const voiceStep = (view: FindVoiceProps["view"]) => (
  <FindVoice
    view={view}
    words={labGuide.words}
    onWords={noop}
    onSearch={noop}
    voice={voiceSlot({ kind: "ready" })}
    onAccept={noop}
    onStop={noop}
    onWrite={noop}
    onRetry={noop}
    onAgain={noop}
    onEdit={noop}
    onGo={noop}
  />
);
/** M07 guided by the shop's words (Stage 2A slice 5), as src/pro/ProductsFlow.tsx draws it after
 * handoff 4's part 1 F21: the question of a preference above the two televisions, nothing ticked;
 * or, `unconfirmed`, the values understood that wait for the shop above the Hisense (FQ99). */
const proGuided = (unconfirmed = false) =>
  shelf(
    <ProGuidedSearch
      header={awaHeader}
      words={labGuide.proWords}
      onWords={noop}
      onSearch={noop}
      voice={voiceSlot({ kind: "ready" })}
      status={{ kind: "ready" }}
      question={unconfirmed ? null : labGuide.question}
      pending={unconfirmed ? labGuide.proPending : []}
      turn={2}
      results={(unconfirmed ? [hisense] : [hisense, tcl]).map((card) => foundLine(card, false))}
      none={false}
      onCancel={noop}
      onRetry={noop}
      onAnswer={noop}
      onOpen={noop}
      onNotListed={noop}
      onBrowse={noop}
    />,
  );
/** M07's voice steps (slice 5), in vous, as F22 to F24 draw them. */
const proVoiceStep = (view: FindVoiceProps["view"]) =>
  shelf(
    <FindVoice
      view={view}
      words={labGuide.proWords}
      onWords={noop}
      onSearch={noop}
      voice={voiceSlot({ kind: "ready" })}
      onAccept={noop}
      onStop={noop}
      onWrite={noop}
      onRetry={noop}
      onAgain={noop}
      onEdit={noop}
      onGo={noop}
      w={proVoice}
      frame={proVoiceFrame(awaHeader)}
      label={tp("products.guide.field")}
      backLabel={tp("voice.writeBack")}
    />,
  );

/** B29 / Transcription vocale, as Mes préférences draws it under Mes zones. */
const consentCard = (offline = false) => (
  <VoiceConsentCard
    card={{ kind: "given", at: labGuide.consentedAt, earlier: false, busy: false, offline, failed: false }}
    now={labServerTime}
    onWithdraw={noop}
    onRetry={noop}
  />
);

/** Part 4d: Ben's draft as it waits on his suggestion (F11, F12, F26 to F28): the television, Neuf,
 * one. */
const suggestDraft = draftShown({
  words: labFind.noneWords,
  chosen: null,
  keptAt: labFind.keptAt,
  terms: labCompose.terms,
  suggestion: { id: labSuggest.id, name: labSuggest.name, brand: labSuggest.brand },
});
/** B06 / Produit à suggérer, as F11 draws it; built from components when a try stopped. */
const suggestForm = (change: Partial<SuggestFormProps> = {}) => (
  <SuggestForm
    onBack={noop}
    name={labSuggest.name}
    brand={labSuggest.brand}
    details={labSuggest.details}
    onName={noop}
    onBrand={noop}
    onDetails={noop}
    errors={{}}
    attempt={0}
    draft={suggestDraft}
    onSend={noop}
    {...change}
  />
);
/** B08 / Ma suggestion for Ben's television, in each status: F27, F28, and part 4's F38 (in review)
 * and F39 (refused). */
const suggestion = (change: Partial<SuggestionShown>, props: Partial<SuggestionViewProps> = {}) => (
  <SuggestionView
    onBack={noop}
    suggestion={{
      id: labSuggest.id,
      status: "submitted",
      name: labSuggest.name,
      brand: labSuggest.brand,
      details: labSuggest.details,
      sentAt: whenOf(labSuggest.sentAt, labSuggest.now),
      exchanges: [],
      ...change,
    }}
    draft={suggestDraft}
    {...props}
  />
);
const asked = {
  kind: "request" as const,
  message: labSuggest.question,
  at: whenOf(labSuggest.askedAt, labSuggest.now),
};
const answered = {
  kind: "answer" as const,
  message: labSuggest.answer,
  at: whenOf(labSuggest.decidedAt, labSuggest.now),
};
const suggestionAsked = (props: Partial<SuggestionViewProps> = {}, stopped?: SuggestStopped) =>
  suggestion(
    { status: "needs_information", exchanges: [asked] },
    { answer: { text: labSuggest.answer, onText: noop, attempt: 0, onSend: noop, stopped }, ...props },
  );
// F39: a suggestion sent without its brand, as F38, F39 and F44 draw it (« Marque · Non précisée »).
const suggestionRefused = () =>
  suggestion(
    {
      status: "rejected",
      brand: undefined,
      decidedAt: whenOf(labSuggest.decidedAt, labSuggest.now),
      reason: labSuggest.reason,
    },
    { onSearch: noop, draft: { ...suggestDraft, title: labSuggest.name } },
  );
// F44: B08 / Ma suggestion as last read, under the offline panel.
const suggestionOffline = () =>
  suggestion({ exchanges: [asked, answered] }, { stale: { refreshedAt: labSuggest.now, onRetry: noop } });
const suggestionAdded = () =>
  suggestion(
    {
      status: "resolved",
      exchanges: [asked, answered],
      decidedAt: whenOf(labSuggest.decidedAt, labSuggest.now),
      entry: labSuggest.entry,
    },
    { onResume: noop, onSearch: noop },
  );

/** The same, of a product proposed from Le Prix du Jour: « Voir Le Prix du Jour », and no search's draft. */
const suggestionPriced = () =>
  suggestion(
    {
      status: "resolved",
      name: labDay.packs[0]?.entry.title ?? "",
      brand: undefined,
      details: undefined,
      decidedAt: whenOf(labSuggest.decidedAt, labSuggest.now),
      entry: labDay.packs[0]?.entry,
      from: "prices",
    },
    { onResume: noop, onSearch: noop, draft: null },
  );

/** B06 for Ben, as handoff 3's part 1 F06 draws it; each state's change on top. */
const compose = (props: Partial<ComposeFormProps>) => (
  <ComposeForm
    onBack={noop}
    product={labCompose.family}
    open={labCompose.open}
    terms={labCompose.terms}
    onTerms={noop}
    needed={[]}
    problems={[]}
    attempt={0}
    photo={{ kind: "none" }}
    onPhoto={noop}
    onRetryPhoto={noop}
    onRemovePhoto={noop}
    onChangeProduct={noop}
    onChooseModel={noop}
    onNext={noop}
    {...props}
  />
);
/** Ben's request with no precision, and with a few. */
const plainTerms: Terms = { ...labCompose.terms, description: "" };
const preciseTerms: Terms = {
  ...labCompose.terms,
  answers: { resolution: { value: "uhd_4k", required: false } },
  warranty: "preferred",
};
const composeWaiting = (stopped: ComposeStopped) => (
  <ComposeWaiting onBack={noop} stopped={stopped} onRetry={noop} onChangeProduct={noop} />
);

/** B07 for Ben (docs/plans/simple-publish.md); each state's change on top. */
const zonesForm = (props: Partial<ComponentProps<typeof ZonesForm>>) => (
  <ZonesForm
    onBack={noop}
    defaults={labPublish.defaults}
    extra={[]}
    others={labPublish.others}
    othersStopped={false}
    onToggle={noop}
    search=""
    onSearch={noop}
    {...props}
  />
);
const published = (twice: boolean) => (
  <Published
    onBack={noop}
    twice={twice}
    product={labCompose.family}
    line={sentLine(labMine.intent.condition, labMine.intent.quantity)}
    eligible={labMine.intent.eligible_branches}
    zones={labMine.intent.zones.map((zone) => zone.name)}
    expiresAt={labMine.intent.expires_at}
    serverTime={labPublish.serverTime}
    onSee={noop}
  />
);
/** Trouve-moi ça's pages as the founder approved them on 30 December 2026 (ADR-097; src/screens/Listed.tsx), for Ben's
 * television; each state's change on top. */
const askForm = (props: Partial<AskFormProps> = {}) => (
  <AskForm
    onBack={noop}
    words={labListed.words}
    onWords={noop}
    price={budgetGrouped(String(labListed.price))}
    onPrice={noop}
    priceHint={null}
    refused={{ words: null, price: null }}
    attempt={0}
    zones={labListed.zones}
    onZones={noop}
    onGo={noop}
    voice={null}
    autoFocus={false}
    {...props}
  />
);
const listedPage = (props: Partial<ListedPageProps> = {}) => (
  <ListedPage
    onBack={noop}
    asked={askedOf(labListed.words, labListed.price, 1)}
    onEdit={noop}
    stopped={null}
    items={[]}
    capped={null}
    onOpen={noop}
    ask={null}
    {...props}
  />
);
const listedItems = (items: typeof labListed.items, quantity = 1) =>
  items.map((one) => listedViewOf(one, quantity, Date.parse(labListed.now)));
const listedStopped = (stopped: ListedStopped) => listedPage({ stopped });
/** The request that may follow, with nothing at Ben's price. */
type ListedAsking = {
  product?: ComposeProduct;
  terms?: Terms;
  /** Shops list it above his price. */
  above?: boolean;
  chosenCategory?: string;
  reached?: Reached | null;
  matches?: readonly ComposeProduct[];
  choosing?: boolean;
  needs?: boolean;
  count?: Count;
  stopped?: PublishStopped;
  held?: boolean;
};
const listedAsking = ({
  product = labCompose.family,
  terms = plainTerms,
  above = false,
  chosenCategory,
  reached = { count: 3, category: null, picked: false },
  matches = labListed.matches,
  choosing = false,
  needs = false,
  count,
  stopped,
  held = false,
}: ListedAsking) =>
  listedPage({
    asked: askedOf(product.kind === "wanted" ? product.title : labListed.words, labListed.price, 1),
    ask: {
      ...missingOf(above ? labListed.above : null, 1, reached?.count === 0),
      request: requestViewOf({
        product,
        schema: product.kind === "wanted" ? [] : labCompose.open,
        terms,
        above,
        dearer: above && product.kind !== "wanted",
        categories: fixtures.categories,
        chosenCategory: chosenCategory ?? null,
        reached,
        matches,
        choosing,
      }),
      needs,
      counting: count?.kind === "loading",
      notice: stopped ? (
        <PublishStop stopped={stopped} onRetry={noop} onZones={noop} onPhoto={noop} onSearches={noop} />
      ) : count && count.kind !== "loading" ? (
        <CountStop count={count} onRetry={noop} onZones={noop} />
      ) : null,
      send: {
        label: tb(needs ? "listed.complete" : "listed.send"),
        onPress: noop,
        disabled:
          !needs &&
          (reached === null || reached.count === 0 || stopped?.kind === "rateLimited" || retried(stopped ?? null)),
        busy: false,
      },
      onZones: reached?.count === 0 ? noop : null,
      other: tb(above ? "listed.otherPrice" : "listed.otherSearch"),
      held,
      onPrecise: noop,
      onCategory: noop,
      onProduct: noop,
      onProducts: noop,
    },
  });
/** A product the catalog doesn't know, in the buyer's own words. */
const listedWanted = (more: ListedAsking) =>
  listedAsking({ product: wantedProduct(labListed.wanted), matches: [], reached: null, ...more });
const [listedFirst] = labListed.items;
/** What the page says beside the price: none to reserve, several asked for, the price it had when the buyer found it. */
type ListedOneMore = { reservable?: boolean; quantity?: number; before?: number; photos?: number };
const listedOne = (
  { reservable = true, quantity = 1, before, photos = 0 }: ListedOneMore = {},
  online = true,
  more: Partial<ListedOneProps> = {},
) => {
  if (!listedFirst) return <></>;
  const { entry, price } = listedFirst;
  const when = confirmedWhen(price.confirmedAt, Date.parse(labListed.now));
  return (
    <ListedOne
      header={{ title: tb("find.title"), back: tb("find.back") }}
      gone={{ label: tb("listed.backResults"), onPress: noop }}
      onBack={noop}
      one={{
        entry,
        amount: { text: formatAmount(price.amount), spoken: spokenAmount(price.amount) },
        total: totalFor(quantity, price.amount * quantity),
        moved: movedOf(before, price.amount),
        says: {
          text: tb("daily.confirmed", { when: when.text }),
          spoken: tb("daily.confirmed", { when: when.spoken }),
        },
        shop: { name: price.shop.name, zone: price.shop.zone },
        told: saidBy("det_listed", `${price.shop.name} · ${price.shop.zone}`, {}, { photos }) ?? null,
        reservable,
        most: quantity > MOST_AT_A_PRICE ? tb("reserve.quantityMost", { most: MOST_AT_A_PRICE }) : null,
      }}
      stopped={null}
      onShop={noop}
      onReserve={online ? noop : null}
      {...more}
    />
  );
};
/** The same page, opened from a shop's own (ADR-100). */
const shopProductPage = {
  header: { title: tb("shop.productTitle"), back: tb("daily.back") },
  gone: { label: tb("shop.backShop"), onPress: noop },
  onCompare: noop,
};
/** A request with no answer, as it went. */
const listedSent = (stopped: PublishStopped | null) => (
  <SentPage
    onBack={noop}
    asked={askedOf(labListed.words, labListed.price, 1)}
    sent={{
      title: labCompose.family.title,
      line: sentLine(preciseTerms.condition, 1),
      description: labCompose.terms.description,
    }}
    notice={stopped && <PublishStop stopped={stopped} onRetry={null} onZones={noop} onPhoto={noop} onSearches={noop} />}
    waiting={stopped?.kind === "rateLimited"}
    busy={stopped === null}
    onAgain={noop}
  />
);
/** B08 · Recherches for Ben (built from components); handoff 2's F06 with none. */
const searches = (props: Partial<SearchesProps>) => (
  <WithTabs active="recherches">
    <Searches
      zones={fixtures.zones}
      mine={{ items: labMine.items, serverTime: labMine.listTime }}
      onTab={noop}
      onOpen={noop}
      onCreate={noop}
      {...props}
    />
  </WithTabs>
);
/** The commands each state allows (part 4e): F20's under an active request, F24's under an expired
 * one, "Rouvrir pour un autre article" under a fulfilled one. */
const commandsFor = (state: IntentBody["state"], server: string, expires: string): RequestManage =>
  state === "active" && Date.parse(expires) > Date.parse(server)
    ? { onEdit: noop, onZones: noop, onExtend: noop, onClose: noop }
    : state === "active" || state === "expired" || state === "fulfilled"
      ? { onReopen: noop }
      : {};
/** B08 · Ma recherche, as F20 to F25 draw it; each state's change on top. */
const request = (
  change: Partial<IntentBody>,
  stopped?: ComponentProps<typeof Request>["stopped"],
  manage?: Partial<RequestManage>,
  conversations?: ComponentProps<typeof Request>["conversations"],
) => {
  const intent = { ...labMine.intent, ...change };
  return (
    <WithTabs active="recherches">
      <Request
        intent={intent}
        onBack={noop}
        onHelp={noop}
        onCompare={noop}
        stopped={stopped}
        manage={{ ...commandsFor(intent.state, intent.server_time, intent.expires_at), ...manage }}
        conversations={conversations}
      />
    </WithTabs>
  );
};
/** Part 4e: F25's request, reopened for another article. */
const reopened = {
  revision: 2,
  version: 3,
  offers_received: 2,
  expires_at: labMine.reopenedUntil,
  updated_at: labMine.reopenedAt,
  server_time: labMine.reopenedAt,
};
/** Part 4e: an active request with its 2 offers, extended on the 2nd at 14 h (handoff 4's part 4 F15). */
const extended = {
  version: 2,
  offers_received: 2,
  expires_at: labMine.extendedUntil,
  updated_at: labMine.extendedRead,
  server_time: labMine.extendedRead,
};
/** B09 · Comparer les offres for Ben's television (slice 6b), as handoff 0's F03 and handoff 3's
 * part 1 F31 draw it; its other states built from components. */
const compareNow = Date.parse(labCompare.now);
const compare = (
  props: Partial<CompareProps> = {},
  data: { offers?: readonly TheirOffer[]; request?: RequestFacts } = {},
) => (
  <WithTabs active="recherches">
    <CompareOffers
      onBack={noop}
      view={compareOf(data.offers ?? labCompare.offers, data.request ?? labCompare.request, compareNow)}
      budget={labCompare.budget}
      onRetry={noop}
      sort={{ value: "received", open: false, onOpen: noop, onClose: noop, onChoose: noop }}
      onOpen={noop}
      {...props}
    />
  </WithTabs>
);
/** An offer whose product has a photo: the Lab has none to show, so it says « Photo non disponible » (T71). */
const pictured = (offer: TheirOffer): TheirOffer => ({
  ...offer,
  variant: { ...offer.variant, image: { kind: "exact", alt: offer.variant.title, thumb: "", card: "", wide: "" } },
});
/** B09 · Offre privée, as handoff 3's part 1 F29, F30 and F32 to F34 draw it; the declined offer,
 * the decline's question and an offer not there built from components. */
const theirOfferPage = (offer: TheirOffer | null, more: Partial<TheirOfferProps> = {}) => {
  const request = more.request ?? labCompare.request;
  return (
    <WithTabs active="recherches">
      <TheirOfferPage
        onBack={noop}
        backLabel={tb("compare.backOffers")}
        offer={offer}
        request={request}
        now={compareNow}
        checked={false}
        onCheck={noop}
        onRetry={noop}
        decline={{ asking: false, busy: false, onAsk: noop, onConfirm: noop, onCancel: noop }}
        onOthers={noop}
        onRequest={noop}
        offline={false}
        // Slice 6c: « Poser une question privée » where the flow offers it, an offer still in the
        // comparison (F29).
        {...(offer && !isHistory(stateAt(offer, more.now ?? compareNow)) ? { onAsk: noop } : {})}
        // Slice 7a: « Réserver » on an active offer, as F29 and F30 draw it.
        {...(offer && stateAt(offer, more.now ?? compareNow) === "active" ? { onReserve: noop } : {})}
        onShop={offer?.storefrontId ? noop : undefined}
        {...more}
      />
    </WithTabs>
  );
};
const [hisenseOffer, tclOffer] = labCompare.offers;
const offerSays = () => (hisenseOffer ? saidBy(LAB_SAID, place(hisenseOffer), {}) : null);
/** B22 before reserving (slice 7a), as handoff 3's part 1 F37, F40 and F42 draw it; a try not
 * confirmed built from components. Outside the tabs, as the flow opens it. */
const reserveNow = Date.parse(labReserve.now);
const reserveReview = (more: Partial<ComponentProps<typeof ReservationReview>> = {}) => (
  <ReservationReview
    onBack={noop}
    backLabel={tb("reserve.backOffer")}
    stopped={null}
    review={reviewOf(labReserve.offer, labReserve.preview, reserveNow)}
    changed={null}
    stock={null}
    product={productOf(labReserve.offer)}
    refused={null}
    notice={null}
    busy={false}
    offline={false}
    unconfirmed={false}
    onReserve={noop}
    onOthers={noop}
    onShop={noop}
    {...more}
  />
);
const priceChanged = () =>
  reserveReview({
    review: reviewOf(labReserve.revised, labReserve.revisedPreview, reserveNow),
    changed: changedOf(labReserve.revised, labReserve.seenTotal, false, { onTick: noop, onRefuse: noop }),
    product: productOf(labReserve.revised),
  });
/** B22 at a price of the day (Stage 3, slice 7), as src/daily/ReservePriceFlow.tsx draws it: `typed` that many,
 * which the server has judged. */
const dayReserveNow = Date.parse(labDayReserve.now);
const dayReview = (
  typed = "1",
  more: Partial<ComponentProps<typeof ReservationReview>> = {},
  price: Partial<Priced> = {},
) => {
  const priced = { ...labDayReserve.price, ...price };
  return reserveReview({
    backLabel: tb("daily.back"),
    review: priceReviewOf(priced, quantityIn(typed), labDayReserve.preview, dayReserveNow),
    product: { title: priced.entry.title, photo: priced.entry, lines: [priced.shop] },
    quantity: priceQuantity(typed, noop, null),
    onward: tb("reserve.backPrices"),
    ...more,
  });
};
/** B22 / Ma réservation (slice 7a), as F39, F41 and F43 draw it; to collect, the cancellation asked
 * and a reservation not there built from components. */
type Reserved = TheirReservation;
/** B22 / Mes réservations (slice 7b), as handoff 3's part 1 F38 draws it; the history and the list
 * kept offline built from components. Inside Moi's tab, as F38 draws it. */
type OwnLab = (typeof labMyReservations.history)[number];
const myReservations = (
  items: readonly OwnLab[],
  at: string,
  more: Partial<ComponentProps<typeof MyReservations>> = {},
) => {
  const now = Date.parse(at);
  const split = splitReservations(items, now);
  return (
    <WithTabs active="moi">
      <MyReservations
        onBack={noop}
        list={{
          due: split.due.map((one) => reservationCardOf(one, now)),
          history: split.history.map((one) => reservationCardOf(one, now)),
        }}
        stopped={null}
        onOpen={noop}
        {...more}
      />
    </WithTabs>
  );
};
/** M12 · Réservations (slice 7c) for Maison Awa · Gounghin, as handoff 3's part 2 F28 and F29 draw
 * them: the list seen by a cashier, the release by a manager, inside Ventes. */
const sales = (children: ReactNode) => (
  <WithTabs active="ventes" pro as={["confirm_pickups"]}>
    {children}
  </WithTabs>
);
const shopNow = Date.parse(labShopReservations.now);
/** Ventes (ADR-108), as a cashier sees it unless `header` says otherwise. */
const salesPage = (
  items: readonly ShopReservation[] | null,
  view: SalesView = "ready",
  more: Partial<ComponentProps<typeof Sales>> = {},
) => {
  const shown = salesOf(items ?? [], shopNow, view);
  return sales(
    <Sales
      header={awaTop}
      views={shown.views}
      view={view}
      onView={noop}
      cards={items ? shown.cards : null}
      none={shown.none}
      typed=""
      onType={noop}
      found={null}
      onOpen={noop}
      {...more}
    />,
  );
};
const salesFinds = (typed: string, more: Partial<SalesFound> = {}) =>
  salesPage(labShopReservations.all, "ready", {
    typed,
    found: {
      cards: salesFound(labShopReservations.all, shopNow, typed),
      none: null,
      searching: false,
      failed: null,
      offline: false,
      ...more,
    },
  });
const shopReleased = () =>
  sales(
    <ReleasedReservation
      header={awaHeader}
      released={releasedOf(labShopReservations.released, shopNow)}
      onMovement={noop}
      onBack={noop}
    />,
  );
/** M16 and M17 · the counter (slice 8b) for Maison Awa · Gounghin, as handoff 3's part 2 F30 to F36
 * and handoff 0's F21 draw it, seen by a cashier, inside Ventes. */
const counterNow = Date.parse(labCounter.now);
/** M18 · the shop's money (Stage 4, slice 4) for Boutique A · Gounghin's owner, as handoff 7's F08 and F09 draw it,
 * inside Boutique. */
const moneyHeader = <ProHeader {...labMoney.shop} onBack={noop} />;
const money = (read: ShopMoney | null, more: Partial<ComponentProps<typeof MoneyPage>> = {}) =>
  shop(
    <MoneyPage
      header={moneyHeader}
      view={read ? moneyViewOf(read, labMoney.now) : null}
      stale={null}
      refreshing={null}
      failed={null}
      onBlocked={noop}
      onAccount={noop}
      {...more}
    />,
  );
const blockedMoney = (read: BlockedMoney | null, more: Partial<ComponentProps<typeof BlockedPage>> = {}) =>
  shop(
    <BlockedPage
      header={moneyHeader}
      view={read ? blockedViewOf(read, labMoney.now) : null}
      stale={null}
      refreshing={null}
      failed={null}
      onCase={noop}
      onAsk={noop}
      {...more}
    />,
  );
const moneyStale = { refreshedAt: labMoney.now, onRetry: noop };
/** M18 · « Compte de versement » (slice 5), as handoff 7's F10 draws it, and its change in two steps. */
const account = (read: AccountView | null, more: Partial<ComponentProps<typeof AccountPage>> = {}) =>
  shop(
    <AccountPage
      header={moneyHeader}
      view={read ? accountPageOf(read, labAccount.now) : null}
      stale={null}
      refreshing={null}
      failed={null}
      onChange={noop}
      offline={false}
      {...more}
    />,
  );
const accountStep = {
  header: moneyHeader,
  simulated: true,
  busy: false,
  offline: false,
  stopped: null,
  tooMany: null,
  held: false,
  attempt: 0,
  onSubmit: noop,
};
const accountNumber = (more: Partial<ComponentProps<typeof AccountNumber>> = {}) =>
  shop(
    <AccountNumber
      {...accountStep}
      first={false}
      networks={labAccount.networks}
      network={labAccount.typed.network}
      onNetwork={noop}
      phone={labAccount.typed.phone}
      onPhone={noop}
      holders={labAccount.holders}
      holder={labAccount.typed.holder}
      onHolder={noop}
      coded={false}
      {...more}
    />,
  );
const accountCode = (more: Partial<ComponentProps<typeof AccountCode>> = {}) =>
  shop(
    <AccountCode
      {...accountStep}
      suffix={labAccount.codeSuffix}
      network="Réseau B"
      phone={labAccount.typed.phone}
      holder={labAccount.typed.holder}
      onEdit={noop}
      lost={false}
      code=""
      onCode={noop}
      resendIn={42}
      resending={false}
      resendHeld={false}
      onResend={noop}
      autoFocus={false}
      {...more}
    />,
  );
/** M19 · the shop's cases (Stage 4, slice 6a) for the same owner, as handoff 7's F11 and F12 draw them, in Boutique. */
const shopCases = (read: readonly ShopCaseSummary[] | null, more: Partial<ComponentProps<typeof CasesPage>> = {}) =>
  shop(
    <CasesPage
      header={moneyHeader}
      view={read ? shopCaseListOf(read, ["manage_branches", "view_settlements"], labShopCases.now) : null}
      stale={null}
      refreshing={null}
      failed={null}
      onOpen={noop}
      {...more}
    />,
  );
const caseAnswering = (more: Partial<AnsweringProps> = {}): AnsweringProps => ({
  kind: "answer",
  text: labShopCases.answer,
  onText: noop,
  photo: { kind: "none" },
  onPick: noop,
  onPhotoAgain: noop,
  onPhotoRemove: noop,
  notice: null,
  held: false,
  busy: false,
  offline: false,
  ready: true,
  onSend: noop,
  onCancel: null,
  ...more,
});
const shopCasePage = (read: ShopCase | null, more: Partial<ComponentProps<typeof ShopCasePage>> = {}) =>
  shop(
    <ShopCasePage
      header={moneyHeader}
      view={read ? shopCaseViewOf(read, read.serverTime) : null}
      stale={null}
      refreshing={null}
      failed={null}
      gone={false}
      told={null}
      answering={null}
      onAdd={noop}
      onContest={read?.canAppeal ? noop : null}
      {...more}
    />,
  );
const newCase = (view: NewCaseView | null, more: Partial<ComponentProps<typeof NewCasePage>> = {}) =>
  shop(
    <NewCasePage
      header={moneyHeader}
      view={view}
      stale={null}
      refreshing={null}
      failed={null}
      gone={false}
      told={null}
      answering={caseAnswering({ kind: "new", text: "", ready: false })}
      {...more}
    />,
  );
const askedOfSale = caseAnswering({ kind: "new", text: labShopCases.words });
/** M04 · Accueil (slice 8d) for Maison Awa · Gounghin: its owner's, as handoff 0's F19 and handoff 2's
 * F12 draw it, and the cashier's, as handoff 3's part 2 F01 does. */
const homeTab = (children: ReactNode, as?: BranchAccess["capabilities"]) => (
  <WithTabs active="accueil" pro {...(as ? { as } : {})}>
    {children}
  </WithTabs>
);
/** The clients' requests on it (src/pro/requestWords.ts): what each part gives. */
const waiting = (
  leads: readonly OwnLead[],
  asked: readonly AskedPack[] = [],
  failed: string | null = null,
): RequestsProps => ({
  cards: failed ? null : requestsOf(leads, asked, askedNow),
  failed: failed ? { title: failed, retry: noop } : null,
  onOpen: noop,
  onAnswers: noop,
});
const dashboard = (counts: ShopCounts | null, more: Partial<ComponentProps<typeof Dashboard>> = {}) =>
  homeTab(
    <Dashboard
      header={awaTop}
      todos={counts ? todosOf(counts, labDashboard.owner) : null}
      all
      requests={waiting(labLeads.list, [labAsked.two])}
      onOpen={noop}
      {...more}
    />,
  );
/** M23 as its owner reads it (src/pro/WantedFlow.tsx). */
const shopWantedPage = (plan: ShopWanted, more: Partial<ShopWantedPageProps> = {}) => {
  const view = wantedPageOf(plan, wantedNow);
  return homeTab(
    <ShopWantedPage
      header={ownerHeader}
      view={view}
      gone={null}
      stopped={null}
      stale={null}
      refreshing={null}
      chosen={view && firstChoice(view.choices)}
      onChoose={noop}
      answer={{ onCreate: noop, onPropose: noop, busy: false, notice: null, waiting: false, offline: false }}
      onPlan={noop}
      {...more}
    />,
  );
};
const counterHome = (more: Partial<ComponentProps<typeof CounterDashboard>> = {}) =>
  homeTab(
    <CounterDashboard
      header={awaTop}
      cards={labShopReservations.several.slice(0, 1).map((one) => shopCardOf(one, shopNow))}
      onOpen={noop}
      onSearch={noop}
      {...more}
    />,
    ["confirm_pickups"],
  );
const handover = (more: Partial<ComponentProps<typeof HandoverForm>> = {}) =>
  sales(
    <HandoverForm
      header={awaHeader}
      view={handoverOf(labCounter.ready, counterNow)}
      code={labCounter.enteredCode}
      onCode={noop}
      receipt={labCounter.receiptNumber}
      onReceipt={noop}
      acked
      onAck={noop}
      waiting={false}
      busy={false}
      ready
      offline={false}
      onConfirm={noop}
      place={awaPlace}
      {...more}
    />,
  );
const handoverReceipt = (done: boolean) => {
  const receipt = receiptOf(labCounter.collected, counterNow);
  if (!receipt) throw new Error("the Lab's handed-over purchase has its receipt");
  return sales(<HandoverReceipt header={awaHeader} done={done} receipt={receipt} met={!done} onBack={noop} />);
};
/** One a Plan d'offre made (Stage 6, slice 9), at Boutique A · Gounghin's counter as handoff 8's F17 draws it: its owner,
 * who may also say that it can't be supplied. */
const planNow = Date.parse(labPlanSales.now);
const planPlace = tp("scope", { business: labMoney.shop.business, branch: labMoney.shop.branch });
const planSale = (purchase: CounterPurchase, more: Partial<ComponentProps<typeof HandoverForm>> = {}) =>
  handover({
    header: moneyHeader,
    view: handoverOf(purchase, Date.parse(purchase.serverTime)),
    place: planPlace,
    onCannot: noop,
    ...more,
  });
const planOver = (purchase: CounterPurchase, onStock: (() => void) | null = null) => {
  const over = overOf(purchase);
  if (!over) throw new Error("the Lab's ended sale is a plan's");
  return sales(
    <HandoverOver header={moneyHeader} over={over} onStock={onStock} onBack={noop} backLabel={tp("counter.back")} />,
  );
};
const cannot = (more: Partial<ComponentProps<typeof CannotSupply>> = {}) => {
  const view = cannotOf(labPlanSales.deposit);
  if (!view) throw new Error("the Lab's sale to hand over is a plan's");
  return sales(
    <CannotSupply
      header={moneyHeader}
      view={view}
      reason=""
      onReason={noop}
      most={REASON_LENGTH}
      notice={null}
      busy={false}
      offline={false}
      onConfirm={noop}
      onKeep={noop}
      place={planPlace}
      {...more}
    />,
  );
};
/** « Ma réservation » (docs/plans/simple-reservation.md): by its state as of `at`, its code before the
 * check, shown, or masked offline. */
const reservationPage = (
  reservation: Reserved | null,
  at: string,
  options: {
    /** Ticked, and the code read (F44's PNG); otherwise before the check (F44's HTML, D5). */
    shown?: boolean;
    /** Ticked with no code at hand (part 5's F08: nothing of the old code, even hidden). */
    checked?: boolean;
    offline?: boolean;
    handedOverAt?: string;
    reissue?: Partial<CodeProps["reissue"]>;
    cancelling?: boolean;
    /** What comes back of a plan's. */
    refund?: Refund;
  } = {},
) => (
  <ReservationPage
    onBack={noop}
    view={
      reservation
        ? reservationViewOf(reservation, Date.parse(at), {
            masked: options.offline ?? false,
            handedOverAt: options.handedOverAt ?? null,
            request: labReserve.request,
            old: options.offline ?? false,
            refund: options.refund ?? null,
          })
        : null
    }
    stopped={reservation ? null : { kind: "gone" }}
    stale={options.offline ? { reason: "offline", refreshedAt: refreshedOf(labPickup.refreshedAt) } : null}
    code={{
      checked: options.checked ?? options.shown ?? false,
      onCheck: noop,
      onShow: noop,
      shown: options.shown ? { digits: labPickup.code, spoken: codeSpoken(labPickup.code) } : null,
      loading: false,
      failed: null,
      offline: options.offline ?? false,
      reissue: {
        asking: false,
        busy: false,
        unconfirmed: false,
        notice: null,
        onAsk: noop,
        onConfirm: noop,
        onKeep: noop,
        onRetry: noop,
        ...options.reissue,
      },
    }}
    cancel={{
      offered:
        reservation !== null && !reservation.plan && ["ready", "held"].includes(kindOf(reservation, Date.parse(at))),
      asking: options.cancelling ?? false,
      busy: false,
      notice: null,
      onAsk: noop,
      onConfirm: noop,
      onKeep: noop,
    }}
    onConversation={reservation?.plan ? undefined : noop}
    onShop={reservation?.storefrontId ? noop : undefined}
    onReport={reservation && !reservation.plan && kindOf(reservation, Date.parse(at)) === "ready" ? noop : undefined}
    onHelp={reservation?.plan && kindOf(reservation, Date.parse(at)) === "ready" ? noop : undefined}
    simulated={reservation?.plan?.simulated ?? false}
    onPayment={reservation?.plan ? noop : undefined}
    follow={reservation?.onHold ? { line: caseLineOf(labSupport.review, Date.parse(at)), onPress: noop } : null}
    onResume={noop}
    onReceipt={noop}
    onRetry={noop}
    offline={options.offline ?? false}
  />
);
/** B24 (docs/plans/simple-reservation.md): « Mon reçu », and « Mon avis » on its own page, the form
 * empty or as Ben filled it in, or the review given. */
const receiptPage = (
  purchase: MyPurchase | null,
  at: string,
  read: Partial<PurchaseRead> = {},
  refunds: TheirPayment["refunds"] = [],
) => (
  <ReceiptPage
    onBack={noop}
    view={purchase ? receiptViewOf(purchase, Date.parse(at), { fees: 0, refunds }) : null}
    stopped={purchase ? null : { kind: "gone" }}
    stale={null}
    onReview={noop}
    onHelp={noop}
    onPayment={purchase?.paymentId ? noop : null}
    simulated={Boolean(purchase?.paymentId)}
    {...read}
  />
);
const reviewPage = (purchase: typeof labReceipt.purchase, at: string, form: Partial<ReviewFormProps> = {}) => (
  <ReviewPage
    onBack={noop}
    view={receiptViewOf(purchase, Date.parse(at))}
    stopped={null}
    stale={null}
    form={{
      ratings: {},
      onRate: noop,
      text: "",
      onText: noop,
      textError: null,
      attempt: 0,
      notice: null,
      held: false,
      busy: false,
      offline: false,
      onPublish: noop,
      ...form,
    }}
  />
);
const noStop: StopFollowingProps = { name: null, onStop: noop, onKeep: noop };
/** B31 · La boutique (slice 9; ADR-100), as the founder's drawing of 31 December 2026 shows it, with one review, and its
 * states built from components. */
const shopPage = (
  shop: Shop | null,
  more: Partial<ShopPageProps> = {},
  reviews: readonly PublicReview[] = [labShop.review],
) => (
  <ShopPage
    onBack={noop}
    view={shop ? shopViewOf(shop, Date.parse(shop.serverTime)) : null}
    stopped={null}
    stale={null}
    follow={heart()}
    stop={noStop}
    onShare={noop}
    changed={false}
    reviews={{ kind: "read", items: reviews.map(reviewViewOf), newest: null }}
    products={{ all: false, onAll: noop, onOpen: noop }}
    plans={{ all: false, onAll: noop, onOpen: noop }}
    branches={{ open: false, onToggle: noop, onChoose: noop }}
    {...more}
  />
);

/** B10 and B11 · Le Prix du Jour (Stage 3, slice 4a), as its flow draws them (src/daily/DayFlow.tsx). */
const dayList = (typed = "", more: Partial<DayListProps> = {}) => {
  const found = findPacks(labDay.packs, typed);
  return (
    <DayList
      onBack={noop}
      zones={labDay.zones}
      words={typed}
      onWords={noop}
      onSubmit={noop}
      packs={found.packs.map((one) => homePackViewOf(one, Date.parse(labDay.now)))}
      otherFormats={found.otherFormats}
      capped={null}
      followed
      missing={found.packs.length === 0 ? tb("daily.noMatchBody") : null}
      help={null}
      mic={{ onMic: noop, line: null, onSettings: noop }}
      stopped={null}
      stale={null}
      onOpen={noop}
      onWiden={null}
      onPropose={noop}
      {...more}
    />
  );
};
/** B10 in the buyer's own words (slice 10): `typed` as they wrote it, `list` the packs it found. */
const dayHelp = (typed: string, help: DayHelp, list = "") =>
  dayList(typed, {
    packs:
      list === "" ? [] : findPacks(labDay.packs, list).packs.map((one) => homePackViewOf(one, Date.parse(labDay.now))),
    missing: null,
    help,
  });
const dayPrices = (comparison: DayComparison | null, more: Partial<DayPricesProps> = {}) => (
  <DayPrices
    onBack={noop}
    zones={labDay.zones}
    view={comparison ? pricesViewOf(comparison, Date.parse(labDay.now)) : null}
    stopped={null}
    stale={null}
    unknown={false}
    says={{}}
    onShop={noop}
    onReserve={noop}
    heart={heart()}
    answers={null}
    ask={null}
    alert={comparison?.prices.length ? { own: false, onOpen: noop } : null}
    onWiden={comparison?.prices.length === 0 ? noop : null}
    {...more}
  />
);

/** The first shop of `labDay.several` tells more about it, in writing and in its own voice (ADR-092). */
const LAB_SAID = "det_lab";
const saidBy = (
  id: string,
  shop: string,
  {
    heard = null,
    failed = false,
    report = {},
  }: { heard?: VoiceNoteView["heard"]; failed?: boolean; report?: LabReport },
  { note = labNote.value, photos = 0 }: { note?: string; photos?: number } = {},
) =>
  shopSays(
    {
      id,
      note,
      voice: { seconds: 14 },
      ...(photos === 0 ? {} : { photos: Array.from({ length: photos }, () => ({ small: "", large: "", shape: 1 })) }),
    },
    {
      shop,
      sound: { heard: heard && { id, ...heard }, failed: failed ? { id, gone: false } : null, press: noop },
      hear: () => Promise.reject(new Error("lab")),
      reportOf: () =>
        detailsReportView(
          labReportFlow(report),
          id,
          shop,
          detailsReportWords(),
          true,
          report.failures ?? {},
          noop,
          noop,
        ),
    },
  );
const daySays = (state: Parameters<typeof saidBy>[2] = {}, photos = 0) => {
  const [first] = labDay.several.prices;
  const says = first && saidBy(LAB_SAID, `${first.shop.name} · ${first.shop.zone}`, state, { photos });
  return first && says ? { [first.id]: says } : {};
};
/** B11 / Aucun prix and B12 · Demander le prix (slice 5), as its flows draw them (src/daily/useAsk.ts,
 * src/daily/AskFlow.tsx). */
const askAction = { busy: false, offline: false, held: false, notice: null, onAsk: noop };
const asks = (
  {
    asked = null,
    shops = 4,
    added = false,
  }: Partial<{ asked: typeof labAsk.asked | null; shops: number; added: boolean }> = {},
  more: Partial<DayPricesProps> = {},
) => {
  const zones = added ? [...labAsk.zones, labAsk.added] : labAsk.zones;
  return dayPrices(labDay.none, {
    zones: zones.map((zone) => zone.name),
    ask: { words: askWordsOf(zones, asked, shops, Date.parse(labAsk.now)), action: askAction },
    ...more,
  });
};
const askedPage = (asked: AskedDetail) => (
  <AskedPage
    onBack={noop}
    view={askedViewOf(asked, Date.parse(asked.serverTime))}
    stopped={null}
    stale={null}
    again={askAction}
    onShop={noop}
    onReserve={noop}
    onPrices={noop}
  />
);

const same = (text: string) => ({ text, spoken: text });
/** B26 · Favoris and B27 · Mes économies (Stage 3, slice 9), as their flow draws them (src/saved/SavedFlow.tsx),
 * and the heart of a pack's page or a shop's. */
const heart = (kept = false, more: Partial<HeartProps> = {}): HeartProps => ({
  kept,
  added: false,
  notice: null,
  onPress: noop,
  ...more,
});
const savedNow = Date.parse(labSaved.now);
const favourites = (items: readonly KeptPack[], more: Partial<FavouritesPageProps> = {}) => (
  <FavouritesPage
    onBack={noop}
    items={items.map((one) => favouriteViewOf(one, savedNow, true))}
    stopped={null}
    stale={null}
    notice={null}
    onOpen={noop}
    onHeart={noop}
    {...more}
  />
);
/** « Les boutiques » and « Mes boutiques » (ADR-100), as their flows draw them (src/shops/). */
const shopRows = (
  shops: readonly ShopCard[],
  followed: readonly ShopCard[] = labShops.followed,
  looking: string | null = null,
): ShopRowView[] =>
  shops.map((one) => ({
    id: one.id,
    name: one.name,
    line: shopLine(one, looking),
    photo: one.photo,
    followed: followed.some(({ id }) => id === one.id),
    closed: one.closed,
  }));
const shopsPage = (more: Partial<ShopsPageProps> = {}) => (
  <ShopsPage
    onBack={noop}
    zones={labShops.zones}
    onZones={noop}
    words=""
    onWords={noop}
    categories={labShops.categories}
    category={null}
    onCategory={noop}
    shops={shopRows(labShops.all)}
    more={null}
    stopped={null}
    stale={null}
    notice={null}
    onOpen={noop}
    onFollow={noop}
    stop={noStop}
    {...more}
  />
);
const newsNow = Date.parse(labShops.now);
const newsViews = (news: readonly ShopNews[]) =>
  news.flatMap((one) => newsViewOf(one, newsNow, labShops.now, null) ?? []);
const myShopsPage = (more: Partial<MyShopsPageProps> = {}) => (
  <MyShopsPage
    onBack={noop}
    view="news"
    onView={noop}
    shops={shopRows(labShops.followed)}
    shopsStopped={null}
    shopsStale={null}
    news={newsViews(labShops.news)}
    newsStopped={null}
    newsStale={null}
    more={null}
    onNews={noop}
    notice={null}
    onOpen={noop}
    onFollow={noop}
    onDiscover={noop}
    stop={noStop}
    {...more}
  />
);
const homeShops = (followed: readonly ShopCard[]): HomeShopsProps => ({
  followed: shopRows(followed, followed),
  onDiscover: noop,
  onAll: noop,
  onOpen: noop,
});
const savings = (items: readonly Saving[], total: number | null = null) => (
  <SavingsPage
    onBack={noop}
    total={total === null ? null : totalOf(total)}
    items={items.map((one) => savingViewOf(one, labSaved.now))}
    stopped={null}
    stale={null}
  />
);
/** B28 and Accueil's card (Stage 4, slice 2), as their flow draws them (src/payments/PaymentsFlow.tsx). */
const payments = (items: readonly PaymentLine[], more: Partial<PaymentsPageProps> = {}) => (
  <PaymentsPage
    onBack={noop}
    items={items.map((one) => paymentLineOf(one, labPayments.now))}
    kept={[]}
    simulated={items.some((one) => one.simulated)}
    stopped={null}
    stale={null}
    onOpen={noop}
    {...more}
  />
);
const paymentsStopped = (stopped: PaymentsPageProps["stopped"]) => (
  <PaymentsPage onBack={noop} items={null} kept={[]} simulated={false} stopped={stopped} stale={null} onOpen={noop} />
);
const paymentPage = (one: TheirPayment | null, more: Partial<PaymentPageProps> = {}) => (
  <PaymentPage
    onBack={noop}
    view={one && paymentViewOf(one, one.serverTime)}
    kept={null}
    help={
      one && {
        follows: one.caseId !== null,
        onPress: noop,
        onShop: one.caseId !== null && one.problems.length > 0 ? noop : null,
      }
    }
    gone={false}
    stopped={null}
    stale={null}
    check={one?.canCheck ? { onPress: noop, busy: false, offline: false, said: null } : null}
    partner={one?.payUrl ? { opening: false, onOpen: noop, busy: false, failed: false, offline: false } : null}
    onPlan={null}
    {...more}
  />
);
const paymentsStale = { reason: "offline" as const, refreshedAt: refreshedOf(labPayments.now), onRetry: noop };
/** B15 and B16 (Stage 6, slice 2), Wednesday 2 December at 9 h. */
const plansStale = { reason: "offline" as const, refreshedAt: refreshedOf(labPlans.now), onRetry: noop };
/** B17, `before`: the quote its buyer had read. `wanted`: how many they ask for, and what's left. */
const join = (
  plan: TheirPlan | null,
  quote: PlaceQuote | null,
  more: Partial<JoinProps> = {},
  before: PlaceQuote | null = quote,
  wanted: Partial<Wanted> = {},
) => (
  <Join
    onBack={noop}
    view={
      plan &&
      quote &&
      before &&
      joinViewOf({ quote, plan }, { quote: before, plan }, Date.parse(quote.serverTime), {
        quantity: quote.quantity,
        most: plan.maxEach,
        left: false,
        counting: (wanted.quantity ?? quote.quantity) !== quote.quantity,
        ...wanted,
      })
    }
    onPieces={noop}
    held={false}
    stopped={null}
    ended={null}
    network="net_a"
    onNetwork={noop}
    collects={false}
    onCollects={noop}
    accepted={false}
    onAccept={noop}
    onTerms={noop}
    waits={null}
    busy={false}
    locked={false}
    said={null}
    onPay={noop}
    {...more}
  />
);
const planLines = (items: readonly TheirPlan[]) =>
  items.flatMap((one) => planLineOf(one, Date.parse(labPlans.now), one.serverTime) ?? []);
const wantedNow = Date.parse(labWanted.now);
/** Debby's: their own freezer and the television they joined, then Karim's generator. */
const buyingSide = (more: Partial<BuyingSide> = {}): BuyingSide => ({
  mine: [labWanted.joined, labWanted.mine].flatMap((one) => wantedLineOf(one, wantedNow, one.role) ?? []),
  mineStopped: null,
  plans: [labWanted.generator].flatMap((one) => wantedLineOf(one, wantedNow) ?? []),
  stopped: null,
  stale: null,
  onOpen: noop,
  onCreate: noop,
  ...more,
});
const wantedReport = (id: string) =>
  detailsReportView(labReportFlow({}), id, "", buyingReportWords(), true, {}, noop, noop);
/** « Quitter le plan » (B33). */
const quitting = (asking = false): LeaveProps => ({
  asked: { text: tb("buying.leave.body"), spoken: tb("buying.leave.body") },
  asking,
  busy: false,
  notice: null,
  waiting: false,
  offline: false,
  left: null,
  payment: null,
  onAsk: noop,
  onConfirm: noop,
  onKeep: noop,
});
const buyingPlan = (one: TheirWanted, more: Partial<BuyingPlanPageProps> = {}) => {
  const view = wantedViewOf(one, wantedNow);
  return (
    <BuyingPlanPage
      onBack={noop}
      view={view}
      join={view.joins ? { onPress: noop, offline: false } : null}
      onZones={view.changes ? noop : null}
      leave={view.leaves || view.closes ? quitting() : null}
      gone={null}
      stopped={null}
      stale={null}
      onOffer={noop}
      onShare={view.shares ? noop : null}
      report={view.reports ? wantedReport(one.id) : null}
      {...more}
    />
  );
};
/** From a Plan d'achat, a shop in another of its zones (B34; T18): `done`, once it's added. */
const addZone = (done: boolean) => {
  const shown = { ...labPlans.rice, at: { address: "Rue de l’école", landmark: "En face de la pharmacie" } };
  const { zone } = shown.shop;
  const { title, body } = zoneAsked(shown);
  return plan(shown, {
    outside: done ? null : tb("buying.add.outside", { zone }),
    zone: {
      title,
      adding: { ...quitting(!done), asked: done ? null : body },
      done: done ? tb("buying.add.added", { zone }) : null,
    },
  });
};
/** « Fermer mon plan » (B33). */
const closing = (): LeaveProps => ({
  ...quitting(true),
  asked: { text: tb("buying.close.body"), spoken: tb("buying.close.body") },
});
/** B32 · Créer un Plan d'achat: Ben's, for « Téléviseur 43 pouces ». */
const createForm = (more: Partial<CreateFormProps> = {}) => (
  <CreateForm
    onBack={noop}
    entry={{ ...labCompose.family, attributes: [] }}
    line={productLine(labCompose.family)}
    onChange={noop}
    open={[]}
    answers={{}}
    onAnswers={noop}
    conditions={["new", "used", "either"]}
    condition="new"
    onCondition={noop}
    desired="110000"
    onDesired={noop}
    zones={labPublish.defaults.map(({ name }) => name)}
    onZones={noop}
    name="Ben"
    ask={null}
    errors={NO_ERRORS}
    attempt={0}
    notice={null}
    also={null}
    waits={null}
    busy={false}
    onPublish={noop}
    {...more}
  />
);
/** « Où peux-tu retirer le produit ? »: Debby's zones, or those they ticked. */
const joinPlan = (theirs: readonly { id: string; name: string }[], more: Partial<PlanZonesProps> = {}) => {
  const selected = labWanted.tv.zones.flatMap(({ id }) => (theirs.some((one) => one.id === id) ? [id] : []));
  return (
    <PlanZones
      onBack={noop}
      view={zonesViewOf(labWanted.tv, wantedNow, selected.length, theirs)}
      selected={selected}
      onToggle={noop}
      onAll={noop}
      held={null}
      stopped={null}
      notice={null}
      waits={selected.length === 0 ? tb("prefs.zonesNone") : null}
      busy={false}
      onSend={noop}
      {...more}
    />
  );
};
const plans = (more: Partial<PlansProps> = {}) => (
  <WithTabs active="bons-plans">
    <Plans
      kind="offers"
      zones={fixtures.zones}
      onKind={noop}
      mine={[]}
      mineStopped={null}
      plans={planLines(labPlans.items)}
      simulated
      stopped={null}
      stale={null}
      onOpen={noop}
      buying={buyingSide()}
      {...more}
    />
  </WithTabs>
);
/** Slice 5 (B04, B15): the fan's plan, which Debby takes part in. */
const myPlans = [
  myPlanOf(
    { plan: labPlans.joined, place: { state: "confirmed", checking: false } },
    Date.parse(labPlans.now),
    labPlans.now,
  ),
];
const homePlan = (one: TheirPlan, theirs = false) => homePlanOf(one, Date.parse(labPlans.now), labPlans.now, theirs);
/** « Annuler ma participation » of `one` (B20). */
const leaving = (one: TheirPlan, more: Partial<LeaveProps> = {}): LeaveProps => {
  const leave = planViewOf(one, Date.parse(labPlans.now)).place?.leave;
  return {
    asked: leave ?? null,
    asking: false,
    busy: false,
    notice: null,
    waiting: false,
    offline: false,
    left: null,
    payment: null,
    onAsk: noop,
    onConfirm: noop,
    onKeep: noop,
    ...more,
  };
};
/** The same with four photos of the product. */
const photographed = <T extends { entry: BuyerEntry }>(one: T): T => ({
  ...one,
  entry: { ...one.entry, photos: labPhotos.buyer },
});
const plan = (one: TheirPlan | null, more: Partial<PlanPageProps> = {}, now = labPlans.now) => (
  <PlanPage
    onBack={noop}
    view={one && planViewOf(one, Date.parse(now))}
    gone={null}
    outside={null}
    stopped={null}
    stale={null}
    onTerms={noop}
    onPlan={noop}
    join={{ onPress: noop, offline: false }}
    onPayment={noop}
    leave={one && leaving(one)}
    onPickup={noop}
    onShare={noop}
    {...more}
  />
);
const planTerms = (one: TheirPlan) => (
  <PlanTerms
    onBack={noop}
    product={{ title: one.entry.title, simulated: one.simulated }}
    terms={planTermsOf(one, Date.parse(labPlans.now))}
  />
);
const homePlans = (plans: HomePlansProps["plans"]) =>
  home({ plans: { plans, simulated: true, readAt: null, onAll: noop, onOpen: noop }, prices: homePrices() });
const homePayment = (card: PaymentCardView, others = false) =>
  home({ name: "Debby", zones: labDay.zones, payment: { card, onAll: others ? noop : null, onOpen: noop } });
const moi = (more: Partial<Extract<MeProps, { signedIn: true }>> = {}) => (
  <WithTabs active="moi">
    <Me
      signedIn
      name={fixtures.name}
      phoneSuffix={fixtures.phoneSuffix}
      onPreferences={noop}
      onReservations={noop}
      onPayments={null}
      onFavourites={null}
      savings={null}
      onSupport={noop}
      onPro={noop}
      onSignOut={noop}
      {...more}
    />
  </WithTabs>
);
/** B25 · Mes alertes (Stage 3, slice 8), as its flow draws them (src/daily/AlertFlow.tsx). */
const alertsAt = Date.parse(labAlerts.later);
const alertsPage = (alerts: readonly PriceAlert[], more: Partial<AlertsPageProps> = {}) => (
  <AlertsPage
    onBack={noop}
    alerts={alerts.map((one) => alertViewOf(one, alertsAt))}
    stopped={null}
    stale={null}
    onOpen={noop}
    onPrice={noop}
    {...more}
  />
);
const alertPage = (more: Partial<AlertPageProps> = {}) => (
  <AlertPage
    onBack={noop}
    kind="new"
    pack={{ entry: labAlerts.rice.entry, detail: "" }}
    stopped={null}
    stands={null}
    field={{ typed: String(labAlerts.rice.target), onType: noop, error: undefined, attempt: 0 }}
    lowest={lowestLine(labAlerts.lowest, Date.parse(labAlerts.now))}
    facts={same(tb("alerts.days", { zones: zonesText(labAlerts.zones) }))}
    myZones={null}
    notice={null}
    main={{ label: tb("alerts.create"), onPress: noop }}
    onPause={null}
    remove={null}
    busy={null}
    offline={false}
    held={false}
    onAlerts={noop}
    {...more}
  />
);
const ownAlert = (alert: PriceAlert, main: string, more: Partial<AlertPageProps> = {}) => {
  const view = alertViewOf(alert, Date.parse(labAlerts.now));
  return alertPage({
    kind: "own",
    stands: view.stands,
    lowest: null,
    facts: view.facts,
    main: { label: main, onPress: noop },
    remove: { asking: false, onAsk: noop, onKeep: noop, onConfirm: noop, notice: null },
    ...more,
  });
};

/** B30 · Assistance (slice 10), as handoff 3's part 1 F51 to F55 draw it, and its states built from
 * components. */
const caseEvidence = (photo: EvidenceProps["photo"] = { kind: "none" }): EvidenceProps => ({
  photo,
  onPick: noop,
  onRetry: noop,
  onRemove: noop,
  held: false,
});
const caseForm = (more: Partial<CaseFormProps> = {}) => (
  <CaseForm
    onBack={noop}
    type="reservation"
    holds={more.type === undefined}
    about={reservationAbout(labPickup.reservation)}
    problem={null}
    stopped={null}
    text={labSupport.text}
    onText={noop}
    evidence={caseEvidence()}
    notice={null}
    held={false}
    busy={false}
    offline={false}
    onSend={noop}
    refused={null}
    {...more}
  />
);
const casePhoto = (photo: EvidenceProps["photo"]) => {
  const now = Date.parse(labSupport.opened.serverTime);
  const view = caseViewOf(labSupport.opened, now);
  return (
    <PhotoPending
      onBack={noop}
      simulated={view.simulated}
      title={view.title}
      about={view.about}
      opened={openedOnOf(labSupport.opened, now)}
      statement={labSupport.opened.statement}
      evidence={caseEvidence(photo)}
      notice={null}
      offline={false}
      onSee={noop}
    />
  );
};
/** The form about a payment (Stage 4, slice 3): the fan, whose refund is under way. */
const paymentCaseForm = (chosen: PaymentProblem | null, more: Partial<CaseFormProps> = {}) =>
  caseForm({
    type: "payment",
    holds: holdsHandover(labPayments.partial, chosen),
    about: paymentAbout(labPayments.partial),
    problem: { choices: problemChoices(labPayments.partial.problems), chosen, onChoose: noop },
    text: "",
    ...more,
  });
/** Moi's « Assistance » (part 10b), built from B30's and B22 / Mes réservations' components. */
const myCases = (more: Partial<MyCasesProps> = {}) => (
  <WithTabs active="moi">
    <MyCases
      onBack={noop}
      list={caseListOf(labSupport.list, Date.parse(labSupport.listAt))}
      stopped={null}
      stale={null}
      onOpen={noop}
      onContact={noop}
      {...more}
    />
  </WithTabs>
);
const casePage = (one: OwnCase | null, more: Partial<CasePageProps> = {}) => (
  <CasePage
    onBack={noop}
    view={one ? caseViewOf(one, Date.parse(one.serverTime)) : null}
    stopped={null}
    stale={null}
    notice={null}
    adding={null}
    onAdd={noop}
    onContest={noop}
    ways={
      one
        ? [
            {
              label:
                one.payment !== null
                  ? tb("support.seePayment")
                  : one.resolution?.outcome === "reservation_cancelled" && !one.appeal
                    ? tb("reserve.resume")
                    : tb("support.seeReservation"),
              onPress: noop,
              testID: "case-way",
            },
          ]
        : []
    }
    {...more}
  />
);
const caseAdding = (kind: AddingProps["kind"], text: string): AddingProps => ({
  kind,
  text,
  onText: noop,
  evidence: kind === "add" ? caseEvidence() : null,
  notice: null,
  held: false,
  busy: false,
  offline: false,
  ready: true,
  onSend: noop,
  onCancel: noop,
});
/** B09 · Conversation privée (slice 6c), as handoff 3's part 1 F35 and F36 draw it; its other states
 * built from components. */
type ComposerKey = "thread.label" | "thread.send" | "thread.sending" | "thread.contactTitle" | "thread.contactBody";
/** B08's conversations (part 6d, part 2), as the request's list gives them at 12:50, in the order the
 * flow draws them (handoff 4's part 4 F08). */
const labConversations = () =>
  byLastMessage(labThread.conversations).map((summary) => ({
    id: summary.id,
    ...conversationRow(summary, labThread.now),
    onPress: noop,
  }));
const threadComposer = (
  audience: "buyer" | "pro",
  placeholder: string,
  typed = "",
  more: Partial<ComposerView> = {},
): ComposerView => {
  const words = (key: ComposerKey) => (audience === "buyer" ? tb(key) : tp(key));
  return {
    label: words("thread.label"),
    placeholder,
    value: typed,
    onChange: noop,
    sendLabel: words("thread.send"),
    sendingLabel: words("thread.sending"),
    onSend: noop,
    busy: false,
    held: typed.trim() === "",
    contact: seemsToHoldContact(typed)
      ? { title: words("thread.contactTitle"), body: words("thread.contactBody") }
      : null,
    ...more,
  };
};
const buyerThread = (
  lines: readonly ThreadLine[] | null,
  more: {
    closed?: boolean;
    typed?: string;
    composer?: Partial<ComposerView>;
    stopped?: ThreadProps["stopped"];
    report?: LabReport;
    /** Part 6d, part 2: opened from B08 by its thread, with this branch and no offer. */
    byThread?: typeof labThread.byThread;
  } = {},
) => {
  const offer = labThread.offer;
  const who = more.byThread ? { branch: more.byThread } : offer;
  const ready = !more.stopped;
  return (
    <WithTabs active="recherches">
      <ThreadScreen
        audience="buyer"
        title={tb("thread.title")}
        onBack={noop}
        backLabel={more.byThread || more.stopped?.kind === "gone" ? tb("thread.backRequest") : tb("thread.back")}
        heading={ready ? { name: who.branch.name, line: more.byThread ? more.byThread.zone : buyerLine(offer) } : null}
        card={
          ready ? (more.byThread ? requestCard(labThread.request) : buyerCard(offer, labThread.request, noop)) : null
        }
        messages={ready && lines ? buyerMessages(lines, who, labThread.now) : null}
        waiting={ready && lines && !more.closed ? waitingOf(lines, labThread.now) : null}
        privateNote={tb("thread.private")}
        compare={ready ? { label: compareLabel(labThread.offersReceived), onPress: noop } : null}
        closed={ready && more.closed ? { title: tb("thread.readOnlyTitle"), body: tb("thread.readOnlyBody") } : null}
        composer={
          ready && !more.closed
            ? threadComposer(
                "buyer",
                tb("thread.placeholder", { branch: who.branch.name }),
                more.typed ?? "",
                more.composer ?? {},
              )
            : null
        }
        stopped={more.stopped ?? null}
        report={ready && lines ? labReport(buyerReportWords(), more.report) : null}
        backToRequest={ready && more.byThread ? { label: tb("thread.backRequest"), onPress: noop } : null}
      />
    </WithTabs>
  );
};
/** M06 · Conversation privée (slice 6c), as handoff 3's part 2 F27 draws it, seen by a sales clerk;
 * the thread read only built from components. */
const proThread = (lines: readonly ThreadLine[], closed = false, report?: LabReport, byLead = false) =>
  (byLead ? requests : shelf)(
    <ThreadScreen
      audience="pro"
      title={tp("thread.title")}
      header={awaHeader}
      card={byLead ? leadThreadCard(labThread.leadOpened) : proCard(labThread.leadOffer, labThread.lead)}
      messages={proMessages(lines, fixtures.pro.branch, labThread.now)}
      closed={closed ? { title: tp("thread.readOnlyTitle"), body: tp("thread.readOnlyBody") } : null}
      composer={closed ? null : threadComposer("pro", tp(byLead ? "thread.placeholderLead" : "thread.placeholder"))}
      report={labReport(proReportWords, report)}
    />,
  );
/** B08 · Ajouter des zones (built from components). */
const addZones = (props: Partial<AddZonesProps>) => (
  <WithTabs active="recherches">
    <AddZones
      onBack={noop}
      title={labMine.intent.product.title}
      category={null}
      zones={labMine.intent.zones}
      picked={labPublish.added}
      others={labPublish.others}
      othersStopped={false}
      onToggle={noop}
      search=""
      onSearch={noop}
      onSend={noop}
      busy={false}
      {...props}
    />
  </WithTabs>
);
const ask = (which: "close" | "reopen") => (
  <WithTabs active="recherches">
    <ManageAsk
      ask={which}
      product={{
        kind: labMine.intent.product.kind,
        id: labMine.intent.product.entry_id,
        title: labMine.intent.product.title,
      }}
      category={null}
      onBack={noop}
      onConfirm={noop}
      busy={false}
    />
  </WithTabs>
);

/** Part 4f: Ben's request edited, as handoff 4's part 4 draws it (F21 to F37): the form on its
 * terms, then the review of a material edit (2 televisions), of 4K required, of a lower budget
 * alone, of a reference photo added, and of a description that holds the fixtures' phone number. */
const editBase: Terms = labCompose.terms;
const editMaterial: Terms = { ...labCompose.terms, quantity: "2" };
const editNone: Terms = { ...labCompose.terms, answers: { resolution: { value: "uhd_4k", required: true } } };
const editPhoto: Terms = { ...labCompose.terms, photoId: "upl_lab_reference" };
const editReview = (terms: Terms, props: Partial<EditReviewProps> = {}) => (
  <WithTabs active="recherches">
    <EditReview
      onBack={noop}
      product={labCompose.family}
      schema={labCompose.open}
      base={editBase}
      terms={terms}
      change={changeOf(labCompose.family, labCompose.open, editBase, terms, labCompose.family.version)}
      dropped={[]}
      offers={2}
      held={false}
      before={null}
      onProduct={noop}
      contact={false}
      lower={false}
      stop={null}
      busy={false}
      onSave={noop}
      onRetry={noop}
      onSee={noop}
      zones={labMine.intent.zones.map((zone) => zone.name)}
      {...props}
    />
  </WithTabs>
);

/** Part 4g: Ben's request moved from the family to the Hisense model, as F36 draws it (its
 * resolution left at « Je ne sais pas »); B05 inside the edit, with the request's own zones and no
 * count. */
const editModelBase: Terms = { ...labCompose.terms, entryId: labCompose.model.id };
const editModel: Terms = editModelBase;
const newProductReview = (props: Partial<EditReviewProps> = {}) =>
  editReview(editModel, {
    product: labCompose.model,
    base: editModelBase,
    change: changeOf(labCompose.model, labCompose.open, editModelBase, editModel, labCompose.family.version, true),
    before: labCompose.family.title,
    brandsDropped: true,
    ...props,
  });

export const REGISTRY: Record<string, () => ReactNode> = {
  "B01-nouvel-invite": () => welcome("new"),
  "B01-nouvel-invite-bas": () => atEnd(welcome("new")),
  "B01-invite-de-retour": () => welcome("returning"),
  "B01-invite-de-retour-bas": () => atEnd(welcome("returning")),
  "B01-lien-conserve": () => welcome("link"),
  "B01-lien-conserve-bas": () => atEnd(welcome("link")),
  "B02-numero": () => number({}),
  "B02-numero-bas": () => atEnd(number({})),
  "B02-numero-hors-ligne": () => number({ error: "offline", failedAt: triedAt }),
  "B02-numero-trop-d-essais": () => number({ error: "rateLimited", waitLeft: 42 }),
  // Handoff 1's F05 and F07 draw six dots: a code typed, masked (the frames' script).
  "B02-code": () => code({ code: fixtures.code }),
  "B02-code-incomplet": () => code({ code: fixtures.code.slice(0, 3), error: "incomplete" }),
  "B02-code-invalide": () => code({ error: "invalid" }),
  "B02-code-indisponible": () =>
    code({ code: fixtures.code, error: "unavailable", failedAt: triedAt, failedAction: "verify" }),
  "B02-renvoi-en-attente": () => code({ code: fixtures.code, resendIn: 42 }),
  "B02-numero-perdu": () => <LostNumber onBack={noop} onSupport={noop} initialPhone={fixtures.phone} />,
  "B02-verification-interrompue": () => code({ resendIn: 42, resumed: true, linkKept: true }),
  "B02-verification-interrompue-sans-lien": () => code({ resendIn: 42, resumed: true }),
  "B03-nom-et-ville": () => (
    <NameStep
      onBack={noop}
      name={fixtures.name}
      onName={noop}
      cities={fixtures.cities}
      city={ouagadougou}
      citiesOpen={false}
      onCities={noop}
      onCity={noop}
      busy={false}
      onContinue={noop}
    />
  ),
  "B03-zones": () => zonesStep({}),
  "B03-interets": () => (
    <InterestsStep
      onBack={noop}
      categories={fixtures.categories}
      selected={["cat_electronique"]}
      onToggle={noop}
      busy={false}
      onFinish={noop}
      onSkip={noop}
    />
  ),
  "B03-choix-d-invite-restaures": () => (
    <RestoredStep
      onBack={noop}
      city={ouagadougou.name}
      zones={fixtures.zones}
      onEdit={noop}
      busy={false}
      onContinue={noop}
    />
  ),
  "B03-localite-inactive": () => (
    <InactiveStep onBack={noop} city={bobo.name} openCity={ouagadougou.name} onPick={noop} onBrowse={noop} />
  ),
  // ADR-113: as many zones as the buyer wants, in a city that has many.
  "B03-zones-nombreuses": () =>
    zonesStep({
      zones: fixtures.manyZones,
      shown: fixtures.manyZones,
      selected: fixtures.manyZones.slice(0, 12).map((zone) => zone.id),
    }),
  "B03-toutes-les-zones": () =>
    zonesStep({
      zones: fixtures.manyZones,
      shown: fixtures.manyZones,
      selected: fixtures.manyZones.map((zone) => zone.id),
    }),
  "B03-aucune-zone": () => zonesStep({ selected: [], none: true }),
  "B03-hors-ligne": () =>
    zonesStep({ zones: null, shown: [], stopped: { kind: "offline", retry: noop }, offline: true }),
  "B03-service-indisponible": () =>
    zonesStep({ zones: null, shown: [], stopped: { kind: "unavailable", retry: noop } }),
  "B04-prix-du-jour": () => home({ name: "Debby", zones: labDay.zones }),
  "B04-mes-boutiques": () => home({ shops: homeShops(labShops.followed) }),
  "B04-reponse-privee": () =>
    home({
      name: "Debby",
      zones: labDay.zones,
      prices: { ...homePrices(), asked: { line: tb("ask.answersOne"), onOpen: noop } },
    }),
  "B04-peu-d-offres": () => home({ prices: homePrices({ kind: "none" }) }),
  "B04-paiement-en-attente": () => homePayment(paymentCardOf(labPayments.checking)),
  // Built from components (Stage 4, slice 2): another one being checked too; and without a connection, what the phone
  // keeps of it (ux §26).
  "B04-deux-paiements-en-attente": () => homePayment(paymentCardOf(labPayments.checking), true),
  "B04-paiement-hors-connexion": () => homePayment(keptCardOf(labPayments.kept)),
  "B04-plan-en-cours": () => homePlans([homePlan(labPlans.joined, true), homePlan(labPlans.rice)]),
  // Built from components (Stage 6, slice 11): someone who takes part in none, a guest included.
  // Stage 7, slice 3: a shop answered Debby's Plan d'achat.
  "B04-plan-d-achat-repondu": () =>
    home({ answer: { line: `${tb("buying.title")} · ${labWanted.joined.entry.title}`, onOpen: noop } }),
  "B04-bons-plans-des-zones": () => homePlans([homePlan(labPlans.several), homePlan(labPlans.fan)]),
  "B04-donnees-anciennes": () =>
    home({
      stale: { refreshedAt: labServerTime, onRetry: noop },
      prices: homePrices({ kind: "packs", packs: labHomePacks, older: true }),
    }),
  "B04-retrait-du-jour": () => {
    const now = Date.parse(labMyReservations.now);
    return home({
      pickups: {
        cards: labMyReservations.due.filter((one) => dueToday(one, now)).map((one) => reservationCardOf(one, now)),
        onOpen: noop,
      },
    });
  },
  "B05-que-cherches-tu": () => askForm({ words: "", price: "" }),
  "B05-que-cherches-tu-rempli": () => askForm(),
  "B05-que-cherches-tu-a-corriger": () =>
    askForm({
      words: "",
      price: "",
      refused: { words: tb("listed.noWords"), price: tb("listed.noPrice") },
      attempt: 1,
    }),
  "B05-que-cherches-tu-sans-zone": () => askForm({ zones: [] }),
  "B05-trouve": () => listedPage({ items: listedItems(labListed.items) }),
  "B05-trouve-bas": () => atEnd(listedPage({ items: listedItems(labListed.items) })),
  "B05-trouve-pour-deux": () =>
    listedPage({
      asked: askedOf(labListed.words, 2 * labListed.price, 2),
      items: listedItems(labListed.two, 2),
    }),
  "B05-un-produit": () => listedOne(),
  "B05-un-produit-photos": () => atEnd(listedOne({ photos: 3 })),
  "B05-un-produit-bas": () => atEnd(listedOne()),
  "B05-un-produit-chez-la-boutique": () => atEnd(listedOne({ reservable: false })),
  "B05-un-produit-pour-deux": () => listedOne({ quantity: 2, before: labListed.price - 5_000 }),
  "B05-un-produit-cinq-au-plus": () => listedOne({ quantity: 8 }),
  "B05-un-produit-hors-ligne": () => atEnd(listedOne({}, false)),
  "B05-prix-parti": () => (
    <ListedOne
      header={{ title: tb("find.title"), back: tb("find.back") }}
      gone={{ label: tb("listed.backResults"), onPress: noop }}
      onBack={noop}
      one={null}
      stopped={{ kind: "gone" }}
      onShop={noop}
      onReserve={null}
    />
  ),
  "B05-pas-a-ton-prix": () => listedAsking({ above: true }),
  "B05-pas-a-ton-prix-bas": () => atEnd(listedAsking({ above: true })),
  "B05-aucune-boutique-ne-l-affiche": () => listedAsking({}),
  "B05-autre-produit": () => atEnd(listedAsking({ choosing: true })),
  "B05-boutiques-du-rayon": () =>
    listedAsking({ reached: { count: 5, category: "Électronique", picked: false }, matches: [labCompose.family] }),
  "B05-aucune-boutique": () => listedAsking({ reached: { count: 0, category: null, picked: false } }),
  "B05-a-quelles-boutiques": () => listedWanted({}),
  "B05-rayon-choisi": () =>
    listedWanted({
      chosenCategory: "cat_electromenager",
      reached: { count: 5, category: "Électroménager", picked: true },
    }),
  "B05-rayon-choisi-bas": () =>
    atEnd(
      listedWanted({
        chosenCategory: "cat_electromenager",
        reached: { count: 5, category: "Électroménager", picked: true },
      }),
    ),
  "B05-rayon-sans-boutique": () =>
    listedWanted({
      chosenCategory: "cat_energie",
      reached: { count: 0, category: "Énergie solaire", picked: true },
    }),
  "B05-demande-invite": () => listedAsking({ reached: { count: null, category: null, picked: false } }),
  "B05-demande-precisee": () =>
    listedAsking({ terms: { ...preciseTerms, description: labCompose.terms.description, photoId: "med_lab" } }),
  "B05-demande-precisee-bas": () =>
    atEnd(listedAsking({ terms: { ...preciseTerms, description: labCompose.terms.description, photoId: "med_lab" } })),
  "B05-demande-a-completer": () => listedAsking({ product: labCompose.sizeAsked, reached: null, needs: true }),
  "B05-comptage": () => listedAsking({ reached: null, count: { kind: "loading" } }),
  "B05-comptage-trop-d-essais": () => listedAsking({ reached: null, count: { kind: "rateLimited", wait: 42 } }),
  // The server doesn't say which zone closed (ZONE_NOT_ACTIVE names only `zone_ids`): the way is to the
  // zones, where the buyer takes it off.
  "B05-zone-fermee": () => listedAsking({ reached: null, count: { kind: "zoneClosed" } }),
  "B05-recherche-en-cours": () => listedStopped({ kind: "loading" }),
  "B05-recherche-hors-ligne": () => listedStopped({ kind: "offline", onRetry: noop }),
  "B05-recherche-impossible": () => listedStopped({ kind: "failed", onRetry: noop }),
  "B05-trop-de-recherches": () => listedStopped({ kind: "limited", title: tooManyTitle(42), onRetry: noop }),
  "B05-recherche-sans-zone": () => listedStopped({ kind: "noZones", onZones: noop }),
  "B05-envoi-impossible": () => listedAsking({ stopped: { kind: "offline" } }),
  "B05-envoi-non-confirme": () => listedSent({ kind: "lost" }),
  "B05-nouvel-envoi": () => listedSent(null),
  "B05-envoi-trop-d-essais": () => listedAsking({ stopped: { kind: "rateLimited", wait: 42, held: false } }),
  // As many requests as one sends in a day, or keeps open (FQ173).
  "B05-envoi-dix-par-jour": () => listedAsking({ stopped: { kind: "dayLimit", wait: 5 * 3600 } }),
  "B05-envoi-dix-ouvertes": () => listedAsking({ stopped: { kind: "openLimit" } }),
  // Guided by the buyer's words (Stage 2A): the products to choose from, a family's models, and nothing found.
  "B05-resultats": () => findResults({}),
  "B05-resultats-bas": () => atEnd(findResults({})),
  "B05-modele-a-preciser": () => findFamily(),
  "B05-modele-a-preciser-bas": () => atEnd(findFamily()),
  "B05-aucun-resultat": () => findResults({ words: labFind.noneWords, results: [], counts: null, onSuggest: noop }),
  "B05-brouillon-hors-ligne": () =>
    findResults({ results: null, counts: null, stopped: { kind: "offline", keptAt: labFind.keptAt } }),
  "B05-analyse-en-cours": () => guided({ kind: "waiting" }),
  "B05-question": () => guided({ kind: "question", question: labGuide.question, turn: 3 }),
  "B05-corriger-l-extraction": () => guided(guideReview),
  "B05-corriger-l-extraction-bas": () => atEnd(guided(guideReview)),
  "B05-analyse-interrompue": () => guided({ kind: "interrupted", offline: false }),
  "B05-session-expiree": () =>
    guided({ kind: "expired", canContinue: true, rows: labGuide.rows.map((row) => ({ ...row, pending: false })) }),
  // Reprise draws the question where Ben left it, as part 1's F08 draws it (the same as F02).
  "B05-reprise": () => guided({ kind: "question", question: labGuide.question, turn: 3 }),
  "B05-guidage-trop-d-essais": () => guided({ kind: "limited", wait: labGuide.wait }),
  // A tap past the limit (RATE_LIMITED): the server's wait, above the values.
  "B05-choix-trop-d-essais": () => guided(guideReview, { tapStop: { kind: "limited", wait: labGuide.wait } }),
  "B05-micro": () => askForm({ words: "", price: "", voice: voiceSlot({ kind: "ready" }) }),
  "B05-media-refuse": () => guided({ kind: "describe" }, { voice: voiceSlot({ kind: "ready" }, true) }),
  "B05-consentement": () => voiceStep({ kind: "consent", version: 1, busy: false, failed: false }),
  "B05-enregistrement": () => voiceStep({ kind: "recording", left: 18, starting: false }),
  "B05-transcription-en-cours": () => voiceStep({ kind: "sending" }),
  "B05-transcription": () => voiceStep({ kind: "transcript", text: labGuide.heard, recordingId: "rec_lab" }),
  "B05-parole-pas-claire": () => voiceStep({ kind: "unclear" }),
  "B05-enregistrement-interrompu": () => voiceStep({ kind: "interrupted" }),
  "B05-transcription-impossible": () => voiceStep({ kind: "failed", retry: true, why: "transcription" }),
  "B05-voix-indisponible": () => guided({ kind: "describe" }, { voice: voiceSlot({ kind: "held", why: "offline" }) }),
  "B06-precisions": () => compose({ terms: preciseTerms, precise: true }),
  "B06-precisions-bas": () => atEnd(compose({ terms: preciseTerms, precise: true })),
  "B06-quantite-modifiee": () => compose({ precise: true, terms: { ...plainTerms, quantity: "2" } }),
  "B06-montant-invalide": () => compose({ precise: true, terms: { ...plainTerms, budget: "0" }, problems: ["budget"] }),
  "B06-photo-a-renvoyer": () => atEnd(compose({ precise: true, photo: { kind: "failed" } })),
  "B06-produit-ecrit": () =>
    compose({
      precise: true,
      product: wantedProduct(labListed.wanted),
      open: [],
      terms: plainTerms,
      onChangeProduct: undefined,
    }),
  "B06-modele": () =>
    compose({ precise: true, product: labCompose.model, terms: { ...plainTerms, entryId: labCompose.model.id } }),
  "B06-photo-envoyee": () => atEnd(compose({ precise: true, photo: { kind: "sent" } })),
  "B06-invite": () => atEnd(compose({ precise: true, photo: { kind: "guest" } })),
  "B06-chargement": () => composeWaiting({ kind: "loading" }),
  "B06-erreur": () => composeWaiting({ kind: "failed" }),
  "B06-produit-retire": () => composeWaiting({ kind: "gone" }),
  "B06-photo-en-verification": () => atEnd(compose({ precise: true, photo: { kind: "checking" } })),
  "B06-taille-a-choisir": () =>
    compose({
      precise: true,
      product: labCompose.sizeAsked,
      open: labCompose.sizeOpen,
      terms: { ...plainTerms, entryId: labCompose.sizeAsked.id },
      needed: ["taille_ecran"],
      problems: ["attribute"],
    }),
  "B07-zones-par-defaut": () => zonesForm({}),
  "B07-zones-ajoutees": () => zonesForm({ extra: labPublish.added }),
  "B07-ajouter-des-zones": () => zonesForm({ search: "Ouaga" }),
  "B07-coordonnees-detectees": () => (
    <ContactWarning
      onBack={noop}
      description={labPublish.contact}
      onEdit={noop}
      onPublish={noop}
      held={false}
      busy={false}
    />
  ),
  "B06-produit-a-suggerer": () => suggestForm(),
  "B06-produit-a-suggerer-bas": () => atEnd(suggestForm()),
  "B06-coordonnees-suggestion": () => (
    <SuggestContact
      onBack={noop}
      fields={[
        { label: tb("suggest.name"), text: labSuggest.name, flagged: false },
        { label: tb("suggest.brand"), text: labSuggest.brand, flagged: false },
        { label: tb("suggest.details"), text: labSuggest.withNumber, flagged: true, multiline: true },
      ]}
      draft={suggestDraft}
      editLabel={tb("suggest.contactEdit")}
      onEdit={noop}
      onSend={noop}
    />
  ),
  "B06-suggestion-envoyee": () => (
    <SuggestSent onBack={noop} sentAt={whenOf(labSuggest.sentAt, labSuggest.now)} draft={suggestDraft} onSee={noop} />
  ),
  "B06-suggestion-a-corriger": () => suggestForm({ errors: { brand: tb("suggest.errors.text") }, attempt: 1 }),
  "B06-suggestion-non-confirmee": () => atEnd(suggestForm({ stopped: { kind: "lost" } })),
  "B06-suggestion-hors-ligne": () => atEnd(suggestForm({ stopped: { kind: "offline" } })),
  "B06-suggestion-trop-d-essais": () => atEnd(suggestForm({ stopped: { kind: "rateLimited", wait: 42, held: false } })),
  "B07-recherche-publiee": () => published(false),
  "B07-envoi-en-double": () => published(true),
  "B08-suggestion-en-revue": () =>
    searches({
      mine: { items: [], serverTime: labSuggest.now },
      drafts: {
        draft: suggestDraft,
        suggestions: [
          suggestionCardOf(
            {
              id: labSuggest.id,
              status: "submitted",
              name: labSuggest.name,
              brand: labSuggest.brand,
              createdAt: labSuggest.sentAt,
            },
            labSuggest.now,
          ),
        ],
        onOpen: noop,
      },
    }),
  // A product proposed from Le Prix du Jour, under the page as it is without it.
  "B08-produit-propose-prix-du-jour": () =>
    searches({
      mine: { items: [], serverTime: labSuggest.now },
      drafts: {
        draft: null,
        suggestions: [],
        proposed: [
          suggestionCardOf(
            {
              id: labSuggest.id,
              status: "submitted",
              name: labDay.packs[0]?.entry.title ?? "",
              createdAt: labSuggest.sentAt,
              prices: true,
            },
            labSuggest.now,
          ),
        ],
        onOpen: noop,
      },
    }),
  // F38: in review again after an answer, the exchanges under the product.
  "B08-ma-suggestion": () => suggestion({ exchanges: [asked, answered] }),
  "B08-ma-suggestion-bas": () => atEnd(suggestion({ exchanges: [asked, answered] })),
  "B08-informations-demandees": () => suggestionAsked(),
  "B08-informations-demandees-bas": () => atEnd(suggestionAsked()),
  "B08-produit-ajoute": () => suggestionAdded(),
  "B08-produit-ajoute-bas": () => atEnd(suggestionAdded()),
  "B08-produit-ajoute-prix-du-jour": () => suggestionPriced(),
  "B08-suggestion-refusee": () => suggestionRefused(),
  "B08-suggestion-refusee-bas": () => atEnd(suggestionRefused()),
  "B08-reponse-non-confirmee": () => atEnd(suggestionAsked({}, { kind: "lost" })),
  // F41: a first try refused for its wait, so nothing went and the answer isn't held.
  "B08-reponse-trop-d-essais": () => atEnd(suggestionAsked({}, { kind: "rateLimited", wait: 42, held: false })),
  "B08-suggestion-changee": () =>
    suggestionAsked({
      said: { text: tb("suggest.view.changed"), body: tb("suggest.view.changedBody"), tone: "changed" },
    }),
  "B08-suggestion-introuvable": () => <SuggestionWaiting onBack={noop} stopped={{ kind: "gone" }} onRetry={noop} />,
  "B08-suggestion-hors-ligne": () => suggestionOffline(),
  "B08-suggestion-hors-ligne-bas": () => atEnd(suggestionOffline()),
  // F45: the published requests still shown, only the suggestions missing.
  "B08-suggestions-non-lues": () =>
    searches({
      drafts: { draft: suggestDraft, suggestions: [], failed: true, onOpen: noop },
    }),
  "B08-aucune-recherche": () => searches({ mine: null }),
  "B08-liste": () => searches({}),
  "B08-nouvelle-offre": () => searches({ news: labMine.news }),
  "B08-nouvelles-offres": () =>
    searches({
      mine: {
        items: labMine.items.map((one) => (one.state === "active" ? { ...one, offersReceived: 3 } : one)),
        serverTime: labMine.listTime,
      },
      news: labMine.newsMany,
    }),
  "B08-historique": () => searches({ tab: "history" }),
  "B08-chargement": () => searches({ mine: null, loading: true }),
  "B08-recherches-et-prix": () =>
    searches({
      asked: { line: tb("ask.answersOne"), onOpen: noop },
      alerts: { line: alertsLine({ items: [labAlerts.rice, ...labAlerts.still.slice(0, 1)] }, alertsAt), onOpen: noop },
    }),
  "B08-prix-demandes": () => (
    <AskedListPage
      onBack={noop}
      rows={labAsk.list.items.map((one) => askedRowOf(one, Date.parse(labAsk.list.serverTime)))}
      stopped={null}
      stale={null}
      onOpen={noop}
      againOf={() => askAction}
    />
  ),
  "B08-hors-connexion": () =>
    searches({ stopped: { kind: "offline", stale: { refreshedAt: labMine.listTime, onRetry: noop } } }),
  "B08-service-indisponible": () =>
    searches({
      stopped: { kind: "kept", stale: { refreshedAt: labMine.listTime, onRetry: noop, failed: true } },
    }),
  "B08-aucune-reponse": () => request({}),
  "B08-detail-hors-connexion": () =>
    request(
      { offers_received: 2 },
      { kind: "offline", stale: { refreshedAt: labMine.intent.server_time, onRetry: noop } },
    ),
  "B08-offres-recues": () => request({ offers_received: 2 }),
  "B08-conversations": () =>
    atAnchor(request({ offers_received: 2, server_time: labThread.now }, undefined, undefined, labConversations())),
  "B08-conversations-bas": () =>
    atEnd(request({ offers_received: 2, server_time: labThread.now }, undefined, undefined, labConversations())),
  "B08-en-pause-ou-reservee": () => request({ state: "reserved", offers_received: 2 }),
  "B08-fermee": () =>
    request({ state: "closed", offers_received: 2, updated_at: labMine.closedAt, server_time: labMine.closedAt }),
  "B08-expiree": () => request({ state: "expired", server_time: labMine.expiredRead }),
  "B08-terminee": () => request({ state: "fulfilled", offers_received: 2 }),
  "B08-retiree": () => request({ state: "removed" }),
  "B08-rouverte": () => request(reopened, undefined, { reopenedAt: labMine.reopenedAt }),
  "B08-rouverte-apres-expiration": () =>
    request({ ...reopened, revision: 1, offers_received: 0 }, undefined, { notice: { kind: "reopened" } }),
  "B08-prolongee": () => request(extended, undefined, { notice: { kind: "extended" } }),
  "B08-fermer": () => ask("close"),
  "B08-rouvrir-terminee": () => ask("reopen"),
  "B08-ajouter-des-zones": () => addZones({ picked: [] }),
  "B08-ajouter-des-zones-rayon": () => addZones({ picked: [], category: "Électronique" }),
  "B08-zones-ajoutees": () =>
    addZones({ done: { zones: [...labMine.intent.zones, ...labPublish.added].map((zone) => zone.name) } }),
  "B08-recherche-changee": () =>
    request({ revision: 2, quantity: 2, offers_received: 2 }, undefined, { notice: { kind: "changed" } }),
  "B08-action-non-confirmee": () =>
    request({ offers_received: 2 }, undefined, { notice: { kind: "lost" }, onRetry: noop, heldAction: "extend" }),
  "B08-aucune-boutique-maintenant": () =>
    request({ state: "expired", offers_received: 2, server_time: labMine.expiredRead }, undefined, {
      notice: { kind: "noneNow" },
    }),
  "B08-dix-ouvertes": () =>
    request({ state: "expired", offers_received: 2, server_time: labMine.expiredRead }, undefined, {
      notice: { kind: "openLimit" },
    }),
  "B08-modifier": () => (
    <WithTabs active="recherches">
      {compose({
        edit: { nothing: true },
      })}
    </WithTabs>
  ),
  // In the buyer's own words, for a product the catalog doesn't know (ADR-094).
  "B08-modifier-produit-ecrit": () => (
    <WithTabs active="recherches">
      {compose({ edit: { nothing: true }, product: wantedProduct(labListed.wanted), open: [], terms: plainTerms })}
    </WithTabs>
  ),
  "B08-demande-au-rayon": () =>
    request({
      product: { kind: "wanted", title: labListed.wanted, archived: false },
      category: { id: "cat_electromenager", name: "Électroménager" },
      eligible_branches: 5,
      description: labListed.wanted,
    }),
  "B08-verifier-modifications": () => editReview(editMaterial),
  "B08-verifier-budget": () => editReview({ ...editBase, budget: "120000" }, { lower: true }),
  "B08-modification-coordonnees": () => editReview({ ...editBase, description: labPublish.contact }, { contact: true }),
  "B08-recherche-modifiee": () => (
    <WithTabs active="recherches">
      <EditDoneScreen
        done={{ revision: 2, material: true, offers: 2, reconfirm: 2, withdrawn: 0, known: true }}
        onSee={noop}
      />
    </WithTabs>
  ),
  "B08-modification-non-confirmee": () => editReview(editMaterial, { stop: { kind: "lost" }, held: true }),
  "B08-modification-recherche-changee": () => editReview(editMaterial, { stop: { kind: "changed" } }),
  "B08-modification-photo-indisponible": () => editReview(editPhoto, { stop: { kind: "photoGone" } }),
  "B08-modification-recherche-expiree": () => editReview(editMaterial, { stop: { kind: "expired" } }),
  "B08-modification-impossible": () => (
    <WithTabs active="recherches">
      <EditBlocked expired={false} onSee={noop} />
    </WithTabs>
  ),
  "B08-modification-produit-retire": () => (
    <WithTabs active="recherches">
      <ComposeWaiting
        edit
        onBack={noop}
        stopped={{ kind: "gone" }}
        onRetry={noop}
        onChangeProduct={noop}
        onChooseProduct={noop}
        product={labCompose.family}
      />
    </WithTabs>
  ),
  // Part 4g: its product archived since, the request keeps "Modifier ma recherche" (cat §2.3).
  "B08-produit-plus-propose": () =>
    request({ product: { ...labMine.intent.product, archived: true }, offers_received: 2 }),
  "B08-modifier-choisir-produit": () => (
    <WithTabs active="recherches">
      {findResults({ edit: true, counts: null, zones: labMine.intent.zones.map((zone) => zone.name) })}
    </WithTabs>
  ),
  "B08-modifier-choisir-modele": () => (
    <WithTabs active="recherches">
      <FindFamily edit onBack={noop} family={labFind.family} onRetry={noop} onChoose={noop} onKeepAll={noop} />
    </WithTabs>
  ),
  "B08-verifier-nouveau-produit": () => newProductReview(),
  "B08-modification-nouveau-produit-retire": () => newProductReview({ stop: { kind: "productGone" } }),
  "B08-modification-sans-boutique": () => editReview(editNone, { stop: { kind: "none" } }),
  "B08-abandonner-modifications": () => (
    <WithTabs active="recherches">
      <EditLeave onDrop={noop} onStay={noop} />
    </WithTabs>
  ),
  "B08-introuvable": () => (
    <WithTabs active="recherches">
      <RequestWaiting onBack={noop} stopped={{ kind: "gone" }} onRetry={noop} />
    </WithTabs>
  ),
  "B09-comparer": () => compare(),
  "B09-comparer-trois": () => compare({}, { offers: labCompare.three, request: labCompare.exactRequest }),
  "B09-comparer-etats": () => compare({}, { offers: labCompare.mixed, request: labCompare.exactRequest }),
  // The same two with a photo of each product (ADR-088): once over them all, then one a card.
  "B09-comparer-photo": () => compare({}, { offers: labCompare.three.map(pictured), request: labCompare.exactRequest }),
  "B09-comparer-photos": () =>
    compare({}, { offers: labCompare.mixed.map(pictured), request: labCompare.exactRequest }),
  "B09-trier": () =>
    compare(
      { sort: { value: "received", open: true, onOpen: noop, onClose: noop, onChoose: noop } },
      { offers: labCompare.three, request: labCompare.exactRequest },
    ),
  "B09-comparer-hors-ligne": () =>
    compare({ stale: { kind: "offline", stale: { refreshedAt: labCompare.now, onRetry: noop } } }),
  "B09-a-reconfirmer": () =>
    compare({ budget: labCompare.editedBudget }, { offers: labCompare.waiting, request: labCompare.edited }),
  "B09-offre": () => theirOfferPage(hisenseOffer ?? null),
  // The shop's words and voice on its offer (ADR-092), built from components.
  "B09-offre-details": () => atEnd(theirOfferPage(hisenseOffer ?? null, { says: offerSays() })),
  "B09-offre-bas": () => atEnd(theirOfferPage(hisenseOffer ?? null)),
  // Built from components: the shop's own photos, and one opened. The Lab has no photo to show (T71).
  "B09-offre-photos": () => atEnd(theirOfferPage(labCompare.pictured)),
  "B09-offre-photo-ouverte": () => (
    <>
      {atEnd(theirOfferPage(labCompare.pictured))}
      <WholePhoto
        open
        photo={labPhoto}
        words={itemPhotoWords(1, 2)}
        onRetry={noop}
        onClose={noop}
        testID="offer-photo-whole"
      />
    </>
  ),
  "B09-alternative": () => theirOfferPage(labCompare.alternative, { request: labCompare.alternativeRequest }),
  "B09-offre-retiree": () => theirOfferPage(labCompare.withdrawn, { request: labCompare.edited }),
  "B09-offre-modifiee": () => theirOfferPage(labCompare.revised, { now: Date.parse(labCompare.revisedNow) }),
  "B09-offre-expiree": () => theirOfferPage(hisenseOffer ?? null, { now: Date.parse(labCompare.expiredNow) }),
  // Handoff 4's part 3 (F27): the question in a sheet over the offer's head.
  "B09-decliner": () =>
    theirOfferPage(hisenseOffer ?? null, {
      decline: { asking: true, busy: false, onAsk: noop, onConfirm: noop, onCancel: noop },
    }),
  // A decline past the limit (RATE_LIMITED): the server's wait in the sheet, the next try held.
  "B09-decliner-trop-d-essais": () =>
    theirOfferPage(hisenseOffer ?? null, {
      decline: {
        asking: true,
        busy: false,
        onAsk: noop,
        onConfirm: noop,
        onCancel: noop,
        notice: { title: tooManyTitle(42), body: tb("manage.rateLimitedBody"), wait: 42 },
      },
    }),
  "B09-offre-declinee": () => theirOfferPage(labCompare.declined),
  "B09-offre-introuvable": () => theirOfferPage(null, { request: null, stopped: { kind: "gone" } }),
  // Slice 7a: another offer of the request reserved; this one, active, gives way to a note.
  "B09-recherche-reservee": () =>
    atEnd(theirOfferPage(tclOffer ?? null, { onReserve: undefined, reservedElsewhere: true })),
  "B22-a-retirer": () => reserveReview(),
  "B22-a-retirer-bas": () => atEnd(reserveReview()),
  "B22-prix-modifie": () => priceChanged(),
  "B22-prix-modifie-bas": () => atEnd(priceChanged()),
  "B22-rupture-de-stock": () =>
    reserveReview({ review: null, stock: stockOf(0), product: productOf(labReserve.offer, true) }),
  "B22-non-confirmee": () => (
    <AfterPress
      pressed={reserveReview({ busy: true })}
      answered={reserveReview({
        notice: { title: tb("reserve.unconfirmedTitle"), body: tb("reserve.unconfirmedBody"), wait: false },
        unconfirmed: true,
      })}
    />
  ),
  "B22-ma-reservation": () => reservationPage(labReserve.reservation, labReserve.readAt),
  "B22-annuler": () => atEnd(reservationPage(labReserve.reservation, labReserve.readAt, { cancelling: true })),
  "B22-reservation-expiree": () => reservationPage(labReserve.reservation, labReserve.expiredAt),
  "B22-annulee": () => reservationPage(labReserve.cancelled, labReserve.cancelledAt),
  "B22-boutique-suspendue": () => reservationPage(labReserve.suspended, labReserve.readAt),
  "B22-boutique-suspendue-bas": () => atEnd(reservationPage(labReserve.suspended, labReserve.readAt)),
  "B22-introuvable": () => reservationPage(null, labReserve.readAt),
  "B23-pret-a-retirer": () => reservationPage(labPickup.reservation, labPickup.readyAt, { shown: true }),
  "B23-pret-a-retirer-bas": () => atEnd(reservationPage(labPickup.reservation, labPickup.readyAt, { shown: true })),
  "B23-avant-verification": () => atEnd(reservationPage(labPickup.reservation, labPickup.readyAt)),
  "B23-deja-remis": () =>
    reservationPage(labPickup.collected, labPickup.collectedAt, { handedOverAt: labPickup.handedOverAt }),
  "B23-conteste": () => reservationPage(labPickup.held, labPickup.heldAt),
  "B23-hors-connexion": () => reservationPage(labPickup.reservation, labPickup.offlineAt, { offline: true }),
  "B23-retrait-d-un-plan": () => reservationPage(labPlanPickup.deposit, labPlanPickup.readAt),
  "B23-retrait-nouvelle-adresse": () => reservationPage(labPlanPickup.moved, labPlanPickup.readAt),
  "B23-retrait-d-un-plan-bas": () => atEnd(reservationPage(labPlanPickup.deposit, labPlanPickup.readAt)),
  "B23-retrait-de-deux-pieces": () => reservationPage(labPlanPickup.two, labPlanPickup.readAt),
  "B23-rien-a-payer": () => reservationPage(labPlanPickup.paidUp, labPlanPickup.readAt, { shown: true }),
  "B23-rien-a-payer-bas": () => atEnd(reservationPage(labPlanPickup.paidUp, labPlanPickup.readAt, { shown: true })),
  "B23-plan-delai-passe": () => reservationPage(labPlanPickup.late, labPlanPickup.lateAt),
  "B23-plan-non-fourni": () =>
    reservationPage(labPlanPickup.ended, labPlanPickup.endedAt, { refund: labPlanPickup.refund }),
  "B23-nouveau-code": () =>
    atEnd(reservationPage(labPickup.reservation, labPickup.readyAt, { shown: true, reissue: { asking: true } })),
  "B23-nouveau-code-non-confirme": () =>
    atEnd(reservationPage(labPickup.reservation, labPickup.readyAt, { checked: true, reissue: { unconfirmed: true } })),
  "B31-fiche": () => shopPage(labShopPrices.one),
  "B31-fiche-bas": () => atEnd(shopPage(labShopPrices.one)),
  "B31-plusieurs-prix": () => atAnchor(shopPage(labShopPrices.several)),
  "B31-plans-d-offre": () => atAnchor(shopPage(labShopWithPlans)),
  "B31-autre-succursale": () => shopPage(labShop.other, { changed: true }, []),
  "B31-autre-succursale-bas": () => atEnd(shopPage(labShop.other, { changed: true })),
  "B31-fermee-aujourd-hui": () => shopPage(labShop.sunday),
  "B31-inactive-ou-restreinte": () => shopPage(labShop.closed),
  "B31-restreinte": () => shopPage(labShop.restricted),
  // The shop followed, and what a press on « Boutique suivie » asks; a press that changed nothing; one of its products, at
  // this shop alone; and that product once its price has ended (ADR-100).
  "B31-se-presente": () =>
    shopPage(labShopPrices.one, { says: saidBy(LAB_SAID, "Maison Awa · Gounghin", {}, { note: labItself }) }),
  "B31-suivie": () => shopPage(labShopPrices.one, { follow: heart(true, { added: true }) }),
  "B31-ne-plus-suivre": () =>
    shopPage(labShopPrices.one, { follow: heart(true), stop: { ...noStop, name: labShop.shop.front.name } }),
  "B31-suivre-hors-connexion": () =>
    shopPage(labShopPrices.one, {
      follow: heart(false, {
        notice: { of: "shop-bq_awa_gounghin", text: tb("follow.offline"), gone: false, wait: false, turn: 0 },
      }),
    }),
  "B31-un-produit": () => listedOne({}, true, shopProductPage),
  "B31-un-produit-bas": () => atEnd(listedOne({}, true, shopProductPage)),
  "B31-produit-parti": () => (
    <ListedOne
      header={shopProductPage.header}
      gone={shopProductPage.gone}
      onBack={noop}
      one={null}
      stopped={{ kind: "gone" }}
      onShop={noop}
      onReserve={null}
    />
  ),
  "B31-choix-de-succursale": () =>
    shopPage(labShop.several, { branches: { open: true, onToggle: noop, onChoose: noop } }),
  "B31-avis-indisponibles": () => atEnd(shopPage(labShop.shop, { reviews: { kind: "failed", onRetry: noop } })),
  "B31-chargement": () => shopPage(null, { stopped: { kind: "loading" } }),
  "B31-hors-connexion": () => shopPage(null, { stopped: { kind: "offline", onRetry: noop } }),
  "B31-hors-connexion-lu": () =>
    shopPage(labShop.shop, {
      stale: { reason: "offline", refreshedAt: refreshedOf(labShop.shop.serverTime), onRetry: noop },
    }),
  "B31-erreur": () => shopPage(null, { stopped: { kind: "failed", onRetry: noop } }),
  "B31-introuvable": () => shopPage(null, { stopped: { kind: "gone" } }),
  "B24-paye-en-boutique": () => receiptPage(labReceipt.purchase, labReceipt.readAt),
  "B24-recu-avec-avis": () => receiptPage(labReceipt.reviewed, labReceipt.reviewedAt),
  "B24-sans-avis": () => receiptPage(labReceipt.notReviewable, labReceipt.readAt),
  "B24-paye-avec-frais": () => receiptPage(labReceipt.withFees, labReceipt.readAt),
  "B24-prepaye": () => receiptPage(labPlanReceipt.paidOnline, labPlanReceipt.readAt),
  "B24-remboursement-partiel": () =>
    receiptPage(labPlanReceipt.deposit, labPlanReceipt.readAt, {}, [
      {
        id: "ref_ventilateur",
        reason: "dispute",
        state: "in_progress",
        amount: 3_000,
        late: false,
        waits: false,
        confirmedAt: null,
      },
    ]),
  "B24-frais-libelle-long": () => receiptPage(labReceipt.withLongFee, labReceipt.readAt),
  "B24-chargement": () => receiptPage(null, labReceipt.readAt, { stopped: { kind: "loading" } }),
  "B24-hors-connexion": () => receiptPage(null, labReceipt.readAt, { stopped: { kind: "offline", onRetry: noop } }),
  "B24-hors-connexion-lu": () =>
    receiptPage(labReceipt.purchase, labReceipt.readAt, {
      stale: { reason: "offline", refreshedAt: refreshedOf(labReceipt.readAt), onRetry: noop },
    }),
  "B24-erreur": () => receiptPage(null, labReceipt.readAt, { stopped: { kind: "failed", onRetry: noop } }),
  "B24-introuvable": () => receiptPage(null, labReceipt.readAt),
  "B24-mon-avis": () => reviewPage(labReceipt.purchase, labReceipt.readAt),
  "B24-mon-avis-bas": () => atEnd(reviewPage(labReceipt.purchase, labReceipt.readAt)),
  "B24-avis-a-publier": () =>
    atEnd(reviewPage(labReceipt.purchase, labReceipt.readAt, { ratings: labReceipt.ratings, text: labReceipt.text })),
  "B24-avis-refuse": () =>
    atEnd(
      reviewPage(labReceipt.purchase, labReceipt.readAt, {
        ratings: labReceipt.ratings,
        text: labReceipt.refusedText,
        textError: tb("receipt.review.phoneRefused"),
      }),
    ),
  "B24-avis-non-confirme": () =>
    atEnd(
      reviewPage(labReceipt.purchase, labReceipt.readAt, {
        ratings: labReceipt.ratings,
        text: labReceipt.text,
        notice: { text: tb("receipt.review.unconfirmed"), wait: true },
        held: true,
      }),
    ),
  "B24-avis-deja-donne": () => reviewPage(labReceipt.reviewed, labReceipt.reviewedAt),
  "B24-avis-masque": () => reviewPage(labReceipt.hidden, labReceipt.hiddenAt),
  "B24-avis-reponse": () => atEnd(reviewPage(labReceipt.answered, labReceipt.answeredAt)),
  "B30-joindre-une-preuve": () => caseForm(),
  "B30-joindre-une-preuve-bas": () => atEnd(caseForm()),
  "B30-photo-prete": () => atEnd(caseForm({ evidence: caseEvidence({ kind: "sent" }) })),
  "B30-achat": () => caseForm({ type: "purchase", about: purchaseAbout(labReceipt.purchase), text: "" }),
  "B30-sans-reponse": () => atEnd(caseForm({ held: true, notice: { text: tb("support.unconfirmed"), wait: true } })),
  "B30-dossier-deja-ouvert": () =>
    caseForm({
      refused: { title: tb("support.already.reservation"), body: tb("support.alreadyBody"), onFollow: noop },
    }),
  "B30-reservation-terminee": () => caseForm({ refused: { title: tb("support.ended"), body: null, onFollow: null } }),
  "B30-envoi-a-reprendre": () => casePhoto({ kind: "failed" }),
  "B30-envoi-a-reprendre-bas": () => atEnd(casePhoto({ kind: "failed" })),
  "B30-photo-en-route": () => casePhoto({ kind: "sending" }),
  "B30-dossier-envoye": () => casePage(labSupport.opened),
  "B30-pris-en-charge": () => casePage(labSupport.review),
  "B30-pris-en-charge-bas": () => atEnd(casePage(labSupport.review)),
  "B30-ajouter-une-precision": () =>
    atEnd(casePage(labSupport.review, { adding: caseAdding("add", labSupport.precision) })),
  "B30-paiement": () => paymentCaseForm(null),
  "B30-paiement-probleme-choisi": () => atEnd(paymentCaseForm("refund_missing", { text: labPaymentCases.words })),
  "B30-paiement-dossier-ouvert": () =>
    paymentCaseForm(null, {
      problem: null,
      refused: { title: tb("support.already.payment"), body: null, onFollow: noop },
    }),
  "B30-dossier-paiement": () => casePage(labPaymentCases.open),
  "B30-remboursement-decide": () => casePage(labPaymentCases.decided),
  "B30-mes-dossiers-paiement": () =>
    myCases({ list: caseListOf(labPaymentCases.list, Date.parse(labPaymentCases.decided.serverTime)) }),
  "B30-resolu": () => casePage(labSupport.resolved),
  "B30-resolu-bas": () => atEnd(casePage(labSupport.resolved)),
  "B30-retrait-reprend": () => casePage(labSupport.lifted),
  "B30-contester": () => atEnd(casePage(labSupport.resolved, { adding: caseAdding("contest", labSupport.appealText) })),
  "B30-recours": () => casePage(labSupport.appealed),
  "B30-recours-bas": () => atEnd(casePage(labSupport.appealed)),
  "B30-recours-repondu": () => casePage(labSupport.answered),
  "B30-photo-absente": () => casePage(labSupport.opened, { notice: tb("support.photoMissingAdd") }),
  "B30-hors-connexion-lu": () =>
    casePage(labSupport.review, {
      stale: { reason: "offline", refreshedAt: refreshedOf(labSupport.review.serverTime), onRetry: noop },
    }),
  "B30-chargement": () => casePage(null, { stopped: { kind: "loading" } }),
  "B30-hors-connexion": () => casePage(null, { stopped: { kind: "offline", onRetry: noop } }),
  "B30-erreur": () => casePage(null, { stopped: { kind: "failed", onRetry: noop } }),
  "B30-introuvable": () => casePage(null, { stopped: { kind: "gone" } }),
  "B30-mes-dossiers": () => myCases(),
  "B30-mes-dossiers-bas": () => atEnd(myCases()),
  "B30-mes-dossiers-aucun": () => myCases({ list: caseListOf([], Date.parse(labSupport.listAt)) }),
  "B30-mes-dossiers-hors-connexion-lu": () =>
    myCases({ stale: { reason: "offline", refreshedAt: refreshedOf(labSupport.listAt), onRetry: noop } }),
  "B30-mes-dossiers-chargement": () => myCases({ list: null, stopped: { kind: "loading" } }),
  "B30-mes-dossiers-erreur": () => myCases({ list: null, stopped: { kind: "failed", onRetry: noop } }),
  "B30-contacter-l-assistance": () => caseForm({ type: "none", about: null, text: "" }),
  "B30-contacter-recherche": () =>
    caseForm({ type: "intent", about: intentAbout(labSupport.request), text: labSupport.question }),
  "B22-mes-reservations": () => myReservations(labMyReservations.due, labMyReservations.now),
  "B22-mes-reservations-plans": () => myReservations(labPlanPickup.listed, labPlanPickup.lateAt),
  "B22-mes-reservations-historique": () => myReservations(labMyReservations.history, labMyReservations.historyNow),
  "B22-mes-reservations-hors-ligne": () =>
    myReservations(labMyReservations.due, labMyReservations.now, {
      stopped: { kind: "kept", stale: { refreshedAt: labMyReservations.keptAt, onRetry: noop } },
    }),
  "B09-conversation": () => buyerThread(labThread.answered),
  "B09-conversation-bas": () => atEnd(buyerThread(labThread.answered)),
  "B09-conversation-sans-reponse": () => buyerThread(labThread.waiting),
  "B09-conversation-fermee": () => atEnd(buyerThread(labThread.answered, { closed: true })),
  "B09-conversation-message-masque": () => buyerThread(labThread.hidden),
  "B09-conversation-coordonnees": () => atEnd(buyerThread(labThread.answered, { typed: labThread.contact })),
  "B09-conversation-non-confirmee": () =>
    atEnd(
      buyerThread(labThread.answered, {
        typed: labThread.unconfirmed,
        composer: {
          held: true,
          locked: true,
          notice: {
            kind: "lost",
            title: tb("thread.lostTitle"),
            body: tb("thread.lostBody"),
            retry: { label: tb("thread.retry"), onPress: noop },
          },
        },
      }),
    ),
  "B09-conversation-sans-offre": () => buyerThread(labThread.fromLead, { byThread: labThread.byThread }),
  "B09-conversation-sans-offre-bas": () => atEnd(buyerThread(labThread.fromLead, { byThread: labThread.byThread })),
  "B09-conversation-introuvable": () =>
    buyerThread(null, {
      stopped: {
        kind: "gone",
        title: tb("thread.goneTitle"),
        body: tb("thread.goneBody"),
        back: { label: tb("thread.backRequest"), onPress: noop },
      },
    }),
  "B09-conversation-signaler": () => atAnchor(buyerThread(labThread.answered, { report: labThread.reporting })),
  "B09-conversation-signaler-bas": () => atEnd(buyerThread(labThread.answered, { report: labThread.reporting })),
  "B09-conversation-signale": () => atAnchor(buyerThread(labThread.answered, { report: labThread.reported })),
  "B09-conversation-signale-retour": () =>
    atAnchor(buyerThread(labThread.answered, { report: { reported: labThread.reported.reported } })),
  "B09-conversation-signalement-non-confirme": () =>
    atEnd(
      buyerThread(labThread.answered, {
        report: {
          ...labThread.reportLost,
          doubt: true,
          failures: {
            notice: {
              kind: "lost",
              title: tb("thread.report.lostTitle"),
              body: tb("thread.report.lostBody"),
              retry: { label: tb("thread.retry"), onPress: noop },
            },
          },
        },
      }),
    ),
  // Stage 6, slice 2: handoff 8's F02 to F04, the rest from these pages and the components.
  "B15-plans-d-offre": () => plans(),
  "B15-aucun-plan-dans-tes-zones": () => plans({ plans: [] }),
  "B15-aucun-plan-d-achat": () => plans({ kind: "buying", buying: buyingSide({ mine: [], plans: [] }) }),
  // Stage 7, slice 2: today's parts, for what handoff 9's frames say (ADR-114).
  "B15-plans-d-achat": () => plans({ kind: "buying" }),
  "B15-je-participe": () => plans({ mine: myPlans, plans: planLines(labPlans.items.slice(1)) }),
  "B15-participations-non-lues": () => plans({ mineStopped: { kind: "failed", onRetry: noop } }),
  "B15-complet": () => plans({ plans: planLines([labPlans.full, labPlans.scheduled]) }),
  "B15-sans-zone": () => plans({ plans: null, stopped: { kind: "noZones", onZones: noop } }),
  "B15-chargement": () => plans({ plans: null, stopped: { kind: "loading" } }),
  "B15-lecture-impossible": () => plans({ plans: null, stopped: { kind: "failed", onRetry: noop } }),
  "B15-hors-connexion": () => plans({ stale: plansStale }),
  // Stage 7, slice 4: what F02 to F04 say, in today's parts.
  "B32-choisir-le-produit": () => (
    <CreateFind
      onBack={noop}
      words={labFind.words}
      onWords={noop}
      onSearch={noop}
      results={labFind.results}
      capped={false}
      stopped={null}
      onChoose={noop}
      onSuggest={noop}
      resume={null}
    />
  ),
  "B32-un-plan-existe-deja": () => (
    <CreateExists
      onBack={noop}
      plans={[labWanted.tv].flatMap((one) => wantedLineOf(one, wantedNow) ?? [])}
      own={false}
      onOpen={noop}
      onMine={noop}
    />
  ),
  "B32-publier": () => createForm(),
  "B32-zones-du-plan": () => (
    <CreateZones
      onBack={noop}
      stopped={null}
      boxes={{
        zones: labWanted.tv.zones,
        shown: labWanted.tv.zones,
        selected: labPublish.defaults.map(({ id }) => id),
        onToggle: noop,
        onAll: noop,
        search: "",
        onSearch: noop,
      }}
      onSave={noop}
    />
  ),
  "B32-limite-atteinte": () =>
    createForm({
      notice: {
        title: tb("buying.create.limitSame"),
        body: tb("buying.create.limitSameBody"),
        said: tb("buying.create.limitSame"),
        onSee: noop,
      },
    }),
  "B33-detail": () => buyingPlan(labWanted.tv),
  "B33-plan-rejoint": () => buyingPlan(labWanted.joined),
  // Stage 7, slice 3: F06, and the page's own question.
  "B33-zones-du-plan": () => joinPlan(labWanted.joined.myZones),
  "B33-aucune-zone-commune": () => joinPlan([{ id: "zone_tampouy", name: "Tampouy" }]),
  "B33-quitter": () => atEnd(buyingPlan(labWanted.joined, { leave: quitting(true) })),
  "B33-mon-plan": () => buyingPlan(labWanted.mine),
  "B33-fermer": () => atEnd(buyingPlan(labWanted.mine, { leave: closing() })),
  "B34-ajouter-une-zone": () => atEnd(addZone(false)),
  "B34-zone-ajoutee": () => atEnd(addZone(true)),
  "B33-cloture": () => buyingPlan(labWanted.closed),
  "B33-retire": () => buyingPlan(labWanted.removed),
  "B33-hors-connexion": () =>
    buyingPlan(labWanted.tv, {
      stale: { reason: "offline", refreshedAt: refreshedOf(labWanted.now), onRetry: noop },
    }),
  "B16-paliers-acompte": () => plan(labPlans.fan),
  "B16-paiement-integral": () => plan(labPlans.rice),
  // Built from components: the fan with four photos.
  "B16-plusieurs-photos": () => plan(photographed(labPlans.fan)),
  "B16-sous-le-minimum": () => plan(labPlans.tele, {}, labPlans.tele.serverTime),
  "B16-minimum-atteint": () => plan(labPlans.teleReached, {}, labPlans.tele.serverTime),
  "B16-prix-qui-baisse": () => plan(labPlans.teleLower, {}, labPlans.tele.serverTime),
  "B16-meilleur-prix": () => plan(labPlans.teleBest, {}, labPlans.tele.serverTime),
  "B16-plusieurs-par-personne": () => plan(labPlans.several, {}, labPlans.tele.serverTime),
  "B16-aucune-piece-reservee": () => plan(labPlans.severalNone, {}, labPlans.tele.serverTime),
  "B16-termine-sans-paiement": () => plan(labPlans.nobody, {}, labPlans.nobody.serverTime),
  "B16-complet": () => plan(labPlans.full),
  "B16-suspendu": () => plan(labPlans.suspended),
  "B16-a-venir": () => plan(labPlans.scheduled),
  "B16-hors-zone": () => plan(labPlans.rice, { outside: tb("reserve.outside", { zone: "Pissy" }) }),
  "B16-frais": () => plan(labPlans.fees),
  "B16-termine": () => plan(labPlans.fan, {}, labPlans.after),
  "B16-cloture": () => plan(labPlans.verifying, {}, labPlans.after),
  "B16-reussi": () => plan(labPlans.successful, {}, labPlans.decided),
  "B16-minimum-non-atteint": () => plan(labPlans.unsuccessful, {}, labPlans.decided),
  "B16-annule": () => plan(labPlans.cancelled),
  "B21-prix-final-acompte": () => plan(labPlans.won, {}, labPlans.decided),
  "B21-deux-pieces": () => plan(labPlans.twoWon, {}, labPlans.twoWon.serverTime),
  "B21-prix-final-remboursement-en-cours": () => plan(labPlans.wonPaidUp, {}, labPlans.wonPaidUp.serverTime),
  "B21-prix-final-remboursement-confirme": () =>
    plan(
      {
        ...labPlans.wonPaidUp,
        place: { ...labPlans.wonPaidUp.place, refund: { state: "confirmed", amount: 2_000 } },
      },
      {},
      labPlans.wonPaidUp.serverTime,
    ),
  "B21-retrait-bientot": () =>
    plan(
      { ...labPlans.won, place: labPlans.won.place && { ...labPlans.won.place, pickupId: null } },
      {},
      labPlans.decided,
    ),
  "B21-produit-retire": () =>
    plan(
      { ...labPlans.won, place: labPlans.won.place && { ...labPlans.won.place, balance: null } },
      {},
      labPlans.decided,
    ),
  "B21-minimum-non-atteint": () => plan(labPlans.lost, {}, labPlans.decided),
  "B21-annule-par-la-boutique": () => plan(labPlans.stopped),
  "B16-plus-disponible": () => plan(null, { gone: { onOthers: noop } }),
  "B16-lecture-impossible": () => plan(null, { stopped: { kind: "failed", onRetry: noop } }),
  "B16-hors-connexion": () => plan(labPlans.fan, { stale: plansStale, join: { onPress: noop, offline: true } }),
  "B16-conditions": () => planTerms(labPlans.fan),
  "B16-conditions-plusieurs": () => planTerms(labPlans.several),
  "B16-conditions-paiement-integral": () => planTerms(labPlans.rice),
  "B17-acompte-consentement-a-donner": () => join(labPlans.tele, labQuotes.tele, { waits: tb("join.wait.box") }),
  "B17-plusieurs-pieces": () => join(labPlans.several, labQuotes.teleTwo, { accepted: true }),
  "B17-montants-demandes": () =>
    join(labPlans.several, labQuotes.teleTwo, { held: true, waits: tb("join.loading") }, labQuotes.teleTwo, {
      quantity: 3,
    }),
  "B17-moins-de-pieces": () =>
    join(
      labPlans.several,
      labQuotes.teleTwo,
      { waits: `${leftSaid(2)} ${tb("join.pieces.check")}` },
      labQuotes.teleTwo,
      { most: 2, left: true },
    ),
  "B17-acompte-consentement-accepte": () => join(labPlans.tele, labQuotes.tele, { accepted: true }),
  "B17-paiement-integral": () =>
    join(labPlans.rice, { ...labQuotes.rice, outside: false }, { waits: tb("join.wait.box") }),
  "B17-nouvelle-adresse": () => join(labPlans.fan, labQuotes.fanMoved, { waits: tb("join.wait.box") }),
  "B17-avec-frais": () => join(labPlans.fees, labQuotes.fees, { waits: tb("join.wait.box") }),
  "B17-retrait-hors-zone": () => join(labPlans.rice, labQuotes.rice, { waits: tb("join.wait.boxes") }),
  "B17-offre-modifiee": () => join(labPlans.fees, labQuotes.feesMoved, { waits: tb("join.wait.box") }, labQuotes.fees),
  "B17-choisir-un-moyen": () => join(labPlans.fan, labQuotes.fan, { network: null, waits: tb("join.wait.network") }),
  "B17-hors-connexion": () => join(labPlans.fan, labQuotes.fan, { accepted: true, waits: tb("join.wait.offline") }),
  "B17-complet": () => join(null, null, { ended: tb("join.full") }),
  "B17-ferme": () => join(null, null, { ended: tb("join.closed") }),
  "B17-acheteur-non-eligible": () => join(null, null, { ended: tb("join.ownShop") }),
  // Places taken without paying (FQ174).
  "B17-trois-essais": () => join(null, null, { ended: unpaidSaid(42 * 60) }),
  "B17-deux-a-payer": () => join(null, null, { ended: unpaidSaid(null) }),
  "B17-chargement": () => join(null, null, { stopped: { kind: "loading" } }),
  "B17-lecture-impossible": () => join(null, null, { stopped: { kind: "failed", onRetry: noop } }),
  "B17-envoi": () => join(labPlans.fan, labQuotes.fan, { accepted: true, locked: true, busy: true }),
  "B17-sans-reponse": () =>
    join(labPlans.fan, labQuotes.fan, { accepted: true, locked: true, said: tb("payments.unsure") }),
  "B18-vers-le-prestataire": () => paymentPage(labPayments.checking, { partner: { opening: true }, onPlan: noop }),
  "B18-retour-dans-l-app": () => paymentPage(labPayments.toPay, { onPlan: noop }),
  "B18-delai-depasse": () => paymentPage(labPayments.checking, { onPlan: noop }),
  "B18-prestataire-indisponible": () =>
    paymentPage(labPayments.toPay, {
      partner: { opening: false, onOpen: noop, busy: false, failed: true, offline: false },
      onPlan: noop,
    }),
  "B19-confirme": () => paymentPage(labPayments.deposit, { onPlan: noop }),
  "B19-echoue": () => paymentPage(labPayments.failed, { onPlan: noop }),
  "B20-paiement-en-verification": () => plan(labPlans.paying),
  "B20-acompte-confirme": () => plan(labPlans.joined),
  "B20-nouvelle-adresse": () => plan(labPlans.movedTo),
  "B20-paiement-integral-confirme": () => plan(labPlans.paidUp),
  "B20-deux-pieces": () => plan(labPlans.two, {}, labPlans.tele.serverTime),
  "B20-paiement-echoue": () => plan(labPlans.notPaid),
  "B20-acompte-confirme-bas": () => atEnd(plan(labPlans.joined)),
  "B20-annuler-ma-participation": () =>
    atEnd(plan(labPlans.joined, { leave: leaving(labPlans.joined, { asking: true }) })),
  "B20-annulation-non-confirmee": () =>
    atEnd(
      plan(labPlans.joined, {
        leave: leaving(labPlans.joined, { notice: { text: tb("reserve.cancelUnconfirmed"), said: "1" } }),
      }),
    ),
  "B20-apres-la-date-limite": () => atEnd(plan({ ...labPlans.joined, cancelBefore: labPlans.now }, { leave: null })),
  "B20-annulation-en-cours": () => plan(labPlans.left, {}, labPlans.tele.serverTime),
  "B20-remboursement-en-cours": () => plan(labPlans.leftInProgress, {}, labPlans.tele.serverTime),
  "B20-remboursement-confirme": () => plan(labPlans.leftBack, {}, labPlans.tele.serverTime),
  "B20-participer-de-nouveau": () => plan(labPlans.leftBack, { asPlan: true }, labPlans.tele.serverTime),
  "B29-moi": () => moi(),
  // Built from components (Stage 3, slice 9): once something is kept and something was bought; Stage 4, slice 2:
  // and paid.
  "B29-favoris-et-economies": () =>
    moi({ onPayments: noop, onFavourites: noop, savings: { total: totalOf(labSaved.total), onOpen: noop } }),
  "B29-moi-invite": () => (
    <WithTabs active="moi">
      <Me signedIn={false} zones={{ city: ouagadougou.name, zones: fixtures.zones }} onSignIn={noop} onZones={noop} />
    </WithTabs>
  ),
  "B29-mes-zones": () => overview({}),
  "B29-zones-nombreuses": () => overview({ zones: fixtures.manyZones.slice(0, 12).map((zone) => zone.name) }),
  "B29-modifier-mes-zones": () =>
    overview({ editor: editor([...benZones, "zone_ouaga_2000"]), zones: withOuaga2000, pending: true }),
  // F25: Pissy archived, the two zones still open kept.
  "B29-zone-archivee": () =>
    overview({ archived: "Pissy n’est plus proposée.", zones: fixtures.zones.filter((zone) => zone !== "Pissy") }),
  "B29-modifications-non-enregistrees": () => (
    <WithTabs active="moi">
      <LeaveQuestion
        changed={{ zones: withOuaga2000 }}
        lines={["Tu as ajouté Ouaga 2000 à tes zones habituelles."]}
        offline={false}
        busy={false}
        onSave={noop}
        onDrop={noop}
        onStay={noop}
      />
    </WithTabs>
  ),
  "B29-hors-connexion": () =>
    overview({ offline: true, stale: { refreshedAt: labServerTime, onRetry: noop }, voice: consentCard(true) }),
  "B29-transcription-vocale": () => atEnd(overview({})),
  "B29-recuperation-necessaire": () => <Recovery onBack={noop} onSupport={noop} />,
  "B29-zones-invite": () => (
    <WithTabs active="moi">
      <GuestZones onBack={noop} editor={editor(benZones)} busy={false} onSave={noop} />
    </WithTabs>
  ),
  "M04-tableau-de-bord": () => dashboard(labDashboard.drawn),
  // Every line (built from components): F19 draws three.
  "M04-tableau-de-bord-complet": () =>
    dashboard(labDashboard.some, {
      requests: waiting([...labLeads.states, ...labLeads.listCheaper], [labAsked.two, labAsked.oil]),
    }),
  // Its foot, with the Plans d'achat it could answer (M23 / Demandes).
  "M04-tableau-de-bord-complet-bas": () =>
    atEnd(
      dashboard(labDashboard.some, {
        requests: waiting(labLeads.list, [labAsked.two]),
        wanteds: { cards: wantedCardsOf(labShopWanted.lines, wantedNow), failed: null, onOpen: noop },
      }),
    ),
  "M04-aucune-demande": () => dashboard(labDashboard.some, { requests: waiting([]) }),
  "M04-offre-expiree": () => dashboard(labDashboard.some, { requests: waiting(labLeads.lapsed) }),
  "M04-demandes-indisponibles": () =>
    dashboard(labDashboard.drawn, { requests: waiting([], [], tp("home.requests.unread")) }),
  "M04-rien-a-traiter": () => dashboard(labDashboard.nothing, { requests: waiting([]) }),
  "M04-boutique-a-verifier": () =>
    dashboard(labDashboard.nothing, {
      header: addedHeader,
      check: { label: tp("addressCheck.todo.to_send"), onOpen: noop },
      requests: waiting([]),
    }),
  // Built from components: kept offline, the first read stopped or under way, and Finance's.
  "M04-hors-ligne": () => dashboard(labDashboard.some, { stale: { refreshedAt: labDashboard.keptAt, onRetry: noop } }),
  "M04-indisponible": () =>
    dashboard(null, {
      failed: { kind: "unavailable", retry: noop },
      requests: waiting([], [], tp("home.requests.unread")),
    }),
  "M04-chargement": () => dashboard(null, { requests: { ...waiting([]), cards: null } }),
  "M04-finance": () =>
    dashboard(labDashboard.nothing, {
      header: awaHeader,
      all: false,
      onMoney: noop,
      requests: null,
    }),
  "M04-finance-question": () =>
    dashboard(labDashboard.payoutQuestion, {
      header: awaHeader,
      todos: todosOf(labDashboard.payoutQuestion, ["view_settlements"]),
      all: false,
      onMoney: noop,
      requests: null,
    }),
  "M04-caissier": () => counterHome(),
  // Built from components: more wait than the page names.
  "M04-caissier-bas": () =>
    atEnd(counterHome({ cards: labShopReservations.several.map((one) => shopCardOf(one, shopNow)), onMore: noop })),
  "M04-caissier-rien": () => counterHome({ cards: [] }),
  "M04-caissier-hors-ligne": () => counterHome({ stale: { refreshedAt: labDashboard.keptAt, onRetry: noop } }),

  "M05-detail": () => answerPage(),
  "M05-detail-bas": () => atEnd(answerPage()),
  // Built from components: the buyer's photo, opened. The Lab has none to show (T71).
  "M05-photo-ouverte": () => (
    <>
      {answerPage()}
      <WholePhoto
        open
        photo={labPhoto}
        words={buyerPhotoWords(1, 1)}
        onRetry={noop}
        onClose={noop}
        testID="lead-photo-whole"
      />
    </>
  ),
  // A request sent to its category's shops, and one from a buyer who wants less than what's listed (ADR-094).
  "M05-produit-a-ajouter": () => leadPage(labLeads.only, null),
  "M05-produit-a-ajouter-bas": () => atEnd(leadPage(labLeads.only, null)),
  "M05-hors-catalogue": () =>
    offerCompose(newFields(labLeads.wanted.matches, unlisted(labLeads.wanted)), {}, undefined, {
      lead: labLeads.wanted,
    }),
  "M05-cherche-moins-cher": () =>
    offerCompose(newFields(labLeads.cheaper.matches), {}, undefined, { lead: labLeads.cheaper }),

  "M05-a-reconfirmer": () => leadPage(labLeads.reconfirm, labLeads.offerToReconfirm),
  "M05-a-reconfirmer-bas": () => atEnd(leadPage(labLeads.reconfirm, labLeads.offerToReconfirm)),
  "M05-expiree": () => leadPage(labLeads.expired, null),
  "M05-deja-repondu": () => leadPage(labLeads.answered, labLeads.offer),
  "M05-deja-repondu-bas": () => atEnd(leadPage(labLeads.answered, labLeads.offer)),
  "M05-demande-close": () => leadPage(labLeads.closed, labLeads.offerEnded),
  "M05-en-pause": () => leadPage(labLeads.paused, null),
  "M05-demande-introuvable": () => leadPage(null, null),
  "M05-signaler": () => atAnchor(answerPage(labLeads.reporting)),
  "M05-signaler-bas": () => atEnd(answerPage(labLeads.reporting)),
  "M05-signaler-sans-rapport": () => atEnd(answerPage(labLeads.reportingNotRelevant)),
  "M05-signalement-envoye": () => atEnd(answerPage(labLeads.reported)),
  "M05-sans-rapport": () => atEnd(answerPage(labLeads.reportedNotRelevant)),
  "M05-signalement-non-confirme": () =>
    atEnd(
      answerPage({
        ...labLeads.reporting,
        doubt: true,
        failures: { proStopped: { kind: "unavailable", retry: noop } },
      }),
    ),
  "M06-aucun-plan": () =>
    shelf(<OffersList header={ownerTop} views={shelfViews("plans")} none onPlan={noop} offline={false} />),
  "M06-mes-reponses": () => answersList(),
  "M06-mes-reponses-aucune": () => answersList({ items: [] }),
  "M06-mes-reponses-hors-ligne": () => answersList({ stale: { refreshedAt: labLeads.serverTime, onRetry: noop } }),
  "M06-redaction": () => offerCompose(labOffers.fields),
  "M06-redaction-bas": () => atEnd(offerCompose(labOffers.fields)),
  "M06-photo-ou-frais": () => atEnd(offerCompose({ ...labOffers.fields, fees: "2500" }, {}, undefined, { photos: 1 })),
  "M06-reviser": () => offerCompose(labOffers.fields, {}, undefined, { lead: labLeads.answered, revising: true }),
  "M06-redaction-erreurs": () => offerCompose(unfilled, unfilledErrors),
  "M06-redaction-erreurs-bas": () => atEnd(offerCompose(unfilled, unfilledErrors)),
  "M06-envoi-en-cours": () => offerSending(),
  "M06-envoi-non-confirme": () => offerSending(true),
  "M06-offre-envoyee": () =>
    offerPage(labLeads.offer, labLeads.answered, { done: tp("offers.page.sentNow"), fromLead: true }),
  "M06-a-reconfirmer": () => offerPage(labLeads.offerToReconfirm, labLeads.reconfirm),
  "M06-a-reconfirmer-bas": () => atEnd(offerPage(labLeads.offerToReconfirm, labLeads.reconfirm)),
  "M06-revision-acceptee": () => offerPage(labOffers.accepted, labLeads.answered),
  "M06-revision-acceptee-bas": () => atEnd(offerPage(labOffers.accepted, labLeads.answered)),
  "M06-offre-reservee": () => offerPage(labOffers.reserved, labLeads.answered),
  "M06-refusee": () => offerPage(labOffers.declined, labLeads.answered),
  "M06-retrait-a-confirmer": () => offerPage(labLeads.offer, labLeads.answered, { asking: true }),
  "M06-offre-retiree": () => offerPage(labOffers.withdrawn, labLeads.answered),
  "M06-offre-expiree": () => offerPage(labOffers.expired, labOffers.expiredLead),

  "M06-plans-d-offre": () => offersWithPlans(),
  "M06-plans-adresse-a-confirmer": () => offersWithPlans(labShopPlans.moved),
  "M06-conversation": () => proThread(labThread.answered),
  "M06-conversation-bas": () => atEnd(proThread(labThread.answered)),
  "M06-conversation-fermee": () => atEnd(proThread(labThread.answered, true)),
  // Part 6d, part 3 (built from components): opened from M05 / Détail before any offer.
  "M06-conversation-sans-offre": () => atEnd(proThread(labThread.proFromLead, false, undefined, true)),
  "M06-conversation-signaler": () => atAnchor(proThread(labThread.answered, false, labThread.proReporting)),
  "M06-conversation-signaler-bas": () => atEnd(proThread(labThread.answered, false, labThread.proReporting)),
  "M06-decrire-l-offre": () => offerDescribe(),
  "M06-offre-preremplie": () => offerGuided(),
  "M06-offre-preremplie-bas": () => atEnd(offerGuided()),
  "M06-explication": () => offerExplain(),
  "M06-guidage-indisponible": () => offerUnguided(),
  "M06-guidage-indisponible-bas": () => atEnd(offerUnguided()),
  "M06-conversation-signalement-non-confirme": () =>
    atEnd(
      proThread(labThread.answered, false, {
        ...labThread.proReporting,
        doubt: true,
        failures: { proStopped: { kind: "unavailable", retry: noop } },
      }),
    ),
  "M07-mes-produits": () => products(),
  "M07-mes-produits-bas": () => atEnd(products()),
  // A list longer than ten products is looked through by words.
  "M07-mes-produits-longue": () =>
    products({ find: { value: "polo", onChange: noop }, items: mine3.slice(2), pending: [] }),
  "M07-mes-produits-hors-connexion": () =>
    products({ stale: { refreshedAt: labServerTime, onRetry: noop }, offline: true }),
  "M07-aucun-produit": () => products({ items: [], none: true, pending: [] }),
  "M07-recherche": () => findProduct(false),
  "M07-recherche-bas": () => atEnd(findProduct(false)),
  "M07-recherche-micro": () => findProduct(false, false, voiceSlot({ kind: "ready" })),
  "M07-recherche-micro-indisponible": () => findProduct(false, false, voiceSlot({ kind: "held", why: "off" })),
  "M07-recherche-a-redire": () => findProduct(false, false, voiceSlot({ kind: "ready" }), true),
  "M07-recherche-guidee": () => proGuided(),
  "M07-a-confirmer": () => proGuided(true),
  "M07-consentement": () => proVoiceStep({ kind: "consent", version: 1, busy: false, failed: false }),
  "M07-enregistrement": () => proVoiceStep({ kind: "recording", left: 18, starting: false }),
  "M07-transcription": () => proVoiceStep({ kind: "transcript", text: labGuide.proHeard, recordingId: "rec_lab" }),
  "M07-guidage-indisponible": () => findProduct(false, true),
  "M07-aucun-resultat": () => findProduct(true),
  "M07-variante-et-etat": () => productPage(),
  "M07-variante-photos": () =>
    productPage({ card: { ...cardOf(tcl), exact: exactLine(tcl), photos: labPhotos.shop }, conditions: onlyNew }),
  // The shop's own photos of it, beside the catalog's (ADR-105).
  "M07-photos": () => productPage({ told: true, conditions: onlyNew, own: ownPhotos(1) }),
  "M07-photos-choix": () => productPage({ told: true, conditions: onlyNew, own: ownPhotos(1, { asking: true }) }),
  "M07-photos-trois": () => productHeld({ told: true, conditions: onlyNew, own: ownPhotos(3) }),
  "M07-photos-a-corriger": () => productPage({ told: true, conditions: onlyNew, own: ownPhotos(1, { error: "type" }) }),
  // What the shop tells the buyers besides, in writing or in its own voice (ADR-092).
  "M07-details": () => atEnd(productPage({ told: true, conditions: onlyNew })),
  "M07-details-enregistrement": () =>
    atEnd(
      productPage({ told: true, conditions: onlyNew, details: ownDetails(labNote, { recording: { passed: 12 } }) }),
    ),
  "M07-details-message": () =>
    atEnd(productPage({ told: true, conditions: onlyNew, details: ownDetails(labNote, { kept: ownMessage() }) })),
  "M07-details-message-ecoute": () =>
    atEnd(
      productPage({
        told: true,
        conditions: onlyNew,
        details: ownDetails(labNote, { kept: ownMessage({ heard: { at: 7 } }) }),
      }),
    ),
  "M07-details-message-supprime": () =>
    atEnd(productHeld({ told: true, conditions: onlyNew, details: ownDetails(labNote, { removed: true }) })),
  "M07-details-micro-refuse": () =>
    atEnd(
      productPage({
        told: true,
        conditions: onlyNew,
        details: ownDetails(labNote, { trouble: tp("products.page.details.refused"), onSettings: noop }),
      }),
    ),
  // Mon Bro took off what the shop had put: the box is empty again, and says why.
  "M07-details-retires": () =>
    atEnd(
      productHeld({
        told: true,
        conditions: onlyNew,
        details: ownDetails({ ...labNote, value: "", takenOff: true }, {}),
      }),
    ),
  // What looks like a phone number: said, and kept as written (FQ157).
  "M07-details-numero": () =>
    atEnd(
      productPage({
        told: true,
        conditions: onlyNew,
        details: ownDetails({ value: "Garantie 1 an. Appelez le 70 12 34 56.", phone: true }),
      }),
    ),
  "M07-details-a-corriger": () =>
    atEnd(
      productPage({
        told: true,
        conditions: onlyNew,
        details: ownDetails(
          { value: "Garantie 1 an. wa.me/22600000000", error: tp("products.page.details.address") },
          { trouble: tp("products.page.details.refusedFile") },
        ),
      }),
    ),
  // A used one: a price at each request, never a public one (FQ155).
  "M07-produit-occasion": () =>
    productPage({
      condition: "used",
      price: { said: tp("products.page.priceAsked") },
      count: { value: "1", onChange: noop },
    }),
  // A sales clerk gives the price, and says whether there's any left: the count is the owner's or a manager's (FQ35).
  "M07-produit-vendeur": () => productPage({ conditions: onlyNew, count: { stands: "available", onStands: noop } }),
  // No answer came: what's typed stays, and the same send is tried again (T54).
  "M07-enregistrement-a-reprendre": () =>
    atEnd(productPage({ conditions: onlyNew, unsent: { kind: "unavailable", retry: noop } })),
  "M07-produits-enregistres": () =>
    products({ notice: { text: tp("products.page.added", { title: tcl.title }) }, pending: [] }),
  // Its page was left before the save was known to be done.
  "M07-produit-non-confirme": () =>
    products({ notice: { text: tp("products.page.unsure", { title: tcl.title }), unsure: true }, pending: [] }),
  "M07-variante-deja-enregistree": () => productHeld({ conditions: onlyNew }),
  "M07-variante-deja-enregistree-bas": () => atEnd(productHeld({ conditions: onlyNew })),
  // Found by the search for one to add: it's there already (ADR-096).
  "M07-produit-deja-dans-la-boutique": () => productHeld({ conditions: onlyNew, have: true }),
  // Fewer units than buyers were promised (T23): said on its page, since the shop has no other list of its stock.
  "M07-produit-a-regler": () =>
    productHeld({ conditions: onlyNew, count: { value: "2", onChange: noop }, short: { units: 2, ahead: false } }),
  // The stock moved while another count was being typed: what it has become stands beside what was typed (T22, T54).
  "M07-produit-change-entre-temps": () =>
    atEnd(
      productHeld({
        conditions: onlyNew,
        count: { value: "12", onChange: noop, hint: tp("products.page.countMoved", { n: "3" }) },
        refusal: tp("products.page.changed"),
      }),
    ),
  "M07-produit-en-pause": () =>
    productHeld({
      conditions: onlyNew,
      price: null,
      count: null,
      details: null,
      onSave: null,
      onPlan: null,
      state: tp("products.page.paused"),
      manage: { label: tp("products.page.manageAgain"), onPress: noop },
    }),
  "M07-mettre-en-pause": () => productChange,
  "M07-mettre-en-pause-bas": () => atEnd(productChange),
  "M07-produit-propose": () => proposalForm,
  "M07-produit-propose-bas": () => atEnd(proposalForm),
  "M07-en-revue": () =>
    shelf(
      <ProposalSent
        header={awaHeader}
        product={proposalCard(labProposals.submitted, polosName)}
        sentAt={whenOf(labProposals.submitted.created_at, proposalNow)}
        consent
        onSee={noop}
      />,
    ),
  "M07-informations-demandees": () =>
    shelf(
      <ProposalAsked
        header={awaHeader}
        product={proposedName(labProposals.asked.proposed)}
        request={{ message: labProposals.request.message, at: whenOf(labProposals.request.at, proposalNow) }}
        earlier={[]}
        answer="L’étiquette indique L et coton."
        onAnswer={noop}
        photo={{ state: "none", onGallery: noop, onCamera: noop, onRemove: noop }}
        onSend={noop}
        onWithdraw={noop}
      />,
    ),
  "M07-proposition-refusee": () =>
    proposalView(
      labProposals.approved,
      {},
      {
        title: registered.variant.title,
        line: cardOf(registered.variant).line,
        photo: cardOf(registered.variant).photo,
        condition: registered.condition,
        toSay: true,
      },
    ),
  "M07-ma-proposition": () => proposalView(labProposals.answered, { onWithdraw: noop }),
  "M07-ma-proposition-bas": () => atEnd(proposalView(labProposals.answered, { onWithdraw: noop })),
  "M07-proposition-non-enregistree": () =>
    proposalView(labProposals.unregistered, { onChoose: noop }, undefined, cardOf(registered.variant)),
  "M07-proposition-rejetee": () => proposalView(labProposals.rejected, { onAgain: noop }),
  "M07-proposition-retiree": () => proposalView(labProposals.withdrawn, { onAgain: noop }),
  "M07-retirer-proposition": () =>
    shelf(
      <ProposalWithdraw
        header={awaHeader}
        product={proposedName(labProposals.submitted.proposed)}
        onConfirm={noop}
        onKeep={noop}
      />,
    ),
  "M07-retirer-proposition-sans-reponse": () =>
    shelf(
      <ProposalWithdraw
        header={awaHeader}
        product={proposedName(labProposals.submitted.proposed)}
        stopped={{ kind: "unavailable", retry: noop, nothingKept: true }}
        onConfirm={noop}
        onKeep={noop}
      />,
    ),
  "B10-produits": () => dayList(),
  // Built from components: one product alone, across the page.
  "B10-un-seul-produit": () => dayList("huile"),
  // Built from components: another format of the product, nothing found, and no zone chosen.
  "B10-format-non-suivi": () => dayList("riz 5 kg"),
  "B10-aucun-produit": () => dayList("attiéké"),
  "B10-recherche": () => dayHelp("le prix du riz", { kind: "ask", hint: null, onAsk: noop }),
  "B10-recherche-non-lue": () => dayHelp("le prix du riz", { kind: "ask", hint: tb("daily.onlyName"), onAsk: noop }),
  "B10-choix-fait": () => dayHelp("le prix du riz", { kind: "chosen", onChange: noop }, "riz 25"),
  "B10-analyse-en-cours": () => dayHelp("le prix du riz", { kind: "waiting", onCancel: noop }),
  "B10-a-confirmer": () =>
    dayHelp("le riz en sac de vingt-cinq kilos", {
      kind: "confirm",
      values: labDay.said.map((label) => ({ id: label, label, answer: { kind: "clear", field: "size" } })),
      busy: false,
      onConfirm: noop,
      onAnswer: noop,
    }),
  "B10-marque-a-preciser": () =>
    dayHelp(
      "le prix du riz",
      {
        kind: "question",
        question: {
          title: tb("daily.whichBrand"),
          choices: labDay.brands.map((brand) => ({ id: brand, label: brand, answer: { kind: "brand", brand } })),
          number: null,
          skip: { kind: "clear", field: "brand" },
        },
        busy: false,
        onAnswer: noop,
        onChange: null,
      },
      "riz",
    ),
  "B10-sans-zone": () =>
    dayList("", { zones: [], packs: null, followed: false, stopped: { kind: "noZones", onZones: noop } }),
  "B11-plusieurs-prix": () => dayPrices(labDay.several),
  "B11-details": () => dayPrices(labDay.several, { says: daySays() }),
  "B11-details-photos": () => dayPrices(labDay.several, { says: daySays({}, 3) }),
  "B11-details-ecoute": () => dayPrices(labDay.several, { says: daySays({ heard: { at: 7 } }) }),
  "B11-details-injoignable": () => dayPrices(labDay.several, { says: daySays({ failed: true }) }),
  "B11-details-signaler": () =>
    atAnchor(dayPrices(labDay.several, { says: daySays({ report: { open: LAB_SAID, reason: "abusive" } }) })),
  "B11-details-signales": () =>
    dayPrices(labDay.several, {
      says: daySays({ report: { reported: [LAB_SAID], thanked: LAB_SAID, reason: "abusive" } }),
    }),
  "B11-un-seul-prix": () => dayPrices(labDay.one),
  // Built from components: a product with several photos, and one opened. The Lab has no photo to show (T71).
  "B11-plusieurs-photos": () => dayPrices(photographed(labDay.several)),
  "B11-photo-ouverte": () => (
    <>
      {dayPrices(photographed(labDay.several))}
      <OpenPhoto
        photos={shownPhotos(photographed(labDay.several).entry, "row")}
        at={1}
        open
        words={photosWords()}
        onNext={noop}
        onClose={noop}
        testID="find-photo-whole"
      />
    </>
  ),
  "B11-aucun-prix": () => asks(),
  // Built from components: no shop to ask, said before anything is sent.
  "B11-aucune-boutique": () => asks({ shops: 0 }),
  "B12-envoyee": () => asks({ asked: labAsk.asked }),
  // A zone added since, which the same request can take in (D7).
  "B12-deja-demandee": () => asks({ asked: labAsk.asked, shops: 2, added: true }),
  "B12-reponse-privee": () => askedPage(labAsk.answered),
  "B12-prix-publie": () => askedPage(labAsk.published),
  "B12-en-attente": () => askedPage(labAsk.waiting),
  "B12-sans-reponse": () => askedPage(labAsk.none),
  // Built from components: the zones added to this comparison (T17), the last read offline (T52), a pack
  // no longer followed (CAT-07), and a first read that failed.
  "B11-elargir-mes-zones": () =>
    zonesForm({
      header: { title: tb("daily.title"), back: tb("daily.back") },
      extra: labPublish.added,
      added: { title: tb("daily.added"), note: tb("daily.addedNote") },
    }),
  "B11-cache-hors-ligne": () =>
    dayPrices(labDay.several, {
      stale: { reason: "offline", refreshedAt: refreshedOf(labDay.now), onRetry: noop },
      onReserve: null,
    }),
  // Built from components (slice 7): one; three, the unit price beside; two left; the price changed since;
  // a shop in a zone added; and what ends it: no unit left, the price gone, the product already held there.
  "B22-prix-du-jour": () => dayReview(),
  "B22-prix-du-jour-bas": () => atEnd(dayReview()),
  "B22-prix-du-jour-quantite": () => dayReview("3"),
  "B22-prix-du-jour-il-en-reste": () => dayReview("3", { quantity: priceQuantity("3", noop, 2), waiting: true }),
  "B22-prix-du-jour-modifie": () =>
    dayReview("2", {
      changed: priceChangedOf(labDayReserve.price, labDayReserve.seen, 2, false, { onTick: noop, onRefuse: noop }),
    }),
  "B22-prix-du-jour-hors-zones": () =>
    atEnd(dayReview("1", { accept: acceptOf(labDayReserve.away, false, noop) }, labDayReserve.away)),
  "B22-prix-du-jour-hors-connexion": () => atEnd(dayReview("1", { offline: true })),
  "B22-prix-du-jour-epuise": () => dayReview("1", { review: null, stock: { title: tb("reserve.stockNone") } }),
  "B22-prix-plus-disponible": () => dayReview("1", { review: null, product: null, refused: priceEndingWords("gone") }),
  "B22-produit-deja-reserve": () =>
    dayReview("1", { review: null, refused: priceEndingWords("conflict"), onward: tb("reserve.mine") }),
  "B11-non-suivi": () => dayPrices(null, { stopped: { kind: "notFollowed", onOthers: noop } }),
  "B11-lecture-impossible": () => dayPrices(null, { stopped: { kind: "failed", onRetry: noop } }),
  "B25-prix-cible-atteint": () => alertsPage(labAlerts.reached),
  "B25-creer-une-alerte": () => alertPage(),
  // Built from components (slice 8): an amount refused, an answer that never came, as many alerts as a buyer
  // may keep; one alert, with Mes zones since changed, in pause, over, and asked before it's deleted; one no
  // longer there; and the list of those that watch nothing now, of none, and as last read offline (T52).
  "B25-montant-refuse": () =>
    alertPage({ field: { typed: "0", onType: noop, error: tb("compose.budgetZero"), attempt: 0 } }),
  "B25-non-confirmee": () => (
    <AfterPress
      pressed={alertPage({ busy: "main" })}
      answered={alertPage({ notice: { text: tb("alerts.unsureNew"), wait: false, onZones: null } })}
    />
  ),
  "B25-au-complet": () => alertPage({ stopped: { kind: "full", limit: labAlerts.limit } }),
  "B25-mon-alerte": () =>
    ownAlert(labAlerts.rice, tb("alerts.save"), {
      onPause: noop,
      myZones: { label: tb("alerts.myZones", { zones: zonesText(labAlerts.otherZones) }), onUse: noop },
    }),
  "B25-en-pause": () => ownAlert({ ...labAlerts.rice, state: "paused" }, tb("alerts.resume")),
  "B25-expiree": () =>
    ownAlert({ ...labAlerts.rice, state: "expired", expiresAt: "2026-12-01T10:00:00.000Z" }, tb("alerts.renew")),
  "B25-supprimer": () =>
    ownAlert(labAlerts.rice, tb("alerts.save"), {
      onPause: noop,
      remove: { asking: true, onAsk: noop, onKeep: noop, onConfirm: noop, notice: null },
    }),
  "B25-supprimee": () => alertPage({ kind: "own", pack: null, stopped: { kind: "gone" } }),
  "B25-mes-alertes": () => alertsPage(labAlerts.still),
  "B25-aucune-alerte": () => alertsPage([]),
  "B25-hors-connexion": () =>
    alertsPage(labAlerts.reached, {
      stale: { reason: "offline", refreshedAt: refreshedOf(labAlerts.later), onRetry: noop },
    }),
  "B26-enregistre": () => favourites(labSaved.favourites),
  // Built from components (slice 9): one taken off, to put back; a price that ended and a pack no longer
  // followed; nothing kept; and as last read offline (T52).
  "B26-retire": () =>
    favourites(labSaved.favourites.map((one, index) => (index === 1 ? { ...one, keptAs: null } : one))),
  "B26-expire": () => favourites(labSaved.ended),
  "B26-aucun-favori": () => favourites([]),
  "B26-hors-connexion": () =>
    favourites(labSaved.favourites, {
      stale: { reason: "offline", refreshedAt: refreshedOf(labSaved.now), onRetry: noop },
      notice: { of: "pack-var_farine_50kg", text: tb("favourites.offline"), gone: false, wait: false, turn: 0 },
    }),
  // ADR-100, the founder's drawing of 31 December 2026: the shops of three zones; one kind of them, one word nobody
  // answers to, no shop in these zones; a press that changed nothing, and the one that asks first; and read before.
  "B36-les-boutiques": () => shopsPage(),
  "B36-une-categorie": () =>
    shopsPage({
      category: "cat_alimentation",
      shops: shopRows(labShops.food, labShops.followed, "cat_alimentation"),
    }),
  "B36-introuvable": () => shopsPage({ words: "Quincaillerie", shops: [] }),
  "B36-aucune-boutique": () => shopsPage({ categories: [], shops: [] }),
  "B36-chargement": () => shopsPage({ categories: [], shops: null, stopped: { kind: "loading" } }),
  "B36-sans-zone": () =>
    shopsPage({ zones: [], categories: [], shops: null, stopped: { kind: "noZones", onZones: noop } }),
  "B36-erreur": () => shopsPage({ categories: [], shops: null, stopped: { kind: "failed", onRetry: noop } }),
  "B36-hors-connexion": () =>
    shopsPage({
      stale: { reason: "offline", refreshedAt: refreshedOf(labShops.now), onRetry: noop },
      notice: { of: "shop-bq_elegance", text: tb("follow.offline"), gone: false, wait: false, turn: 0 },
    }),
  "B36-ne-plus-suivre": () => shopsPage({ stop: { ...noStop, name: "Debby Shop" } }),
  "B36-voir-plus": () => atEnd(shopsPage({ more: noop })),
  "B37-actualites": () => myShopsPage(),
  "B37-actualites-bas": () => atEnd(myShopsPage()),
  "B37-actualites-terminees": () => myShopsPage({ news: newsViews(labShops.over) }),
  "B37-boutiques": () => myShopsPage({ view: "shops" }),
  "B37-boutique-indisponible": () => myShopsPage({ view: "shops", shops: shopRows(labShops.closed, labShops.closed) }),
  "B37-pas-de-nouveaute": () => myShopsPage({ news: [] }),
  "B37-aucune-boutique": () => myShopsPage({ shops: [] }),
  "B37-hors-connexion": () =>
    myShopsPage({ newsStale: { reason: "offline", refreshedAt: refreshedOf(labShops.now), onRetry: noop } }),
  "B37-erreur": () => myShopsPage({ news: null, newsStopped: { kind: "failed", onRetry: noop } }),
  "B27-achat-termine": () => savings(labSaved.savings, labSaved.total),
  "B27-sans-reference": () => savings(labSaved.savings.slice(1)),
  "B27-aucun-achat": () => savings([]),
  "B27-corrigee-ou-remboursee": () => savings(labSaved.givenBack, 500),
  // The total is of real money alone: none here.
  "B27-achat-simule": () => savings(labSaved.savings.map((one, at) => ({ ...one, simulated: at === 0 }))),
  "B28-mes-paiements": () => payments(labPayments.items),
  "B28-en-attente": () => paymentPage(labPayments.checking),
  "B28-confirme": () => paymentPage(labPayments.deposit),
  "B28-deux-pieces": () => paymentPage(labPayments.two),
  "B28-remboursement-partiel": () => paymentPage(labPayments.partial),
  "B28-remboursement-confirme": () => paymentPage(labPayments.returned),
  "B28-contre-passe-ou-en-retard": () => paymentPage(labPayments.late),
  // Built from those frames (Stage 4, slice 2): the other things that become of a payment; nothing paid yet; without
  // a connection, as last read and never read; not there.
  "B28-aucun-paiement": () => payments([]),
  "B28-chargement": () => paymentsStopped({ kind: "loading" }),
  "B28-erreur": () => paymentsStopped({ kind: "failed", onRetry: noop }),
  "B28-mes-paiements-hors-connexion": () => payments(labPayments.items, { stale: paymentsStale }),
  "B28-mes-paiements-jamais-lus": () => (
    <PaymentsPage
      onBack={noop}
      items={null}
      kept={[keptCardOf(labPayments.kept)]}
      simulated
      stopped={{ kind: "offline", onRetry: noop }}
      stale={null}
      onOpen={noop}
    />
  ),
  "B28-verification-sans-reponse": () =>
    paymentPage(labPayments.checking, {
      check: { onPress: noop, busy: false, offline: false, said: tb("payments.unreachable") },
    }),
  "B28-autre-montant": () => paymentPage(labPayments.otherSum),
  "B28-echoue": () => paymentPage(labPayments.failed),
  "B28-paiement-integral": () => paymentPage(labPayments.full),
  "B28-sans-place": () => paymentPage(labPayments.noPlace),
  "B28-remboursement-a-venir": () => paymentPage(labPayments.due),
  "B28-decision-en-ta-faveur": () => paymentPage(labPayments.waits),
  "B28-deux-remboursements": () => paymentPage(labPayments.bothBack),
  "B28-annule-par-l-operateur": () => paymentPage(labPayments.reversed),
  // Its case is about the refund, and a problem with the shop may still be reported (FQ130).
  "B28-probleme-avec-la-boutique": () => paymentPage(labPayments.another),
  "B28-hors-connexion": () =>
    paymentPage(labPayments.checking, {
      stale: paymentsStale,
      check: { onPress: noop, busy: false, offline: true, said: null },
    }),
  "B28-jamais-lu": () =>
    paymentPage(null, {
      kept: { simulated: true, reference: referenceRow(labPayments.kept.reference) },
      stopped: { kind: "offline", onRetry: noop },
    }),
  "B28-introuvable": () => paymentPage(null, { gone: true }),
  // Built from components (slice 9): the pack just kept, from its page.
  "B11-ajoute-aux-favoris": () => dayPrices(labDay.several, { heart: heart(true, { added: true }) }),
  "M04-prix-a-confirmer": () =>
    dashboard(labDashboard.prices, {
      header: <ProHeader business={labPrices.business} branch={labPrices.zone} onBack={noop} />,
    }),

  "M09-au-client": () => askedPrice(labAsked.two, "inq_1", { typed: "13800" }),
  // Built from components: one buyer alone, nothing typed, and the send refused for want of an amount.
  "M09-un-client": () =>
    askedPrice(labAsked.one, "inq_1", { error: tp("prices.errors.amount", { currency: CURRENCY }) }),
  "M09-reponse-envoyee": () => askedPrice(labAsked.sent, "inq_1", { at: Date.parse(labAsked.sentAt) }),
  "M09-publier-aussi-en-boutique": () => publishPrice("14500"),
  // Built from components: the next buyer, the first one's answer under it; every answer given, and the price
  // published for everyone; a buyer who no longer waits; an answer taken back while another waits; nobody left;
  // offline.
  "M09-client-suivant": () => askedPrice(labAsked.sent, "inq_2", { at: Date.parse(labAsked.sentAt) }),
  "M09-vos-reponses": () => askedPrice(labAsked.answered, null, { at: Date.parse("2026-12-03T10:40:00.000Z") }),
  "M09-client-parti": () => askedPrice(labAsked.two, "inq_1", { over: true }),
  "M09-reponse-retiree": () =>
    askedPrice(labAsked.takenBack, "inq_1", {
      at: Date.parse(labAsked.sentAt),
      notice: { words: tp("asked.takenBack"), critical: false },
    }),
  "M09-plus-personne": () => askedPrice(null, null),
  "M09-hors-connexion": () => askedPrice(labAsked.two, "inq_1", { offline: true }),
  "M09-publier-sans-reponse": () => publishPrice("14500", { words: tp("asked.errors.publishUnsure"), critical: true }),
  "M08-confirmer-mes-prix": () => prices(labPrices.morning),
  // Two ticked: the button counts them (handoff 6's brief gives its words, no frame draws it).
  "M08-prix-coches": () => prices(labPrices.morning, { ticked: 2 }),
  "M08-prix-anciens": () => prices(labPrices.old),
  "M08-prix-tous-anciens": () => prices(labPrices.allOld),
  "M08-modifier-un-prix": () => prices(labPrices.morning, { open: { amount: grouped(14_300), last: true } }),
  // Built from components: a first price refused empty, why a price isn't seen, one line refused of two,
  // a long list, none followed, none of the shop's prices shown, and offline.
  "M08-premier-prix": () => atEnd(prices(labPrices.morning, { open: { amount: "", last: false } })),
  "M08-indisponible": () => prices(labPrices.notSeen),
  "M08-confirmation-partielle": () =>
    prices(labPrices.partly, { ticked: 0, problem: true, result: resultWords(1, 1, []) }),
  "M08-longue-liste": () => prices(labPrices.long),
  "M08-aucun-produit": () => prices([]),
  "M08-pas-ouvert": () => prices(labPrices.morning, { hidden: hiddenTitle("prices_off") }),
  "M08-hors-connexion": () => prices(labPrices.morning, { offline: true }),
  // « Stock à régler » (ADR-096): none, then reserved units missing.
  "M11-rien-a-regler": () => stock([]),
  "M11-stock-manquant": () => stock(soldWith(labUncovered.counts)),
  "M11-historique": () => history(false),
  "M11-historique-bas": () => atEnd(history(false)),
  "M11-hors-connexion": () => history(true),
  "M11-hors-connexion-bas": () => atEnd(history(true)),
  "M11-historique-manquant": () => historyShort,
  "M11-historique-manquant-bas": () => atEnd(historyShort),
  "M11-historique-plan": () => historyPlan(labPlanStock.movements),
  "M11-historique-plan-partie": () => historyPlan(labPlanStock.movements.slice(0, 3)),
  "M11-comptage": () =>
    shelf(
      <StockCount
        header={awaHeader}
        label={labCatalog.tv.label}
        condition={conditionWord("new")}
        place={awaPlace}
        counts={labCatalog.counts}
        counted="50"
        onCounted={noop}
        note="Inventaire de contrôle"
        onNote={noop}
        onSave={noop}
      />,
    ),
  "M11-comptage-premier": () =>
    shelf(
      <StockCount
        header={awaHeader}
        label={labProducts.cards.hisense.title}
        condition={conditionWord("new")}
        place={awaPlace}
        counts={null}
        counted="4"
        onCounted={noop}
        note=""
        onNote={noop}
        onSave={noop}
      />,
    ),
  "M11-ecart": () =>
    shelf(
      <StockGap
        header={awaHeader}
        label={labCatalog.tv.label}
        condition={conditionWord("new")}
        place={awaPlace}
        // Two more than the free stock gone: two promised units will be missing.
        counts={labCatalog.counts}
        present="33"
        onPresent={noop}
        motive="Casse au déchargement"
        onMotive={noop}
        missing={17}
        onSave={noop}
      />,
    ),
  // A count refused because Studio merged its reference meanwhile: the reference it became, and the
  // way to it (src/pro/StockFlow.tsx `successorOf`; part 6's F31).
  "M11-reference-fusionnee": () =>
    shelf(
      <StockCount
        header={awaHeader}
        label={labCatalog.tv.label}
        condition={conditionWord("new")}
        place={awaPlace}
        counts={labCatalog.counts}
        counted="50"
        onCounted={noop}
        note="Inventaire de contrôle"
        onNote={noop}
        refusal={{
          title: tp("stock.errors.mergedTitle"),
          body: tp("stock.errors.merged", { label: "Smart TV 43 pouces · écran plat" }),
          action: { label: tp("stock.openNext"), onPress: noop, testID: "stock-open-next" },
        }}
        closed
        onSave={noop}
      />,
    ),
  "M11-allocation-refusee": () =>
    shelf(
      <AllocationRefused
        header={awaHeader}
        label={labCatalog.tv.label}
        counts={labCatalog.counts}
        asked={30}
        checkedAt={labCatalog.sentAt}
        now={labServerTime}
        onChange={noop}
        onSee={noop}
      />,
    ),
  "M13-quel-produit": () =>
    shelf(
      <PlanProducts
        header={ownerHeader}
        items={mine3.slice(0, 3).map(({ line_id, title, says }, index) => ({
          registration: line_id,
          title,
          line: says,
          begun: ([null, "written", "sent"] as const)[index] ?? null,
        }))}
        onPick={noop}
        onProducts={noop}
        offline={false}
      />,
    ),
  "M13-pas-encore": () => planWaits("checks"),
  "M13-photo-attendue": () => planWaits("photo"),
  "M13-plus-en-vente": () => planWaits("sold"),
  "M13-deja-un-plan": () => planWaits("planned"),
  "M13-adresse-en-verification": () => planWaits("address"),
  "M13-suspendu": () => planWaits("suspended"),
  "M13-chargement": () => shelf(<ProWaiting header={ownerHeader} testID="plan-waiting" />),
  "M13-echec": () =>
    shelf(<ProWaiting header={ownerHeader} testID="plan-waiting" stopped={{ kind: "unavailable", retry: noop }} />),
  "M13-trois-brouillons": () => planPieces(NEW_PLAN, [], labEditor.free, { full: true }),
  "M13-produit-et-stock": () => planPieces(labEditor.fields),
  "M13-dire-mes-conditions": () => planDescribe(),
  "M13-dire-mes-conditions-lecture": () => planDescribe({ words: labEditor.words, busy: true }),
  "M13-dire-mes-conditions-perdu": () =>
    planDescribe({ words: labEditor.words, line: { kind: "lost", offline: false } }),
  "M13-produit-et-stock-rempli": () =>
    planPieces({ ...NEW_PLAN, ...planFilled.patch }, [], labEditor.free, { said: saidOn(planFilled.said, "pieces") }),
  "M13-produit-et-stock-aide-indisponible": () =>
    planPieces(NEW_PLAN, [], labEditor.free, { said: tp("plans.say.unavailable") }),
  "M13-pieces-insuffisantes": () => planPieces(labEditor.fields, labEditor.short, "22"),
  "M13-maximum-a-corriger": () => planPieces(labEditor.tooMany, labEditor.tooManyEach),
  "M13-produit-et-stock-bas": () =>
    atEnd(planPieces(labEditor.fields, [], labEditor.free, { depositHint: depositWords(labEditor.deposit) })),
  "M13-au-dessus-du-prix-du-jour": () => planPieces(labEditor.fields, labEditor.aboveDay),
  "M13-paliers-invalides": () =>
    atEnd(
      planPieces(labEditor.wrong, labEditor.problems, labEditor.free, {
        errors: planPage(labEditor.wrong, labEditor.problems, labEditor.wrongDeposit).errors,
        depositHint: depositWords(labEditor.wrongDeposit),
      }),
    ),
  "M13-conditions-et-apercu": () => planPublish(),
  "M13-conditions-et-apercu-bas": () => atEnd(planPublish()),
  "M13-conditions-et-apercu-total": () => atEnd(planPublish({ edition: labEditorView(labEditor.inFull) })),
  "M13-conditions-et-apercu-a-corriger": () => planPublish({ edition: null, onFix: noop }),
  "M13-conditions-et-apercu-change": () =>
    atEnd(planPublish({ edition: null, checking: true, read: false, refusal: tp("plans.publish.changed") })),
  "M13-conditions-et-apercu-hors-connexion": () => atEnd(planPublish({ offline: true })),
  "M13-envoi-incertain": () =>
    planPublish({
      held: heldView(labEditor.fields, labEditor.card.title, labEditor.now),
      edition: null,
    }),
  "M13-publie": () =>
    shelf(
      <PlanPublished
        header={ownerHeader}
        view={publishedView(labEditor.published)}
        title=""
        answers={false}
        onSee={noop}
        onDone={noop}
      />,
    ),
  // M23 (Stage 7, slice 6): a Plan d'achat this shop could answer, its zones with two products that fit, and answered.
  "M23-repondre": () => shopWantedPage(labShopWanted.toAnswer),
  "M23-demande-par-zone": () => shopWantedPage(labShopWanted.running, { open: true }),
  "M23-proposition-publiee": () => shopWantedPage(labShopWanted.answered),
  "M14-en-cours": () => shopPlan(labShopPlans.running),
  "M14-plusieurs-par-acheteur": () => shopPlan(labShopPlans.several),
  "M14-aucune-reservation": () => shopPlan(labShopPlans.severalNone),
  "M14-complet": () => shopPlan(labShopPlans.full),
  "M14-rouvert": () => shopPlan(labShopPlans.reopened),
  "M14-sous-le-minimum": () => shopPlan(labShopPlans.early),
  "M14-pas-encore-ouvert": () => shopPlan(labShopPlans.soon),
  "M14-pieces-manquantes": () => shopPlan(labShopPlans.short),
  "M14-adresse-a-confirmer": () => shopPlan(labShopPlans.moved),
  "M14-adresse-un-responsable": () =>
    shopPlan(labShopPlans.moved, {
      view: shopPlanViewOf(labShopPlans.moved, Date.parse(labShopPlans.moved.serverTime), {
        may: false,
        counts: false,
      }),
    }),
  "M14-adresse-non-confirmee": () =>
    shopPlan(labShopPlans.moved, { move: { ...noMove, notice: tp("plans.own.move.unknown") } }),
  "M14-arrete": () => shopPlan(labShopPlans.halted),
  "M14-annuler": () => shopPlan(labShopPlans.running, { cancel: { ...noCancel, asking: true } }),
  "M14-annulation-incertaine": () =>
    atEnd(shopPlan(labShopPlans.running, { cancel: { ...noCancel, notice: tp("plans.own.cancel.unknown") } })),
  "M14-hors-connexion": () =>
    shopPlan(labShopPlans.running, {
      stale: { refreshedAt: labShopPlans.running.serverTime, onRetry: noop },
      offline: true,
    }),
  "M14-chargement": () => shopPlan(null),
  "M14-echec": () => shopPlan(null, { stopped: { kind: "unavailable", retry: noop, nothingKept: true } }),
  "M14-introuvable": () => shopPlan(null, { gone: { onOffers: noop } }),
  "M15-verification-en-cours": () => shopPlan(labShopPlans.verifying),
  "M15-reussi": () => shopPlan(labShopPlans.sold),
  "M15-reussi-plusieurs": () => shopPlan(labShopPlans.severalSold),
  "M15-termine-sans-paiement": () => shopPlan(labShopPlans.nobody),
  "M15-exceptions": () => shopPlan(labShopPlans.exceptions),
  "M15-a-remettre": () =>
    shelf(
      <PlanSalesList
        header={moneyHeader}
        cards={planCardsOf(labPlanSales.lateBoard, Date.parse(labPlanSales.late.serverTime))}
        stale={null}
        onOpen={noop}
        onBack={noop}
      />,
    ),
  "M15-minimum-non-atteint": () => shopPlan(labShopPlans.missed),
  "M15-annule": () => shopPlan(labShopPlans.cancelled),
  "M16-aucune-vente": () => salesPage([]),
  "M12-ventes": () => salesPage(labShopReservations.list),
  "M12-ventes-plan": () => salesPage(labShopReservations.plan, "ready", { header: moneyHeader }),
  "M18-vue-d-ensemble": () => money(labMoney.drawn),
  "M18-versements-bloques": () => money(labMoney.held),
  "M18-argent-a-rendre": () => money(labMoney.owes),
  "M18-argent-a-rendre-deux-ventes": () => money(labMoney.owesTwo),
  "M18-nombreux-versements": () => money(labMoney.many),
  "M18-aucun-paiement": () => money(labMoney.none),
  "M18-chargement": () => money(null),
  "M18-erreur": () => money(null, { failed: { offline: false, onRetry: noop } }),
  "M18-jamais-lu": () => money(null, { failed: { offline: true, onRetry: noop } }),
  "M18-hors-connexion": () => money(labMoney.drawn, { stale: moneyStale }),
  "M18-service-indisponible": () => money(labMoney.drawn, { stale: { ...moneyStale, failed: true } }),
  "M18-actualisation": () => money(labMoney.drawn, { refreshing: labMoney.now }),
  "M18-bloque": () => blockedMoney(labMoney.blocked),
  "M18-bloque-plusieurs-pieces": () => blockedMoney(labMoney.blockedSeveral),
  "M18-bloque-toutes-les-ventes": () => blockedMoney(labMoney.blockedAll),
  "M18-aucune-vente-bloquee": () => blockedMoney(labMoney.blockedNone),
  "M18-compte-de-versement": () => account(labAccount.verified),
  "M18-compte-aucun": () => account(labAccount.none),
  "M18-compte-boutique-non-verifiee": () =>
    account(labAccount.none, { onChange: null, reason: tp("account.errors.shop") }),
  "M18-compte-lecture-seule": () =>
    account(labAccount.verified, {
      header: <ProHeader {...labMoney.shop} onBack={noop} />,
      several: true,
      onChange: null,
    }),
  "M18-compte-en-verification": () => account(labAccount.checking),
  "M18-compte-delai": () => account(labAccount.waiting),
  "M18-compte-refuse": () => account(labAccount.refused),
  "M18-compte-chargement": () => account(null),
  "M18-compte-erreur": () => account(null, { failed: { offline: false, onRetry: noop } }),
  "M18-compte-hors-connexion": () => account(labAccount.verified, { stale: moneyStale, offline: true }),
  "M18-nouveau-numero": () => accountNumber(),
  "M18-nouveau-numero-a-corriger": () =>
    atEnd(
      accountNumber({
        network: null,
        phone: "7000",
        holder: null,
        networkError: tp("account.errors.network"),
        phoneError: tp("account.errors.phone"),
        holderError: tp("account.errors.holder"),
      }),
    ),
  "M18-code-du-compte": () => accountCode(),
  "M18-code-du-compte-refuse": () => accountCode({ code: "123456", codeError: tp("account.errors.code"), resendIn: 0 }),
  "M18-code-du-compte-trop-d-essais": () =>
    accountCode({ code: "123456", tooMany: tp("account.rateLimited", { time: "09:58" }), held: true, resendIn: 0 }),
  "M18-code-du-compte-sans-reponse": () =>
    atEnd(accountCode({ code: "123456", stopped: { kind: "offline", retry: noop }, lost: true })),
  "M19-assistance": () => shopCases(labShopCases.list),
  "M19-assistance-aucun-dossier": () => shopCases([]),
  "M19-assistance-chargement": () => shopCases(null),
  "M19-assistance-erreur": () => shopCases(null, { failed: { offline: false, onRetry: noop } }),
  "M19-assistance-hors-connexion": () => shopCases(labShopCases.list, { stale: moneyStale }),
  "M19-preuves": () => shopCasePage(labShopCases.asked, { answering: caseAnswering() }),
  "M19-preuves-photo-ajoutee": () =>
    atEnd(shopCasePage(labShopCases.asked, { answering: caseAnswering({ photo: { kind: "sent" } }) })),
  "M19-preuves-photo-en-echec": () =>
    atEnd(shopCasePage(labShopCases.asked, { answering: caseAnswering({ photo: { kind: "failed" }, ready: false }) })),
  "M19-preuves-delai-passe": () =>
    atEnd(shopCasePage(labShopCases.late, { answering: caseAnswering({ text: "", ready: false }) })),
  "M19-preuves-envoi": () => shopCasePage(labShopCases.asked, { answering: caseAnswering({ busy: true }) }),
  "M19-preuves-sans-reponse": () =>
    atEnd(
      shopCasePage(labShopCases.asked, {
        answering: caseAnswering({
          photo: { kind: "sent" },
          held: true,
          notice: { text: tp("cases.unconfirmed"), wait: true },
        }),
      }),
    ),
  "M19-preuves-hors-connexion": () =>
    shopCasePage(labShopCases.asked, { stale: moneyStale, answering: caseAnswering({ offline: true }) }),
  "M19-reponse-envoyee": () => shopCasePage(labShopCases.answered, { told: tp("cases.answer.sent") }),
  "M19-precision": () =>
    atEnd(
      shopCasePage(labShopCases.answered, {
        answering: caseAnswering({ kind: "add", text: "", ready: false, onCancel: noop }),
      }),
    ),
  "M19-decision": () => shopCasePage(labShopCases.givenBack),
  "M19-decision-vente-conforme": () => shopCasePage(labShopCases.agreed),
  "M19-decision-argent-a-rendre": () => shopCasePage(labShopCases.owes),
  "M19-decision-argent-rendu-en-partie": () => shopCasePage(labShopCases.owesLess),
  "M19-decision-argent-rendu": () => shopCasePage(labShopCases.returned),
  "M19-de-nouveau-examine": () => shopCasePage(labShopCases.again),
  "M19-paiement-repris": () => shopCasePage(labShopCases.takenBack),
  "M19-recours": () =>
    atEnd(
      shopCasePage(labShopCases.givenBack, {
        answering: caseAnswering({ kind: "contest", text: labShopCases.appeal, photo: null, onCancel: noop }),
      }),
    ),
  "M19-recours-envoye": () => shopCasePage(labShopCases.appealed, { told: tp("cases.contest.sent") }),
  "M19-recours-repondu": () => shopCasePage(labShopCases.appealAnswered),
  "M19-nouveau-dossier": () => newCase(newCaseOf(labShopCases.sale)),
  "M19-nouveau-dossier-restriction": () =>
    shop(
      <NewCasePage
        header={moneyHeader}
        view={newCaseOf(null)}
        stale={null}
        refreshing={null}
        failed={null}
        gone={false}
        told={null}
        answering={caseAnswering({ kind: "new", text: labShopCases.onRestriction, photo: { kind: "sent" } })}
      />,
    ),
  "M19-nouveau-dossier-hors-connexion": () =>
    newCase(newCaseOf(labShopCases.sale), { answering: { ...askedOfSale, offline: true } }),
  "M19-nouveau-dossier-situation-changee": () =>
    newCase(newCaseOf(labShopCases.sale), { told: tp("cases.new.moved"), answering: askedOfSale }),
  "M19-nouveau-dossier-vente-debloquee": () => newCase(null, { gone: true }),
  "M19-nouveau-dossier-chargement": () => newCase(null),
  "M19-nouveau-dossier-erreur": () => newCase(null, { failed: { offline: false, onRetry: noop } }),
  "M19-dossier-ouvert": () => shopCasePage(labShopCases.opened, { told: tp("cases.new.sent") }),
  "M19-dossier-deja-ouvert": () =>
    shopCasePage(labShopCases.opened, {
      told: tp("cases.new.already"),
      answering: caseAnswering({ kind: "add", text: labShopCases.more, onCancel: noop }),
    }),
  "M19-dossier-deja-ouvert-question": () =>
    shopCasePage(labShopCases.asked, {
      told: tp("cases.new.asked"),
      answering: caseAnswering({ text: "", ready: false }),
    }),
  "M19-dossier-indisponible": () => shopCasePage(null, { gone: true }),
  "M19-dossier-chargement": () => shopCasePage(null),
  "M19-dossier-erreur": () => shopCasePage(null, { failed: { offline: false, onRetry: noop } }),
  "M03-acces-refuse-assistance": () => shop(<AccessDenied header={awaHeader} what="cases" onBack={noop} />),
  "M03-acces-refuse-argent": () => shop(<AccessDenied header={awaHeader} what="money" onBack={noop} />),
  "M17-retrait-acquittement": () => handover(),
  // F33 and F34 read word for word the same (T25): one sentence whatever made the code fail.
  "M17-retrait-code-invalide": () =>
    handover({ code: labCounter.typedCode, codeError: tp("counter.handover.codeRefused"), ready: false }),
  "M17-retrait-mauvaise-boutique": () =>
    handover({ code: labCounter.typedCode, codeError: tp("counter.handover.codeRefused"), ready: false }),
  "M17-retrait-deja-remis": () => handoverReceipt(false),
  "M17-retrait-remise-confirmee": () => handoverReceipt(true),
  "M17-retrait-remise-non-confirmee": () =>
    sales(
      <HandoverUnconfirmed
        header={awaHeader}
        order={orderOf(labCounter.ready)}
        last={lastTryOf(Date.parse(labCounter.lastTry))}
        checking={false}
        offline={false}
        onCheck={noop}
        place={awaPlace}
      />,
    ),
  "M17-retrait-montant-modifie": () =>
    handover({ code: "", acked: false, ready: false, notice: tp("counter.handover.balanceChanged") }),
  "M17-retrait-acompte": () => planSale(labPlanSales.deposit),
  "M17-retrait-deux-pieces": () =>
    planSale({
      ...labPlanSales.deposit,
      quantity: 2,
      amountDue: 14_000,
      plan: { ...labPlanSales.deposit.plan, finalPrice: 20_000, paidOnline: 6_000 },
    }),
  "M17-retrait-prepaye": () => planSale(labPlanSales.inFull, { receipt: "" }),
  "M17-retrait-dernier-jour-passe": () => planSale(labPlanSales.late, { code: "", acked: false, ready: false }),
  "M17-retrait-remis-plan": () => {
    const receipt = receiptOf(labPlanSales.collected, planNow);
    if (!receipt) throw new Error("the Lab's handed-over purchase has its receipt");
    return sales(<HandoverReceipt header={moneyHeader} done receipt={receipt} met={false} onBack={noop} />);
  },
  "M17-reservation-a-remettre": () =>
    shelf(
      <HandoverToRead
        header={<ProHeader {...labMoney.shop} onBack={noop} />}
        order={orderOf(labPlanSales.deposit)}
        late={null}
        onCannot={noop}
        onBack={noop}
        backLabel={tp("reservations.released.back")}
      />,
    ),
  "M17-vente-terminee": () => planOver(labPlanSales.notSupplied, noop),
  "M17-vente-terminee-paiement-rendu": () => planOver(labPlanSales.takenBack),
  "M17-ne-peut-pas-fournir": () => cannot(),
  "M17-ne-peut-pas-fournir-sans-reponse": () =>
    cannot({ reason: labPlanSales.reason, notice: tp("counter.cannot.unknown") }),
  "M17-retrait-remise-suspendue": () =>
    sales(<HandoverSuspended header={awaHeader} order={orderOf(labCounter.held)} onBack={noop} />),
  // Too many tries (RATE_LIMITED): the wait the server gave; the code forgotten, the tick kept.
  "M17-retrait-trop-d-essais": () =>
    handover({ code: "", ready: false, waiting: true, notice: tooManyOf(labCounter.waitSeconds) }),
  // Another branch's, or gone (NOT_FOUND, T7): nothing of it shown.
  "M17-retrait-introuvable": () => sales(<HandoverMissing header={awaHeader} onBack={noop} />),
  "M12-ventes-dossier-et-ecart": () => salesPage(labShopReservations.exceptions),
  "M12-ventes-terminees": () => salesPage(labShopReservations.all, "done"),
  "M12-ventes-terminees-bas": () => atEnd(salesPage(labShopReservations.all, "done")),
  "M12-ventes-numero": () => salesFinds("R3K8"),
  "M12-ventes-numero-incomplet": () => salesFinds("W4M", { none: tp("counter.search.invalid") }),
  "M12-ventes-numero-inconnu": () => salesFinds(labCounter.missing, { none: tp("counter.search.none") }),
  "M12-ventes-numero-en-cours": () => salesFinds(labCounter.missing, { searching: true }),
  "M12-ventes-numero-hors-ligne": () => salesFinds(labCounter.missing, { offline: true }),
  "M12-ventes-numero-echec": () => salesFinds(labCounter.missing, { failed: { onRetry: noop } }),
  "M12-ventes-hors-ligne": () =>
    salesPage(labShopReservations.list, "ready", {
      stale: { refreshedAt: labShopReservations.keptAt, onRetry: noop },
    }),
  "M12-ventes-echec": () => salesPage(null, "ready", { failed: { offline: false, onRetry: noop } }),
  "M12-liberee": () => shopReleased(),
  "M12-liberee-bas": () => atEnd(shopReleased()),
  "M12-introuvable": () => sales(<ReleasedReservation header={awaHeader} released={null} onBack={noop} />),
  "M03-acces-refuse-ventes": () => sales(<AccessDenied header={awaHeader} what="sales" onBack={noop} />),
  "M01-entreprise": () => (
    <BusinessStep
      header={<ProHeader business={fixtures.pro.business} branch={tp("header.firstBranch")} />}
      name={fixtures.pro.business}
      onName={noop}
      phone={fixtures.phone}
      onPhone={noop}
      categories={fixtures.categories}
      chosen={[electronique.id, electromenager.id]}
      onCategory={noop}
      onContinue={noop}
      onSave={noop}
    />
  ),
  "M01-premiere-boutique": () => branchStep,
  "M01-premiere-boutique-bas": () => atEnd(branchStep),
  "M01-photo-refusee": () => atEnd(photoRefused),
  "M01-pieces-demandees": () => piecesAsked,
  "M01-pieces-demandees-bas": () => atEnd(piecesAsked),
  "M01-dossier-incomplet": () =>
    shop(
      <File
        header={ownerHeader}
        business={fixtures.pro.business}
        zone={fixtures.pro.branch}
        tabbed
        savedAt="2026-12-02T09:05:00.000Z"
        now={labServerTime}
        address="saved"
        photo="toAdd"
        hours={null}
        onComplete={noop}
        onBack={noop}
      />,
    ),
  "M01-dossier-incomplet-pieces": () =>
    shop(
      <File
        header={ownerHeader}
        tabbed
        savedAt="2026-12-02T09:05:00.000Z"
        now={labServerTime}
        business={fixtures.pro.business}
        zone={fixtures.pro.branch}
        address="saved"
        photo="added"
        documents={["identity_document", "branch_document"]}
        hours={hoursLine(workweek)}
        onComplete={noop}
        onBack={noop}
      />,
    ),
  "M02-en-examen": () => verification(labMerchant("submitted")),
  "M02-informations-demandees": () => verification(asking, resendFields(false)),
  "M02-informations-demandees-bas": () => atEnd(verification(asking, resendFields(false))),
  "M02-informations-demandees-envoi": () => atEnd(verification(asking, resendFields(true))),
  "M02-informations-entreprise": () => verification(askingBusiness, businessFields),
  "M02-informations-entreprise-bas": () => atEnd(verification(askingBusiness, businessFields)),
  "M02-repondre-ailleurs": () =>
    shop(
      <Verification
        header={addedHeader}
        merchant={asking as ComponentProps<typeof Verification>["merchant"]}
        now={labServerTime}
        onFile={noop}
        onSupport={noop}
        answeredAt={`${fixtures.pro.business} · Gounghin`}
        onFiche={noop}
        onTeam={noop}
      />,
    ),
  "M02-boutique-ajoutee": () => toSend,
  "M02-boutique-ajoutee-bas": () => atEnd(toSend),
  "M02-boutique-ajoutee-a-corriger": () => toSendRefused,
  "M02-boutique-ajoutee-hors-ligne": () => atEnd(addedShop({ state: "to_send" }, { ...toSendFields, offline: true })),
  "M02-boutique-ajoutee-examen": () =>
    addedShop({ state: "submitted" }, undefined, { fileAt: `${fixtures.pro.business} · Gounghin` }),
  "M02-boutique-ajoutee-informations": () => addedAsked,
  "M02-boutique-ajoutee-informations-bas": () => atEnd(addedAsked),
  "M02-boutique-ajoutee-refusee": () =>
    addedShop({
      state: "rejected",
      reason: "Aucune boutique n’a été trouvée à cette adresse.",
      decided_at: "2026-12-02T09:05:00.000Z",
    }),
  "M02-restreinte": () =>
    verification(
      labMerchant("restricted", {
        reason: "La publication de nouvelles offres est suspendue pendant la vérification du stock.",
        permitted_activities: ["answer_requests"],
        eligibility: "suspended",
      }),
    ),
  "M02-refusee": () =>
    verification(labMerchant("rejected", { reason: "L’adresse de retrait et la façade n’ont pas pu être vérifiées." })),
  "M03-changer-de-boutique": () => switchBranch(null),
  "M03-garder-le-brouillon": () =>
    switchBranch({
      drafts: ["answer"],
      business: "Wend Électronique",
      zone: "Pissy",
      onKeep: noop,
      onDrop: noop,
      onStay: noop,
    }),
  "M03-garder-les-brouillons": () =>
    switchBranch({
      drafts: ["answer", "proposal"],
      business: "Wend Électronique",
      zone: "Pissy",
      onKeep: noop,
      onDrop: noop,
      onStay: noop,
    }),
  "M03-changer-boutique-refusee": () =>
    shop(
      <SwitchBranch
        header={ownerHeader}
        businesses={[
          {
            business: fixtures.pro.business,
            branches: [
              { id: "br_1", zone: "Gounghin", roles: rolesLine(["owner"]), active: true },
              { id: "br_2", zone: "Pissy", roles: rolesLine(["owner"]), active: false, unchecked: "refused" },
              { id: "br_3", zone: "Pissy", roles: rolesLine(["owner"]), active: false, unchecked: "waiting" },
            ],
          },
        ]}
        picked="br_3"
        onPick={noop}
        target={{ business: fixtures.pro.business, zone: "Pissy" }}
        onOpen={noop}
      />,
    ),
  "M03-acces-refuse": () => shop(<AccessDenied header={awaHeader} what="stock" onBack={noop} />),
  // Offres refused (FQ104's default).
  "M03-acces-refuse-offres": () => (
    <WithTabs active="produits" pro>
      <AccessDenied header={awaHeader} what="offers" onBack={noop} />
    </WithTabs>
  ),
  "M20-aucune-boutique": () =>
    noShop(
      { kind: "branch", business: fixtures.pro.business, owner: true },
      <ProHeader business={fixtures.pro.business} branch={tp("header.none")} />,
    ),
  "M20-aucune-entreprise": () => noShop({ kind: "none" }, <ProHeader business={tp("header.noBusiness")} />),
  "M20-entreprise-sur-ce-telephone": () =>
    noShop(
      { kind: "kept", business: fixtures.pro.business },
      <ProHeader business={fixtures.pro.business} branch={tp("header.none")} />,
    ),
  "M20-ma-boutique": () => shopMenu(),
  "M20-ma-boutique-plans-en-attente": () =>
    shopMenu({
      onCases: noop,
      lacking: lackingOf(
        labMerchant("approved", {
          eligibility: "pending",
          permitted_activities: ["answer_requests", "confirm_daily_prices", "offer_plans"],
        }),
      ),
    }),
  "M20-ma-boutique-non-autorisee": () =>
    shopMenu({
      lacking: lackingOf(
        labMerchant("approved", {
          eligibility: "eligible",
          permitted_activities: ["confirm_daily_prices", "offer_plans"],
        }),
      ),
    }),
  "M20-ma-boutique-hors-ligne": () => shopMenu({ stale: { refreshedAt: labServerTime, onRetry: noop } }),
  "M20-ma-boutique-responsable": () => shopMenu({ header: awaTop, onTeam: undefined }),
  "M20-ma-boutique-non-verifiee": () =>
    shopMenu({
      header: awaTop,
      unchecked: "waiting",
      onFiche: undefined,
      onAudience: undefined,
      onTeam: undefined,
    }),
  "M20-ma-boutique-refusee": () =>
    shopMenu({
      header: awaTop,
      unchecked: "refused",
      onFiche: undefined,
      onAudience: undefined,
      onTeam: undefined,
    }),
  "M20-fiche": () => shop(fiche()),
  "M20-fiche-nouvelle-adresse": () =>
    shop(fiche({ address: { value: labShopPlans.moved.spot.address, onChange: noop }, plansWait: true })),
  "M20-fiche-a-verifier": () => shop(fiche({ unsure: true })),
  "M20-fiche-remplie": () => shop(fiche({ details: ownDetails({ value: labItself }, { kept: ownMessage() }) })),
  "M20-fiche-remplie-bas": () =>
    atEnd(shop(fiche({ details: ownDetails({ value: labItself }, { kept: ownMessage() }) }))),
  "M20-fiche-a-corriger": () =>
    atEnd(
      shop(
        fiche({
          photo: shopPhoto({ error: "type" }),
          details: ownDetails({ value: "Appelez-moi au 70 12 34 56", error: tp("storefront.errors.noNumber") }),
          attempt: 1,
        }),
      ),
    ),
  "M20-fiche-hors-connexion": () =>
    shop(fiche({ stale: { refreshedAt: "2026-12-02T08:10:00.000Z", onRetry: noop }, offline: true })),
  "M20-horaires": () =>
    shop(
      <StorefrontHours
        header={awaHeader}
        groups={groupsOf(workweek)}
        errors={{}}
        branch={fixtures.pro.business}
        zone={fixtures.pro.branch}
        onSlot={noop}
        onClosed={noop}
        onAddSlot={noop}
        onRemoveSlot={noop}
        onSplit={noop}
        onSave={noop}
      />,
    ),
  "M20-apercu-public": () => shop(preview("verified", false)),
  "M20-apercu-presentation": () =>
    shop(preview("verified", true, { says: { note: { text: labItself, spoken: labItself }, voice: ownMessage() } })),
  "M20-apercu-restreint": () => shop(preview("restricted", true)),
  // ADR-100, the founder's drawing of 31 December 2026: what the shop reads of its audience, a shop nobody follows yet, one
  // buyers can't see yet; then its QR code, and a picture that didn't come.
  "M24-mon-audience": () => shop(audience()),
  "M24-personne": () => shop(audience({ view: audienceViewOf(labAudience.none) })),
  "M24-pas-publiee": () => shop(audience({ view: audienceViewOf(labAudience.none), known: null })),
  "M24-hors-connexion": () => shop(audience({ stale: { refreshedAt: "2026-12-02T08:10:00.000Z", onRetry: noop } })),
  "M25-mon-qr-code": () => shop(qrCode()),
  "M25-indisponible": () => shop(qrCode(true)),
  "M20-ajouter-une-boutique": () =>
    shop(
      branchStepWith({
        header: <ProHeader business={fixtures.pro.business} branch={tp("header.none")} />,
        further: true,
        name: "Maison Awa",
        photo: photoCard("none"),
        address: "",
        hours: [],
      }),
    ),
  "M20-invitation-en-attente": () =>
    shop(
      <ProNoShop
        state={{ kind: "none" }}
        header={noBusinessHeader}
        onStart={noop}
        onBack={noop}
        invitations={[{ id: "grt_lab", business: fixtures.pro.business, zone: fixtures.pro.branch }]}
        onInvitation={noop}
      />,
    ),
  "M03-acces-refuse-equipe": () => shop(<AccessDenied header={awaHeader} what="staff" onBack={noop} />),
  "M21-seul-membre": () => team([]),
  "M21-equipe": () =>
    team([
      { id: "grt_salif", name: salif, role: rolesLine(["cashier"]), invited: false },
      {
        id: "grt_05",
        name: memberName({ phone_suffix: "05" }),
        role: rolesLine(["sales_clerk"]),
        invited: true,
      },
    ]),
  "M21-inviter": () =>
    shop(
      <StaffInvite
        header={ownerHeader}
        phone={fixtures.phone}
        onPhone={noop}
        branches={[{ id: "brn_lab", label: awaScope }]}
        branchId="brn_lab"
        onBranch={noop}
        role="cashier"
        onRole={noop}
        onSend={noop}
      />,
    ),
  "M21-invitation-enregistree": () =>
    shop(
      <StaffInviteSent
        header={ownerHeader}
        number={memberName({ phone_suffix: fixtures.phoneSuffix })}
        role={rolesLine(["cashier"])}
        scope={awaScope}
        onBack={noop}
      />,
    ),
  "M21-droits-par-boutique": () =>
    shop(
      <StaffMember
        header={ownerHeader}
        name={salif}
        scope={awaScope}
        role={rolesLine(["cashier"])}
        invited={false}
        granted={capabilityWords(["confirm_pickups"])}
        notGranted={notGrantedWords(["confirm_pickups"])}
        onRevoke={noop}
        onBack={noop}
      />,
    ),
  "M21-droits-acces-retire": () =>
    shop(
      <StaffMember
        header={ownerHeader}
        name={salif}
        scope={awaScope}
        role={rolesLine(["cashier"])}
        invited={false}
        ended={{ kind: "revoked", at: "2026-12-02T09:05:00.000Z", now: labServerTime, invitation: false }}
        granted={[]}
        notGranted={[]}
        onBack={noop}
      />,
    ),
  "M21-retirer-l-acces": () =>
    shop(
      <StaffRevokeAsk
        header={ownerHeader}
        name={salif}
        business={fixtures.pro.business}
        zone={fixtures.pro.branch}
        onConfirm={noop}
        onCancel={noop}
      />,
    ),
  "M21-acces-retire": () =>
    shop(
      <StaffRevoked
        header={ownerHeader}
        name={salif}
        business={fixtures.pro.business}
        zone={fixtures.pro.branch}
        at="2026-12-02T09:05:00.000Z"
        now={labServerTime}
        onBack={noop}
      />,
    ),
  "M21-invitation-retiree": () =>
    shop(
      <StaffRevoked
        header={ownerHeader}
        name={memberName({ phone_suffix: "05" })}
        business={fixtures.pro.business}
        zone={fixtures.pro.branch}
        at="2026-12-02T09:05:00.000Z"
        now={labServerTime}
        invitation
        onBack={noop}
      />,
    ),
  "M21-invitation-recue": () =>
    shop(
      <StaffInvitation
        header={noBusinessHeader}
        business={fixtures.pro.business}
        zone={fixtures.pro.branch}
        role={rolesLine(["cashier"])}
        end={tp("staff.noEnd")}
        capabilities={capabilityWords(["confirm_pickups"])}
        number={memberName({ phone_suffix: fixtures.phoneSuffix })}
        onAccept={noop}
        onBack={noop}
      />,
    ),
  "components-boutons": () => <ComponentsSheet part="buttons" />,
  "components-champs": () => <ComponentsSheet part="fields" />,
  "components-navigation": () => <ComponentsSheet part="navigation" />,
  "components-retours": () => <ComponentsSheet part="feedback" />,
};

export type LabState = { id: string; reference?: string };
export const STATES: readonly LabState[] = states;

/** The Lab exists only in builds that point at `dev` or the mock (docs/TECH-DESIGN.md section 2):
 * a build pointed at any other API, or marked `prod`, has none. Slice 10 also leaves its route and
 * fixtures out of production bundles, and `app-release` checks it. */
export const LAB_ENABLED =
  process.env.EXPO_PUBLIC_MONBRO_ENV !== "prod" && (API_URL === DEV_API_URL || isLocal(API_URL));

/** The state an id names, never one of an object's inherited names (`constructor`…). */
export const stateOf = (id: string): (() => ReactNode) | undefined =>
  Object.hasOwn(REGISTRY, id) ? REGISTRY[id] : undefined;
