// S01 / Bureau's tiles (F47; ux §19): one per queue the overview counts, in F47's order, each with its
// words and, while cases wait and the viewer's roles may read its queue, the link to it. Slice 8's
// contract (api PR #180) added four queues: support cases not resolved; reported requests, reviews
// and messages not decided. A queue Studio has no words for is left out rather than shown under a
// key. Each of the six has its page now (S04's messages since PR #192, S05's requests since PR #194).
// The cases' link opens S04 / Dossiers on every state: the contract filters by one state, and "not
// resolved" is three.
import type { OverviewBody } from "./api.ts";
import { allows, type StudioOperation, type StudioRole } from "./roles.ts";
import type { StringKey } from "./strings.ts";

/** F47's order: the shops to examine, the catalogue, then S04's cases and S05's and S04's reports. */
export const QUEUES = [
  "verifications",
  "catalog_proposals",
  "support_cases",
  "intent_reports",
  "review_reports",
  "message_reports",
] as const;
export type QueueName = (typeof QUEUES)[number];

type Assert<T extends true> = T;
/** Every queue the contract names has its words here: a queue the contract adds fails typecheck
 * until it does (the tiles still leave out one an older Studio meets at run time). */
export type EveryQueueNamed = Assert<[OverviewBody["queues"][number]["queue"]] extends [QueueName] ? true : false>;

interface QueueLink {
  readonly href: string;
  readonly label: StringKey;
  /** The operation the queue's page lists with: its link shows only to the roles that may call it. */
  readonly operation: StudioOperation;
}

const LINKS: Readonly<Partial<Record<QueueName, QueueLink>>> = {
  verifications: {
    href: "/boutiques?statut=submitted",
    label: "overview.reviewShops",
    operation: "listStudioVerifications",
  },
  catalog_proposals: {
    href: "/catalogue?statut=submitted",
    label: "overview.reviewCatalog",
    operation: "listStudioCatalogSubmissions",
  },
  support_cases: { href: "/litiges/dossiers", label: "overview.reviewCases", operation: "listStudioSupportCases" },
  intent_reports: { href: "/demandes", label: "overview.reviewRequests", operation: "listStudioIntentReports" },
  review_reports: { href: "/litiges/avis", label: "overview.reviewReviews", operation: "listStudioReviewReports" },
  message_reports: {
    href: "/litiges/messages",
    label: "overview.reviewMessages",
    operation: "listStudioMessageReports",
  },
};

export interface QueueTile {
  readonly queue: QueueName;
  readonly title: StringKey;
  readonly open: number;
  readonly link: { readonly href: string; readonly label: StringKey } | null;
}

const isQueue = (queue: string): queue is QueueName => (QUEUES as readonly string[]).includes(queue);

/** The overview's tiles, in F47's order. */
export function queueTiles(
  queues: readonly { readonly queue: string; readonly open: number }[],
  roles: readonly StudioRole[],
): QueueTile[] {
  return queues
    .flatMap(({ queue, open }) => (isQueue(queue) ? [{ queue, open }] : []))
    .sort((a, b) => QUEUES.indexOf(a.queue) - QUEUES.indexOf(b.queue))
    .map(({ queue, open }) => {
      const link = LINKS[queue];
      return {
        queue,
        title: `overview.queue.${queue}` as const,
        open,
        link:
          link !== undefined && open > 0 && allows(roles, link.operation)
            ? { href: link.href, label: link.label }
            : null,
      };
    });
}
