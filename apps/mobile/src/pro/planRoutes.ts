// Where a shop's Plans d'offre are in Offres (Stage 6, slices 7 and 8).
/** Offres itself. */
export const OFFERS = "/pro/offres";
/** One of the branch's plans, by its id (`?id=`; M14, M15). */
export const SHOP_PLAN = "/pro/offres/plan";
/** What's left to hand over of one that succeeded (`?id=`, the plan's), then one of them (`?id=`) and « Je ne peux pas
 * fournir ce produit »: the counter's own pages, inside Offres so that Back returns to the plan. */
export const PLAN_SALES = "/pro/offres/retraits";
export const PLAN_SALE = "/pro/offres/retrait";
export const PLAN_CANNOT = "/pro/offres/impossible";
/** M13's first page there, for a product (`?produit=`). */
export const PLAN_FROM_OFFERS = "/pro/offres/creer/pieces";
