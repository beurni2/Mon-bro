// B08 · Recherches (ux §04; spec §4; docs/plans/stage-2-app-requests.md, part 4c).
// - B08 / Aucune recherche, from handoff 2's F06: before the first request (spec §22's first-use
//   empty state), saying where the buyer's searches and the shops' answers will appear, with the
//   buyer's zones under it, and "Créer une recherche", which opens Trouve-moi ça (FQ52).
// - The list, after handoff 3's F21: "En cours" (active and reserved) and "Historique" (closed,
//   expired, fulfilled, removed) as chips; each request a card with its status in words, its title,
//   its quantity, its offers ("2 offres", never a new match or a message, ux §04) and its date. An
//   active request past its expiry by the answer's server time reads as expired (T1, T26). "Mes
//   alertes" is Stage 3's.
// - B08 / Nouvelle offre (F21; docs/plans/stage-2-app-request-news.md): what's new on a request since
//   the buyer last had its pages, on its card: a row for the offers, one for the messages, each with
//   its branch when one sent them all. The card stays one touch (KD23), and "2 offres" shows only when
//   it says more than the row. None offline.
// - Offline with the list kept: "Hors connexion" and the time of its last refresh (T52).
// - Part 4d, after handoff 3's F26: once the buyer has a suggestion (or a draft waits on one), the
//   requests sit under "Recherches publiées" ("Aucune recherche publiée" when none), and "Brouillons
//   privés" follows: the draft's card and each suggestion's (src/screens/Suggest.tsx).
// - Rebuilt from handoff 4's part 4 (slice 8.4a): F01 to F04. Each card's title with the forward
//   chevron at its end (the card opens the request, not an offer); offline and a failed read in part
//   3's notice look, offline saying « Tes recherches ci-dessous viennent de ta dernière visite. » and
//   with no « Créer une recherche ».
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { Fragment } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { stateNow, type OwnIntent } from "../api/intents.ts";
import type { NewsKept, RequestNews } from "../api/news.ts";
import { tb } from "../copy/index.ts";
import { zonesLine } from "../prefs/words.ts";
import { newsRows } from "../requests/newsWords.ts";
import { countText } from "../requests/terms.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, FailurePanel, StatusCard } from "../ui/Card.tsx";
import { Chip } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";
import { DraftCard, SuggestionCard, type DraftShown, type SuggestionCardView } from "./Suggest.tsx";

export type SearchesTab = "current" | "history";

/** Whether a request is in "En cours" or "Historique", as it reads now. */
export const tabOf = (state: OwnIntent["state"]): SearchesTab =>
  state === "active" || state === "reserved" ? "current" : "history";

export type SearchesProps = {
  zones?: readonly string[] | undefined;
  /** The buyer's requests as last read, with the server's time of that read; none for none read
   * (a guest, or before the first answer). */
  mine?: { items: readonly OwnIntent[]; serverTime: string } | null | undefined;
  /** What's new on each, by its id; none beside a list that couldn't be read again. */
  news?: NewsKept | undefined;
  tab?: SearchesTab | undefined;
  onTab?: ((tab: SearchesTab) => void) | undefined;
  loading?: boolean | undefined;
  /** The list couldn't be read: offline (with what was kept, if anything), or failed, with the list kept
   * or without. */
  stopped?: { kind: "offline" | "kept"; stale: Stale } | { kind: "failed"; onRetry: () => void } | null | undefined;
  onOpen?: ((intentId: string) => void) | undefined;
  /** "Créer une recherche": Trouve-moi ça (B05). */
  onCreate?: (() => void) | undefined;
  /** Part 4d: the private drafts, for a signed-in buyer: the draft that waits on a suggestion, the
   * buyer's suggestions as last read (`failed` when none could be), and opening one. */
  drafts?: Drafts | null | undefined;
  /** « Mes prix demandés » (Stage 3, slice 5), once the buyer asked for one: how many answers hold. */
  asked?: { line: string | null; onOpen: () => void } | null | undefined;
  /** « Mes alertes » (slice 8), once the buyer made one: how many, or how many prices reached a target. */
  alerts?: { line: string; onOpen: () => void } | null | undefined;
};

export type Drafts = {
  draft: DraftShown | null;
  suggestions: readonly SuggestionCardView[];
  /** Those made from Le Prix du Jour, apart: no search waits on them (T66). */
  proposed?: readonly SuggestionCardView[] | undefined;
  /** Those made while starting a Plan d'achat, apart too (B32). */
  planned?: readonly SuggestionCardView[] | undefined;
  failed?: boolean | undefined;
  onOpen: (suggestionId: string) => void;
};

/** "Brouillons privés" (F26): the draft's card, then each suggestion's. After them, the products
 * proposed for Le Prix du Jour, and for a Plan d'achat. */
function DraftsSection({ drafts }: { drafts: Drafts }) {
  const { proposed = [], planned = [] } = drafts;
  return (
    <>
      {hasDrafts(drafts) ? (
        <Txt variant="section" testID="searches-drafts">
          {tb("searches.drafts")}
        </Txt>
      ) : null}
      {drafts.draft ? <DraftCard draft={drafts.draft} testID="searches-draft" /> : null}
      {drafts.suggestions.map((one) => (
        <SuggestionCard key={one.id} suggestion={one} onOpen={drafts.onOpen} />
      ))}
      {(
        [
          ["proposed", proposed],
          ["planned", planned],
        ] as const
      ).map(([name, cards]) =>
        cards.length > 0 ? (
          <Fragment key={name}>
            <Txt variant="section" testID={`searches-${name}`}>
              {tb(`searches.${name}`)}
            </Txt>
            {cards.map((one) => (
              <SuggestionCard key={one.id} suggestion={one} onOpen={drafts.onOpen} />
            ))}
          </Fragment>
        ) : null,
      )}
      {drafts.failed ? (
        <Txt variant="sub" testID="searches-suggestions-failed">
          {tb("searches.suggestionsFailed")}
        </Txt>
      ) : null}
    </>
  );
}

/** Whether the drafts' own section shows: a draft waiting on a suggestion, a suggestion, or a read of
 * them that failed. A product proposed for Le Prix du Jour or a Plan d'achat is none of them (T66): it changes nothing above it. */
const hasDrafts = (drafts: Drafts | null | undefined) =>
  Boolean(drafts && (drafts.draft || drafts.suggestions.length > 0 || drafts.failed));

const offersText = (count: number) =>
  count === 0
    ? tb("mine.offersNone")
    : count === 1
      ? tb("mine.offersOne")
      : tb("mine.offers", { count: countText(count) });

type DateKey = "expires" | "expired" | "closedOn" | "updatedOn" | "validUntil";

/** The card's dated line, as the request reads now, with its full date for a screen reader (T4). */
function dateOf(intent: OwnIntent, state: OwnIntent["state"], serverTime: string): { text: string; spoken: string } {
  const at = (key: DateKey, when: string) => ({
    text: tb(`mine.${key}`, { date: formatDateTime(when, { now: serverTime }) }),
    spoken: tb(`mine.${key}`, { date: formatFullDateTime(when) }),
  });
  switch (state) {
    case "active":
      return at("expires", intent.expiresAt);
    case "reserved":
      return at("validUntil", intent.expiresAt);
    case "expired":
      return at("expired", intent.expiresAt);
    case "closed":
      return at("closedOn", intent.updatedAt);
    default:
      return at("updatedOn", intent.updatedAt);
  }
}

function RequestCard({
  intent,
  news,
  serverTime,
  onOpen,
}: {
  intent: OwnIntent;
  news: RequestNews | undefined;
  serverTime: string;
  onOpen: (intentId: string) => void;
}) {
  const state = stateNow(intent, serverTime);
  const words = tb(`mine.states.${state}`);
  const date = dateOf(intent, state, serverTime);
  const quantity = tb("mine.quantity", { count: countText(intent.quantity) });
  const rows = news ? newsRows(news) : [];
  // With every offer new or changed, the row below says how many: not twice. With more than the list
  // counted (one came since, said by a mark's answer), the row alone is right.
  const offers = news?.offers && news.offers.count >= intent.offersReceived ? null : offersText(intent.offersReceived);
  return (
    <Pressable
      onPress={() => {
        onOpen(intent.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={[
        tb("mine.open", { title: intent.title, state: words }),
        quantity,
        ...(offers === null ? [] : [offers]),
        ...rows.map((row) => row.spoken),
        date.spoken,
      ].join(". ")}
      testID={`mine-${intent.id}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View>
        <Badge label={words} testID={`mine-${intent.id}-state`} />
      </View>
      <View style={styles.titleRow}>
        <Txt variant="section" style={styles.grow}>
          {intent.title}
        </Txt>
        <Icon name="forward" color={color.ink} />
      </View>
      <Txt variant="sub">{quantity}</Txt>
      {offers === null ? null : (
        <Txt variant="strong" testID={`mine-${intent.id}-offers`}>
          {offers}
        </Txt>
      )}
      {rows.map((row) => (
        <View key={row.icon} style={[styles.ruled, styles.news]}>
          <Icon name={row.icon} color={color.forest} />
          <View style={styles.grow}>
            <Txt variant="strong" testID={`mine-${intent.id}-news-${row.icon}`}>
              {row.words}
            </Txt>
            {row.branch === null ? null : (
              <Txt variant="sub" testID={`mine-${intent.id}-news-${row.icon}-branch`}>
                {row.branch}
              </Txt>
            )}
          </View>
        </View>
      ))}
      <Txt variant="sub" style={styles.ruled}>
        {date.text}
      </Txt>
    </Pressable>
  );
}

export function Searches({
  zones,
  mine,
  news,
  tab = "current",
  onTab,
  loading,
  stopped,
  onOpen,
  onCreate,
  drafts,
  asked,
  alerts,
}: SearchesProps) {
  const prices =
    (asked || alerts) && tab === "current" ? (
      <View>
        {asked ? (
          <RowLink title={tb("ask.mine")} line={asked.line} onPress={asked.onOpen} testID="searches-asked" />
        ) : null}
        {alerts ? (
          <RowLink title={tb("alerts.title")} line={alerts.line} onPress={alerts.onOpen} testID="searches-alerts" />
        ) : null}
      </View>
    ) : null;
  const create = onCreate ? (
    <Button kind="secondary" label={tb("searches.create")} onPress={onCreate} testID="searches-create" />
  ) : null;
  const empty = (
    <StatusCard icon="search" title={tb("searches.emptyTitle")} testID="searches-empty">
      <Txt>{tb("searches.emptyBody")}</Txt>
      {zones && zones.length > 0 ? <Txt variant="sub">{zonesLine(zones)}</Txt> : null}
    </StatusCard>
  );
  if (!mine) {
    return (
      <Screen testID="searches" tabbed>
        <Txt variant="title">{tb("searches.title")}</Txt>
        {loading ? (
          <Txt variant="sub" accessibilityLiveRegion="polite" testID="searches-loading">
            {tb("mine.loading")}
          </Txt>
        ) : stopped?.kind === "failed" ? (
          <FailurePanel
            tone="stopped"
            look="notice"
            icon="warning"
            title={tb("mine.failedTitle")}
            retry={{ label: tb("mine.retry"), onPress: stopped.onRetry, testID: "searches-retry" }}
            testID="searches-failed"
          >
            {tb("mine.failedBody")}
          </FailurePanel>
        ) : stopped?.kind === "offline" ? (
          <FailurePanel
            tone="stopped"
            look="notice"
            icon="offline"
            title={tb("mine.offlineTitle")}
            retry={{ label: tb("mine.retry"), onPress: stopped.stale.onRetry, testID: "searches-retry" }}
            testID="searches-offline"
          >
            {tb("mine.offlineNone")}
          </FailurePanel>
        ) : (
          <>
            {empty}
            {create}
          </>
        )}
        {drafts ? <DraftsSection drafts={drafts} /> : null}
        {prices}
      </Screen>
    );
  }
  const shown = mine.items.filter((one) => tabOf(stateNow(one, mine.serverTime)) === tab);
  const sectioned = hasDrafts(drafts);
  const chips = (
    <View style={styles.chips} accessibilityRole="radiogroup">
      <Chip
        label={tb("mine.current")}
        checked={tab === "current"}
        role="radio"
        onPress={() => onTab?.("current")}
        testID="searches-current"
      />
      <Chip
        label={tb("mine.history")}
        checked={tab === "history"}
        role="radio"
        onPress={() => onTab?.("history")}
        testID="searches-history"
      />
    </View>
  );
  return (
    <Screen testID="searches" tabbed>
      <Txt variant="title">{tb("searches.title")}</Txt>
      {stopped && stopped.kind !== "failed" ? (
        <StalePanel stale={stopped.stale} id="searches" look="notice" body={tb("mine.offlineBody")} />
      ) : null}
      {/* With drafts, the chips head the published requests' section (part 4's F45). */}
      {sectioned && mine.items.length > 0 ? chips : null}
      {sectioned ? (
        <Txt variant="section" testID="searches-published">
          {tb("searches.published")}
        </Txt>
      ) : null}
      {mine.items.length === 0 && sectioned ? (
        <StatusCard icon="search" title={tb("searches.noPublishedTitle")} testID="searches-none-published">
          <Txt>{tb("searches.noPublishedBody")}</Txt>
        </StatusCard>
      ) : mine.items.length === 0 ? (
        <>
          {empty}
          {create}
        </>
      ) : (
        <>
          {sectioned ? null : chips}
          {shown.length === 0 ? (
            <StatusCard
              icon="search"
              title={tab === "current" ? tb("mine.noneCurrentTitle") : tb("mine.noneHistoryTitle")}
              testID="searches-none"
            >
              <Txt>{tab === "current" ? tb("mine.noneCurrentBody") : tb("mine.noneHistoryBody")}</Txt>
            </StatusCard>
          ) : (
            shown.map((intent) => (
              <RequestCard
                key={intent.id}
                intent={intent}
                news={news?.[intent.id]}
                serverTime={mine.serverTime}
                onOpen={(id) => onOpen?.(id)}
              />
            ))
          )}
          {/* Offline, no new request: part 4's F04 draws none (finding products needs the server). */}
          {tab === "current" && stopped?.kind !== "offline" ? create : null}
        </>
      )}
      {drafts ? <DraftsSection drafts={drafts} /> : null}
      {prices}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    padding: 16,
    gap: 8,
  },
  pressed: { opacity: 0.7 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  news: { flexDirection: "row", gap: 12 },
  ruled: { borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 12 },
});
