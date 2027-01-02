// À traiter's queues (src/work.ts; studio §5): the specification's groups, order and words; a queue
// and its count only for the roles they are for; an action only while something waits; a queue
// Studio has no words for left out.
import { describe, expect, it } from "vitest";

import { t } from "./page-strings.ts";
import { workGroups } from "./work.ts";

const ALL = [
  "verifications",
  "branch_checks",
  "catalog_proposals",
  "support_cases",
  "intent_reports",
  "review_reports",
  "message_reports",
] as const;
const all = (open: number) => ALL.map((queue) => ({ queue, open }));

describe("workGroups", () => {
  it("groups the queues as the specification does, whatever the API's order, with its words", () => {
    const groups = workGroups([...all(1)].reverse(), ["admin"]);
    expect(groups.map((group) => [t(group.title), group.rows.map((row) => t(row.title))])).toEqual([
      ["Boutiques et catalogue", ["Boutiques à examiner", "Nouvelles adresses à examiner", "Catalogue à compléter"]],
      ["Assistance", ["Dossiers à résoudre", "Demandes signalées", "Avis signalés", "Messages signalés"]],
    ]);
  });

  it("offers one action per queue while something waits, and none otherwise", () => {
    const links = (open: number) =>
      workGroups(all(open), ["admin"]).flatMap((group) =>
        group.rows.map((row) => (row.link === null ? null : `${t(row.link.label)} ${row.link.href}`)),
      );
    expect(links(2)).toEqual([
      "Examiner /boutiques?statut=submitted",
      "Examiner /boutiques/adresses",
      "Examiner /catalogue?statut=submitted",
      "Ouvrir /assistance/dossiers",
      "Examiner /assistance/signalements/demandes",
      "Examiner /assistance/signalements/avis",
      "Examiner /assistance/signalements/messages",
    ]);
    expect(links(0)).toEqual([null, null, null, null, null, null, null]);
  });

  it("hides a queue and its count from the roles they aren't for", () => {
    const seen = (roles: Parameters<typeof workGroups>[1]) =>
      workGroups(all(7), roles).flatMap((group) => group.rows.map((row) => row.queue));
    // The catalog's submissions are Administration's alone (src/roles.ts).
    expect(seen(["support"])).toEqual([
      "verifications",
      "branch_checks",
      "support_cases",
      "intent_reports",
      "review_reports",
      "message_reports",
    ]);
    expect(seen(["finance"])).toEqual([]);
    expect(seen([])).toEqual([]);
    expect(seen(["finance", "admin"])).toEqual([...ALL]);
  });

  it("counts the reports of shops' own details after the messages', from their own field (ADR-092)", () => {
    const row = (roles: Parameters<typeof workGroups>[1], open?: number) =>
      workGroups(all(1), roles, undefined, open === undefined ? {} : { details_reports: open })
        .flatMap((group) => group.rows)
        .filter(({ queue }) => queue === "details_reports")
        .map(({ title, waiting, link }) => [t(title), waiting, link?.href ?? null]);
    expect(row(["support"], 3)).toEqual([["Détails de boutiques signalés", 3, "/assistance/signalements/details"]]);
    expect(row(["admin"], 0)).toEqual([["Détails de boutiques signalés", 0, null]]);
    // An API that doesn't count them yet, or a role that doesn't read them: nothing said.
    expect(row(["admin"])).toEqual([]);
    expect(row(["finance"], 3)).toEqual([]);
  });

  it("counts the reported Plans d'achat after them, to the roles that read their list (ADR-116)", () => {
    const rows = (roles: Parameters<typeof workGroups>[1]) =>
      workGroups(all(1), roles, undefined, { details_reports: 1, buying_plan_reports: 2, price_drops: 3 })
        .flatMap((group) => group.rows)
        .filter(
          ({ queue }) => queue === "details_reports" || queue === "buying_plan_reports" || queue === "price_drops",
        )
        .map(({ title, waiting, link }) => [t(title), waiting, link?.href]);
    expect(rows(["support"])).toEqual([
      ["Détails de boutiques signalés", 1, "/assistance/signalements/details"],
      ["Plans d’achat signalés", 2, "/assistance/signalements/plans-achat"],
      ["Baisses de prix à vérifier", 3, "/assistance/marche/baisses-de-prix"],
    ]);
    expect(rows(["finance"])).toEqual([]);
  });

  it("counts the price drops held from followers last in Assistance, for whoever reads their list (ADR-099, FQ121)", () => {
    const last = (roles: Parameters<typeof workGroups>[1], own: Parameters<typeof workGroups>[3]) =>
      workGroups(all(1), roles, undefined, own)
        .find(({ key }) => key === "assistance")
        ?.rows.at(-1);
    const row = last(["support"], { details_reports: 1, price_drops: 2 });
    expect([row && t(row.title), row?.waiting, row?.link?.href]).toEqual([
      "Baisses de prix à vérifier",
      2,
      "/assistance/marche/baisses-de-prix",
    ]);
    expect(last(["admin"], { details_reports: 1 })?.queue).toBe("details_reports");
    expect(last(["finance"], { price_drops: 2 })).toBeUndefined();
  });

  it("shows finance's payments, refunds, payouts, differences and cases in their own group, last, to the roles that read them (S07, S09 to S12)", () => {
    const finance = {
      payments_to_check: 3,
      refunds_to_check: 2,
      payouts_to_send: 2,
      payouts_to_check: 1,
      differences_to_examine: 3,
      money_cases: 2,
      simulated: true,
    };
    const shown = (roles: Parameters<typeof workGroups>[1], counts: Parameters<typeof workGroups>[2] = finance) =>
      workGroups(all(1), roles, counts).filter((group) => group.key === "finance");
    const line = (queue: string, waiting: number, href: string, label = "overview.examine") => ({
      queue,
      title: `overview.queue.${queue}`,
      waiting,
      isSum: false,
      link: { href, label },
    });
    const rows = [
      line("payments_to_check", 3, "/finances/paiements"),
      line("refunds_to_check", 2, "/finances/remboursements"),
      line("payouts_to_send", 2, "/finances/versements"),
      line("payouts_to_check", 1, "/finances/versements?etat=a-verifier"),
      line("differences_to_examine", 3, "/finances/differences"),
    ];
    const group = { key: "finance", title: "overview.group.finance", simulated: true };
    // The cases finance reads are its own line; an administrator's are all in « Dossiers à résoudre » (FQ71).
    const cases = line("money_cases", 2, "/assistance/dossiers", "overview.open");
    expect(shown(["finance"])).toEqual([{ ...group, rows: [...rows, cases] }]);
    for (const more of ["admin", "support"] as const) {
      expect(shown(["finance", more]), more).toEqual([{ ...group, rows }]);
    }
    expect(shown(["admin"])).toEqual([{ ...group, rows }]);
    expect(workGroups(all(1), ["admin"], finance).at(-1)?.key).toBe("finance");
    expect(workGroups([], ["finance"], finance)).toHaveLength(1);
    // What Mon Bro has to put at the partner is a sum, said in its title, between the differences and the cases (FQ149).
    const toCover = { ...line("to_cover_xof", 1_700, "/finances/releves", "overview.open"), isSum: true };
    expect(shown(["finance"], { ...finance, to_cover_xof: 1_700 })).toEqual([
      { ...group, rows: [...rows, toCover, cases] },
    ]);
    expect(shown(["finance"], { ...finance, to_cover_xof: 0 })).toEqual([{ ...group, rows: [...rows, cases] }]);
    expect(shown(["support"], { ...finance, to_cover_xof: 1_700 })).toEqual([]);
    // Support reads no payment, whatever the API sends; a count of none offers nothing to press.
    expect(shown(["support"])).toEqual([]);
    expect(shown(["finance"], { ...finance, payments_to_check: 0, simulated: false })).toMatchObject([
      {
        simulated: false,
        rows: [
          { waiting: 0, link: null },
          { waiting: 2 },
          { waiting: 2 },
          { waiting: 1 },
          { waiting: 3 },
          { waiting: 2 },
        ],
      },
    ]);
    // An API that doesn't count the differences or the cases (an administrator's are in « Dossiers à résoudre »): no
    // line for them, never a count of none that wasn't counted.
    const counted = {
      payments_to_check: 3,
      refunds_to_check: 2,
      payouts_to_send: 2,
      payouts_to_check: 1,
      simulated: true,
    };
    expect(shown(["finance"], counted)).toEqual([{ ...group, rows: rows.slice(0, 4) }]);
    // Until the API counts them, there's no group: never a count of none that wasn't counted.
    expect(workGroups(all(1), ["finance"])).toEqual([]);
  });

  it("leaves out a queue the API didn't count, one Studio has no words for, and an empty group", () => {
    const groups = workGroups(
      [
        { queue: "support_cases", open: 3 },
        { queue: "refunds", open: 4 },
      ],
      ["admin"],
    );
    expect(groups.map((group) => group.rows.map((row) => [row.queue, row.waiting]))).toEqual([[["support_cases", 3]]]);
  });
});
