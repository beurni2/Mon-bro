// A decision is checked before it's sent (studio §4.4, "Decision review"; §14.1): its form asks to
// show it, to go back to its words, or to send it, by the button pressed (`step`). Anything else, or
// no button named, only shows it: nothing is sent without "confirm".
export type DecisionStep = "review" | "edit" | "confirm";

export const decisionStepOf = (value: unknown): DecisionStep =>
  value === "confirm" || value === "edit" ? value : "review";
