// S04's reported messages (src/message-reports.ts): the fields the queue and a report pick from the
// contract's answers and nothing more (T9; spec §19: the message as it was, by side, never a name or
// the thread), the filter an address carries, and the words. The answers are the contract's own
// examples (packages/contracts src/fixtures/support.ts), so a change there shows here.
import { describe, expect, it } from "vitest";

import { contractExample as example } from "./contract-examples.ts";
import {
  authorWords,
  cursorIn,
  messageApiQuery,
  messageFilterOf,
  messageQueueHref,
  messageReportHref,
  messageOutcomeWords,
  pickMessageReport,
  pickMessageReportPage,
  reporterWords,
  type MessageReport,
} from "./message-reports.ts";

const SENTINEL = "SENTINEL_NE_DOIT_PAS_PARAITRE";

const page = (): Record<string, unknown> => ({ ...(example("listStudioMessageReports", "one") as object) });
const open = (): Record<string, unknown> => ({
  ...((page()["items"] as readonly Record<string, unknown>[])[0] as object),
});
const hidden = (): Record<string, unknown> => ({ ...(example("decideStudioMessageReport", "hidden") as object) });
const picked = (value: unknown): MessageReport => {
  const report = pickMessageReport(value);
  if (report === null) throw new Error("the example should be read");
  return report;
};

describe("a reported message", () => {
  it("reads the contract's open report: the message as it was, its sides, the branch, the report", () => {
    expect(picked(open())).toEqual({
      id: "rpt_msg_awa_r",
      state: "open",
      messageId: "msg_tv43_r_awa_2",
      branch: { id: expect.any(String) as string, name: "Maison Awa · Gounghin" },
      author: "buyer",
      body: "Vos prix sont du vol, vous êtes des escrocs.",
      sentAt: open()["sent_at"],
      reportedBy: "branch",
      reason: "abusive",
      note: "Insultes envers la boutique.",
      receivedAt: open()["received_at"],
      decision: null,
    });
  });

  it("reads a decided report's decision: the outcome, its reason, who and when", () => {
    const report = picked(hidden());
    expect(report.state).toBe("decided");
    expect(report.decision).toMatchObject({ outcome: "hidden", reason: "Propos injurieux envers la boutique." });
  });

  it("keeps the thread's id, and any field the contract adds, on Studio's server (T9)", () => {
    const planted = { ...open(), thread: SENTINEL, buyer_name: SENTINEL, phone: SENTINEL };
    const report = picked(planted);
    expect(JSON.stringify(report)).not.toContain(SENTINEL);
    expect(JSON.stringify(report)).not.toContain(String(open()["thread_id"]));
    expect(
      JSON.stringify(picked({ ...open(), branch: { ...(open()["branch"] as object), phone: SENTINEL } })),
    ).not.toContain(SENTINEL);
  });

  it("refuses a report Studio wouldn't read: a side, a reason or a state unknown, a body missing, a decision out of step", () => {
    for (const broken of [
      { ...open(), author: "operator" },
      { ...open(), reported_by: "studio" },
      { ...open(), reason: "rude" },
      { ...open(), state: "closed" },
      { ...open(), body: "" },
      { ...open(), body: 12 },
      { ...open(), sent_at: "yesterday" },
      { ...open(), note: "" },
      { ...open(), state: "decided" },
      { ...hidden(), state: "open" },
    ]) {
      expect(pickMessageReport(broken)).toBeNull();
    }
  });

  it("reads the queue's page with its cursor and time, and refuses one with a report it can't read", () => {
    expect(pickMessageReportPage(page())).toMatchObject({ next: null, serverTime: "2026-12-02T10:00:00Z" });
    expect(pickMessageReportPage({ ...page(), next_cursor: "page-2" })?.next).toBe("page-2");
    expect(pickMessageReportPage({ ...page(), next_cursor: "" })).toBeNull();
    expect(pickMessageReportPage({ ...page(), items: [{ ...open(), author: "nobody" }] })).toBeNull();
    expect(pickMessageReportPage(example("listStudioMessageReports", "empty"))?.items).toEqual([]);
  });
});

describe("the queue's filter", () => {
  it("opens on the reports to examine, and carries decided and every one in the address", () => {
    expect(messageFilterOf({})).toBe("open");
    expect(messageFilterOf({ etat: "decided" })).toBe("decided");
    expect(messageFilterOf({ etat: "tous" })).toBe("all");
    expect(messageFilterOf({ etat: ["decided", "tous"] })).toBe("open");
    expect(messageQueueHref("open")).toBe("/assistance/signalements/messages");
    expect(messageQueueHref("decided")).toBe("/assistance/signalements/messages?etat=decided");
    expect(messageQueueHref("all", "page-2")).toBe("/assistance/signalements/messages?etat=tous&curseur=page-2");
  });

  it("goes with a report's address, the page too, and reads only a cursor the contract could give", () => {
    expect(messageReportHref("rpt_1", "all", "page-2")).toBe(
      "/assistance/signalements/messages/rpt_1?etat=tous&curseur=page-2",
    );
    expect(messageReportHref("rpt/1", "open", null)).toBe("/assistance/signalements/messages/rpt%2F1");
    expect(cursorIn({ curseur: "page-2" })).toBe("page-2");
    for (const curseur of ["", "x".repeat(513), ["a", "b"], undefined]) expect(cursorIn({ curseur })).toBeNull();
  });

  it("asks the API by state, with no state for every one, and the cursor as it came", () => {
    expect(messageApiQuery("open", null).toString()).toBe("state=open");
    expect(messageApiQuery("all", "page-2").toString()).toBe("cursor=page-2");
  });
});

describe("the words", () => {
  it("say the sides, never a person, and the outcome for a message", () => {
    expect(authorWords("buyer")).toBe("Écrit par l’acheteur");
    expect(authorWords("branch")).toBe("Écrit par la boutique");
    expect(reporterWords("buyer")).toBe("Signalé par l’acheteur");
    expect(reporterWords("branch")).toBe("Signalé par la boutique");
    expect(messageOutcomeWords("kept")).toBe("Message conservé");
    expect(messageOutcomeWords("hidden")).toBe("Message masqué");
  });
});
