// The geography's and the catalog's public reads (the contract's listLocalities, listZones and
// listCategories; spec §2, §28; ux §04; B03; T17, T19): what anyone, a guest included, chooses
// from. They say nothing about anyone, so they need no session and carry no time; each is read in
// one statement, so the zones and the geography's version come from one snapshot.
//
// A zone is open when it and its locality are active (Studio's switches, ./studio-geography.ts):
// closing a locality leaves its zones' own state, so reopening it brings them back as they were.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";

const LOCALITY = { country_code: "BF", time_zone: "Africa/Ouagadougou" } as const;

export async function listLocalities(deps: Deps, _request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const rows = await deps.sql.begin(
    (tx) => tx<{ id: string; name: string; active: boolean }[]>`
      SELECT id, name, active FROM app.locality ORDER BY active DESC, name COLLATE app.fr, id
    `,
  );
  return send(reply, 200, "everyone", "LocalityList", {
    items: rows.map((row) => ({ id: row.id, name: row.name, ...LOCALITY, active: row.active })),
  });
}

/** The geography's version: the last change's, or 1 before any (db/migrations/0005). */
export async function geographyVersion(tx: postgres.TransactionSql): Promise<number> {
  const [row] = await tx<{ version: number }[]>`
    SELECT COALESCE(max(geography_version), 1)::int AS version FROM app.geography_change
  `;
  return row?.version ?? 1;
}

export async function listZones(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const localityId = (request.query as { locality_id: string }).locality_id;
  const rows = await deps.sql.begin(
    (tx) => tx<{ version: number; open: boolean | null; zone_id: string | null; zone_name: string | null }[]>`
      SELECT (SELECT COALESCE(max(geography_version), 1)::int FROM app.geography_change) AS version,
             l.active AS open, z.id AS zone_id, z.name AS zone_name
      FROM (SELECT 1) AS one
      LEFT JOIN app.locality l ON l.id = ${localityId}
      LEFT JOIN app.zone z ON z.locality_id = l.id AND z.active AND l.active
      ORDER BY z.name COLLATE app.fr, z.id
    `,
  );
  const first = rows[0];
  if (!first || first.open !== true) return problem(reply, "LOCALITY_NOT_ACTIVE", { param: "locality_id" });
  return send(reply, 200, "everyone", "ZoneList", {
    locality_id: localityId,
    geography_version: first.version,
    items: rows.flatMap((row) =>
      row.zone_id === null ? [] : [{ id: row.zone_id, locality_id: localityId, name: row.zone_name }],
    ),
  });
}

/** The categories offered: each active under active ones (app.category_offered: a subcategory of a closed category isn't offered, at any depth), parents first. */
export async function listCategories(deps: Deps, _request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const rows = await deps.sql.begin(
    (tx) => tx<{ id: string; name: string; parent_id: string | null }[]>`
      SELECT c.id, c.name, c.parent_id
      FROM app.category c
      WHERE app.category_offered(c.id)
      ORDER BY c.depth, c.name COLLATE app.fr, c.id
    `,
  );
  return send(reply, 200, "everyone", "CategoryList", {
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      ...(row.parent_id === null ? {} : { parent_id: row.parent_id }),
    })),
  });
}
