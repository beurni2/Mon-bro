// A shop's audience (the contract's recordStorefrontVisit and getShopAudience; « Mon audience »; ADR-099, FQ163; T1, T4,
// T6, T7, T9, T16, T20, T24, T73; docs/plans/stage-6-boutiques.md section "The rules of the audience"): how many follow a
// branch, and how many times its page, or one of its products, was opened this month. Totals alone: nothing can say who,
// from where or which product, because nothing of it is kept. No order anywhere is made from them (T73).

import type { FastifyReply, FastifyRequest } from "fastify";
import { problem } from "./answers.ts";
import { authenticate } from "./auth/sessions.ts";
import { worksAt } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import { allowed, branchFacts } from "./pro.ts";
import { send } from "./respond.ts";
import { publicBranch } from "./storefront.ts";
import { contractInstant, dayOf } from "./time/instants.ts";

/**
 * One more opening of a published shop's page, or of one of its products, in its branch's day (recordStorefrontVisit).
 * Anyone, signed in or not: the operation is public, and a token only says whether this is someone who works for the
 * shop, who gets the same answer and isn't counted. One that isn't live any more answers UNAUTHENTICATED, as it does for a
 * shop's recording, so the app renews its session and sends it again: its people would be counted otherwise. An unknown or
 * unpublished `public_id` is NOT_FOUND (T7). The day's row is written last, after the branch it belongs to (T24).
 */
export async function recordStorefrontVisit(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { public_id: publicId } = request.params as { public_id: string };
  const { opened } = request.body as { opened: "page" | "product" };
  const token = request.headers.authorization;
  const session = token === undefined ? null : await authenticate(deps, token);
  if (token !== undefined && session === null) return problem(reply, "UNAUTHENTICATED");
  const found = await deps.sql.begin(async (tx) => {
    const shop = await publicBranch(deps, tx, request, publicId);
    if ("refusal" in shop) return shop;
    const now = await deps.clock.sample(tx);
    if (session?.actor.kind === "person" && worksAt(session.actor.grants, shop.merchantId, now)) return shop;
    const [visits, views] = opened === "page" ? [1, 0] : [0, 1];
    await tx`
      INSERT INTO app.storefront_day AS d (branch_id, day, visits, product_views)
      VALUES (${shop.branchId}, ${dayOf(now.epochMicroseconds)}, ${visits}, ${views})
      ON CONFLICT (branch_id, day)
      DO UPDATE SET visits = d.visits + excluded.visits, product_views = d.product_views + excluded.product_views`;
    return shop;
  });
  if ("refusal" in found) return problem(reply, found.refusal);
  return reply.code(204).send();
}

/**
 * What a branch's owner or manager reads of its audience (getShopAudience): how many follow it now, how many of those
 * since the month started in Ouagadougou, and the month's visits and products opened (T4). Any other caller is answered as
 * for a branch that isn't there, or isn't theirs.
 */
export async function getShopAudience(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const branch = await branchFacts(tx, branchId);
    if (branch === null) return { refusal: "NOT_FOUND" as const };
    const who = await allowed(deps, tx, request, { action: "branch.manage", branch }, false);
    if ("refusal" in who) return who;
    const now = who.now.epochMicroseconds;
    // The month's first day, and its first instant there (./time/instants.ts `dayOf`).
    const first = `${dayOf(now).slice(0, 7)}-01`;
    const since = `${first}T00:00:00.000Z`;
    const [followed] = await tx<{ followers: number; new_followers: number }[]>`
      SELECT count(*)::int4 AS followers, count(*) FILTER (WHERE saved_at >= ${since})::int4 AS new_followers
      FROM app.favourite WHERE branch_id = ${branchId}`;
    const [opened] = await tx<{ visits: number; product_views: number }[]>`
      SELECT COALESCE(sum(visits), 0)::int4 AS visits, COALESCE(sum(product_views), 0)::int4 AS product_views
      FROM app.storefront_day WHERE branch_id = ${branchId} AND day >= ${first}`;
    return { audience: { ...followed, ...opened, since, server_time: contractInstant(now) } };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "branch", "ShopAudience", answer.audience);
}
