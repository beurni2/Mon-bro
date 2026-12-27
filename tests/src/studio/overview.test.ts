// S01's queues by role (the contract's getStudioOverview; spec §32; T6, T9; docs/plans/
// stage-2-overview-queues.md), over HTTP against Postgres as `monbro_app`: an operator learns how many cases
// wait only in the queues their role may list.
import { afterAll, describe, expect, it } from "vitest";
import { call, operator } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";

const kit = makeKit();
afterAll(() => kit.close());

/** Each queue's own list, which answers only the roles that may read it. */
const LISTS = {
  catalog_proposals: "catalog-submissions",
  verifications: "shops",
  branch_checks: "branch-checks",
  support_cases: "support-cases",
  intent_reports: "intent-reports",
  review_reports: "review-reports",
  message_reports: "message-reports",
} as const;
const QUEUES = Object.keys(LISTS) as (keyof typeof LISTS)[];

describe("getStudioOverview's queues", () => {
  it.each([
    ["admin", QUEUES],
    ["support", QUEUES.filter((queue) => queue !== "catalog_proposals")],
    ["finance", []],
  ] as const)("gives %s the queues that role may list, and no word of the others", async (role, expected) => {
    const { access } = await operator(kit, role);
    const answer = await call(kit, "GET", "/v1/studio/overview", access);
    expect(answer.statusCode, answer.body).toBe(200);
    const queues = answer.json<Json>()["queues"] as Json[];
    expect(queues.map(({ queue }) => queue)).toEqual(expected);
    for (const { open } of queues) expect(open).toEqual(expect.any(Number));
    // The same roles as each list itself, asked in turn.
    const listed: string[] = [];
    for (const queue of QUEUES) {
      const list = await call(kit, "GET", `/v1/studio/${LISTS[queue]}`, access);
      expect([200, 403]).toContain(list.statusCode);
      if (list.statusCode === 200) listed.push(queue);
    }
    // Finance lists the cases about money alone, and its own work counts them (../support/payment-cases.test.ts).
    expect(listed).toEqual(role === "finance" ? ["support_cases"] : expected);
  });

  it("gives an operator holding two roles what either may list", async () => {
    const { access, id } = await operator(kit, "finance");
    const [phone] = await kit.sql<
      { phone: string }[]
    >`SELECT phone_e164 AS phone FROM app.user_phone WHERE user_id = ${id}`;
    await kit.grant(phone?.phone ?? "", "support");
    const answer = (await call(kit, "GET", "/v1/studio/overview", access)).json<Json>();
    expect(answer["viewer_roles"]).toEqual(expect.arrayContaining(["finance", "support"]));
    // This environment has no payment partner, so finance has nothing to be told of (../money/payment-reads.test.ts).
    expect(answer).not.toHaveProperty("finance");
    expect((answer["queues"] as Json[]).map(({ queue }) => queue)).toEqual(
      QUEUES.filter((queue) => queue !== "catalog_proposals"),
    );
  });
});
