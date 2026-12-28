// S03's rules (src/verification.ts): a dossier's states, which ones wait for a decision, the decision
// bodies the contract takes and what a form lacks (docs/plans/stage-1-web.md, slice 2), the masked
// business phone (T13), opening hours and document sizes as the brand writes them. The bodies are
// checked against the contract's VerificationDecision schema, so a change there fails here.
import { VerificationDecision, VerificationItem, VerifiedOwnerName } from "@monbro/contracts";
import { describe, expect, it } from "vitest";
import Schema from "typebox/schema";

import {
  ACTIVITIES,
  blankDraft,
  decidable,
  stepBody,
  DECISIONS,
  DECISIONS_OF,
  decisionsOn,
  holdsMoney,
  hourWords,
  ITEMS_OF,
  lastEvent,
  isHttps,
  maskedPhone,
  plansLack,
  plansLackAfter,
  plansStanding,
  sizeWords,
  STATUSES,
  statusOf,
  submittedAt,
  week,
  type Draft,
  type PlansFacts,
} from "./verification.ts";

const contract = Schema.Compile(VerificationDecision);
const naming = Schema.Compile(VerifiedOwnerName);

const draft = (fields: Partial<Draft>): Draft => ({
  decision: "approve",
  activities: [],
  items: [],
  owner: "",
  reason: "",
  ...fields,
});

/** The body for a draft, checked against the contract; fails the test when the draft lacks something. */
function bodyOf(fields: Partial<Draft>) {
  const result = stepBody(draft(fields));
  if (!("body" in result)) throw new Error(`lacks ${result.missing.join(", ")}`);
  const schema = fields.decision === "owner_name" ? naming : contract;
  expect(schema.Check(result.body), JSON.stringify(schema.Errors(result.body))).toBe(true);
  return result.body;
}

const missingOf = (fields: Partial<Draft>) => {
  const result = stepBody(draft(fields));
  return "missing" in result ? result.missing : [];
};

describe("the states", () => {
  it("are the contract's six statuses, the ones waiting for Studio first", () => {
    expect(STATUSES[0]).toBe("submitted");
    expect([...STATUSES].sort()).toEqual(
      ["approved", "draft", "needs_information", "rejected", "restricted", "submitted"].sort(),
    );
  });

  it("read a status from a link, and nothing else", () => {
    expect(statusOf("needs_information")).toBe("needs_information");
    expect(statusOf("SUBMITTED")).toBeNull();
    expect(statusOf(["submitted"])).toBeNull();
    expect(statusOf(undefined)).toBeNull();
  });
});

describe("a restriction and the shop's money", () => {
  it("holds it only for a shop restricted that keeps Plans d'offre, the one activity paid online (T42)", () => {
    expect(holdsMoney(true, ["answer_requests", "offer_plans"])).toBe(true);
    expect(holdsMoney(true, ["answer_requests", "confirm_daily_prices"])).toBe(false);
    expect(holdsMoney(false, ["answer_requests", "confirm_daily_prices", "offer_plans"])).toBe(false);
  });
});

describe("a shop and its Plans d'offre", () => {
  const ALL = ["settlement_identity", "operational_readiness", "paid_feature"] as const;
  type Eligibility = PlansFacts["campaign_eligibility"];
  const shop = (fields: Partial<PlansFacts>, eligibility: Partial<Eligibility> = {}): PlansFacts => ({
    status: "submitted",
    permitted_activities: [],
    ...fields,
    campaign_eligibility: { status: "pending", missing: [...ALL], ...eligibility },
  });

  const ALLOWED = { status: "approved", permitted_activities: ["answer_requests", "offer_plans"] } as const;
  const approved = (eligibility?: Partial<Eligibility>) =>
    shop({ status: ALLOWED.status, permitted_activities: [...ALLOWED.permitted_activities] }, eligibility);

  it("names what's missing: the permission is the approval, then an address approved", () => {
    for (const status of STATUSES.filter((one) => one !== "approved"))
      expect(plansLack(shop({ status })), status).toEqual(["account", "approval", "opening"]);
    expect(plansLack(approved())).toEqual(["account", "address", "opening"]);
    expect(plansLack(approved({ status: "eligible", missing: [] }))).toEqual([]);
  });

  it("leaves out, after an approval, the permission it gives", () => {
    expect(plansLackAfter(shop({}))).toEqual(["account", "opening"]);
    expect(plansLackAfter(shop({}, { missing: ["operational_readiness"] }))).toEqual([]);
  });

  it("reads what closes them to a shop before what it lacks", () => {
    expect(plansStanding(approved({ status: "eligible", missing: [] }))).toBe("eligible");
    expect(plansStanding(shop({}))).toBe("pending");
    expect(plansStanding(approved())).toBe("pending");
    expect(plansStanding(approved({ status: "suspended" }))).toBe("suspended");
    expect(plansStanding(shop({}, { status: "suspended" }))).toBe("suspended");
    expect(plansStanding(shop({ status: "restricted" }, { status: "suspended" }))).toBe("restricted");
    // Approved without the activity, which nothing adds later, switched off or not.
    for (const status of ["pending", "suspended"] as const)
      expect(plansStanding(shop({ status: "approved", permitted_activities: ["answer_requests"] }, { status }))).toBe(
        "not_permitted",
      );
    // A server from before plans existed.
    expect(plansStanding(shop({}, { status: "not_started" }))).toBe("pending");
  });
});

describe("a dossier waiting for a decision", () => {
  it("is a submitted one only: the shop owes the others, or Studio decided them (STATE_CONFLICT)", () => {
    expect(STATUSES.filter(decidable)).toEqual(["submitted"]);
  });

  it("was received at its last submission, and its last step carries the last reason", () => {
    const history = [
      { status: "draft", at: "2026-11-30T09:00:00Z", by: "merchant" },
      { status: "submitted", at: "2026-12-01T10:05:00Z", by: "merchant" },
      { status: "needs_information", at: "2026-12-01T15:00:00Z", by: "studio", reason: "La façade" },
      { status: "submitted", at: "2026-12-02T08:05:00Z", by: "merchant" },
    ] as const;
    expect(submittedAt(history)).toBe("2026-12-02T08:05:00Z");
    expect(submittedAt(history.slice(0, 1))).toBeNull();
    expect(lastEvent(history.slice(0, 3))?.reason).toBe("La façade");
    expect(lastEvent([])).toBeNull();
  });

  it("was decided at the last step that moved it: a name written down since decided nothing", () => {
    const history = [
      { status: "submitted", at: "2026-12-01T10:05:00Z", by: "merchant" },
      { status: "restricted", at: "2026-12-01T15:00:00Z", by: "studio", reason: "Stock à vérifier." },
      { status: "restricted", at: "2026-12-02T08:05:00Z", by: "studio", reason: "Lu.", recorded: "owner_name" },
      { status: "restricted", at: "2026-12-02T08:06:00Z", by: "studio", reason: "Corrigé.", recorded: "owner_name" },
    ] as const;
    expect(lastEvent(history)?.reason).toBe("Stock à vérifier.");
  });
});

describe("the decision bodies", () => {
  it("approve with the activities chosen, each once, in the contract's order, and the note for the dossier", () => {
    expect(
      bodyOf({ activities: ["offer_plans", "answer_requests", "offer_plans"], reason: "  Pièces conformes.  " }),
    ).toEqual({
      decision: "approve",
      permitted_activities: ["answer_requests", "offer_plans"],
      reason: "Pièces conformes.",
    });
  });

  it("need an activity and a note to approve, though the contract makes the note optional; one typed too long is refused, never cut", () => {
    expect(missingOf({ activities: [], reason: "Note" })).toEqual(["activities"]);
    expect(missingOf({ activities: ["answer_requests"] })).toEqual(["reason"]);
    expect(missingOf({ activities: [] })).toEqual(["activities", "reason"]);
    expect(missingOf({ activities: ["answer_requests"], reason: "a".repeat(501) })).toEqual(["reason"]);
    expect(missingOf({ activities: ["answer_requests"], reason: "a".repeat(500) })).toEqual([]);
  });

  it("approve with the owner's name when it was typed, its spaces tidied, and only one the contract takes", () => {
    const approving = { activities: ["answer_requests"], reason: "Pièces conformes." } as const;
    expect(bodyOf({ ...approving, owner: "  Awa \u00a0 Exemple " })).toEqual({
      decision: "approve",
      permitted_activities: ["answer_requests"],
      owner_name: "Awa Exemple",
      reason: "Pièces conformes.",
    });
    for (const owner of ["", "   "]) expect(bodyOf({ ...approving, owner })).not.toHaveProperty("owner_name");
    expect(missingOf({ ...approving, owner: "a".repeat(120) })).toEqual([]);
    expect(missingOf({ ...approving, owner: "a".repeat(121) })).toEqual(["owner"]);
    expect(missingOf({ owner: "a".repeat(121) })).toEqual(["activities", "owner", "reason"]);
    // No other decision carries it.
    for (const decision of ["restrict", "reject"] as const) {
      expect(bodyOf({ decision, owner: "Awa Exemple", reason: "Non." })).not.toHaveProperty("owner_name");
    }
  });

  it("write the owner's name down by itself, with a note, and nothing else", () => {
    expect(bodyOf({ decision: "owner_name", owner: " Awa Exemple ", reason: " Lu sur la carte. " })).toEqual({
      owner_name: "Awa Exemple",
      reason: "Lu sur la carte.",
    });
    expect(missingOf({ decision: "owner_name" })).toEqual(["owner", "reason"]);
    expect(missingOf({ decision: "owner_name", owner: " ", reason: "Lu." })).toEqual(["owner"]);
    expect(missingOf({ decision: "owner_name", owner: "a".repeat(121), reason: "Lu." })).toEqual(["owner"]);
  });

  it("restrict to the activities still permitted, possibly none, with a reason", () => {
    expect(bodyOf({ decision: "restrict", activities: ["answer_requests"], reason: "Stock à vérifier." })).toEqual({
      decision: "restrict",
      permitted_activities: ["answer_requests"],
      reason: "Stock à vérifier.",
    });
    expect(bodyOf({ decision: "restrict", activities: [], reason: "Adresse à vérifier." })).toEqual({
      decision: "restrict",
      permitted_activities: [],
      reason: "Adresse à vérifier.",
    });
    expect(missingOf({ decision: "restrict", activities: ["answer_requests"], reason: "   " })).toEqual(["reason"]);
  });

  it("restrict only by leaving out at least one activity: keeping all three is an approval, which the API refuses as a restriction", () => {
    // The API answers 422 INVALID_REQUEST naming `permitted_activities` to a restriction keeping
    // every activity (the api lane's slice 5v), so Studio doesn't send one.
    expect(
      missingOf({
        decision: "restrict",
        activities: ["offer_plans", "answer_requests", "confirm_daily_prices"],
        reason: "Stock à vérifier.",
      }),
    ).toEqual(["activities"]);
    expect(
      missingOf({ decision: "restrict", activities: ["answer_requests", "confirm_daily_prices", "offer_plans"] }),
    ).toEqual(["activities", "reason"]);
    expect(
      bodyOf({
        decision: "approve",
        activities: ["answer_requests", "confirm_daily_prices", "offer_plans"],
        reason: "Pièces conformes.",
      }),
    ).toMatchObject({ permitted_activities: ["answer_requests", "confirm_daily_prices", "offer_plans"] });
  });

  it("ask for information naming each item, with what's needed as the shop will read it", () => {
    expect(
      bodyOf({
        decision: "request_information",
        items: ["branch_photo", "branch_address"],
        reason: "Veuillez remplacer la photo de façade.",
        activities: ["offer_plans"],
      }),
    ).toEqual({
      decision: "request_information",
      requested_items: ["branch_address", "branch_photo"],
      reason: "Veuillez remplacer la photo de façade.",
    });
    expect(missingOf({ decision: "request_information" })).toEqual(["items", "reason"]);
    // The zone like the others, now that the app can change it.
    expect(
      bodyOf({ decision: "request_information", items: ["branch_zone", "categories"], reason: "À compléter." }),
    ).toHaveProperty("requested_items", ["categories", "branch_zone"]);
  });

  it("reject with a reason, and only the reason", () => {
    expect(
      bodyOf({ decision: "reject", activities: ["answer_requests"], items: ["categories"], reason: "Non." }),
    ).toEqual({ decision: "reject", reason: "Non." });
    expect(missingOf({ decision: "reject" })).toEqual(["reason"]);
  });

  it("are four, each starting with nothing chosen and nothing typed", () => {
    expect(DECISIONS).toEqual(["request_information", "approve", "restrict", "reject"]);
    for (const decision of DECISIONS) {
      expect(blankDraft(decision)).toEqual({ decision, activities: [], items: [], owner: "", reason: "" });
      expect(stepBody(blankDraft(decision))).toHaveProperty("missing");
    }
  });

  it("on an address by itself: approved without activities, with a note; asked for what proves it; never restricted", () => {
    expect(DECISIONS_OF.branch).toEqual(["request_information", "approve", "reject"]);
    // A refused shop can send nothing more: nothing is asked of its address.
    for (const status of STATUSES) {
      const asked = decisionsOn("branch", status).includes("request_information");
      expect(asked, status).toBe(status !== "rejected");
    }
    expect(decisionsOn("branch", "rejected")).toEqual(["approve", "reject"]);
    expect(decisionsOn("shop")).toEqual(DECISIONS);
    // Each one the contract's, as its order has it, and all it says of a branch.
    expect(ITEMS_OF.branch).toEqual(VerificationItem.enum.filter((item) => item.startsWith("branch_")));
    expect(ITEMS_OF.branch).toEqual([
      "branch_address",
      "branch_zone",
      "branch_hours",
      "branch_photo",
      "branch_document",
    ]);
    const typed = draft({ activities: ["answer_requests"], owner: "Awa Exemple", reason: " Conforme. " });
    expect(stepBody({ ...typed, decision: "approve" }, "branch")).toEqual({
      body: { decision: "approve", reason: "Conforme." },
    });
    expect(stepBody(blankDraft("approve"), "branch")).toEqual({ missing: ["reason"] });
    const asking = { ...typed, decision: "request_information" as const };
    // Nothing of the shop itself.
    for (const item of ["business_name", "business_phone", "categories", "identity_document"] as const) {
      expect(stepBody({ ...asking, items: [item] }, "branch"), item).toEqual({ missing: ["items"] });
    }
    for (const item of ["branch_zone", "branch_hours"] as const) {
      expect(stepBody({ ...asking, items: [item] }, "branch"), item).toEqual({
        body: { decision: "request_information", requested_items: [item], reason: "Conforme." },
      });
    }
    expect(stepBody({ ...asking, items: ["identity_document", "branch_photo"] }, "branch")).toEqual({
      body: { decision: "request_information", requested_items: ["branch_photo"], reason: "Conforme." },
    });
    expect(stepBody({ ...typed, decision: "reject" }, "branch")).toEqual({
      body: { decision: "reject", reason: "Conforme." },
    });
  });

  it("offer every activity the contract names, and each item the shop can send again from the app (T53)", () => {
    expect(ACTIVITIES).toHaveLength(3);
    // All the contract names, in its order: one it adds fails here until the app can send it.
    expect(ITEMS_OF.shop).toEqual(VerificationItem.enum);
    for (const activity of ACTIVITIES) bodyOf({ activities: [activity], reason: "Conforme." });
    for (const item of ITEMS_OF.shop)
      bodyOf({ decision: "request_information", items: [item], reason: "À compléter." });
  });
});

describe("what a dossier shows", () => {
  it("masks the business phone to its last two digits (T13)", () => {
    expect(maskedPhone("07")).toBe("+226\u00A0••\u00A0••\u00A0••\u00A007");
    expect(maskedPhone("07").replace(/\D/gu, "")).toBe("22607");
    // Anything but two digits never reaches the page.
    for (const bad of ["70123407", "7", "ab", ""])
      expect(maskedPhone(bad)).toBe("+226\u00A0••\u00A0••\u00A0••\u00A0••");
  });

  it("opens only https links", () => {
    expect(isHttps("https://storage.example.invalid/photo.jpg")).toBe(true);
    for (const bad of [
      "http://storage.example.invalid/photo.jpg",
      "javascript:alert(1)",
      "//evil.example",
      "not a url",
    ]) {
      expect(isHttps(bad)).toBe(false);
    }
  });

  it("writes a whole hour as the brand does, and any other time as it is", () => {
    expect(hourWords("08:00")).toBe("8\u00A0h");
    expect(hourWords("18:00")).toBe("18\u00A0h");
    expect(hourWords("07:30")).toBe("07:30");
  });

  it("lays a branch's week out Monday first, its periods in order, days in a row with the same times once", () => {
    const morning = ["tuesday", "wednesday", "thursday"].map((day) => ({ day, opens: "08:00", closes: "12:00" }));
    const spans = week([
      { day: "monday", opens: "15:00", closes: "19:00" },
      { day: "monday", opens: "08:00", closes: "12:00" },
      { day: "saturday", opens: "08:30", closes: "13:00" },
      ...(morning as { day: "tuesday"; opens: string; closes: string }[]),
    ]);
    expect(spans).toEqual([
      {
        days: ["monday"],
        periods: [
          ["8\u00A0h", "12\u00A0h"],
          ["15\u00A0h", "19\u00A0h"],
        ],
      },
      { days: ["tuesday", "wednesday", "thursday"], periods: [["8\u00A0h", "12\u00A0h"]] },
      { days: ["friday"], periods: [] },
      { days: ["saturday"], periods: [["08:30", "13\u00A0h"]] },
      { days: ["sunday"], periods: [] },
    ]);
    expect(week([])).toHaveLength(1);
  });

  it("gives a document's size in ko under a megabyte, then in Mo", () => {
    expect(sizeWords(482_113)).toBe("482\u00A0ko");
    expect(sizeWords(200)).toBe("1\u00A0ko");
    expect(sizeWords(999_600)).toBe("1\u00A0Mo");
    expect(sizeWords(1_480_000)).toBe("1,5\u00A0Mo");
    expect(sizeWords(10_000_000)).toBe("10\u00A0Mo");
  });
});
