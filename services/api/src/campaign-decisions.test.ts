// What a plan's shop reads of what Mon Bro decided (S06, M14; T9; FQ143): why it was stopped, or cancelled, and never why it
// may take buyers again.
import { describe, expect, it } from "vitest";
import { cancellationIn, lastStopIn, stopIn, type Act, type DecisionRow } from "./campaign-decisions.ts";

/** Decisions in the order they were made, as they're read: the last first. */
const made = (...acts: readonly Act[]): DecisionRow[] =>
  acts
    .map((act, at) => ({
      number: at + 1,
      act,
      reason: `${act} ${String(at + 1)}`,
      decided_by: "usr_admin",
      name: null,
      decided_us: String(at),
    }))
    .reverse();

describe("what Mon Bro decided of a plan", () => {
  it("is stopped until it's resumed, whatever became of the plan since", () => {
    expect(stopIn([])).toBeUndefined();
    expect(stopIn(made("stop"))?.reason).toBe("stop 1");
    expect(stopIn(made("stop", "resume"))).toBeUndefined();
    expect(stopIn(made("stop", "resume", "stop"))?.reason).toBe("stop 3");
    expect(stopIn(made("stop", "cancel"))?.reason).toBe("stop 1");
    expect(stopIn(made("stop", "resume", "cancel"))).toBeUndefined();
  });

  it("says what stopped it last, never why it was resumed, even once it has been", () => {
    expect(lastStopIn(made("stop", "resume"))?.reason).toBe("stop 1");
    expect(lastStopIn(made("stop", "resume", "stop", "resume"))?.reason).toBe("stop 3");
    expect(lastStopIn(made("cancel"))).toBeUndefined();
  });

  it("names its cancellation, whether it was stopped before or not", () => {
    expect(cancellationIn(made("stop", "cancel"))?.reason).toBe("cancel 2");
    expect(cancellationIn(made("stop", "resume"))).toBeUndefined();
  });
});
