// S01 / Bureau's tiles (src/overview.ts): F47's order, every queue the API may count named in
// strings/studio.json, a link only while cases wait and only for the roles that may read the queue,
// no link for the queues whose page isn't built, and a queue Studio has no words for left out.
import { describe, expect, it } from "vitest";

import { QUEUES, queueTiles } from "./overview.ts";
import { t } from "./strings.ts";

const all = (open: number) => QUEUES.map((queue) => ({ queue, open }));

describe("queueTiles", () => {
  it("puts the tiles in F47's order, whatever the API's", () => {
    const tiles = queueTiles([...all(1)].reverse(), ["admin"]);
    expect(tiles.map((tile) => tile.queue)).toEqual([
      "verifications",
      "catalog_proposals",
      "support_cases",
      "intent_reports",
      "review_reports",
      "message_reports",
    ]);
  });

  it("names every queue, slice 8's four included", () => {
    expect(queueTiles(all(0), ["admin"]).map((tile) => t(tile.title))).toEqual([
      "Boutiques à examiner",
      "Catalogue à compléter",
      "Dossiers à résoudre",
      "Demandes signalées",
      "Avis signalés",
      "Messages signalés",
    ]);
  });

  it("links each built queue while cases wait, and only then", () => {
    const links = Object.fromEntries(queueTiles(all(2), ["admin"]).map((tile) => [tile.queue, tile.link]));
    expect(links).toEqual({
      verifications: { href: "/boutiques?statut=submitted", label: "overview.reviewShops" },
      catalog_proposals: { href: "/catalogue?statut=submitted", label: "overview.reviewCatalog" },
      support_cases: { href: "/litiges/dossiers", label: "overview.reviewCases" },
      intent_reports: { href: "/demandes", label: "overview.reviewRequests" },
      review_reports: { href: "/litiges/avis", label: "overview.reviewReviews" },
      message_reports: { href: "/litiges/messages", label: "overview.reviewMessages" },
    });
    expect(t("overview.reviewCases")).toBe("Traiter les dossiers d’assistance");
    expect(t("overview.reviewReviews")).toBe("Examiner les avis");
    expect(t("overview.reviewRequests")).toBe("Examiner les demandes");
    expect(t("overview.reviewMessages")).toBe("Examiner les messages");
    expect(queueTiles(all(0), ["admin"]).map((tile) => tile.link)).toEqual(QUEUES.map(() => null));
  });

  it("links a queue only for the roles that may read it", () => {
    const linked = (roles: Parameters<typeof queueTiles>[1]) =>
      queueTiles(all(1), roles)
        .filter((tile) => tile.link !== null)
        .map((tile) => tile.queue);
    // The catalogue's submissions are Administration's alone (src/roles.ts).
    expect(linked(["support"])).toEqual([
      "verifications",
      "support_cases",
      "intent_reports",
      "review_reports",
      "message_reports",
    ]);
    expect(linked(["finance"])).toEqual([]);
    expect(linked([])).toEqual([]);
  });

  it("says whom a queue with cases waiting is reserved to, when the viewer's roles may not read it (R01)", () => {
    const reserved = (open: number, roles: Parameters<typeof queueTiles>[1]) =>
      Object.fromEntries(
        queueTiles(all(open), roles).flatMap((tile) =>
          tile.reserved === null ? [] : [[tile.queue, t(tile.reserved)] as const],
        ),
      );
    expect(reserved(2, ["admin"])).toEqual({});
    expect(reserved(2, ["support"])).toEqual({ catalog_proposals: "Accès réservé à l’Administration" });
    expect(reserved(2, ["finance"])).toEqual({
      verifications: "Accès réservé à l’Administration et au Support",
      catalog_proposals: "Accès réservé à l’Administration",
      support_cases: "Accès réservé à l’Administration et au Support",
      intent_reports: "Accès réservé à l’Administration et au Support",
      review_reports: "Accès réservé à l’Administration et au Support",
      message_reports: "Accès réservé à l’Administration et au Support",
    });
    // An empty queue says there's nothing to handle, and nothing else.
    expect(reserved(0, ["finance"])).toEqual({});
  });

  it("gives each queue its pictogram, its destination's in the rail (F01)", () => {
    expect(queueTiles(all(1), ["admin"]).map((tile) => tile.icon)).toEqual([
      "shops",
      "catalog",
      "disputes",
      "requests",
      "receipt",
      "document",
    ]);
  });

  it("leaves out a queue Studio has no words for, and keeps the count of the others", () => {
    const tiles = queueTiles(
      [
        { queue: "payouts_held", open: 3 },
        { queue: "verifications", open: 4 },
      ],
      ["admin"],
    );
    expect(tiles).toEqual([
      {
        queue: "verifications",
        title: "overview.queue.verifications",
        icon: "shops",
        open: 4,
        link: { href: "/boutiques?statut=submitted", label: "overview.reviewShops" },
        reserved: null,
      },
    ]);
  });
});
