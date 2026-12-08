// The mock's answers Studio's smoke tests need and the contract's examples don't give
// (docs/plans/stage-1-web.md section 5): Prism serves each operation's static examples only, so the
// test front (e2e/api-front.ts) serves these under `example=web-<name>` in the Prefer header. The
// front still sends the request to Prism first, with `code=<status>`, so Prism checks the request
// against the contract as for any other; only an answer with the fixture's status is replaced.
// e2e/geography.spec.ts checks every fixture against its operation's answer schema in
// packages/contracts, so a fixture can't drift from the contract.
// The world is the contract's fixtures' (packages/contracts/src/fixtures/world.ts): Wednesday
// 2 December 2026 at 08:40, Ouagadougou and its four zones, synthetic names (T60).

export interface WebFixture {
  readonly operation: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly status: number;
  readonly body: unknown;
}

const SERVER_TIME = "2026-12-02T08:40:00Z";

const zone = (id: string, name: string, active: boolean, branch_count: number) => ({ id, name, active, branch_count });

const branch = (id: string, merchant_id: string, name: string, zoneId: string, zoneName: string) => ({
  id,
  merchant_id,
  name,
  zone: { id: zoneId, name: zoneName },
});

/** F26's Ouagadougou: four zones, six branches. */
const ouagaZones = (ouaga2000Active: boolean) => [
  zone("zone_gounghin", "Gounghin", true, 2),
  zone("zone_pissy", "Pissy", true, 2),
  zone("zone_patte_doie", "Patte d’Oie", true, 1),
  zone("zone_ouaga_2000", "Ouaga 2000", ouaga2000Active, 1),
];

const localities = (path: string) => ({ operation: "listStudioLocalities", method: "GET", path, status: 200 }) as const;
const preview = {
  operation: "previewGeographyChange",
  method: "POST",
  path: "/v1/studio/geography-previews",
  status: 200,
} as const;
const applied = {
  operation: "applyGeographyChange",
  method: "POST",
  path: "/v1/studio/geography-changes",
  status: 201,
} as const;
const overview = { operation: "getStudioOverview", method: "GET", path: "/v1/studio/overview", status: 200 } as const;

const ben = { user_id: "usr_founder", display_name: "Ben" };

const openOuagadougou = {
  id: "geo_open_ouagadougou",
  action: "activate_locality",
  target_id: "loc_ouagadougou",
  reason: "Ouverture du périmètre de démonstration.",
  by: ben,
  geography_version: 2,
  effective_at: "2026-12-02T09:05:00Z",
};

const overviewBody = (roles: readonly string[]) => ({
  viewer_roles: roles,
  localities: { active: 1, inactive: 1 },
  active_branches: 7,
  queues: [
    { queue: "catalog_proposals", open: 0 },
    { queue: "verifications", open: 0 },
  ],
  environment: "dev",
  server_time: SERVER_TIME,
});

export const WEB_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // S01 / Localités et zones, as F27 opens it: Ouagadougou not yet open, its zones ready.
  "web-ouagadougou-closed": {
    ...localities("/v1/studio/localities"),
    body: {
      geography_version: 1,
      items: [{ id: "loc_ouagadougou", name: "Ouagadougou", active: false, zones: ouagaZones(true) }],
    },
  },
  // F26 as F28 and F48 start from: Ouagadougou open, Ouaga 2000 not.
  "web-ouaga2000-closed": {
    ...localities("/v1/studio/localities"),
    body: {
      geography_version: 1,
      items: [{ id: "loc_ouagadougou", name: "Ouagadougou", active: true, zones: ouagaZones(false) }],
    },
  },
  "web-no-locality": { ...localities("/v1/studio/localities"), body: { geography_version: 1, items: [] } },
  // F27: opening Ouagadougou, counted as F27 counts it.
  "web-open-ouagadougou": {
    ...preview,
    body: {
      preview_id: "gpv_open_ouagadougou",
      action: "activate_locality",
      target_id: "loc_ouagadougou",
      impact: { branches: 6, buyers: 0, open_requests: 0 },
      affected_branches: [
        branch("br_boutique_a_gounghin", "mer_boutique_a", "Boutique A", "zone_gounghin", "Gounghin"),
        branch("br_maison_awa_gounghin", "mer_maison_awa", "Maison Awa", "zone_gounghin", "Gounghin"),
      ],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // F28: closing Ouagadougou.
  "web-close-ouagadougou": {
    ...preview,
    body: {
      preview_id: "gpv_close_ouagadougou",
      action: "deactivate_locality",
      target_id: "loc_ouagadougou",
      impact: { branches: 6, buyers: 2, open_requests: 0 },
      affected_branches: [],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // F48: opening Ouaga 2000, where Boutique Issa waits.
  "web-open-ouaga2000": {
    ...preview,
    body: {
      preview_id: "gpv_open_ouaga_2000",
      action: "activate_zone",
      target_id: "zone_ouaga_2000",
      impact: { branches: 1, buyers: 0, open_requests: 0 },
      affected_branches: [
        branch("br_boutique_issa_ouaga_2000", "mer_boutique_issa", "Boutique Issa", "zone_ouaga_2000", "Ouaga 2000"),
      ],
      geography_version: 1,
      expires_at: "2026-12-02T09:10:00Z",
      server_time: SERVER_TIME,
    },
  },
  // Closing Pissy, with two seconds left, and more branches than it names: "Aperçu périmé" comes
  // from the page's own count (T1).
  "web-close-pissy-soon": {
    ...preview,
    body: {
      preview_id: "gpv_close_pissy_soon",
      action: "archive_zone",
      target_id: "zone_pissy",
      impact: { branches: 3, buyers: 2, open_requests: 0 },
      affected_branches: [
        branch("br_alimentation_wend_pissy", "mer_alimentation_wend", "Alimentation Wend", "zone_pissy", "Pissy"),
      ],
      geography_version: 1,
      expires_at: "2026-12-02T08:40:02Z",
      server_time: SERVER_TIME,
    },
  },
  // F30: Ouagadougou opened.
  "web-opened-ouagadougou": { ...applied, body: openOuagadougou },
  "web-opened-ouaga2000": {
    ...applied,
    body: {
      id: "geo_open_ouaga_2000",
      action: "activate_zone",
      target_id: "zone_ouaga_2000",
      reason: "Ouverture de la zone de démonstration.",
      by: ben,
      geography_version: 2,
      effective_at: SERVER_TIME,
    },
  },
  // F31, with an older page behind it.
  "web-history": {
    operation: "listGeographyChanges",
    method: "GET",
    path: "/v1/studio/geography-changes",
    status: 200,
    body: {
      items: [
        openOuagadougou,
        {
          id: "geo_archive_pissy",
          action: "archive_zone",
          target_id: "zone_pissy",
          reason: "Démonstration du retrait d’une zone",
          by: { user_id: "usr_operator" },
          geography_version: 1,
          effective_at: "2026-12-01T17:00:00Z",
        },
      ],
      next_cursor: "page-2",
    },
  },
  // Studio's other roles (spec §32): support reads the geography; finance doesn't.
  "web-support": { ...overview, body: overviewBody(["support"]) },
  "web-finance": { ...overview, body: overviewBody(["finance"]) },
};
