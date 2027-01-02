// A catalog product as the site's pages show it (cat §4.1, §4.2; T4, T9, T71): its title, its pack and its
// approved photograph.
import type { CatalogImage, CatalogImageSize, Pack } from "@monbro/contracts";
import type { Static } from "typebox";

import { field, isSize, record, storedUrl, words } from "./answer.ts";
import { t } from "./strings.ts";

type PackBody = Static<typeof Pack>;
type PackUnit = NonNullable<PackBody["size"]>["unit"];
type ImageBody = Static<typeof CatalogImage>;
type ImageSizeBody = Static<typeof CatalogImageSize>;

/** One of a photograph's public copies, a square. */
interface PhotoCopy {
  readonly url: string;
  /** Its side, in pixels. */
  readonly side: number;
}

/** A product's catalog photograph, approved in Studio (T71): the product, never the shop's own item. */
export interface ProductPhoto extends PhotoCopy {
  /** The copy a sharper screen loads instead; null where one is enough. */
  readonly sharper: PhotoCopy | null;
  readonly alt: string;
  readonly kind: ProductPhotoKind;
  /** The photograph's own width for a height of 1, before it was laid on its white square; 1 when the answer
   * doesn't say. */
  readonly shape: number;
}

export const PRODUCT_PHOTO_KINDS = ["exact", "representative"] as const;
export type ProductPhotoKind = (typeof PRODUCT_PHOTO_KINDS)[number];

const WIDTH = "width" satisfies keyof ImageSizeBody;

/** A photograph's own pixels on one side, as the server's check lets them be (`CatalogImage`). */
const MOST_PIXELS = 4096;
const isPixels = (value: unknown): value is number => isSize(value) && value <= MOST_PIXELS;

const isPhotoKind = (value: unknown): value is ProductPhotoKind =>
  typeof value === "string" && (PRODUCT_PHOTO_KINDS as readonly string[]).includes(value);

/** A variant's approved photograph, in its smallest copy of at least `least` pixels or in its largest, with the one
 * a sharper screen loads where `sharper` asks for more. From the public copies alone (cat §4.2); null, so « Pas de
 * photo », for none and for one whose kind or address the page can't trust (T71). */
export function productPhotoOf(
  value: unknown,
  storage: string | null,
  { least, sharper = 0 }: { readonly least: number; readonly sharper?: number },
): ProductPhoto | null {
  const image = record(value);
  if (image === null) return null;
  const read = (key: Extract<keyof ImageBody, string>) => field(image, key);
  const kind = read("kind");
  const sizes = read("sizes");
  if (!isPhotoKind(kind) || !Array.isArray(sizes)) return null;
  const all = sizes.map(record);
  const publicCopies = storage === null ? null : `${storage}public/`;
  const copy = (pixels: number): PhotoCopy | null => {
    const wide = (size: (typeof all)[number]) => (size === null ? null : field(size, WIDTH));
    const fit =
      all.find((size) => {
        const width = wide(size);
        return isSize(width) && width >= pixels;
      }) ?? all.at(-1);
    if (fit === undefined || fit === null) return null;
    const url = storedUrl(field(fit, "url" satisfies keyof ImageSizeBody), publicCopies);
    const side = wide(fit);
    return url === null || !isSize(side) ? null : { url, side };
  };
  const [plain, finer] = [copy(least), copy(sharper)];
  if (plain === null) return null;
  // The two come together, or neither (`CatalogImage`).
  const [width, height] = [read("width"), read("height")];
  return {
    ...plain,
    sharper: finer !== null && finer.side > plain.side ? finer : null,
    alt: words(read("alt_text")) ?? "",
    kind,
    shape: isPixels(width) && isPixels(height) ? width / height : 1,
  };
}

/** How wide a photo is asked for, in pixels: across a phone's page, or at the top of a plan's card on its shop's. */
export const LARGE = { least: 640 };

/** A product's photographs, in their order, the main one first (ADR-084; T72); its main one alone from an answer that
 * lists none. */
export function photosOf(images: unknown, main: ProductPhoto | null, storage: string | null): readonly ProductPhoto[] {
  const listed = Array.isArray(images) ? images.map((image) => productPhotoOf(image, storage, LARGE)) : [];
  return (listed.length === 0 ? [main] : listed).filter((photo) => photo !== null);
}

/** The units as the catalog's titles write them ("Huile végétale · 5 L"). */
const UNITS: Readonly<Record<PackUnit, string>> = { g: "g", kg: "kg", ml: "mL", l: "L" };
const isUnit = (value: unknown): value is PackUnit => typeof value === "string" && Object.hasOwn(UNITS, value);

const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });

/** A pack as Studio writes it (apps/studio/src/catalog.ts `packText`): "sac de 25 kg", "carton de
 * 12 × 1,5 L", "12 unités"; "" for a single item with nothing more to say, null for a pack that breaks
 * the contract. */
export function packWords(value: unknown): string | null {
  const pack = record(value);
  if (pack === null) return null;
  const read = (key: Extract<keyof PackBody, string>) => field(pack, key);
  const count = read("count");
  if (!isSize(count)) return null;
  let inner = count > 1 ? t("storefront.pack.units", { count }) : "";
  if (read("size") !== undefined) {
    const { value: amount, unit } = record(read("size")) ?? {};
    if (typeof amount !== "number" || !(amount > 0) || !isUnit(unit)) return null;
    const size = `${NUMBER.format(amount)}\u00A0${UNITS[unit]}`;
    inner = count > 1 ? `${String(count)}\u00A0×\u00A0${size}` : size;
  }
  const container = words(read("container"));
  if (container === null) return inner;
  return inner === "" ? container : t("storefront.pack.inContainer", { container, inner });
}

/** Whether a title states a pack: one of its parts, between its « · », is the pack's own words,
 * whatever their spaces and capitals. Anything less exact ("25 L" holds "5 L") doesn't count. */
export function states(title: string, pack: string): boolean {
  const plain = (text: string) => text.replace(/\s+/gu, " ").trim().toLowerCase();
  return pack === "" || title.split("·").some((part) => plain(part) === plain(pack));
}

/** A product's title as the page writes it: a number and its unit never part at a line's end ("sac de
 * 25 kg", ux §22), whatever space the catalog's title has. */
export const titleWords = (title: string): string => title.replace(/(\d) (?=\p{L}{1,3}(?!\p{L}))/gu, "$1\u00A0");
