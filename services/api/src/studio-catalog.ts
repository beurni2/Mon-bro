// Studio's review of proposed products, S02 (the contract's listStudioCatalogProposals,
// getStudioCatalogProposal and decideCatalogProposal; spec §6, §19, §26; ux §27; FQ33; T6, T9, T24,
// T54, T55; docs/plans/stage-1-catalog.md; since slice 2d, cat §6.1, §6.2, FQ54, FQ79 and
// docs/plans/stage-2-submissions.md).
//
// Admin reads the queue and a proposal, with its photos, its note and the variants it may duplicate,
// and decides it once, as one command (T54) whose write carries the audit and outbox events (T55):
// accept makes the variant as the shop wrote it, match points it at an active variant, reject says
// why, in words the shop reads. Variant merges are the stock ledger's PR. Since slice 2d a proposal is
// read with its exchanges, its duplicate group and what its decision registered, and Stage 1's accept
// registers it with the shop's consent (./consent.ts); ./submissions.ts decides through
// decideCatalogSubmission.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { holdsPhoneNumber } from "@monbro/domain/text";
import {
  branchRefOf,
  CATALOG_TEXT_MAX,
  correctedOf,
  currentOf,
  factsOf,
  finishPhotos,
  packOf,
  proposalExchanges,
  proposalPhotos,
  proposalRows,
  proposedOf,
  registrationOf,
  type ExchangeRow,
  type ProposalRow,
} from "./catalog.ts";
import { consentRegistration, lockProposal } from "./consent.ts";
import { holdGrants } from "./grants.ts";
import { familyAgrees, familyKeysStated } from "./catalog-checks.ts";
import { contentOf, entriesById } from "./catalog-entries.ts";
import { baseSize, fold, searchText, searchWords, variantLabel } from "./catalog-text.ts";
import { audit, idempotencyKey, outbox, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import type { PhotoFacts } from "./photos.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

/** How many possible duplicates a proposal shows. */
export const DUPLICATES_SHOWN = 5;

/**
 * The active variants a waiting proposal may duplicate, at most five: the one holding its equivalence
 * key first (or what the variant holding it was merged into, followed to an active one), then those
 * whose text has every word of the proposed product's name (as the search finds words), by how many
 * of its brand, its grade and its pack (count and size) they share, read from their equivalence keys,
 * then by label in French order, then by id. A decided proposal has none: it named its variant.
 */
export async function possibleDuplicates(
  tx: postgres.TransactionSql,
  row: ProposalRow,
): Promise<{ id: string; label: string }[]> {
  if (row.status !== "submitted") return [];
  const held = await tx<{ id: string; label: string }[]>`
    WITH RECURSIVE chain AS (
      SELECT v.id, v.label, v.status, v.merged_into FROM app.variant v WHERE v.equivalence_key = ${row.equivalence_key}
      UNION
      SELECT t.id, t.label, t.status, t.merged_into FROM app.variant t JOIN chain c ON t.id = c.merged_into
    )
    SELECT id, label FROM chain WHERE status = 'active'
  `;
  const pack = packOf(row);
  const brand = fold(row.brand ?? "");
  const grade = fold(row.grade ?? "");
  const size = pack.size === undefined ? "" : baseSize(pack.size);
  const ranked = await tx<{ id: string; label: string }[]>`
    SELECT v.id, v.label
    FROM app.variant v
    WHERE v.status = 'active' AND NOT (v.id = ANY(${held.map((variant) => variant.id)}))
      AND NOT EXISTS (
        SELECT 1 FROM unnest(${searchWords(row.product_name)}::text[]) w WHERE NOT app.starts_a_word(v.search_text, w))
    ORDER BY ((${brand} <> '' AND (v.equivalence_key::jsonb ->> 1) = ${brand})::int
              + (${grade} <> '' AND (v.equivalence_key::jsonb ->> 2) = ${grade})::int
              + ((v.equivalence_key::jsonb ->> 3) = ${String(pack.count)}
                 AND (v.equivalence_key::jsonb ->> 4) = ${size})::int) DESC,
             v.label COLLATE app.fr, v.id
    LIMIT ${DUPLICATES_SHOWN}
  `;
  return [...held, ...ranked].slice(0, DUPLICATES_SHOWN);
}

/**
 * While a proposal waits (for Studio or for its shop), the group's other waiting proposals: of its
 * category, with the same current equivalence key (cat §6.2: duplicates grouped for Studio alone).
 */
async function waitingGroup(
  tx: postgres.TransactionSql,
  row: ProposalRow,
): Promise<{ id: string; source: "shop"; branch: Record<string, unknown> }[]> {
  if (row.status !== "submitted" && row.status !== "needs_information") return [];
  const others = await proposalRows(
    tx,
    tx`p.id <> ${row.id} AND p.category_id = ${row.category_id} AND p.status IN ('submitted', 'needs_information')
       AND COALESCE((SELECT x.equivalence_key FROM app.catalog_proposal_exchange x
                     WHERE x.proposal_id = p.id AND x.equivalence_key IS NOT NULL
                     ORDER BY x.proposal_version DESC LIMIT 1), p.equivalence_key) = ${row.current_key}
       ORDER BY p.created_at, p.id`,
  );
  return others.map((other) => ({ id: other.id, source: "shop", branch: branchRefOf(other) }));
}

/** An exchange as Studio reads it: the operator and Studio's own note on a request, a correction on an answer. */
function studioExchangeOf(exchange: ExchangeRow): Record<string, unknown> {
  const corrected = correctedOf(exchange);
  return {
    kind: exchange.kind,
    message: exchange.message,
    ...(exchange.kind === "request" && exchange.reason !== null ? { reason: exchange.reason } : {}),
    ...(exchange.kind === "request"
      ? {
          by: {
            user_id: exchange.author_id,
            ...(exchange.author_name === null ? {} : { display_name: exchange.author_name }),
          },
        }
      : {}),
    ...(corrected === null ? {} : { corrected }),
    at: contractInstant(fromMicros(exchange.at_us) ?? 0n),
  };
}

/** A proposal as Studio reviews it (the contract's StudioCatalogProposal), its photos' URLs not signed yet. */
async function studioProposalOf(
  tx: postgres.TransactionSql,
  row: ProposalRow,
  photos: readonly PhotoFacts[],
  exchanges: readonly ExchangeRow[],
): Promise<Record<string, unknown>> {
  const decided = fromMicros(row.decided_us);
  const consented = fromMicros(row.consented_us);
  const current = currentOf(exchanges);
  const registration = registrationOf(row);
  return {
    id: row.id,
    merchant: { id: row.merchant_id, business_name: row.business_name },
    branch: branchRefOf(row),
    proposed: proposedOf(row),
    ...(row.note === null ? {} : { note: row.note }),
    photos: photos.map((photo) => ({ ...photo })),
    status: row.status,
    possible_duplicates: await possibleDuplicates(tx, row),
    created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
    ...(row.variant_id === null ? {} : { variant: { id: row.variant_id, label: row.variant_label } }),
    ...(row.reason === null ? {} : { reason: row.reason }),
    ...(decided === null ? {} : { decided_at: contractInstant(decided) }),
    ...(row.decided_by === null
      ? {}
      : {
          decided_by: {
            user_id: row.decided_by,
            ...(row.decider_name === null ? {} : { display_name: row.decider_name }),
          },
        }),
    version: row.version,
    condition: row.condition,
    ...(consented === null ? {} : { consented_at: contractInstant(consented) }),
    ...(current === null ? {} : { current }),
    exchanges: exchanges.map(studioExchangeOf),
    duplicates: await waitingGroup(tx, row),
    ...(row.as_described === null ? {} : { as_described: row.as_described }),
    ...(registration === null ? {} : { registration }),
  };
}

/** One proposal as Studio reviews it, or null when there's none. */
export async function studioProposal(
  tx: postgres.TransactionSql,
  proposalId: string,
): Promise<Record<string, unknown> | null> {
  const [row] = await proposalRows(tx, tx`p.id = ${proposalId}`);
  if (row === undefined) return null;
  const photos = (await proposalPhotos(tx, [proposalId])).get(proposalId) ?? [];
  const exchanges = (await proposalExchanges(tx, [proposalId])).get(proposalId) ?? [];
  return studioProposalOf(tx, row, photos, exchanges);
}

const CURSOR = /^([01])\.([A-Za-z0-9_-]{1,64})$/u;

/**
 * The queue (listStudioCatalogProposals): waiting for Studio first, then the decided ones, each part
 * oldest first, each tie by id; filtered by status. The cursor names the last item's place as the
 * page saw it, waiting or not, then its id, whose instant never changes: a decision between two pages
 * moves the item, never the place, so the next page starts where the last one ended.
 */
export async function listStudioCatalogProposals(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { status?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const status = query.status ?? null;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioCatalogProposals", now);
    if ("refusal" in actor) return actor;
    let after: { waiting: number; createdUs: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      const match = CURSOR.exec(query.cursor);
      if (match === null) return { invalid: "cursor" };
      const [, waiting = "0", id = ""] = match;
      const [from] = await tx<{ created_us: string }[]>`
        SELECT (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us
        FROM app.catalog_proposal WHERE id = ${id}
      `;
      if (!from) return { invalid: "cursor" };
      after = { waiting: Number(waiting), createdUs: from.created_us, id };
    }
    const rows = await proposalRows(
      tx,
      tx`(${status}::text IS NULL OR p.status = ${status})
         AND (${after === null}
              OR ((CASE WHEN p.status = 'submitted' THEN 0 ELSE 1 END),
                  (EXTRACT(EPOCH FROM p.created_at) * 1000000)::int8, p.id)
                 > (${after?.waiting ?? 0}::int, ${after?.createdUs ?? "0"}::int8, ${after?.id ?? ""}::text))
         ORDER BY (CASE WHEN p.status = 'submitted' THEN 0 ELSE 1 END), p.created_at, p.id
         LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const photos = await proposalPhotos(
      tx,
      shown.map((row) => row.id),
    );
    const exchanges = await proposalExchanges(
      tx,
      shown.map((row) => row.id),
    );
    const items: Record<string, unknown>[] = [];
    for (const row of shown) {
      items.push(await studioProposalOf(tx, row, photos.get(row.id) ?? [], exchanges.get(row.id) ?? []));
    }
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items,
        ...(last === undefined ? {} : { next_cursor: `${last.status === "submitted" ? "0" : "1"}.${last.id}` }),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const page = await finishPhotos(deps, (out) =>
    (Array.isArray(out["items"]) ? out["items"] : []).map((item) => (item as Record<string, unknown>)["photos"]),
  )(answer.page);
  return send(reply, 200, "studio", "StudioCatalogProposalPage", page);
}

const proposalPhotoLists = (answer: Record<string, unknown>) => [answer["photos"]];

export async function getStudioCatalogProposal(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { proposal_id: proposalId } = request.params as { proposal_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "getStudioCatalogProposal", now);
    if ("refusal" in actor) return actor;
    const proposal = await studioProposal(tx, proposalId);
    return proposal === null ? { refusal: "NOT_FOUND" as const } : { proposal };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const proposal = await finishPhotos(deps, proposalPhotoLists)(answer.proposal);
  return send(reply, 200, "studio", "StudioCatalogProposal", proposal);
}

type DecisionBody =
  | { readonly outcome: "accept"; readonly reason?: string }
  | { readonly outcome: "match"; readonly variant_id: string; readonly reason?: string }
  | { readonly outcome: "reject"; readonly reason: string };

const STATUS_AFTER = { accept: "accepted", match: "matched", reject: "rejected" } as const;

/**
 * The variant an accept makes, as the shop wrote it: its product found by the folded name in the
 * proposal's category, or made, so a name spelled another way joins the product it names (and the
 * label takes that product's name). Null when it can't be made, and the accept is refused: a variant
 * already holds the proposal's equivalence key, or an active one its label (found first, or made by
 * an accept committed meanwhile); or the label, with that product's name, would hold a phone number
 * (T13) or be longer than the catalog keeps. Studio matches it instead, or rejects it.
 */
async function acceptedVariant(
  tx: postgres.TransactionSql,
  row: ProposalRow,
  at: string,
): Promise<{ id: string; productId: string } | null> {
  const [held] = await tx`SELECT 1 FROM app.variant WHERE equivalence_key = ${row.equivalence_key}`;
  if (held !== undefined) return null;
  const nameKey = fold(row.product_name);
  const [made] = await tx<{ id: string; name: string }[]>`
    INSERT INTO app.product (id, category_id, name, name_key, created_at)
    VALUES (${newId("prd")}, ${row.category_id}, ${row.product_name}, ${nameKey}, ${at})
    ON CONFLICT (category_id, name_key) DO NOTHING
    RETURNING id, name
  `;
  const product =
    made ??
    (
      await tx<{ id: string; name: string }[]>`
        SELECT id, name FROM app.product WHERE category_id = ${row.category_id} AND name_key = ${nameKey}
      `
    )[0];
  if (product === undefined) throw new Error("studio-catalog: a product neither made nor found");
  const facts = {
    ...factsOf({ ...row, brand: row.brand ?? undefined, grade: row.grade ?? undefined, pack: packOf(row) }),
    productName: product.name,
  };
  const label = variantLabel(facts);
  if (holdsPhoneNumber(label) || label.length > CATALOG_TEXT_MAX) return null;
  const [variant] = await tx<{ id: string }[]>`
    INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value, size_unit,
                             specs, equivalence_key, search_text, status, version, created_at, updated_at)
    VALUES (${newId("var")}, ${product.id}, ${label}, ${row.brand}, ${row.grade}, ${row.pack_count},
            ${row.pack_container}, ${row.size_value}::numeric, ${row.size_unit}, ${tx.json(row.specs)},
            ${row.equivalence_key}, ${searchText(facts, label)}, 'active', 1, ${at}, ${at})
    ON CONFLICT DO NOTHING
    RETURNING id
  `;
  return variant === undefined ? null : { id: variant.id, productId: product.id };
}

/**
 * Whether the variant an accept adopted agrees with the family it joined, as a publication's checks
 * require of a variant (./catalog-checks.ts `family`, and the family's half of `required_attributes`):
 * the family not archived, and each value its published version states, and each key it requires of
 * its variants, stated by the variant. A family Stage 1's catalog carried over states and requires
 * nothing; one Studio published may (docs/plans/stage-2-catalog.md section 3.1). The schema's own
 * required attributes stay a carried-over variant's reading (section 2.3).
 */
async function agreesWithFamily(tx: postgres.TransactionSql, variantId: string, familyId: string): Promise<boolean> {
  const rows = await entriesById(tx, [variantId, familyId]);
  const variant = rows.get(variantId)?.published ?? null;
  const family = rows.get(familyId);
  if (variant === null || family === undefined)
    throw new Error("studio-catalog: an adopted variant or its family is gone");
  const facts = {
    published: family.published === null ? null : contentOf(family.published),
    archived: family.archived_us !== null,
  };
  const content = contentOf(variant);
  // A new variant never joins an archived family (cat §2.3: an archive stops new activity; FQ78).
  return !facts.archived && familyAgrees(content, facts) && familyKeysStated(content, facts);
}

/**
 * Decides a proposal waiting for Studio (decideCatalogProposal; S02), for admin: the proposal locked,
 * and a match's variant shared, so a merge can't take it meanwhile; then the clock, the policy and
 * the state (a decided proposal answers STATE_CONFLICT before anything about the body). A match names
 * an active variant, else NOT_FOUND naming `variant_id`; an accept of a key a variant holds, in a
 * category whose schema versions are all drafts, or into a family that's archived or states what the
 * variant doesn't (`agreesWithFamily`), answers INVALID_REQUEST naming `outcome`. An accepted variant
 * joins the catalog at once. Nothing is written on a refusal.
 */
export async function decideCatalogProposal(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { proposal_id: proposalId } = request.params as { proposal_id: string };
  const body = request.body as DecisionBody;
  const exists = async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, "decideCatalogProposal", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.catalog_proposal WHERE id = ${proposalId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy, then the proposal, so a guessed id learns nothing from the header (T7).
    const refused = await deps.sql.begin(exists);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId: "decideCatalogProposal",
    key,
    hash: requestHash(request.method, request.url, body),
    // The key reused on a proposal that doesn't exist answers as that proposal does (T7).
    mayReplay: exists,
  };
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const locked = await lockProposal(tx, proposalId);
      const [target] =
        body.outcome === "match"
          ? await tx<{ status: string }[]>`SELECT status FROM app.variant WHERE id = ${body.variant_id} FOR SHARE`
          : [];
      // An accept with the shop's consent registers the variant it makes (./consent.ts): the giver's
      // grants held before the clock. The accept's later locks (the family's entry, the category) and the
      // registration of a variant this command makes can't wait on anyone holding grants: no command
      // takes those and then a grant (a revocation locks its merchant, then grants), and no one else sees
      // the new variant before this commits.
      if (locked !== undefined && body.outcome === "accept" && locked.consented) {
        await holdGrants(tx, locked.proposer_id);
      }
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, "decideCatalogProposal", now);
      if ("refusal" in operator) return operator;
      if (!locked) return { refusal: "NOT_FOUND" };
      if (locked.status !== "submitted") return { refusal: "STATE_CONFLICT" };
      const at = pgInstant(now.epochMicroseconds);
      let variantId: string | null = null;
      if (body.outcome === "match") {
        if (target?.status !== "active") return { refusal: "NOT_FOUND", facts: { param: "variant_id" } };
        variantId = body.variant_id;
      } else if (body.outcome === "accept") {
        // Stage 1's accept makes the variant from Stage 1's description as first submitted: its name,
        // brand, grade, pack and specs, new. A proposal that says more since slice 2d (a model, a
        // barcode, the category's attributes, a used condition) or that the shop corrected is no longer
        // the product that variant would be: Studio approves it through decideCatalogSubmission, as the
        // variant it makes in the editor (cat §6.2; FQ79), so "as described" stays true.
        const [beyond] = await tx`
          SELECT 1 FROM app.catalog_proposal p
          WHERE p.id = ${proposalId}
            AND (p.model IS NOT NULL OR p.gtin IS NOT NULL OR p.attributes IS NOT NULL OR p.condition <> 'new'
                 OR EXISTS (SELECT 1 FROM app.catalog_proposal_exchange x
                            WHERE x.proposal_id = p.id AND x.product_name IS NOT NULL))
        `;
        if (beyond !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: "outcome" } };
        const [row] = await proposalRows(tx, tx`p.id = ${proposalId}`);
        if (row === undefined) throw new Error("studio-catalog: the proposal went missing under its lock");
        const made = await acceptedVariant(tx, row, at);
        if (made === null) return { refusal: "INVALID_REQUEST", facts: { param: "outcome" } };
        // The variant joins the catalog as a published variant of its product's family (ADR-044;
        // db/migrations/0015 `app.adopt_catalog_variant`), under the category's lock, as Studio's
        // schema saves take it (ADR-051): a category whose schema versions are all drafts refuses
        // (publish its schema first); one with none gets version 1 from its variants' specs. The
        // lock first, then the reads, in statements of their own, so they see what a save or a
        // publication committed while this waited. The family the variant joins (its product's entry,
        // when it has one) is shared first, so it isn't archived, or published again, meanwhile.
        await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${made.productId} FOR SHARE`;
        const [held] = await tx`SELECT 1 FROM app.category WHERE id = ${row.category_id} FOR NO KEY UPDATE`;
        if (held === undefined) throw new Error("studio-catalog: a proposal's category is gone");
        const [schemas] = await tx<{ versions: number; published: number; family: string; family_made: boolean }[]>`
          SELECT (SELECT count(*)::int FROM app.category_schema s WHERE s.category_id = v.category_id) AS versions,
                 (SELECT count(*)::int FROM app.category_schema s
                  WHERE s.category_id = v.category_id AND s.state = 'published') AS published,
                 v.product_id AS family,
                 EXISTS (SELECT 1 FROM app.catalog_entry e WHERE e.id = v.product_id) AS family_made
          FROM (SELECT p.category_id, x.product_id FROM app.variant x JOIN app.product p ON p.id = x.product_id
                WHERE x.id = ${made.id}) AS v
        `;
        if (schemas === undefined) throw new Error("studio-catalog: the accepted variant went missing");
        if (schemas.versions > 0 && schemas.published === 0) {
          return { refusal: "INVALID_REQUEST", facts: { param: "outcome" } };
        }
        await tx`SELECT app.adopt_catalog_variant(${made.id}, ${at}::timestamptz, ${operator.userId})`;
        if (!(await agreesWithFamily(tx, made.id, made.productId))) {
          return { refusal: "INVALID_REQUEST", facts: { param: "outcome" } };
        }
        variantId = made.id;
        // What the adoption published goes to the outbox as Studio's own publications do (T55): the
        // category's first schema version, when it made one; the family, when it was new; the variant.
        if (schemas.versions === 0) {
          const [category] = await tx<{ version: number }[]>`
            SELECT version FROM app.category WHERE id = ${row.category_id}
          `;
          if (category === undefined) throw new Error("studio-catalog: a proposal's category is gone");
          await outbox(tx, {
            type: "category_schema.published",
            aggregateType: "category",
            aggregateId: row.category_id,
            aggregateVersion: category.version,
            requestId: request.id,
            now,
            payload: { category_id: row.category_id, number: 1 },
          });
        }
        const published = schemas.family_made
          ? [{ id: made.id, kind: "variant" as const }]
          : [
              { id: schemas.family, kind: "family" as const },
              { id: made.id, kind: "variant" as const },
            ];
        for (const entry of published) {
          await outbox(tx, {
            type: "catalog_entry.published",
            aggregateType: "catalog_entry",
            aggregateId: entry.id,
            aggregateVersion: 1,
            requestId: request.id,
            now,
            payload: { entry_id: entry.id, kind: entry.kind, category_id: row.category_id, number: 1 },
          });
        }
      }
      // What the decision registered (slice 2d): an accept makes the variant as the shop wrote it, so it
      // counts as described (FQ79) and registers it with the consent; a match never counts as described
      // here, since Stage 1's match states nothing of the kind; a rejection registers nothing.
      const status = STATUS_AFTER[body.outcome];
      const reason = body.reason ?? null;
      const asDescribed = status === "rejected" ? null : status === "accepted";
      const made =
        variantId === null || asDescribed === null
          ? null
          : await consentRegistration(tx, locked, {
              variantId,
              asDescribed,
              operatorId: operator.userId,
              requestId: request.id,
              now,
            });
      await tx`
        UPDATE app.catalog_proposal
        SET status = ${status}, variant_id = ${variantId}, reason = ${reason}, decided_by = ${operator.userId},
            decided_at = ${at}, version = version + 1, as_described = ${asDescribed},
            registration = ${made?.outcome ?? null}, branch_product_id = ${made?.branchProductId ?? null}
        WHERE id = ${proposalId}
      `;
      await audit(tx, {
        actorId: operator.userId,
        action: `catalog.${body.outcome}`,
        targetType: "catalog_proposal",
        targetId: proposalId,
        reason,
        requestId: request.id,
        now,
      });
      await outbox(tx, {
        type: "catalog_proposal.decided",
        aggregateType: "catalog_proposal",
        aggregateId: proposalId,
        aggregateVersion: locked.version + 1,
        requestId: request.id,
        now,
        payload: {
          merchant_id: locked.merchant_id,
          branch_id: locked.branch_id,
          status,
          ...(variantId === null ? {} : { variant_id: variantId }),
          ...(made === null ? {} : { registration: made.outcome }),
          ...(made?.branchProductId == null ? {} : { registration_id: made.branchProductId }),
        },
      });
      const proposal = await studioProposal(tx, proposalId);
      if (proposal === null) throw new Error("studio-catalog: the proposal went missing under its lock");
      return { ok: { status: 201, audience: "studio", schema: "StudioCatalogProposal", value: proposal, now } };
    },
    finishPhotos(deps, proposalPhotoLists),
  );
}
