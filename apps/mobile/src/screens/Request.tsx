// B08 · Ma recherche, one request of the buyer's (ux §04; spec §4; T1, T8, T26; FQ74;
// docs/plans/stage-2-app-requests.md, part 4c), as handoff 3's part 1 draws it:
// - F20 · Aucune réponse: the title, "Version N", the brand or "Toutes marques" with the condition
//   and quantity, "En cours", "Visible uniquement par toi" with the budget (T8), "Aucune offre pour le
//   moment" with the branches that can still answer, the expiry and the zones.
// - F22 · En pause ou réservée: "Réservée", "Nouvelles offres en pause"; the reservation's own card
//   is slice 7's, and "Voir les 2 offres reçues" slice 5's.
// - F23 · Fermée: "Fermée par toi le …", "Ta recherche est fermée", and its history's count.
// - F24 · Expirée: "Ta recherche a expiré", with its date, and "Rouvrir ma recherche" at the foot.
// - F25 · Rouverte: "Recherche rouverte pour un autre article", once a fulfilled request opened again.
// The commands (part 4e; src/screens/Manage.tsx) come with `manage`: F20's under an active request,
// F24's under an expired one, "Rouvrir pour un autre article" under a fulfilled one; none for a
// reserved, closed or removed one (the contract refuses them). "Modifier ma recherche" is part 4f's.
// Built from components: offers received (comparing them is slice 5's B09), fulfilled ("Terminée"),
// removed by Mon Bro (FQ74: "Retirée par Mon Bro" with the way to the help pages, never a reason),
// the product archived since, being read, stopped, not there (T7), and shown from memory when a
// read again stopped (offline with the time of the last answer, T52, or failed). The frames'
// "RCH-4827" has no field in the contract (FQ48): the version is said alone.
// Rebuilt from handoff 4's part 4 (slice 8.4a, docs/plans/stage-2a-app-frames.md): F05 to F11, F14,
// F15 and F18 to F20. A command's result, a request changed since and a try with no answer above the
// title (F14, F15, F19, F20; « Aucune boutique ne peut répondre maintenant » under the status, F18), in
// part 3's notice look; the offers on a plain card, its tag beside the title and « Comparer les
// offres » an outlined button (F07, F11); the history's « Voir les offres reçues » and « Contacter
// l’aide » outlined buttons (F09, F10, F18); a closed conversation's tag (F08); offline, or while a
// try's end is unknown, every command that would change the request held but the way to send that
// try again (F05, F20), with the time of the last read under a try with no answer (F20); not there,
// « Revenir à Recherches » in the dock (F06).
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { StyleSheet, View } from "react-native";

import { stateNow } from "../api/intents.ts";
import type { IntentBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { countText } from "../requests/terms.ts";
import { Button } from "../ui/Button.tsx";
import { ActionCard, Badge, Card, FailurePanel, StatusCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen, useLabAnchor } from "../ui/Screen.tsx";
import { color } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import {
  ActiveCommands,
  commandWaits,
  ManageNoticePanel,
  Reopened,
  type OpenerRef,
  type RequestManage,
  triesUnknown,
} from "./Manage.tsx";
import { DateLine, PrivateBudget, ZonesLine } from "./Publish.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

export type RequestStopped = { kind: "loading" } | { kind: "offline" } | { kind: "failed" } | { kind: "gone" };

/** A read again that stopped while the request shows from the last answer. */
export type RequestStale = { kind: "offline"; stale: Stale } | { kind: "failed"; onRetry: () => void };

/** A dated phrase for the screen and for a screen reader (T4). */
const dated = (key: "expires" | "expiredOn" | "closedBy" | "publishedAt" | "validUntil", at: string, now: string) => ({
  text: tb(`mine.${key}`, { date: formatDateTime(at, { now }) }),
  spoken: tb(`mine.${key}`, { date: formatFullDateTime(at) }),
});

function Received({ count, onCompare }: { count: number; onCompare?: (() => void) | undefined }) {
  return (
    <Card testID="request-history">
      <Txt variant="section">{tb("mine.historyTitle")}</Txt>
      <Txt variant="strong">
        {count === 0
          ? tb("mine.receivedNone")
          : count === 1
            ? tb("mine.receivedOne")
            : tb("mine.received", { count: countText(count) })}
      </Txt>
      {/* B09 (part 6b): the offers received stay readable in the request's history; an outlined button
          (part 4's F09, F18). */}
      {count > 0 && onCompare ? (
        <Button kind="secondary" label={tb("compare.openHistory")} onPress={onCompare} testID="request-compare" />
      ) : null}
    </Card>
  );
}

/** One of the request's conversations as B08 lists it (part 6d, part 2): the branch, and when its last
 * message came or that it's closed; it opens B09 / Conversation by the thread. */
export type ConversationRow = {
  id: string;
  title: string;
  spoken: string;
  /** « Conversation fermée », once read-only (part 4's F08). */
  tag?: string | undefined;
  line: { text: string; spoken: string };
  onPress: () => void;
};

/** The request's conversations, one card each, once there is one: a conversation a branch opened from
 * its lead, with no offer, is found here. */
function Conversations({ rows }: { rows: readonly ConversationRow[] }) {
  // The Lab's « Conversations » state opens at the list (src/ui/Screen.tsx `OpensAtAnchor`).
  const anchor = useLabAnchor();
  return (
    <View ref={anchor} style={styles.stack} testID="request-conversations">
      <Txt variant="section" accessibilityRole="header">
        {tb("mine.conversationsTitle")}
      </Txt>
      {rows.map((row) => (
        <ActionCard
          key={row.id}
          title={row.title}
          spoken={row.spoken}
          tag={row.tag}
          line={row.line.text}
          lineSpoken={row.line.spoken}
          onPress={row.onPress}
          testID={`request-conversation-${row.id}`}
        />
      ))}
    </View>
  );
}

/** B08 · Ma recherche while it's read, when the read stopped, or when it isn't there (T7). */
export function RequestWaiting({
  onBack,
  onList,
  stopped,
  onRetry,
}: {
  onBack: () => void;
  /** Not there: the dock's « Revenir à Recherches » (part 4's F06), when the top bar's back goes
   * elsewhere (to the request, from its zones or its edit). */
  onList?: (() => void) | undefined;
  stopped: RequestStopped;
  onRetry: () => void;
}) {
  return (
    <Screen
      title={tb("mine.detailTitle")}
      onBack={onBack}
      backLabel={tb("mine.backList")}
      tabbed
      dock={
        stopped.kind === "gone" ? (
          <Button label={tb("mine.backList")} onPress={onList ?? onBack} testID="request-gone-back" />
        ) : undefined
      }
      testID="request"
    >
      {stopped.kind === "loading" ? (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="request-loading">
          {tb("mine.loading")}
        </Txt>
      ) : stopped.kind === "gone" ? (
        <StatusCard icon="info" title={tb("mine.goneTitle")} testID="request-gone">
          <Txt>{tb("mine.goneBody")}</Txt>
        </StatusCard>
      ) : (
        <FailurePanel
          tone="stopped"
          look="notice"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={stopped.kind === "offline" ? tb("mine.offlineTitle") : tb("mine.failedTitle")}
          retry={{ label: tb("mine.retry"), onPress: onRetry, testID: "request-retry" }}
          testID="request-stopped"
        >
          {stopped.kind === "offline" ? tb("mine.offlineNone") : tb("mine.failedBody")}
        </FailurePanel>
      )}
    </Screen>
  );
}

/** How many offers it has received. */
export const offersTitle = (count: number): string =>
  count === 1 ? tb("mine.offersTitleOne") : tb("mine.offersTitle", { count: countText(count) });

export function Request({
  intent,
  now = intent.server_time,
  onBack,
  onHelp,
  stopped,
  manage,
  openerRef,
  onCompare,
  conversations,
}: {
  intent: IntentBody;
  /** The server's time now, moved on since the answer (T1); the answer's own when it isn't said. */
  now?: string | undefined;
  onBack: () => void;
  /** "Contacter l’aide", for a request Mon Bro removed (FQ74). */
  onHelp: () => void;
  stopped?: RequestStale | null | undefined;
  /** The commands its state allows, their progress and their last result (part 4e). */
  manage?: RequestManage | undefined;
  /** The button that opens a question: "Fermer ma recherche", or "Rouvrir pour un autre article". */
  openerRef?: OpenerRef | undefined;
  /** B09 (part 6b): the request's offers, once it has received some. */
  onCompare?: (() => void) | undefined;
  /** Part 6d, part 2: the request's conversations, as last read (none while read, or unreadable). */
  conversations?: readonly ConversationRow[] | undefined;
}) {
  const readAt = intent.server_time;
  const state = stateNow({ state: intent.state, expiresAt: intent.expires_at }, now);
  const brand = intent.product.kind === "family" ? tb("compose.allBrands") : intent.product.brand;
  const line = [
    ...(brand ? [brand] : []),
    tb(`compose.conditions.${intent.condition}`),
    tb("mine.quantityLine", { count: countText(intent.quantity) }),
  ].join(" · ");
  const published = dated("publishedAt", intent.created_at, now);
  const reopenedAt = state === "active" ? (manage?.reopenedAt ?? null) : null;
  // Offline, or while a try's end is unknown, the commands that would change the request wait
  // (part 4's F05, F20; T54), all but the way to send that try again.
  const offline = stopped?.kind === "offline";
  const held = commandWaits(manage, offline);
  const notice = manage?.notice ?? null;
  const category = intent.category?.name ?? null;
  // « Aucune boutique ne peut répondre maintenant » reads under the status (F18), and so does « Tu as déjà 10
  // recherches ouvertes »; every other result or stop of a command above the title (F14, F15, F19, F20).
  const noticeUnder = notice?.kind === "noneNow" || notice?.kind === "openLimit";
  const noticeAbove = notice !== null && !noticeUnder;
  // F24's "Rouvrir ma recherche", or a fulfilled request's "Rouvrir pour un autre article".
  const reopen =
    manage?.onReopen && (state === "expired" || state === "fulfilled") ? (
      <Button
        label={state === "expired" ? tb("manage.reopen") : tb("manage.reopenAnother")}
        onPress={manage.onReopen}
        busy={manage.busy === "reopen"}
        busyLabel={tb("manage.reopening")}
        disabled={held("reopen") || (manage.busy !== null && manage.busy !== undefined && manage.busy !== "reopen")}
        ref={state === "fulfilled" ? openerRef : undefined}
        testID="manage-reopen"
      />
    ) : undefined;
  return (
    <Screen
      title={tb("mine.detailTitle")}
      onBack={onBack}
      backLabel={tb("mine.backList")}
      tabbed
      dock={reopen}
      testID="request"
    >
      {stopped?.kind === "offline" ? <StalePanel stale={stopped.stale} id="request" look="notice" /> : null}
      {stopped?.kind === "failed" ? (
        <FailurePanel
          tone="stopped"
          look="notice"
          icon="warning"
          title={tb("mine.failedTitle")}
          retry={{ label: tb("mine.retry"), onPress: stopped.onRetry, testID: "request-retry" }}
          testID="request-failed"
        >
          {tb("mine.failedBody")}
        </FailurePanel>
      ) : null}
      {noticeAbove ? (
        <ManageNoticePanel notice={notice} category={category} onRetry={manage?.onRetry} retryHeld={offline} />
      ) : null}
      {/* Offline, the panel above already says when the request was read. */}
      {noticeAbove && triesUnknown(notice) && !offline ? (
        <DateLine
          text={tb("home.lastRefresh", { when: formatDateTime(readAt, { now }) })}
          spoken={tb("home.lastRefresh", { when: formatFullDateTime(readAt) })}
          testID="request-read-at"
        />
      ) : null}
      <View style={styles.stack}>
        <Txt variant="title" accessibilityRole="header">
          {intent.product.title}
        </Txt>
        <Txt variant="sub" testID="request-line">
          {line}
        </Txt>
        {/* None of its zones had the product: whose shops the buyer sent it to (ADR-094). */}
        {category !== null ? (
          <Txt variant="sub" testID="request-category">
            {tb("mine.toCategory", { category })}
          </Txt>
        ) : null}
      </View>
      <View>
        <Badge label={tb(`mine.states.${state}`)} testID="request-state" />
      </View>
      {notice !== null && !noticeAbove ? (
        <ManageNoticePanel notice={notice} category={category} onRetry={manage?.onRetry} />
      ) : null}
      {state === "closed" ? (
        <DateLine {...dated("closedBy", intent.updated_at, now)} testID="request-closed-at" />
      ) : null}
      {reopenedAt ? (
        <Reopened at={reopenedAt} now={now} onHistory={intent.offers_received > 0 ? onCompare : undefined} />
      ) : null}
      {state === "active" ? <PrivateBudget budget={intent.max_total_xof} quantity={intent.quantity} /> : null}
      {state === "active" && !reopenedAt && intent.offers_received === 0 ? (
        <StatusCard icon="clock" title={tb("mine.noAnswerTitle")} testID="request-no-answer">
          <Txt>
            {intent.eligible_branches === 0
              ? tb("mine.noAnswerBodyNone")
              : intent.eligible_branches === 1
                ? tb("mine.noAnswerBodyOne")
                : tb("mine.noAnswerBody", { count: countText(intent.eligible_branches) })}
          </Txt>
          {intent.product.archived ? <Txt testID="request-archived">{tb("mine.archived")}</Txt> : null}
          <Txt variant="sub" accessibilityLabel={published.spoken}>
            {published.text}
          </Txt>
        </StatusCard>
      ) : null}
      {state === "active" && !reopenedAt && intent.offers_received > 0 ? (
        // F07, F11: a plain card, its tag beside the title, the publishing date with its clock, and
        // « Comparer les offres » across it.
        <Card testID="request-offers">
          <View style={styles.head}>
            <Icon name="tag" color={color.ink} />
            <Txt variant="strong" accessibilityRole="header" style={styles.grow}>
              {offersTitle(intent.offers_received)}
            </Txt>
          </View>
          <Txt>{tb("mine.offersBody")}</Txt>
          {intent.product.archived ? <Txt testID="request-archived">{tb("mine.archived")}</Txt> : null}
          <DateLine {...published} testID="request-published" />
          {onCompare ? (
            <Button kind="secondary" label={tb("compare.open")} onPress={onCompare} testID="request-compare" />
          ) : null}
        </Card>
      ) : null}
      {state === "reserved" ? (
        <StatusCard icon="clock" title={tb("mine.pausedTitle")} testID="request-paused">
          <Txt>{tb("mine.pausedBody")}</Txt>
          {intent.offers_received > 0 && onCompare ? (
            <Link label={tb("compare.openHistory")} chevron onPress={onCompare} testID="request-compare" />
          ) : null}
        </StatusCard>
      ) : null}
      {state === "closed" ? (
        <>
          <StatusCard icon="check" title={tb("mine.closedTitle")} testID="request-closed">
            <Txt>{tb("mine.closedBody")}</Txt>
          </StatusCard>
          <Received count={intent.offers_received} onCompare={onCompare} />
        </>
      ) : null}
      {state === "expired" ? (
        <>
          <StatusCard icon="clock" title={tb("mine.expiredTitle")} testID="request-expired">
            <Txt>{tb("mine.expiredBody")}</Txt>
            <Txt variant="sub" accessibilityLabel={dated("expiredOn", intent.expires_at, now).spoken}>
              {dated("expiredOn", intent.expires_at, now).text}
            </Txt>
          </StatusCard>
          {/* F18: the offers received before, in the request's history. */}
          {intent.offers_received > 0 ? <Received count={intent.offers_received} onCompare={onCompare} /> : null}
        </>
      ) : null}
      {state === "fulfilled" ? (
        <>
          <StatusCard icon="check" title={tb("mine.fulfilledTitle")} testID="request-fulfilled">
            <Txt>{tb("mine.fulfilledBody")}</Txt>
          </StatusCard>
          <Received count={intent.offers_received} onCompare={onCompare} />
        </>
      ) : null}
      {state === "removed" ? (
        <>
          <StatusCard icon="warning" title={tb("mine.removedTitle")} testID="request-removed">
            <Txt>{tb("mine.removedBody")}</Txt>
          </StatusCard>
          {/* F10: « Contacter l’aide » across the screen under the card. */}
          <Button kind="secondary" label={tb("mine.help")} onPress={onHelp} testID="request-help" />
          {intent.offers_received > 0 && onCompare ? (
            <Button kind="secondary" label={tb("compare.openHistory")} onPress={onCompare} testID="request-compare" />
          ) : null}
        </>
      ) : null}
      {conversations && conversations.length > 0 ? <Conversations rows={conversations} /> : null}
      {state === "active" ? <DateLine {...dated("expires", intent.expires_at, now)} testID="request-expires" /> : null}
      {state === "reserved" ? (
        <DateLine {...dated("validUntil", intent.expires_at, now)} testID="request-valid-until" />
      ) : null}
      {state === "active" ? <ZonesLine names={intent.zones.map((zone) => zone.name)} testID="request-zones" /> : null}
      {state === "active" && manage ? <ActiveCommands manage={manage} openerRef={openerRef} held={held} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  grow: { flex: 1 },
});
