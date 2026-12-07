// Stage 1's catalog and stock operations, in their first form (spec §6, §9, §26; M07, M11; T20, T22,
// T23). The catalog is public to read; a branch's stock is its staff's alone, and another branch's
// stock answers NOT_FOUND (spec §32; T7).
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import {
  CatalogProposal,
  CatalogProposalCreate,
  CatalogProposalPage,
  CategoryList,
  Variant,
  VariantPage,
} from "../schemas/catalog.ts";
import { StockMovement, StockMovementCreate, StockMovementPage, StockPage } from "../schemas/stock.ts";

export const CATALOG_OPERATIONS: Operation[] = [
  {
    id: "listCategories",
    method: "get",
    path: "/v1/categories",
    summary: "List the categories",
    description: "The shared catalog's active categories. Public.",
    public: true,
    ok: { status: 200, json: CategoryList },
  },
  {
    id: "searchVariants",
    method: "get",
    path: "/v1/catalog/variants",
    summary: "Search the catalog",
    description:
      "Active variants by text and category (ux §08; M07: search the exact pack). Accents don't matter. Public.",
    public: true,
    query: Type.Object({
      q: opt(Type.String({ minLength: 1, maxLength: 100, description: 'Words of the label: "riz 25 kg".' })),
      category_id: opt(id("Only this category and its subcategories.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: VariantPage },
  },
  {
    id: "getVariant",
    method: "get",
    path: "/v1/catalog/variants/{variant_id}",
    summary: "Read a variant",
    description:
      "The catalog's current record of a variant, merged or archived ones included. An agreement never reads its label here: it carries its own snapshot (spec §26; T59). Public.",
    public: true,
    ok: { status: 200, json: Variant },
  },
  {
    id: "proposeVariant",
    method: "post",
    path: "/v1/catalog/proposals",
    summary: "Propose a missing product",
    description:
      "From a branch the caller works at (M07; T20). Studio reviews it (S02). A branch the caller has no grant at answers NOT_FOUND (T7).",
    idempotent: true,
    body: CatalogProposalCreate,
    ok: { status: 201, json: CatalogProposal },
    errors: ["FORBIDDEN", "MEDIA_NOT_READY"],
  },
  {
    id: "listCatalogProposals",
    method: "get",
    path: "/v1/merchants/{merchant_id}/catalog-proposals",
    summary: "List a merchant's proposed products",
    description:
      "The proposals made from the branches where the caller works, to track review (M07); the owner sees every branch's (spec §18).",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: CatalogProposalPage },
  },
  {
    id: "listBranchStock",
    method: "get",
    path: "/v1/branches/{branch_id}/stock",
    summary: "Read a branch's stock",
    description: "For the branch's staff (M11; spec §9): on hand, free, reserved and pooled for each variant.",
    query: Type.Object({ variant_id: opt(id("Only this variant.")), ...pageQuery }),
    ok: { status: 200, json: StockPage },
  },
  {
    id: "recordStockMovement",
    method: "post",
    path: "/v1/branches/{branch_id}/stock-movements",
    summary: "Record a stock movement",
    description:
      "For the owner or a manager there (spec §18: managers adjust inventory). One idempotent movement of the branch's ledger, under its lock (T22, T24, T54). A count, and a movement queued offline, carry the line's version: one that would overwrite or repeat a movement it didn't see answers VERSION_CONFLICT. A movement that would take free stock below zero answers STOCK_CONFLICT with the free stock now, and moves nothing (T23). A merged or archived variant answers STATE_CONFLICT.",
    idempotent: true,
    body: StockMovementCreate,
    ok: { status: 201, json: StockMovement },
    errors: ["FORBIDDEN", "STOCK_CONFLICT", "VERSION_CONFLICT", "STATE_CONFLICT"],
  },
  {
    id: "listStockMovements",
    method: "get",
    path: "/v1/branches/{branch_id}/stock-movements",
    summary: "Read a branch's stock history",
    description: "For the branch's staff (M11: review allocation history).",
    query: Type.Object({ variant_id: opt(id("Only this variant.")), ...pageQuery }),
    ok: { status: 200, json: StockMovementPage },
  },
];
