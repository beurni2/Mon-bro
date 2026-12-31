// The price drops held from a shop's followers (S05; ADR-099; the founder's « Mes boutiques » of 31 December 2026, §13;
// FQ121; T9): a price lowered by more than half waits here until an administrator shows it, or until it ends. The list's
// fields, picked from the contract's answer (listStudioPriceDrops), each checked. src/price-drops.test.ts tests it.
import { packBeside } from "./catalog.ts";
import { pickPack } from "./intents.ts";
import { idOf, instant, must, pickPage, pieces, record, text, versionIn } from "./reading.ts";

export interface PriceDrop {
  readonly id: string;
  /** The amount's version, which the command to show it names. */
  readonly version: number;
  /** The exact product: "Riz parfumé Marque du Marché · sac de 25 kg". */
  readonly title: string;
  /** Its pack, when its title doesn't end on it. */
  readonly pack: string | null;
  readonly shop: string;
  readonly zone: string;
  readonly beforeXof: number;
  readonly amountXof: number;
  readonly loweredAt: string;
}

function pickDrop(value: unknown): PriceDrop {
  const drop = record(value);
  const variant = record(drop["variant"]);
  const shop = record(drop["shop"]);
  const title = must(variant["title"], text);
  return {
    id: must(drop["id"], idOf),
    version: must(drop["version"], versionIn),
    title,
    pack: packBeside(title, must(variant["pack"], pickPack)),
    shop: must(shop["name"], text),
    zone: must(record(shop["zone"])["name"], text),
    beforeXof: must(drop["before_xof"], pieces),
    amountXof: must(drop["amount_xof"], pieces),
    loweredAt: must(drop["lowered_at"], instant),
  };
}

/** The list's page (StudioPriceDropPage), or null when something in it isn't what Studio reads. */
export const pickDropPage = (value: unknown) => pickPage(value, pickDrop);

export const DROPS = "/assistance/marche/baisses-de-prix";
/** The list's page, from the cursor an address carries. */
export const dropsHref = (cursor: string | null = null): string =>
  cursor === null ? DROPS : `${DROPS}?${new URLSearchParams({ curseur: cursor }).toString()}`;
