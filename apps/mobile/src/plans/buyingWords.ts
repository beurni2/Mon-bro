// Plans d'achat in the buyer's words (tu; what a product must be and who started it, which src/pro/wantedWords.ts reads too, address nobody): docs/plans/stage-7-app.md, section 3; ux §09; spec §7, §29.
// - « Prix souhaité » is always said as that: nobody sells at it (T28, T29). « Acheteurs intéressés » are people, and
//   « pièces réservées » are a shop's offer's: never one figure.
// - Every count is the server's (T12). Nothing says who joined, but that the reader did.
// - Past its last moment by the server's clock a plan is closed, whatever the copy on the phone says (T1). Its shops'
//   offers go on by themselves (P06).
// - Why an open one takes nobody is never said (T9).
// - A shop's offer says what « Les bons plans » says of it (src/plans/planWords.ts), and « Tu participes » once the partner
//   has confirmed it (T34).
import { formatDay, formatFullDateTime } from "@monbro/domain/format";

import type { MyWanted, Proposal, TheirWanted, WantedCard, WantedDetail, WantedRole } from "../api/buyingPlans.ts";
import type { TheirPlan } from "../api/plans.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import type { Place } from "../prefs/guest.ts";
import { zonesText } from "../daily/dayWords.ts";
import { conditionWord, type Said } from "../requests/matchWords.ts";
import { statedWords } from "../requests/terms.ts";
import { entryLine } from "../requests/termWords.ts";
import {
  lastDay,
  planLineOf,
  priceSaid,
  priceSpoken,
  stageAt,
  type PlanStatus,
  type PriceView,
  type ProgressView,
} from "./planWords.ts";

/** At the server's time `now` (milliseconds). */
export const wantedStage = ({ state, endsAt }: Pick<WantedCard, "state" | "endsAt">, now: number) =>
  state === "open" && now >= Date.parse(endsAt) ? "closed" : state;

export const conditionSaid = (condition: WantedCard["condition"]) =>
  condition === "either" ? tb("buying.either") : conditionWord(condition);

const boundSaid = ({ bound, ...one }: WantedDetail): WantedDetail =>
  bound === undefined
    ? one
    : { ...one, display: tb(bound === "at_least" ? "publish.atLeast" : "publish.atMost", { value: one.display }) };

/** « Neuf · Hisense · Wi-Fi »: what it must be, without what its title says. A family's brand isn't asked. */
export const termsSaid = ({ entry, details, condition }: Pick<WantedCard, "entry" | "details" | "condition">) =>
  [
    conditionSaid(condition),
    ...(entry.kind === "variant" ? [entryLine(entry)] : []),
    ...statedWords(entry.title, details.map(boundSaid)),
  ]
    .filter(Boolean)
    .join(" · ");

export const bySaid = (creator: string | null) =>
  creator === null ? tb("buying.byBuyer") : tb("buying.by", { name: creator });
const interestedSaid = (count: number) =>
  count === 1 ? tb("buying.interestedOne") : tb("buying.interested", { count });
const proposalsSaid = (count: number) =>
  count === 0 ? tb("buying.noProposals") : count === 1 ? tb("buying.proposalsOne") : tb("buying.proposals", { count });
const roleSaid = (role: WantedRole | null) => role && tb(role === "creator" ? "buying.mine" : "buying.joined");

const spokenOf = (parts: readonly (string | null | undefined | false)[]) =>
  parts
    .filter((one): one is string => Boolean(one))
    .map((one) => one.replace(/\.$/u, ""))
    .join(". ");

export type WantedLineView = {
  id: string;
  entry: BuyerEntry;
  terms: string;
  /** « Plan lancé par Ben ». */
  by: string;
  /** « Mon plan », « Plan rejoint »; null on others'. */
  role: string | null;
  desired: Said;
  interested: string;
  /** Null for one that has ended with no offer left: « pour le moment » is an open one's. */
  proposals: string | null;
  /** « Plan fermé », « Plan retiré », or that nobody can join now; null while anyone may. */
  held: string | null;
  /** The whole card, as a screen reader hears it. */
  spoken: string;
};

/** A plan on its card (B15); null for someone else's once it has ended: the list holds the open ones. */
export function wantedLineOf(plan: WantedCard, now: number, role: WantedRole | null = null): WantedLineView | null {
  const stage = wantedStage(plan, now);
  if (role === null && stage !== "open") return null;
  const held =
    stage === "removed"
      ? tb("buying.removed")
      : stage === "closed"
        ? tb("buying.closed")
        : role === null && !plan.takesMembers
          ? tb("buying.takesNobody")
          : null;
  const view = {
    id: plan.id,
    entry: plan.entry,
    terms: termsSaid(plan),
    by: bySaid(plan.creator),
    role: roleSaid(role),
    desired: priceSaid(plan.desired),
    interested: interestedSaid(plan.interested),
    proposals: stage !== "open" && plan.proposals === 0 ? null : proposalsSaid(plan.proposals),
    held,
  };
  const spoken = spokenOf([
    plan.entry.title,
    view.terms,
    view.by,
    view.role,
    held,
    `${tb("buying.desired")}, ${view.desired.spoken}`,
    view.interested,
    view.proposals,
  ]);
  return { ...view, spoken };
}

export const myWantedLineOf = ({ plan, role }: MyWanted, now: number) => wantedLineOf(plan, now, role);

/** A shop's offer, on the page of the plan it answers: its shop first, since that's what tells one from another. */
export type ProposalView = {
  id: string;
  shop: string;
  /** « Hisense 43 pouces · Neuf »: the exact product it sells (T64). */
  product: string;
  /** « Tu participes », or that their payment is being checked; null without a place. */
  stands: string | null;
  price: PriceView;
  progress: ProgressView;
  held: string | null;
  when: Said;
  spoken: string;
};

/** Null once its end has passed: what became of it is its own page's. */
function proposalOf({ plan, place }: Proposal, now: number, readAt: string): ProposalView | null {
  const line = planLineOf(plan, now, readAt);
  if (!line?.shop) return null;
  const product = [line.entry.title, line.exact, conditionWord(plan.condition)].filter(Boolean).join(" · ");
  const stands = place && tb(place === "confirmed" ? "plan.participation.confirmed.short" : "payments.states.checking");
  const { id, shop, price, progress, held, when } = line;
  const spoken = spokenOf([shop, product, stands, priceSpoken(price), progress.spoken, held, when.spoken]);
  return { id, shop, product, stands, price, progress, held, when, spoken };
}

/** « Propositions de boutiques »: one part, or the reader's zones then the others (ux §09; spec §29), each in the order the
 * shops answered (T73). */
export type ProposalPart = { id: "all" | "in" | "out"; title: string; none: boolean; offers: ProposalView[] };

export type WantedView = {
  id: string;
  entry: BuyerEntry;
  terms: string;
  by: string;
  role: string | null;
  /** Said before everything else; null while anyone may join, or for someone in it. */
  status: PlanStatus | null;
  desired: Said;
  interested: string;
  /** « Retrait à Gounghin, Pissy et 2 autres zones », each named by ear; the reader's own alone once they're in it, never
   * the plan's in their place (T18); null when none is open. */
  zones: Said | null;
  /** Anyone not in it may join. */
  joins: boolean;
  /** They may change their zones for it: once it has ended too, since its offers go on, but not once it's removed. */
  changes: boolean;
  /** They joined it, and may leave. */
  leaves: boolean;
  /** It's theirs and open: they may close it. */
  closes: boolean;
  /** Anyone but its creator may report it, unless Mon Bro removed it. */
  reports: boolean;
  /** « Partager »: what's sent names the product and what it must be. */
  shares: boolean;
  /** « Jusqu’au 31 décembre »; null once it has ended. */
  until: Said | null;
  parts: ProposalPart[];
  /** One of the offers is the simulated partner's (T44). */
  simulated: boolean;
};

/** How many of a closed plan's offers still take buyers: said of them all, of some, of one, or not at all. */
function offersSaid(plan: TheirWanted, now: number): string | null {
  const live = plan.offers.filter(({ plan: one }) => stageAt(one, now, plan.serverTime) === "running").length;
  if (live === 0) return null;
  return tb(`buying.offersOpen.${live === 1 ? "one" : live === plan.offers.length ? "all" : "some"}`);
}

function statusOf(plan: TheirWanted, now: number): PlanStatus | null {
  const stage = wantedStage(plan, now);
  const over = (title: string, body: string): PlanStatus => ({
    icon: "info",
    title,
    body: [body, offersSaid(plan, now)].filter(Boolean).join(" "),
  });
  if (stage === "removed") return over(tb("buying.removed"), tb("buying.removedBody"));
  if (stage === "closed") return over(tb("buying.closed"), tb("buying.closedBody"));
  return plan.role === null && !plan.takesMembers
    ? { icon: "info", title: tb("buying.takesNobody"), body: null }
    : null;
}

function partsOf(plan: TheirWanted, now: number): ProposalPart[] {
  const views = (offers: readonly Proposal[]) => offers.flatMap((one) => proposalOf(one, now, plan.serverTime) ?? []);
  const all = views(plan.offers);
  // Nobody is told to wait for an answer to one that has ended.
  const open = wantedStage(plan, now) === "open";
  if (all.length === 0 && !open) return [];
  if (plan.role === null || all.length === 0)
    return [{ id: "all", title: proposalsSaid(all.length), none: all.length === 0, offers: all }];
  const near = views(plan.offers.filter((one) => one.inZones === true));
  const far = views(plan.offers.filter((one) => one.inZones !== true));
  const parts: ProposalPart[] = [];
  if (near.length > 0) parts.push({ id: "in", title: tb("buying.inZones"), none: false, offers: near });
  else if (open) parts.push({ id: "in", title: tb("buying.noneInZones"), none: true, offers: [] });
  if (far.length > 0) parts.push({ id: "out", title: tb("buying.outOfZones"), none: false, offers: far });
  return parts;
}

/** « Jusqu’au 31 décembre », in full by ear (T4). */
const untilSaid = (endsAt: string): Said => ({
  text: tb("buying.until", { when: formatDay(lastDay(endsAt), { now: endsAt }) }),
  spoken: tb("buying.until", { when: formatFullDateTime(endsAt) }),
});

function zonesSaid({ role, zones: all, myZones }: TheirWanted): Said | null {
  const [key, places] = role === null ? (["buying.zones", all] as const) : (["buying.myZones", myZones] as const);
  if (places.length === 0) return null;
  const zones = places.map(({ name }) => name);
  return { text: tb(key, { zones: zonesText(zones) }), spoken: tb(key, { zones: zones.join(", ") }) };
}

const joinable = (plan: TheirWanted, now: number) =>
  plan.role === null && plan.zones.length > 0 && plan.takesMembers && wantedStage(plan, now) === "open";

export function wantedViewOf(plan: TheirWanted, now: number): WantedView {
  const parts = partsOf(plan, now);
  const stage = wantedStage(plan, now);
  const shown = parts.flatMap(({ offers }) => offers.map(({ id }) => id));
  return {
    id: plan.id,
    entry: plan.entry,
    terms: termsSaid(plan),
    by: bySaid(plan.creator),
    role: roleSaid(plan.role),
    status: statusOf(plan, now),
    desired: priceSaid(plan.desired),
    interested: interestedSaid(plan.interested),
    zones: zonesSaid(plan),
    joins: joinable(plan, now),
    changes: plan.role === "member" && plan.zones.length > 0 && stage !== "removed",
    leaves: plan.role === "member",
    closes: plan.role === "creator" && stage === "open",
    reports: plan.role !== "creator" && stage !== "removed",
    shares: stage !== "removed",
    until: stage === "open" ? untilSaid(plan.endsAt) : null,
    parts,
    simulated: plan.offers.some(({ plan: one }) => one.simulated && shown.includes(one.id)),
  };
}

/** What the page says by ear when the plan becomes it. */
export const wantedNews = ({ title, body }: PlanStatus) => spokenOf([title, body]);

/** « Où peux-tu retirer le produit ? » (B33; T18): the plan's zones, for this plan alone. */
export type ZonesView = {
  title: string;
  /** The plan: its product, and who started it. */
  plan: string;
  zones: readonly Place[];
  /** Not one of them is the buyer's, or theirs couldn't be read: nothing is ticked for them. */
  noneOfTheirs: string | null;
  label: string;
};

/** Null when there's nothing to choose: its creator's zones are the plan's for good, and one that has ended, takes nobody or
 * was removed is joined by nobody. */
export function zonesViewOf(
  plan: TheirWanted,
  now: number,
  chosen: number,
  mine: readonly Place[] | "unread" | null,
): ZonesView | null {
  const { joins, changes } = wantedViewOf(plan, now);
  if (!joins && !changes) return null;
  return {
    title: tb("buying.join.where"),
    plan: `${plan.entry.title} · ${bySaid(plan.creator)}`,
    zones: plan.zones,
    noneOfTheirs:
      joins && mine === "unread"
        ? tb("buying.join.unread")
        : joins &&
            mine &&
            mine !== "unread" &&
            mine.length > 0 &&
            !plan.zones.some(({ id }) => mine.some((one) => one.id === id))
          ? tb("buying.join.noneCommon")
          : null,
    label: changes
      ? tb("buying.join.save")
      : chosen === 0
        ? tb("buying.join.button")
        : chosen === 1
          ? tb("buying.join.withOne")
          : tb("buying.join.with", { count: chosen }),
  };
}

/** « Ajouter Ouaga 2000 à ce plan ? » (B34; T18), with where its shop is now. */
export function zoneAsked({ shop, at }: Pick<TheirPlan, "shop" | "at">): { title: string; body: Said } {
  const body = tb("buying.add.body");
  const where = at && tb("buying.add.where", { address: [at.address, at.landmark].filter(Boolean).join(" · ") });
  return {
    title: tb("buying.add.title", { zone: shop.zone }),
    body: { text: where ? `${where}\n${body}` : body, spoken: where ? `${where} ${body}` : body },
  };
}

/** What became of their part in it, by ear: that they're in, with their zones, or that they left. */
export const partNews = (view: WantedView) =>
  view.role === null ? tb("buying.leave.left") : spokenOf([view.role, view.zones?.spoken]);

/** « Une boutique a répondu », on Accueil: the last one to, among theirs not opened since; null without one. `seen`: until
 * when they've seen each one's answers. Both times are the server's (T1). */
export function answeredOf(
  mine: readonly MyWanted[],
  seen: Readonly<Record<string, string>>,
): { id: string; line: string } | null {
  let last: { id: string; line: string; at: number } | null = null;
  for (const { plan, answeredAt } of mine) {
    if (answeredAt === null || plan.state === "removed") continue;
    const at = Date.parse(answeredAt);
    const until = seen[plan.id];
    if ((until !== undefined && at <= Date.parse(until)) || (last && at <= last.at)) continue;
    last = { id: plan.id, line: `${tb("buying.title")} · ${plan.entry.title}`, at };
  }
  return last && { id: last.id, line: last.line };
}
