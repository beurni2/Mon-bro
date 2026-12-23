// What the activities a verification permits are called, in its record and in a decision's check;
// "Aucune" when none is left.
import { t } from "../../../../src/strings.ts";
import type { Activity } from "../../../../src/verification.ts";

export const activityWords = (activities: readonly Activity[]): readonly string[] =>
  activities.length === 0
    ? [t("verification.decide.none")]
    : activities.map((activity) => t(`verification.activity.${activity}`));
