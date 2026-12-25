// @monbro/contracts: the v1 API's schemas and operations, the source of openapi.json (ADR-005,
// ADR-031). The API's Fastify routes register these operations with these schemas from slice 5.
export * from "./common.ts";
export * from "./errors.ts";
export { buildDocument } from "./document.ts";
export type { Method, Operation, Success } from "./operation.ts";
export { pathParameters, standardErrors } from "./operation.ts";
export { OPERATIONS } from "./operations/index.ts";
export * from "./schemas/ai.ts";
export * from "./schemas/assortment.ts";
export * from "./schemas/catalog.ts";
export * from "./schemas/counter.ts";
export * from "./schemas/geography.ts";
export * from "./schemas/identity.ts";
export * from "./schemas/intents.ts";
export * from "./schemas/payments.ts";
export * from "./schemas/price-inquiries.ts";
export * from "./schemas/prices.ts";
export * from "./schemas/pro.ts";
export * from "./schemas/saved.ts";
export * from "./schemas/shop-cases.ts";
export * from "./schemas/shop-money.ts";
export * from "./schemas/stock.ts";
export * from "./schemas/studio-catalog.ts";
export * from "./schemas/studio-payments.ts";
export * from "./schemas/studio-prices.ts";
export * from "./schemas/studio.ts";
export * from "./schemas/support.ts";
export * from "./schemas/uploads.ts";
