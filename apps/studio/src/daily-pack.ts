// The packs Le Prix du Jour follows, as Studio shows them (S02; cat §9.1, §9.3; T8, T9): what a
// product's page says of its follow, what its record lacks to be compared shop to shop, and what
// rests on a followed one, in counts. The page that follows it or stops is
// app/(studio)/catalogue/produits/[id]/prix-du-jour/; the archive's and the merge's previews count the
// same when the product is followed. src/daily-pack.test.ts tests these.
import type { ArchivePreviewBody, CatalogEntryBody } from "./api.ts";
import { t } from "./strings.ts";

export type DailyPack = NonNullable<CatalogEntryBody["daily_pack"]>;
export type DailyGap = DailyPack["gaps"][number];
export type DailyUse = NonNullable<ArchivePreviewBody["affected"]["daily_pack"]>;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;
const count = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : null;

/** What rests on a followed product, rebuilt from its checked counts alone, or null when it isn't
 * followed. A count the API doesn't give yet is left out, never shown as zero. */
export function dailyUseOf(value: unknown): DailyUse | null {
  if (!isRecord(value)) return null;
  const registrations = count(value["registrations"]);
  if (registrations === null) return null;
  const prices = count(value["prices"]);
  const inquiries = count(value["price_inquiries"]);
  const alerts = count(value["price_alerts"]);
  return {
    registrations,
    ...(prices === null ? {} : { prices }),
    ...(inquiries === null ? {} : { price_inquiries: inquiries }),
    ...(alerts === null ? {} : { price_alerts: alerts }),
  };
}

/** What ends for buyers with a follow, a line for each thing the API counts: none for what doesn't exist
 * yet. */
export function dailyEnds(use: DailyUse | undefined): readonly string[] {
  return [
    use?.price_inquiries === undefined ? null : t("catalog.entries.daily.stopsInquiries"),
    use?.price_alerts === undefined ? null : t("catalog.entries.daily.stopsAlerts"),
  ].filter((line) => line !== null);
}

/** The prices, the price requests and the alerts that rest on a followed product, a fact each; none
 * while the API counts none of them. */
export function dailyUseFacts(
  use: DailyUse,
): readonly { readonly label: string; readonly value: number; readonly figure: true }[] {
  const facts = [
    { label: t("catalog.entries.daily.prices"), value: use.prices },
    { label: t("catalog.entries.daily.inquiries"), value: use.price_inquiries },
    { label: t("catalog.entries.daily.alerts"), value: use.price_alerts },
  ];
  return facts.flatMap(({ label, value }) => (value === undefined ? [] : [{ label, value, figure: true as const }]));
}

/** What a product's record lacks to be compared, a line each: an attribute by its label (`labels`, by
 * key; its key when the category doesn't name it), or what the comparison needs of any product. */
export function gapLines(gaps: readonly DailyGap[], labels: ReadonlyMap<string, string>): readonly string[] {
  return gaps.map((gap) =>
    gap.kind === "attribute"
      ? t("catalog.entries.daily.gap.attribute", {
          label: labels.get(gap.attribute_key ?? "") ?? gap.attribute_key ?? "",
        })
      : t(`catalog.entries.daily.gap.${gap.kind}`),
  );
}

/** Whether something it lacks is fixed by its published version: the API then takes no new version that
 * adds it (cat §2.2), so only another product can state it. A missing attribute or the new condition can
 * be added to the record. */
export const lacksWhatIsFixed = (gaps: readonly DailyGap[]): boolean =>
  gaps.some((gap) => gap.kind === "size" || gap.kind === "model_or_size");

/** Whether Studio offers to follow the product or to stop: only a published variant is ever compared
 * (cat §2.2), once the API says whether it's followed. */
export function comparable(entry: CatalogEntryBody): boolean {
  return entry.kind === "variant" && entry.state === "published" && entry.daily_pack !== undefined;
}
