// Where a shop's Plans d'offre are, in Produits (Stage 6, slices 7 and 8; ADR-108).
/** Produits, at « Plans d'offre ». */
export const OFFERS = "/pro/produits?vue=plans";
/** One of the branch's plans, by its id (`?id=`; M14, M15). */
export const SHOP_PLAN = "/pro/produits/plan";
/** What's left to hand over of one that succeeded (`?id=`, the plan's), then one of them (`?id=`) and « Je ne peux pas
 * fournir ce produit »: the counter's own pages, inside Produits so that Back returns to the plan. */
export const PLAN_SALES = "/pro/produits/retraits";
export const PLAN_SALE = "/pro/produits/retrait";
export const PLAN_CANNOT = "/pro/produits/impossible";
/** « Créer un Plan d'offre »: which product; then M13's three pages for it (`?produit=` its registration). */
export const NEW_PLAN_PAGE = "/pro/produits/creer";
export const PLAN_PIECES = "/pro/produits/creer/pieces";
export const PLAN_PRICES = "/pro/produits/creer/prix";
export const PLAN_PUBLISH = "/pro/produits/creer/publier";
