// « Suivi » (S10, S12; spec §17, §19; T1): when whoever follows a refund, a difference with the partner or a case looks
// at it again, as Studio's pages offer it and as the API is sent it; and who follows it. src/follow.test.ts tests it.
import { formatDateTime } from "@monbro/domain/format";

import { clip, REASON_MAX } from "./command.ts";
import { instant, may, operatorOf } from "./reading.ts";
import { t } from "./strings.ts";

/** Who follows a record ("" when their account has no name), and when they look again. */
export interface Following {
  readonly by: string;
  readonly nextLookAt: string | null;
}
/** Read inside `whole`, from the record's own `assignee` and `next_check_at`; null while nobody follows it. */
export function pickFollowing(row: Readonly<Record<string, unknown>>): Following | null {
  const by = may(row["assignee"], operatorOf);
  return by === null ? null : { by, nextLookAt: may(row["next_check_at"], instant) };
}

/** When to look again: four choices, each at an hour the page writes in full. */
export const LOOKS = ["hours", "tomorrow", "two_days", "week"] as const;
export type Look = (typeof LOOKS)[number];
export const lookOf = (value: unknown): Look | null => LOOKS.find((look) => look === value) ?? null;

const HOUR_MS = 3_600_000;
const DAYS: Readonly<Record<Exclude<Look, "hours">, number>> = { tomorrow: 1, two_days: 2, week: 7 };

/** The instant a choice stands for, counted from the API's time when the page read the record (T1): in four
 * hours, to the minute; or at 9:00 in the branches' own time, which is UTC all year (Africa/Ouagadougou). */
export function lookAt(look: Look, readAt: string): string {
  const read = new Date(readAt);
  if (look === "hours") {
    const later = new Date(read.getTime() + 4 * HOUR_MS);
    later.setUTCSeconds(0, 0);
    return later.toISOString();
  }
  return new Date(Date.UTC(read.getUTCFullYear(), read.getUTCMonth(), read.getUTCDate() + DAYS[look], 9)).toISOString();
}

export interface LookChoice {
  readonly look: Look;
  readonly label: string;
  readonly when: string;
}
export const lookChoices = (readAt: string): readonly LookChoice[] =>
  LOOKS.map((look) => ({
    look,
    label: t(`refunds.follow.${look}`),
    when: formatDateTime(lookAt(look, readAt), { now: readAt }),
  }));

/** What one of the record's forms held: a question or a decision has a reason, a follow-up its date and its note. */
export interface Typed {
  readonly reason: string;
  readonly look: Look | null;
  readonly note: string;
}
export const NOTHING_TYPED: Typed = { reason: "", look: null, note: "" };
export type Missing = keyof Typed;

const KEPT = REASON_MAX + 100;
/** What was typed, each text kept to a little more than the contract takes, so that one too long is refused as
 * such rather than cut. */
export const typedOf = (fields: { readonly reason: string; readonly look: unknown; readonly note: string }): Typed => ({
  reason: clip(fields.reason, KEPT),
  look: lookOf(fields.look),
  note: clip(fields.note, KEPT),
});

export interface FollowBody {
  readonly next_check_at: string;
  readonly note?: string;
}
/** The follow-up's body (StudioRefundFollow, StudioDifferenceFollow), or what it lacks. */
export function followBody(
  { look, note: typedNote }: Typed,
  readAt: string,
): { readonly body: FollowBody } | { readonly missing: readonly Missing[] } {
  const note = typedNote.trim();
  const missing: Missing[] = [
    ...(look === null ? (["look"] as const) : []),
    ...(note.length > REASON_MAX ? (["note"] as const) : []),
  ];
  if (look === null || missing.length > 0) return { missing };
  return { body: { next_check_at: lookAt(look, readAt), ...(note === "" ? {} : { note }) } };
}
