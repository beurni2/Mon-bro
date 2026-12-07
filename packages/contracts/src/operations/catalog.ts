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
      "A variant, merged or archived ones included, so an old agreement still names what it was (spec §26). Public.",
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
    errors: ["NOT_FOUND", "FORBIDDEN", "MEDIA_NOT_READY"],
  },
  {
    id: "listCatalogProposals",
    method: "get",
    path: "/v1/merchants/{merchant_id}/catalog-proposals",
    summary: "List a merchant's proposed products",
    description: "For its staff, to track review (M07).",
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
      "For the owner or a manager there (spec §18: managers adjust inventory). One idempotent movement of the branch's ledger, under its lock (T22, T24, T54). A movement that would take free stock below zero answers STOCK_CONFLICT and moves nothing (T23).",
    idempotent: true,
    body: StockMovementCreate,
    ok: { status: 201, json: StockMovement },
    errors: ["FORBIDDEN", "STOCK_CONFLICT"],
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
