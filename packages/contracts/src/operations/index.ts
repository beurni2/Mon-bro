// Every operation of the contract, in the order the document lists them: Stage 0's, Stage 1's, Stage 2's, Stage 2A's, Stage 3's, Stage 4's, Stage 6's, then Stage 7's.
import type { Operation } from "../operation.ts";
import { AI_OPERATIONS } from "./ai.ts";
import { BRANCH_CAMPAIGN_OPERATIONS } from "./branch-campaigns.ts";
import { BUYING_PLAN_OPERATIONS } from "./buying-plans.ts";
import { CAMPAIGN_OPERATIONS } from "./campaigns.ts";
import { CATALOG_OPERATIONS, CATALOG_V2_OPERATIONS } from "./catalog.ts";
import { COUNTER_OPERATIONS } from "./counter.ts";
import { GEOGRAPHY_OPERATIONS } from "./geography.ts";
import { IDENTITY_OPERATIONS } from "./identity.ts";
import { INTENT_OPERATIONS } from "./intents.ts";
import { PAYMENT_OPERATIONS, PROVIDER_OPERATIONS } from "./payments.ts";
import { PRICE_INQUIRY_OPERATIONS } from "./price-inquiries.ts";
import { PRICE_OPERATIONS } from "./prices.ts";
import { PRO_OPERATIONS } from "./pro.ts";
import { SAVED_OPERATIONS } from "./saved.ts";
import { SHOP_DETAILS_OPERATIONS } from "./shop-details.ts";
import { SHOP_MONEY_OPERATIONS } from "./shop-money.ts";
import { SHOP_OPERATIONS } from "./shops.ts";
import { STUDIO_BUYING_PLAN_OPERATIONS } from "./studio-buying-plans.ts";
import { STUDIO_CATALOG_OPERATIONS } from "./studio-catalog.ts";
import { STUDIO_CAMPAIGN_OPERATIONS } from "./studio-campaigns.ts";
import { STUDIO_PAYMENT_OPERATIONS } from "./studio-payments.ts";
import { STUDIO_PRICE_OPERATIONS } from "./studio-prices.ts";
import { STUDIO_SETTLEMENT_OPERATIONS } from "./studio-settlements.ts";
import { STUDIO_OPERATIONS } from "./studio.ts";
import { SUPPORT_OPERATIONS } from "./support.ts";

export const OPERATIONS: readonly Operation[] = [
  ...IDENTITY_OPERATIONS,
  ...GEOGRAPHY_OPERATIONS,
  ...PRO_OPERATIONS,
  ...CATALOG_OPERATIONS,
  ...STUDIO_OPERATIONS,
  ...CATALOG_V2_OPERATIONS,
  ...STUDIO_CATALOG_OPERATIONS,
  ...INTENT_OPERATIONS,
  ...COUNTER_OPERATIONS,
  ...SUPPORT_OPERATIONS,
  ...AI_OPERATIONS,
  ...PRICE_OPERATIONS,
  ...PRICE_INQUIRY_OPERATIONS,
  ...SAVED_OPERATIONS,
  ...STUDIO_PRICE_OPERATIONS,
  ...PAYMENT_OPERATIONS,
  ...PROVIDER_OPERATIONS,
  ...STUDIO_PAYMENT_OPERATIONS,
  ...SHOP_MONEY_OPERATIONS,
  ...STUDIO_SETTLEMENT_OPERATIONS,
  ...STUDIO_CAMPAIGN_OPERATIONS,
  ...CAMPAIGN_OPERATIONS,
  ...BRANCH_CAMPAIGN_OPERATIONS,
  ...SHOP_DETAILS_OPERATIONS,
  ...SHOP_OPERATIONS,
  ...BUYING_PLAN_OPERATIONS,
  ...STUDIO_BUYING_PLAN_OPERATIONS,
];
