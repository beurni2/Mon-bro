// À traiter's queues (studio §5; spec §19): the overview's counts, in the specification's groups and
// order, each with its words and the one thing to do with it. A queue shows only to the roles that
// can list it and whose count it is, count included (studio §5.1: "avoid rendering hidden counts"); an empty one offers
// nothing to press, and a group whose queues are all hidden doesn't show. A queue Studio has no
// words for is left out rather than shown under a key. The cases' link opens every state: the API
// filters by one, and "not resolved" is three.
import type { OverviewBody } from "./api.ts";
import { allows, financeAlone, type StudioOperation, type StudioRole } from "./roles.ts";
import type { StringKey } from "./page-strings.ts";

type FinanceBody = NonNullable<OverviewBody["finance"]>;
/** The overview's `finance`: an older API leaves out a count it doesn't make. */
type Finance = Partial<FinanceBody> & Pick<FinanceBody, "simulated">;
/** The queues that come in the overview's `finance`: finance's own counts, one a list, and the one sum among them. */
const FINANCE_QUEUES = [
  "payments_to_check",
  "refunds_to_check",
  "payouts_to_send",
  "payouts_to_check",
  "differences_to_examine",
  "to_cover_xof",
  "money_cases",
] as const satisfies readonly (keyof Finance)[];
/** The queues counted in a field of their own: the reports of shops' own details (ADR-092), the reported Plans d'achat
 * (ADR-116), and the price drops held from a shop's followers (ADR-099). Absent for a role that reads none, and until the API counts them. */
const OWN_QUEUES = [
  "details_reports",
  "buying_plan_reports",
  "price_drops",
] as const satisfies readonly (keyof OverviewBody)[];
type Own = Partial<Pick<OverviewBody, (typeof OWN_QUEUES)[number]>>;
/** Every queue: the overview's `queues`, those counted apart, and finance's. */
type QueueName =
  OverviewBody["queues"][number]["queue"] | (typeof OWN_QUEUES)[number] | (typeof FINANCE_QUEUES)[number];

interface Queue {
  readonly href: string;
  readonly action: StringKey;
  /** The operation the queue's page lists with: only the roles that may call it see the queue. */
  readonly operation: StudioOperation;
  /** Whether its count is finance alone's, or everyone else's: they read different parts of that page (FQ71). */
  readonly financeAlone?: boolean;
}

/** Every queue the contract names: one it adds fails typecheck until it's here. */
const QUEUES: Readonly<Record<QueueName, Queue>> = {
  verifications: {
    href: "/boutiques?statut=submitted",
    action: "overview.examine",
    operation: "listStudioShops",
  },
  branch_checks: {
    href: "/boutiques/adresses",
    action: "overview.examine",
    operation: "listStudioBranchChecks",
  },
  catalog_proposals: {
    href: "/catalogue?statut=submitted",
    action: "overview.examine",
    operation: "listStudioCatalogSubmissions",
  },
  // Every case; finance's part of them is `money_cases`, below.
  support_cases: {
    href: "/assistance/dossiers",
    action: "overview.open",
    operation: "listStudioSupportCases",
    financeAlone: false,
  },
  intent_reports: {
    href: "/assistance/signalements/demandes",
    action: "overview.examine",
    operation: "listStudioIntentReports",
  },
  review_reports: {
    href: "/assistance/signalements/avis",
    action: "overview.examine",
    operation: "listStudioReviewReports",
  },
  message_reports: {
    href: "/assistance/signalements/messages",
    action: "overview.examine",
    operation: "listStudioMessageReports",
  },
  details_reports: {
    href: "/assistance/signalements/details",
    action: "overview.examine",
    operation: "listStudioDetailsReports",
  },
  buying_plan_reports: {
    href: "/assistance/signalements/plans-achat",
    action: "overview.examine",
    operation: "listStudioBuyingPlanReports",
  },
  price_drops: {
    href: "/assistance/marche/baisses-de-prix",
    action: "overview.examine",
    operation: "listStudioPriceDrops",
  },
  payments_to_check: {
    href: "/finances/paiements",
    action: "overview.examine",
    operation: "listStudioPaymentsToCheck",
  },
  refunds_to_check: {
    href: "/finances/remboursements",
    action: "overview.examine",
    operation: "listStudioRefunds",
  },
  payouts_to_send: {
    href: "/finances/versements",
    action: "overview.examine",
    operation: "listStudioPayouts",
  },
  payouts_to_check: {
    href: "/finances/versements?etat=a-verifier",
    action: "overview.examine",
    operation: "listStudioPayouts",
  },
  differences_to_examine: {
    href: "/finances/differences",
    action: "overview.examine",
    operation: "listStudioDifferences",
  },
  // Mon Bro's own to put at the partner (FQ149): a sum. S12's first page says how.
  to_cover_xof: {
    href: "/finances/releves",
    action: "overview.open",
    operation: "listStudioStatements",
  },
  money_cases: {
    href: "/assistance/dossiers",
    action: "overview.open",
    operation: "listStudioSupportCases",
    financeAlone: true,
  },
};

const GROUPS = [
  { key: "catalog", queues: ["verifications", "branch_checks", "catalog_proposals"] },
  {
    key: "assistance",
    queues: ["support_cases", "intent_reports", "review_reports", "message_reports", ...OWN_QUEUES],
  },
  { key: "finance", queues: FINANCE_QUEUES },
] as const satisfies readonly { readonly key: string; readonly queues: readonly QueueName[] }[];

export interface QueueRow {
  readonly queue: QueueName;
  readonly title: StringKey;
  /** What waits: how many, or how much for the one that's a sum. */
  readonly waiting: number;
  readonly isSum: boolean;
  /** What to do with it; null while nothing waits. */
  readonly link: { readonly href: string; readonly label: StringKey } | null;
}

export interface QueueGroup {
  readonly key: (typeof GROUPS)[number]["key"];
  readonly title: StringKey;
  readonly rows: readonly QueueRow[];
  /** Its money is the simulated partner's (T44). */
  readonly simulated: boolean;
}

/** The groups these roles can list, each with its queues; none when they can list no queue. */
export function workGroups(
  queues: readonly { readonly queue: string; readonly open: number }[],
  roles: readonly StudioRole[],
  /** Finance's counts; absent for a role that has no part in them, and until the API counts them. */
  finance?: Finance,
  own: Own = {},
): readonly QueueGroup[] {
  const counts = new Map(queues.map(({ queue, open }) => [queue, open]));
  for (const queue of FINANCE_QUEUES) {
    const waiting = finance?.[queue];
    if (waiting !== undefined) counts.set(queue, waiting);
  }
  for (const queue of OWN_QUEUES) {
    const waiting = own[queue];
    if (waiting !== undefined) counts.set(queue, waiting);
  }
  return GROUPS.flatMap(({ key, queues: names }) => {
    const rows = names.flatMap((queue): QueueRow[] => {
      const waiting = counts.get(queue);
      const { href, action, operation, financeAlone: whose } = QUEUES[queue];
      if (waiting === undefined || !allows(roles, operation)) return [];
      if (whose !== undefined && whose !== financeAlone(roles)) return [];
      const isSum = queue === "to_cover_xof";
      if (isSum && waiting === 0) return [];
      const link = waiting > 0 ? { href, label: action } : null;
      return [{ queue, title: `overview.queue.${queue}`, waiting, isSum, link }];
    });
    return rows.length === 0
      ? []
      : [
          {
            key,
            title: `overview.group.${key}` as const,
            rows,
            simulated: key === "finance" && finance?.simulated === true,
          },
        ];
  });
}
