// Mes boutiques (the founder, 31 December 2026; ADR-099, FQ163; T2, T6, T9, T16, T17, T28, T46, T62, T66, T73): the shops
// of a buyer's zones, what the ones they follow did lately, and what a shop reads of its audience. Following a shop is
// keeping it (`saveFavourite`, `removeFavourite`; B26): one row, no second system. The news is made by the server from
// what shops already do, never written by one, and each says what its product or plan is now. No shop ever learns who
// follows it or who looked: it reads totals.
import Type from "typebox";

import { amountXof, count, cursor, id, input, instant, serverTime, ZoneRef } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CampaignSummary } from "./campaigns.ts";
import { CatalogVariantSummary } from "./catalog.ts";
import { countUntil, DailyPriceShop, ShopPrice } from "./prices.ts";
import { branchStanding, CategoryRef, StorefrontPhoto } from "./pro.ts";

// Les boutiques.

export const StorefrontCard = named(
  "StorefrontCard",
  "A shop on a line of « Les boutiques »: what its own page says of it, and nothing else (T9, T16). Never how many follow it.",
  Type.Object({
    public_id: id("Its page's id (`getPublicStorefront`), and what following it names (`saveFavourite`)."),
    name: Type.String({ description: 'The branch\'s name, shown with its zone: "Maison Awa · Gounghin".' }),
    zone: ZoneRef,
    standing: branchStanding(),
    categories: Type.Array(CategoryRef, { description: "What it sells, by name." }),
    photo: opt(StorefrontPhoto),
  }),
);

export const StorefrontCardPage = named(
  "StorefrontCardPage",
  "A page of the shops of the zones asked: those with a price of the day or an open Plan d'offre, then the others, each by name, then id (T73: the same order for everyone). A shop that moves between the two while its pages are read may show twice or be missed. One that takes no buyers isn't listed.",
  Type.Object({
    items: Type.Array(StorefrontCard),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

export const StorefrontVisit = named(
  "StorefrontVisit",
  "What was opened. Never which product: the shop reads totals, so the server has no need to be told (T9, T16).",
  input({
    opened: Type.Enum(["page", "product"], {
      description: "`page`, the shop's page; `product`, one of its products, from there or from its news.",
    }),
  }),
);

// Actualités: what the shops a buyer follows did.

const newsFields = {
  id: id("The news' id, to keep a list in place. It opens nothing."),
  shop: DailyPriceShop,
  at: instant("When the shop did it, by the server's clock (T1)."),
  more: opt(
    Type.Integer({
      minimum: 1,
      description:
        "On the last listed of a shop's news of one kind that day, how many others it had: three at most are listed (FQ163). Its page has them all.",
    }),
  ),
};

export const PriceDropNews = named(
  "PriceDropNews",
  "The shop lowered its price of the day. Listed only while that price counts (T2), so neither amount is ever an old one's word for now: a price that ended, or that the shop changed since, isn't news.",
  Type.Object({
    type: Type.Literal("price_drop"),
    ...newsFields,
    variant: CatalogVariantSummary,
    before_xof: amountXof(
      "The lowest amount at which, or under which, its price of it counted for six hours, added up, in the thirty days before: never one raised to be cut, typed wrong for a while, or that a check of Studio's found untrue at the counter (FQ163). The amount just before the new one was higher too.",
      2,
    ),
    price: ShopPrice,
  }),
);

const productNews = {
  ...newsFields,
  variant: CatalogVariantSummary,
  available: Type.Boolean({
    description: "Whether the shop still has it. False, it's shown so, with nothing to do on it.",
  }),
  price: opt(ShopPrice),
};
export const NewProductNews = named(
  "NewProductNews",
  "The shop has a product it never had before, new; `at` is when its list, its price or its units first said so. One that ran out since stays, `available` false.",
  Type.Object({ type: Type.Literal("new_product"), ...productNews }),
);
export const BackInStockNews = named(
  "BackInStockNews",
  "The shop has a product again that it had been without for six hours or more (FQ163). Listed only while it has it, so `available` is true.",
  Type.Object({ type: Type.Literal("back_in_stock"), ...productNews }),
);

export const NewPlanNews = named(
  "NewPlanNews",
  "The shop published a Plan d'offre, as « Bons plans » lists it: `campaign.state` says where it is now, ended or cancelled included.",
  Type.Object({ type: Type.Literal("new_plan"), ...newsFields, campaign: CampaignSummary }),
);

export const ShopNews = tagged("ShopNews", "Something a followed shop did.", "type", [
  PriceDropNews,
  NewProductNews,
  BackInStockNews,
  NewPlanNews,
]);

export const ShopNewsPage = named(
  "ShopNewsPage",
  "What the shops the buyer follows did in the last fourteen days, the latest first, then id; one line for each product of a shop, its latest news. Nothing of a shop that takes no buyers now, nor of a product it took out. Following a shop shows what it did before too.",
  Type.Object({
    items: Type.Array(ShopNews),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    counted_until: countUntil("the prices of these items", "a shop may confirm a price, or take one down,"),
    server_time: serverTime(),
  }),
);

// Mon audience.

export const ShopAudience = named(
  "ShopAudience",
  "What a branch reads of its audience (« Mon audience »): four totals. Never who, from where, or a list.",
  Type.Object({
    followers: count("How many follow the branch now."),
    new_followers: count("Of those, how many started since `since`."),
    visits: count("How many times its page was opened since `since`, in the app and on the web."),
    product_views: count("How many times one of its products was opened from its page or its news since `since`."),
    since: instant("When the present month started, in branch time (T4)."),
    server_time: serverTime(),
  }),
);
