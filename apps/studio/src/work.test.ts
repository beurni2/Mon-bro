// À traiter's queues (src/work.ts; studio §5): the specification's groups, order and words; a queue
// and its count only for the roles that can list it; an action only while something waits; a queue
// Studio has no words for left out.
import { describe, expect, it } from "vitest";

import { t } from "./strings.ts";
import { workGroups } from "./work.ts";

const ALL = [
  "verifications",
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
      ["Boutiques et catalogue", ["Boutiques à examiner", "Catalogue à compléter"]],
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
      "Examiner /catalogue?statut=submitted",
      "Ouvrir /assistance/dossiers",
      "Examiner /assistance/signalements/demandes",
      "Examiner /assistance/signalements/avis",
      "Examiner /assistance/signalements/messages",
    ]);
    expect(links(0)).toEqual([null, null, null, null, null, null]);
  });

  it("hides a queue and its count from the roles that can't list it", () => {
    const seen = (roles: Parameters<typeof workGroups>[1]) =>
      workGroups(all(7), roles).flatMap((group) => group.rows.map((row) => row.queue));
    // The catalog's submissions are Administration's alone (src/roles.ts).
    expect(seen(["support"])).toEqual([
      "verifications",
      "support_cases",
      "intent_reports",
      "review_reports",
      "message_reports",
    ]);
    expect(seen(["finance"])).toEqual([]);
    expect(seen([])).toEqual([]);
    expect(seen(["finance", "admin"])).toEqual([...ALL]);
  });

  it("shows finance's payments, refunds, payouts and differences in their own group, last, to the roles that read them (S09 to S12)", () => {
    const finance = {
      payments_to_check: 3,
      refunds_to_check: 2,
      payouts_to_send: 2,
      payouts_to_check: 1,
      differences_to_examine: 3,
      simulated: true,
    };
    const shown = (roles: Parameters<typeof workGroups>[1], counts: Parameters<typeof workGroups>[2] = finance) =>
      workGroups(all(1), roles, counts).filter((group) => group.key === "finance");
    for (const role of ["admin", "finance"] as const) {
      expect(shown([role])).toEqual([
        {
          key: "finance",
          title: "overview.group.finance",
          simulated: true,
          rows: [
            {
              queue: "payments_to_check",
              title: "overview.queue.payments_to_check",
              waiting: 3,
              link: { href: "/finances/paiements", label: "overview.examine" },
            },
            {
              queue: "refunds_to_check",
              title: "overview.queue.refunds_to_check",
              waiting: 2,
              link: { href: "/finances/remboursements", label: "overview.examine" },
            },
            {
              queue: "payouts_to_send",
              title: "overview.queue.payouts_to_send",
              waiting: 2,
              link: { href: "/finances/versements", label: "overview.examine" },
            },
            {
              queue: "payouts_to_check",
              title: "overview.queue.payouts_to_check",
              waiting: 1,
              link: { href: "/finances/versements?etat=a-verifier", label: "overview.examine" },
            },
            {
              queue: "differences_to_examine",
              title: "overview.queue.differences_to_examine",
              waiting: 3,
              link: { href: "/finances/differences", label: "overview.examine" },
            },
          ],
        },
      ]);
    }
    expect(workGroups(all(1), ["admin"], finance).at(-1)?.key).toBe("finance");
    expect(workGroups([], ["finance"], finance)).toHaveLength(1);
    // Support reads no payment, whatever the API sends; a count of none offers nothing to press.
    expect(shown(["support"])).toEqual([]);
    expect(shown(["finance"], { ...finance, payments_to_check: 0, simulated: false })).toMatchObject([
      {
        simulated: false,
        rows: [{ waiting: 0, link: null }, { waiting: 2 }, { waiting: 2 }, { waiting: 1 }, { waiting: 3 }],
      },
    ]);
    // An API that doesn't count the payouts or the differences yet: no line for them, never a count of none that wasn't counted.
    expect(shown(["finance"], { payments_to_check: 3, refunds_to_check: 2, simulated: true })).toMatchObject([
      { rows: [{ queue: "payments_to_check" }, { queue: "refunds_to_check" }] },
    ]);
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
