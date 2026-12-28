// S12's statements (src/statements.ts): the fields the list and one day pick from the contract's own examples, nothing
// else (T9), never the partner's file (T56); an answer Studio can't read whole is refused, never half shown; every
// state has its words; and no sum is worked out here (T38).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { STRINGS as strings } from "./page-strings.ts";
import { contractExample, contractExamples } from "./contract-examples.ts";
import {
  gapWords,
  openingGapWords,
  pickStatement,
  pickStatementPage,
  signedWords,
  STATEMENT_STATES,
  statementHref,
  statementsHref,
  statementWords,
} from "./statements.ts";

const NBSP = "\u00a0";
const example = (operation: string, name: string) => structuredClone(contractExample(operation, name));
const statement = (more: object = {}) => pickStatement({ ...example("getStudioStatement", "differs"), ...more });

interface Schema {
  readonly enum?: readonly string[];
  readonly properties?: Readonly<Record<string, Schema>>;
}
const doc = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve("@monbro/contracts/openapi.json"), "utf8"),
) as { readonly components: { readonly schemas: Readonly<Record<string, Schema>> } };

describe("the days compared", () => {
  it("keep what each came to and the days without their statement, and nothing else (T9, T56)", () => {
    const some = example("listStudioStatements", "some");
    some["items"] = (some["items"] as object[]).map((item) => ({ ...item, file: "s3://releves/1207.csv" }));
    const page = pickStatementPage(some);
    expect(page).toMatchObject({ missing: ["2026-12-05"], next: "c3RtXzEyMDQ", serverTime: "2026-12-08T10:00:00Z" });
    expect(page?.items[0]).toEqual({
      id: "stm_1207",
      simulated: true,
      day: "2026-12-07",
      receivedAt: "2026-12-08T05:50:00Z",
      state: "differs",
      lines: 14,
      same: 13,
      differences: 1,
      open: 1,
    });
    expect(pickStatementPage(example("listStudioStatements", "none"))).toMatchObject({ items: [], missing: [] });
    // A server of the version before says nothing of it.
    expect(pickStatementPage(example("listStudioStatements", "some"))?.unread).toEqual(new Map());
    expect(pickStatementPage(example("listStudioStatements", "unread"))).toMatchObject({
      missing: ["2026-12-05"],
      unread: new Map([["2026-12-05", "another_day"]]),
    });
  });

  it("are refused whole when one can't be read", () => {
    const first = (more: object) => {
      const page = example("listStudioStatements", "some");
      const [item, ...others] = page["items"] as object[];
      return pickStatementPage({ ...page, items: [{ ...item, ...more }, ...others] });
    };
    expect(first({})).not.toBeNull();
    for (const more of [
      { day: "7 décembre" },
      { day: "2026-12-07T00:00:00Z" },
      { state: "lost" },
      { lines: -1 },
      { lines: 1.5 },
      { open_differences: undefined },
      { received_at: "hier" },
    ]) {
      expect(first(more), JSON.stringify(more)).toBeNull();
    }
    const page = example("listStudioStatements", "some");
    for (const missing_days of [undefined, "2026-12-05", ["hier"]]) {
      expect(pickStatementPage({ ...page, missing_days })).toBeNull();
    }
    for (const unread_days of ["2026-12-05", [{ day: "2026-12-05" }], [{ day: "2026-12-05", why: "tired" }]]) {
      expect(pickStatementPage({ ...page, unread_days })).toBeNull();
    }
  });
});

describe("one day", () => {
  it("has both sides as the API gave them (T38)", () => {
    expect(statement({ file_url: "https://partenaire.example/1207.csv" })).toEqual({
      ...pickStatementPage(example("listStudioStatements", "some"))?.items[0],
      partner: { openingXof: 612_000, inXof: 96_000, outXof: 130_500, correctionsXof: 0, closingXof: 577_500 },
      ours: { openingXof: 612_000, inXof: 96_000, outXof: 130_000, correctionsXof: 0, closingXof: 578_000 },
      openingGapXof: 0,
      offStatementXof: null,
      gapXof: -500,
      toCoverXof: 0,
      serverTime: "2026-12-08T10:00:00Z",
    });
    // The day that began with less than the one before had ended with, which no line says.
    expect(pickStatement(example("getStudioStatement", "off_statement"))?.offStatementXof).toBe(-1_200);
    for (const [name, value] of Object.entries(contractExamples("getStudioStatement"))) {
      expect(pickStatement(value), name).not.toBeNull();
    }
  });

  it("is refused whole when a sum isn't whole F CFA, or what moved is below 0 (T32)", () => {
    const side = { opening_xof: 612_000, in_xof: 96_000, out_xof: 130_000, corrections_xof: -500, closing_xof: -1 };
    expect(statement({ ours: side })?.ours).toMatchObject({ correctionsXof: -500, closingXof: -1 });
    for (const more of [
      { ours: undefined },
      { ours: { ...side, in_xof: -1 } },
      { ours: { ...side, out_xof: 0.5 } },
      { partner: { ...side, closing_xof: "577500" } },
      { opening_gap_xof: undefined },
      { off_statement_xof: "-1200" },
      { gap_xof: null },
      { to_cover_xof: -500 },
      { server_time: undefined },
    ]) {
      expect(statement(more), JSON.stringify(more)).toBeNull();
    }
  });
});

describe("the words", () => {
  it("say every state the contract names", () => {
    expect([...(doc.components.schemas["StudioStatement"]?.properties?.["state"]?.enum ?? [])].sort()).toEqual(
      [...STATEMENT_STATES].sort(),
    );
    for (const state of STATEMENT_STATES) expect(statementWords({ state, open: 2 }), state).toMatch(/\p{L}/u);
    expect(statementWords({ state: "differs", open: 1 })).toBe(strings.statements.state.differsOne);
    expect(statementWords({ state: "differs", open: 3 })).toBe("3 différences à régler");
    expect(statementWords({ state: "agrees", open: 0 })).toBe("Tout concorde");
  });

  it("keep the sign of a sum below 0, and say how far two sums are apart without one", () => {
    expect(signedWords(-500)).toBe(`\u2212500${NBSP}F${NBSP}CFA`);
    expect(signedWords(0)).toBe(`0${NBSP}F${NBSP}CFA`);
    expect(gapWords(-500)).toBe(`500${NBSP}F${NBSP}CFA`);
  });

  it("say when what a day began with comes from the days before, and when only a part of it does", () => {
    const words = (more: object) => {
      const value = statement({ opening_gap_xof: -1_200, ...more });
      if (value === null) throw new Error("differs");
      return openingGapWords(value);
    };
    expect(words({})).toBe("Elle vient des jours d’avant.");
    // That very day's alone: its differences say it.
    expect(words({ off_statement_xof: -1_200 })).toBeNull();
    expect(words({ off_statement_xof: -700 })).toBe("Elle compte aussi ce qu’ont laissé les jours d’avant.");
  });

  it("give a day the address its list finds again", () => {
    expect(statementsHref()).toBe("/finances/releves");
    expect(statementHref("stm_1207", "c1")).toBe("/finances/releves/stm_1207?curseur=c1");
  });
});
