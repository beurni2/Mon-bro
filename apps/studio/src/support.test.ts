// S04's accounts (src/support.ts): what the search field takes, the masked number (T13), the fields
// each page picks from the contract's answers and nothing more (T9), and the requests a case allows. The
// answers are the contract's own examples (packages/contracts
// src/fixtures/support.ts), so a change there shows here.
import { describe, expect, it } from "vitest";
import { MOST_ZONES } from "@monbro/contracts";

import {
  accountStateWords,
  caseLine,
  maskedPhone,
  matchOf,
  pickAccount,
  pickAction,
  pickCase,
  pickMatch,
  pickSearch,
  queryOf,
  requestsFor,
  statementOf,
  STATEMENT_MAX,
} from "./support.ts";
import { contractExample as example } from "./contract-examples.ts";

const SENTINEL = "SENTINEL_NE_DOIT_PAS_PARAITRE";

describe("the search field", () => {
  it("reads four to eight digits as the number's end, spaces and dots dropped", () => {
    expect(queryOf("4527")).toEqual({ by: "phone_digits", digits: "4527" });
    expect(queryOf(" 70 12 45 27 ")).toEqual({ by: "phone_digits", digits: "70124527" });
    expect(queryOf("45.27")).toEqual({ by: "phone_digits", digits: "4527" });
  });

  it("reads a reference in any case, with or without its hyphen", () => {
    expect(queryOf("A8HV-2NZE")).toEqual({ by: "reference", reference: "A8HV-2NZE" });
    expect(queryOf("a8hv-2nze")).toEqual({ by: "reference", reference: "A8HV-2NZE" });
    expect(queryOf("a8hv2nze")).toEqual({ by: "reference", reference: "A8HV-2NZE" });
  });

  it("refuses anything else before anything is sent", () => {
    expect(queryOf("")).toEqual({ invalid: "empty" });
    expect(queryOf("   ")).toEqual({ invalid: "empty" });
    // F01's two digits are below the contract's four; nine are more than a number's end.
    expect(queryOf("27")).toEqual({ invalid: "format" });
    expect(queryOf("123456789")).toEqual({ invalid: "format" });
    // A whole number with its country code is refused, never cut to its end.
    expect(queryOf("+226 70 12 45 27")).toEqual({ invalid: "format" });
    expect(queryOf("Debby")).toEqual({ invalid: "format" });
    expect(queryOf("A8HV-2NZ")).toEqual({ invalid: "format" });
  });
});

describe("what the person said", () => {
  it("is trimmed, and refused when empty or over the contract's length", () => {
    expect(statementOf("  Numéro perdu.  ")).toBe("Numéro perdu.");
    expect(statementOf("   ")).toBeNull();
    expect(statementOf("a".repeat(STATEMENT_MAX))).toHaveLength(STATEMENT_MAX);
    expect(statementOf("a".repeat(STATEMENT_MAX + 1))).toBeNull();
  });
});

describe("the masked number", () => {
  it("shows the last two digits the API answers and nothing more (T13)", () => {
    expect(maskedPhone("27")).toBe("+226\u00A0••\u00A0••\u00A0••\u00A027");
    expect(maskedPhone("271")).toBe("+226\u00A0••\u00A0••\u00A0••\u00A0••");
  });
});

describe("the search's answer", () => {
  it("picks each account's id, reference, last two digits and open cases", () => {
    expect(pickSearch(example("searchStudioAccounts", "found"))).toEqual({
      items: [
        {
          account: "acc_debby",
          reference: "A8HV-2NZE",
          suffix: expect.stringMatching(/^\d\d$/u) as unknown,
          cases: [{ id: "cas_debby_a", reference: "C2XL-9PDF", kind: "pickup_problem", state: "in_review" }],
        },
      ],
      more: false,
      serverTime: "2026-12-03T11:40:00Z",
    });
    expect(pickSearch(example("searchStudioAccounts", "none"))).toEqual({
      items: [],
      more: false,
      serverTime: "2026-12-03T11:40:00Z",
    });
  });

  it("leaves out any field it doesn't show, so a field the contract adds never reaches a page (T9)", () => {
    const found = example("searchStudioAccounts", "found");
    const items = found["items"] as Record<string, unknown>[];
    const planted = {
      ...found,
      planted: SENTINEL,
      items: items.map((item) => ({ ...item, phone: SENTINEL, budget_xof: 150_000 })),
    };
    expect(JSON.stringify(pickSearch(planted))).not.toContain(SENTINEL);
    expect(JSON.stringify(pickSearch(planted))).not.toContain("150000");
  });

  it("refuses an answer with an account it can't read, rather than leave one out", () => {
    const found = example("searchStudioAccounts", "found");
    const item = (found["items"] as Record<string, unknown>[])[0] ?? {};
    for (const broken of [
      { ...item, phone_suffix: "4527" },
      { ...item, phone_suffix: 27 },
      { ...item, reference: "a8hv-2nze" },
      { ...item, account_id: "acc debby" },
      { ...item, cases: [{ id: "cas_a", reference: "C2XL-9PDF", kind: "unknown", state: "open" }] },
    ]) {
      expect(pickSearch({ ...found, items: [broken] })).toBeNull();
    }
    expect(pickSearch({ ...found, more: "no" })).toBeNull();
    expect(pickSearch({ ...found, server_time: "hier" })).toBeNull();
  });

  it("reads a match the browser sent back only as Studio wrote it", () => {
    const match = pickMatch((example("searchStudioAccounts", "found")["items"] as unknown[])[0]);
    expect(match).not.toBeNull();
    expect(matchOf(match)).toEqual(match);
    expect(matchOf({ ...match, suffix: "123" })).toBeNull();
    expect(matchOf({ ...match, account: "../x" })).toBeNull();
    expect(matchOf("acc_debby")).toBeNull();
  });
});

describe("a case", () => {
  it("is read from a case reference or a case opened, by its reference, kind and state", () => {
    const created = example("createStudioSupportCase", "recovery");
    expect(pickCase(created)).toEqual({
      id: "cas_ben_recovery",
      reference: "R5JB-7TQS",
      kind: "account_recovery",
      state: "open",
    });
    expect(caseLine({ id: "c", reference: "R5JB-7TQS", kind: "account_recovery", state: "open" })).toBe(
      "R5JB-7TQS · Numéro perdu ou réattribué · À prendre en charge",
    );
  });
});

describe("the account opened", () => {
  it("picks the access, the account still masked, and the actions allowed", () => {
    expect(pickAccount(example("openStudioAccount", "opened"))).toEqual({
      access: {
        id: "acs_ben_1",
        case: { id: "cas_ben_recovery", reference: "R5JB-7TQS", kind: "account_recovery", state: "open" },
        reason: "Examiner la déclaration de numéro perdu.",
        openedBy: null,
        openedAt: "2026-12-04T09:05:00Z",
        expiresAt: "2026-12-04T10:05:00Z",
      },
      account: {
        reference: "B3KD-5RWU",
        suffix: expect.stringMatching(/^\d\d$/u) as unknown,
        state: "active",
        zones: ["Gounghin", "Pissy"],
        activeSessions: 2,
        createdAt: "2026-11-20T10:00:00Z",
        cases: [{ id: "cas_ben_recovery", reference: "R5JB-7TQS", kind: "account_recovery", state: "open" }],
      },
      allowed: ["revoke_sessions", "record_recovery", "record_deletion"],
      serverTime: "2026-12-04T09:05:00Z",
    });
  });

  it("names who opened it when the API gives a name, and leaves out every field it doesn't show (T9)", () => {
    const opened = example("openStudioAccount", "opened");
    const access = opened["access"] as Record<string, unknown>;
    const account = opened["account"] as Record<string, unknown>;
    const planted = {
      ...opened,
      access: { ...access, opened_by: { user_id: "usr_founder", display_name: "Ben" }, note: SENTINEL },
      account: { ...account, phone: SENTINEL, budget_xof: 150_000, pickup_code: SENTINEL },
      planted: SENTINEL,
    };
    const picked = pickAccount(planted);
    expect(picked?.access.openedBy).toBe("Ben");
    expect(JSON.stringify(picked)).not.toContain(SENTINEL);
    expect(JSON.stringify(picked)).not.toContain("150000");
  });

  it("cuts a long name with an ellipsis rather than refuse the account (the contract sets no length)", () => {
    const opened = example("openStudioAccount", "opened");
    const access = opened["access"] as Record<string, unknown>;
    const account = opened["account"] as Record<string, unknown>;
    const long = "É".repeat(150);
    const picked = pickAccount({
      ...opened,
      access: { ...access, opened_by: { user_id: "usr_founder", display_name: long } },
      account: { ...account, zones: [{ id: "zon_long", name: long }] },
    });
    expect(picked?.access.openedBy).toBe(`${"É".repeat(99)}…`);
    expect(picked?.account.zones).toEqual([`${"É".repeat(99)}…`]);
  });

  it("refuses an answer it can't read", () => {
    const opened = example("openStudioAccount", "opened");
    const account = opened["account"] as Record<string, unknown>;
    const access = opened["access"] as Record<string, unknown>;
    expect(pickAccount({ ...opened, account: { ...account, phone_suffix: "70124527" } })).toBeNull();
    expect(pickAccount({ ...opened, account: { ...account, state: "closed" } })).toBeNull();
    expect(pickAccount({ ...opened, account: { ...account, active_sessions: -1 } })).toBeNull();
    expect(pickAccount({ ...opened, access: { ...access, expires_at: "bientôt" } })).toBeNull();
    expect(pickAccount({ ...opened, allowed_actions: ["move_number"] })).toBeNull();
    expect(pickAccount(null)).toBeNull();
    // As many zones as the contract lets a buyer choose (ADR-113), and no more.
    const zones = (n: number) => Array.from({ length: n }, (_, at) => ({ id: `zone_${String(at)}`, name: "Zone" }));
    expect(pickAccount({ ...opened, account: { ...account, zones: zones(MOST_ZONES) } })).not.toBeNull();
    expect(pickAccount({ ...opened, account: { ...account, zones: zones(MOST_ZONES + 1) } })).toBeNull();
  });
});

describe("an action's answer", () => {
  it("picks who, when, why, the sessions ended and the state before and after", () => {
    expect(pickAction(example("revokeStudioAccountSessions", "revoked"))).toEqual({
      kind: "revoke_sessions",
      case: { id: "cas_ben_recovery", reference: "R5JB-7TQS", kind: "account_recovery", state: "open" },
      reason: "Numéro déclaré perdu ; sécuriser le compte.",
      by: null,
      at: "2026-12-04T09:10:00Z",
      sessionsEnded: 2,
      stateBefore: "active",
      stateAfter: "active",
      activeAfter: 0,
      serverTime: "2026-12-04T09:10:00Z",
    });
    const recorded = pickAction(example("recordStudioAccountRequest", "recovery"));
    expect(recorded?.sessionsEnded).toBeNull();
    expect([recorded?.stateBefore, recorded?.stateAfter]).toEqual(["active", "recovery_requested"]);
    expect(accountStateWords("recovery_requested")).toBe("Récupération demandée");
  });

  it("refuses an answer it can't read", () => {
    const revoked = example("revokeStudioAccountSessions", "revoked");
    expect(pickAction({ ...revoked, sessions_ended: 1.5 })).toBeNull();
    expect(pickAction({ ...revoked, kind: "move_number" })).toBeNull();
    expect(pickAction({ ...revoked, by: { display_name: 5 } })).toBeNull();
  });
});

describe("the requests an account page offers (the case's own)", () => {
  const all = ["revoke_sessions", "record_recovery", "record_deletion"] as const;
  it("offers the recovery for a lost number, the deletion for a deletion request, both otherwise", () => {
    expect(requestsFor("account_recovery", all)).toEqual({ recovery: true, deletion: false });
    expect(requestsFor("deletion_request", all)).toEqual({ recovery: false, deletion: true });
    expect(requestsFor("other", all)).toEqual({ recovery: true, deletion: true });
    expect(requestsFor("pickup_problem", all)).toEqual({ recovery: true, deletion: true });
  });

  it("offers only what the API allows now", () => {
    expect(requestsFor("other", ["revoke_sessions"])).toEqual({ recovery: true, deletion: false });
    expect(requestsFor("deletion_request", ["revoke_sessions", "record_recovery"])).toEqual({
      recovery: false,
      deletion: false,
    });
    expect(requestsFor("other", [])).toEqual({ recovery: false, deletion: false });
  });
});
