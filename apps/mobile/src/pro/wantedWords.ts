// The Plans d'achat a shop could answer, in its words (vous; Stage 7, slice 6; M23; ux §16; spec §7, §8, §29; T1, T12, T20,
// T29; docs/plans/stage-7-app-answer.md):
// - « Prix souhaité » is always said as that: nobody sells at it.
// - « 38 acheteurs » are people who still want it, as the server counts them; never pieces, and no zone's count is ever added
//   to another's.
// - The only name is the first name its creator agreed to show.
// - One is over at its last moment by the server's clock, whatever the copy on the phone says (T1).
import type { ShopWanted, ShopWantedCard, ShopWantedLine, WantedMatch } from "../api/branchWanted.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tp } from "../copy/index.ts";
import { bySaid, conditionSaid, termsSaid } from "../plans/buyingWords.ts";
import { priceSaid } from "../plans/planWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { grouped } from "./catalogWords.ts";
import { cardLine, conditionWord } from "./productWords.ts";

const asOne = (parts: readonly (string | null)[]) => parts.filter(Boolean).join(". ");
const isOver = ({ endsAt }: Pick<ShopWantedCard, "endsAt">, now: number) => now >= Date.parse(endsAt);
/** « 38 acheteurs à Gounghin ». */
const buyersSaid = ({ here, zone }: Pick<ShopWantedCard, "here" | "zone">) =>
  tp(here === 1 ? "wanted.buyersOne" : "wanted.buyers", { count: grouped(here), zone });

/** One on Accueil. */
export type WantedCardView = {
  id: string;
  entry: BuyerEntry;
  title: string;
  /** « Neuf · Prix souhaité : 110 000 F ». */
  line: string;
  /** « 38 acheteurs à Gounghin ». */
  buyers: string;
  /** « Votre boutique a répondu ». */
  answered: string | null;
  spoken: string;
};

/** Those open now: first those the shop hasn't answered, each part in the server's order. */
export function wantedCardsOf(items: readonly ShopWantedLine[], now: number): WantedCardView[] {
  const open = items.filter((one) => !isOver(one, now));
  return [...open.filter((one) => !one.answered), ...open.filter((one) => one.answered)].map((one) => {
    const condition = conditionSaid(one.condition);
    const desired = priceSaid(one.desired);
    const buyers = buyersSaid(one);
    const answered = one.answered ? tp("wanted.answered") : null;
    return {
      id: one.id,
      entry: one.entry,
      title: one.entry.title,
      line: tp("wanted.card", { condition, price: desired.text }),
      buyers,
      answered,
      spoken: asOne([one.entry.title, answered, tp("wanted.card", { condition, price: desired.spoken }), buyers]),
    };
  });
}

/** What the branch can answer with one of its products: a new Plan d'offre, the one it runs, or nothing while that one is
 * stopped (FQ175, FQ185). */
export type WantedChoice = {
  registration: string;
  title: string;
  /** « 43 pouces · Neuf ». */
  line: string;
  act: "create" | "propose" | "stopped";
  /** Its Plan d'offre that hasn't closed. */
  plan: string | null;
};

/** M23 / Répondre. */
export type ShopWantedView = {
  entry: BuyerEntry;
  terms: string;
  by: string;
  desired: Said;
  /** « 38 acheteurs », « peuvent retirer à Gounghin, sur 47 intéressés ». */
  count: string;
  here: string;
  /** « Voir les autres zones »; empty when this branch's is the only one. */
  zones: { id: string; name: string; count: string }[];
  choices: WantedChoice[];
  /** Its Plan d'offre that answers it. */
  answer: string | null;
};

const choiceOf = ({ registration, card, condition, plan }: WantedMatch): WantedChoice => ({
  registration,
  title: card.title,
  line: [cardLine(card), conditionWord(condition)].filter(Boolean).join(" · "),
  act: plan === null ? "create" : plan.canAnswer ? "propose" : "stopped",
  plan: plan?.id ?? null,
});

/** Null once it has ended. */
export function wantedPageOf(plan: ShopWanted, now: number): ShopWantedView | null {
  if (isOver(plan, now)) return null;
  const one = plan.here === 1;
  const key = plan.everywhere > plan.here ? (one ? "hereOne" : "here") : one ? "hereAllOne" : "hereAll";
  return {
    entry: plan.entry,
    terms: termsSaid(plan),
    by: bySaid(plan.creator),
    desired: priceSaid(plan.desired),
    count: tp(one ? "wanted.one.countOne" : "wanted.one.count", { count: grouped(plan.here) }),
    here: tp(`wanted.one.${key}`, { zone: plan.zone, total: grouped(plan.everywhere) }),
    zones:
      plan.zones.length < 2
        ? []
        : plan.zones.map(({ zone, count }) => ({
            id: zone.id,
            name: zone.name,
            count: tp(count === 1 ? "wanted.one.countOne" : "wanted.one.count", { count: grouped(count) }),
          })),
    choices: plan.matches.map(choiceOf),
    answer: plan.answer,
  };
}

/** The product first chosen: the only one, or the first that can answer. */
export const firstChoice = (choices: readonly WantedChoice[]): string | null =>
  (choices.find((one) => one.act !== "stopped") ?? choices[0])?.registration ?? null;

/** On the pages of a Plan d'offre being written for one: which, or that the shop can't answer it any more. */
export type Answering = { text: string; over: boolean };

/** `plan`: as last read, null until it is; `gone`: the server no longer finds it for this branch (T7); `now`: the server's
 * time. */
export function answeringOf(plan: ShopWanted | null, gone: boolean, registration: string, now: string): Answering {
  if (
    gone ||
    (plan &&
      (isOver(plan, Date.parse(now)) ||
        plan.answer !== null ||
        !plan.matches.some((one) => one.registration === registration)))
  )
    return { text: tp("wanted.editor.over"), over: true };
  if (!plan) return { text: tp("wanted.editor.answersUnread"), over: false };
  const facts = { buyers: buyersSaid(plan), price: priceSaid(plan.desired).text };
  return {
    text:
      plan.creator === null
        ? tp("wanted.editor.answersBuyer", facts)
        : tp("wanted.editor.answers", { ...facts, name: plan.creator }),
    over: false,
  };
}
