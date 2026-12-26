// S14's feature switches (spec §19, §40; ux §19, §27; T44), the parts that are rules rather than
// layout: the features in Studio's order, a switch picked by a button or a link, the switches of a
// feature from the widest scope to the narrowest, what was in place before a change, paid joins'
// state, and the words a merchant is searched by. The pages and the server action use these; src/switches.test.ts tests them.
// A feature is open at a branch only when its locality's switch is on and no switch on its zone,
// merchant or branch is off: a narrower switch can only close what a wider one opened (the
// contract's FeatureScope). From Stage 2A, each AI workflow has one switch, at the `platform` scope
// (Mon Bro as a whole), and is off until it turns it on (ai §17; T69; the api lane's PR #212).
import type { FeatureSwitchChangeBody, FeatureSwitchListBody, FeatureSwitchPreviewBody } from "./api.ts";

export type FeatureKey = FeatureSwitchPreviewBody["key"];
export type FeatureScope = FeatureSwitchPreviewBody["scope"];
export type FeatureSwitch = FeatureSwitchListBody["items"][number];

/** The marketplace's features, in the order Studio lists them: the three ways to shop, then the
 * shops' campaigns, then paid joins, which stay off outside `dev` until the partner's evidence is
 * in. Each is switched at a locality, a zone, a merchant or a branch. */
export const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;

export type MarketFeature = (typeof FEATURES)[number];
/** An AI workflow's key: each the contract names starts with "ai_". */
export type AiFeature = Extract<FeatureKey, `ai_${string}`>;

/** The AI workflows (ai §3, §11, §14), each switched for Mon Bro as a whole, at the `platform`
 * scope alone: Trouve-moi ça's guidance, Le Prix du Jour's, the shops', voice transcription and the
 * catalog's semantic indexing. Turning one on outside `dev` is refused (AI_LOCKED, FQ59). */
export const AI_FEATURES = [
  "ai_request_guidance",
  "ai_price_guidance",
  "ai_merchant_guidance",
  "ai_voice",
  "ai_embeddings",
] as const satisfies readonly AiFeature[];

type Assert<T extends true> = T;
/** Every key the contract names is a market feature or an AI workflow Studio lists: any other it
 * adds fails typecheck. */
export type EveryFeatureListed = Assert<
  [FeatureKey] extends [MarketFeature | (typeof AI_FEATURES)[number]] ? true : false
>;

/** The market features' scopes, widest first. */
export const SCOPES = ["locality", "zone", "merchant", "branch"] as const;

/** The AI workflows' one scope, and its one id: Mon Bro as a whole. */
export const PLATFORM = "platform";

/** True for an AI workflow's key. */
export const isAi = (key: FeatureKey): key is AiFeature => key.startsWith("ai_");

/** True for the widest scope a feature has, where having no switch means closed: a locality for a
 * market feature, the platform for an AI workflow. A narrower scope with none closes nothing. */
export const isWidest = (scope: FeatureScope): boolean => scope === "locality" || scope === PLATFORM;

/** A switch asked for: turn a feature on or off at one scope. */
export interface Pick {
  readonly key: FeatureKey;
  readonly scope: FeatureScope;
  readonly scopeId: string;
  readonly enabled: boolean;
}

const PICK = /^([a-z_]{1,32}):([a-z]{1,16}):([A-Za-z0-9_-]{1,64}):(on|off)$/u;

/** "daily_prices:locality:loc_ouagadougou:off" or "ai_voice:platform:platform:off", as the page's
 * buttons and links send it, or null: a market feature at one of its scopes, an AI workflow at the
 * platform alone. */
export function pickOf(value: string | null | undefined): Pick | null {
  const match = PICK.exec(value ?? "");
  if (match === null) return null;
  const [, key = "", scope = "", scopeId = "", state = ""] = match;
  const enabled = state === "on";
  const market = FEATURES.find((feature) => feature === key);
  const where = SCOPES.find((one) => one === scope);
  if (market !== undefined && where !== undefined) return { key: market, scope: where, scopeId, enabled };
  const ai = AI_FEATURES.find((feature) => feature === key);
  if (ai !== undefined && scope === PLATFORM && scopeId === PLATFORM) return aiPick(ai, enabled);
  return null;
}

/** An AI workflow turned on or off for Mon Bro as a whole. */
export const aiPick = (key: AiFeature, enabled: boolean): Pick => ({
  key,
  scope: PLATFORM,
  scopeId: PLATFORM,
  enabled,
});

/** A pick as a button's or a link's value: pickOf's inverse. */
export function pickValue(pick: Pick): string {
  return `${pick.key}:${pick.scope}:${pick.scopeId}:${pick.enabled ? "on" : "off"}`;
}

/** The pick a preview stands for. */
export function pickFrom(preview: Pick | Omit<FeatureSwitchPreviewBody, "impact">): Pick {
  if ("scopeId" in preview) return preview;
  return { key: preview.key, scope: preview.scope, scopeId: preview.scope_id, enabled: preview.enabled };
}

/** Each market feature with its switches, from the widest scope to the narrowest; within a scope,
 * in the API's order. Every market feature is listed, with none when no switch is set for it. */
export function byFeature(list: FeatureSwitchListBody): { key: FeatureKey; switches: FeatureSwitch[] }[] {
  return FEATURES.map((key) => ({
    key,
    switches: list.items
      .filter((item) => item.key === key)
      .map((item, index) => ({ item, index }))
      .sort((a, b) => scopeRank(a.item.scope) - scopeRank(b.item.scope) || a.index - b.index)
      .map(({ item }) => item),
  }));
}

const scopeRank = (scope: FeatureScope): number => (SCOPES as readonly string[]).indexOf(scope);

/** Each AI workflow with its switch for Mon Bro, or null where none is set: then it's off. */
export function aiSwitches(list: FeatureSwitchListBody): { key: AiFeature; item: FeatureSwitch | null }[] {
  return AI_FEATURES.map((key) => ({
    key,
    item: list.items.find((item) => item.key === key && item.scope === PLATFORM && item.scope_id === PLATFORM) ?? null,
  }));
}

/** The switch set for a feature at a scope, or null when there's none there. */
export function findSwitch(list: FeatureSwitchListBody, pick: Pick | Omit<Pick, "enabled">): FeatureSwitch | null {
  return (
    list.items.find((item) => item.key === pick.key && item.scope === pick.scope && item.scope_id === pick.scopeId) ??
    null
  );
}

/** True when a feature's switch at a merchant or a branch may suspend a branch, or lift its suspension (T42): the
 * four other features are off there or at one place of the other scope. A branch whose five features are off, at itself
 * or at its merchant, is suspended, and the money of its online sales waits. The list doesn't say whose each branch is,
 * so another shop's switches may count too: the words that go with this hold for any shop. A list that couldn't be read
 * (null) rules nothing out. */
export function maySuspend(list: FeatureSwitchListBody | null, pick: Pick): boolean {
  if (pick.scope !== "merchant" && pick.scope !== "branch") return false;
  if (list === null) return true;
  const off = list.items.filter((item) => !item.enabled);
  const offAt = (scope: FeatureScope, id: string) =>
    off.filter((item) => item.scope === scope && item.scope_id === id).map(({ key }) => key);
  const here = [pick.key, ...offAt(pick.scope, pick.scopeId)];
  const other = pick.scope === "merchant" ? "branch" : "merchant";
  return [
    here,
    ...off.filter(({ scope }) => scope === other).map((item) => [...here, ...offAt(other, item.scope_id)]),
  ].some((keys) => FEATURES.every((key) => keys.includes(key)));
}

/** What a switch is before the change asked for: on or off when one is set there; "none" when
 * there's no switch at that scope yet, so the wider ones decide. */
export function before(list: FeatureSwitchListBody, pick: Pick): boolean | "none" {
  return findSwitch(list, pick)?.enabled ?? "none";
}

/** True when the switch asked for is already in place: set at that scope, in that state. */
export function inPlace(list: FeatureSwitchListBody, pick: Pick): boolean {
  return findSwitch(list, pick)?.enabled === pick.enabled;
}

/** The change a set switch offers: the opposite of its state. */
export function flip(item: FeatureSwitch): Pick {
  return { key: item.key, scope: item.scope, scopeId: item.scope_id, enabled: !item.enabled };
}

/** A change's way back: the opposite of what it set, at the same scope (S14: rollback path); or
 * null when no switch can undo it. With no switch at a scope, the wider ones decide: a locality, or
 * the platform for an AI workflow, with none is closed, and a narrower scope with none closes
 * nothing. So a switch's first version (version 1) that set its scope to what having none already
 * meant changed nothing, and its opposite would be a new change, not a way back. */
export function inverseOf(change: FeatureSwitchChangeBody): Pick | null {
  if (change.version === 1 && change.enabled === !isWidest(change.scope)) return null;
  return { key: change.key, scope: change.scope, scopeId: change.scope_id, enabled: !change.enabled };
}

/** Whether the environment lets a change be made at all: outside `dev`, the API refuses paid joins (T44) and
 * the AI (FQ59) turned on. One not known (the overview didn't answer) is left to the API. */
export function mayTurn(pick: Pick, environment: string | null): boolean {
  if (!pick.enabled || environment === null || environment === "dev") return true;
  return !isAi(pick.key) && pick.key !== "paid_joins";
}

/** The localities where paid joins are switched on. They're open at a branch only there, and
 * outside `dev` the API refuses to turn them on until the partner's evidence is in (T44). */
export function paidJoinsOpen(list: FeatureSwitchListBody): string[] {
  return list.items
    .filter((item) => item.key === "paid_joins" && item.scope === "locality" && item.enabled)
    .map((item) => item.scope_name);
}

/** The contract's search words for a merchant (listStudioShops' `q`): 1 to 80 characters. */
const MERCHANT_QUERY_MAX = 80;

/** The words a merchant is searched by, as the page's `?commerce=` sent them: trimmed, or null when
 * there are none, or more than the contract takes (nothing is searched then). */
export function merchantQueryOf(value: string | readonly string[] | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const words = value.trim();
  return words.length >= 1 && words.length <= MERCHANT_QUERY_MAX ? words : null;
}
