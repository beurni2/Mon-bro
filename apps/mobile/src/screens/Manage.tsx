// B08's commands (spec §4, §28; T1, T17, T26, T54; docs/plans/stage-2-app-requests.md, part 4e), as
// handoff 3's part 1 draws them where it does:
// - F20 · Aucune réponse: under an active request, "Ajouter des zones à cette recherche",
//   "Prolonger ma recherche" and "Fermer ma recherche" ("Modifier ma recherche" is part 4f's).
// - F24 · Expirée: "Rouvrir ma recherche", pinned at the foot.
// - F25 · Rouverte: "Recherche rouverte pour un autre article", once a fulfilled request is opened
//   again for another unit.
// Built from components: the questions before closing (nothing opens a closed request again) and
// before reopening a fulfilled one (its offers need their shops again), each command's result or
// failure, and the screen that adds zones to a published request. The flow
// (src/requests/ManageFlow.tsx) holds every piece of state; these only draw it.
// Rebuilt from handoff 4's part 4 (slice 8.4a): the notices in part 3's look, neutral whatever went
// wrong (F18, F19, F20); the commands held offline or while a try's end is unknown (F05, F20); the
// questions with the product's card, their note beside its icon and the way out an outlined button
// (F12, F13); zones to add under « Rechercher une zone » (F16), and the product's name as the title
// once added (F17).
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ComponentRef, RefObject } from "react";
import { type Pressable, StyleSheet, View } from "react-native";

import type { Zone } from "../api/intents.ts";
import type { AskedProduct } from "../requests/terms.ts";
import { tb } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Notice, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { ProductHead } from "./Compose.tsx";
import { tooManyTitle } from "./failures.ts";
import type { Place } from "./Places.tsx";
import { ZoneChoice, ZonesLine } from "./Publish.tsx";

/** A command that's under way. */
export type ManageBusy = "extend" | "close" | "reopen" | null;

/** A command that changes the request, as B08's detail offers them. */
type Command = "edit" | "zones" | "extend" | "close" | "reopen";

/** What the last command did, or why it did nothing (or may have). */
export type ManageNotice =
  | { kind: "extended" | "reopened" | "zonesAdded" }
  | {
      kind:
        | "changed"
        | "noneNow"
        | "lost"
        | "offline"
        | "failed"
        | "zoneClosed"
        | "expired"
        | "tooMany"
        | "expiredNow"
        | "noZones"
        /** As many open requests as one keeps at a time (FQ173): this one stays as it is. */
        | "openLimit";
    }
  /** Too many tries; `held`: a try of this command with no answer is still held, and may have been
   * applied, so the words don't say nothing changed. */
  | { kind: "rateLimited"; wait: number | null; held?: boolean | undefined };

/** The commands B08's detail offers, as its request's state allows them (the contract refuses the
 * rest): each present only when its handler is given. */
export type RequestManage = {
  /** Part 4f: "Modifier ma recherche", on an active request whose product can still be read. */
  onEdit?: (() => void) | undefined;
  onZones?: (() => void) | undefined;
  onExtend?: (() => void) | undefined;
  onClose?: (() => void) | undefined;
  /** An expired request's "Rouvrir ma recherche", or a fulfilled one's "Rouvrir pour un autre
   * article". */
  onReopen?: (() => void) | undefined;
  busy?: ManageBusy | undefined;
  notice?: ManageNotice | null | undefined;
  onRetry?: (() => void) | undefined;
  /** The command of a try with no answer still held, whose button sends exactly that try again. */
  heldAction?: "extend" | "close" | "reopen" | null | undefined;
  /** F25: when a fulfilled request was opened again, by the answer's time. */
  reopenedAt?: string | null | undefined;
};

/** A try with no answer still held (lost, or too many tries after it): what the detail shows may
 * be behind what the server did, so it says when it was read (part 4's F20). */
export const triesUnknown = (notice: ManageNotice | null | undefined): boolean =>
  notice?.kind === "lost" || (notice?.kind === "rateLimited" && notice.held === true);

/** Which commands that would change the request wait (part 4's F05, F20; T54): every one offline;
 * while a try with no answer is said, every one but the way to send that try again, so no other
 * command goes out before its end is known: the notice's « Réessayer » when there is one, else the
 * try's own button (a question's try, asked again; or the command again after too many tries). Once
 * a read shows the request moved on, nothing waits. */
export function commandWaits(manage: RequestManage | undefined, offline: boolean): (command: Command) => boolean {
  if (offline) return () => true;
  const held = manage?.heldAction ?? null;
  if (!triesUnknown(manage?.notice) || held === null) return () => false;
  if (manage?.onRetry) return () => true;
  return (command) => command !== held;
}

/** The button that opens a question, for the reader's focus to come back to when it closes. */
export type OpenerRef = RefObject<ComponentRef<typeof Pressable> | null>;

/** Who receives a request, in a sentence of it: the shops that registered a matching product (T65), or those of the
 * category the buyer sent it to, when nobody had the product (ADR-094). */
const reaches = (
  sentence: "reopenBody" | "reopenedExpiredBody" | "extendedBody" | "zonesAddedBody" | "noneNowBody" | "zonesNote",
  category: string | null,
) => (category === null ? tb(`manage.${sentence}`) : tb(`manage.category.${sentence}`, { category }));

/** A notice's words: its title and what follows, as shown and as a screen reader is told them. `category`: the one whose
 * shops the request was sent to, if it was. */
export function noticeWords(notice: ManageNotice, category: string | null): { title: string; body: string } {
  switch (notice.kind) {
    case "extended":
      return { title: tb("manage.extendedTitle"), body: reaches("extendedBody", category) };
    case "reopened":
      return { title: tb("manage.reopenedExpiredTitle"), body: reaches("reopenedExpiredBody", category) };
    case "zonesAdded":
      return { title: tb("manage.zonesAddedTitle"), body: reaches("zonesAddedBody", category) };
    case "noneNow":
      return { title: tb("manage.noneNowTitle"), body: reaches("noneNowBody", category) };
    case "changed":
    case "lost":
    case "offline":
    case "failed":
      return { title: tb(`manage.${notice.kind}Title`), body: tb(`manage.${notice.kind}Body`) };
    case "zoneClosed":
      return { title: tb("manage.failedTitle"), body: tb("manage.zoneClosed") };
    case "expired":
      return { title: tb("manage.failedTitle"), body: tb("manage.zonesExpired") };
    case "tooMany":
      return { title: tb("manage.failedTitle"), body: tb("manage.zonesTooMany") };
    case "expiredNow":
      return { title: tb("manage.zonesExpiredNowTitle"), body: tb("manage.zonesExpiredNowBody") };
    case "noZones":
      return { title: tb("manage.zonesClosedNowTitle"), body: tb("manage.zonesClosedNowBody") };
    case "openLimit":
      return { title: tb("publish.openLimitTitle"), body: tb("manage.openLimitBody") };
    case "rateLimited":
      return {
        title: tooManyTitle(notice.wait),
        body: tb(notice.held ? "manage.lostBody" : "manage.rateLimitedBody"),
      };
  }
}

/** The result or failure of the last command, above the request. "Réessayer" only where trying
 * again can do something: after no answer, offline, or a failure the server may not repeat. In part
 * 3's notice look (handoff 4's part 4): a request changed since and no shop able to answer now are
 * information, not errors (F18, F19); a try with no answer keeps its clock in the circle (F20). */
export function ManageNoticePanel({
  notice,
  category,
  onRetry,
  retryHeld = false,
}: {
  notice: ManageNotice;
  category: string | null;
  onRetry?: (() => void) | undefined;
  /** Offline, « Réessayer » waits: nothing would go (as part 3's notices, 8.3b and 8.3c). */
  retryHeld?: boolean | undefined;
}) {
  const words = noticeWords(notice, category);
  switch (notice.kind) {
    case "extended":
    case "reopened":
    case "zonesAdded":
      return (
        <StatusCard icon="check" edge="confirmed" title={words.title} testID={`manage-${notice.kind}`}>
          <Txt>{words.body}</Txt>
        </StatusCard>
      );
    case "changed":
    case "noneNow":
    case "openLimit":
    case "expiredNow":
    case "noZones":
      return (
        <StatusCard icon="info" title={words.title} testID={`manage-${notice.kind}`}>
          <Txt>{words.body}</Txt>
        </StatusCard>
      );
    case "lost":
    case "offline":
    case "failed":
      return (
        <FailurePanel
          tone="stopped"
          look="notice"
          icon={notice.kind === "failed" ? "warning" : notice.kind === "lost" ? "clock" : "offline"}
          title={words.title}
          retry={
            onRetry
              ? { label: tb("manage.retry"), onPress: onRetry, disabled: retryHeld, testID: "manage-retry" }
              : undefined
          }
          testID={`manage-${notice.kind}`}
        >
          {words.body}
        </FailurePanel>
      );
    case "rateLimited":
      return (
        <FailurePanel tone="wait" look="notice" icon="clock" title={words.title} testID="manage-rateLimited">
          {words.body}
        </FailurePanel>
      );
    default:
      return (
        <FailurePanel tone="stopped" look="notice" icon="warning" title={words.title} testID={`manage-${notice.kind}`}>
          {words.body}
        </FailurePanel>
      );
  }
}

/** F25's card: the request opened again for another unit. */
export function Reopened({ at, now, onHistory }: { at: string; now: string; onHistory?: (() => void) | undefined }) {
  return (
    <StatusCard icon="check" edge="confirmed" title={tb("manage.reopenedTitle")} testID="manage-reopened-another">
      <Txt>{tb("manage.reopenedBody")}</Txt>
      <Txt variant="sub" accessibilityLabel={tb("manage.reopenedAt", { date: formatFullDateTime(at) })}>
        {tb("manage.reopenedAt", { date: formatDateTime(at, { now }) })}
      </Txt>
      {onHistory ? (
        <Link label={tb("compare.previousHistory")} chevron onPress={onHistory} testID="request-compare" />
      ) : null}
    </StatusCard>
  );
}

/** F20's commands under an active request; `held` says which wait (`commandWaits`, part 4's F05,
 * F20). */
export function ActiveCommands({
  manage,
  openerRef,
  held = () => false,
}: {
  manage: RequestManage;
  openerRef?: OpenerRef | undefined;
  held?: ((command: Command) => boolean) | undefined;
}) {
  const busy = manage.busy ?? null;
  const waits = (command: Command) => held(command) || busy !== null;
  return (
    <View style={styles.stack} testID="manage-commands">
      {manage.onEdit ? (
        <Button
          kind="secondary"
          label={tb("manage.edit")}
          onPress={manage.onEdit}
          disabled={waits("edit")}
          testID="manage-edit"
        />
      ) : null}
      {manage.onZones ? (
        <Button
          kind="secondary"
          label={tb("manage.addZones")}
          onPress={manage.onZones}
          disabled={waits("zones")}
          testID="manage-zones"
        />
      ) : null}
      {manage.onExtend ? (
        <Button
          kind="secondary"
          label={tb("manage.extend")}
          onPress={manage.onExtend}
          busy={busy === "extend"}
          busyLabel={tb("manage.extending")}
          disabled={held("extend") || (busy !== null && busy !== "extend")}
          testID="manage-extend"
        />
      ) : null}
      {manage.onClose ? (
        <Button
          kind="text"
          label={tb("manage.close")}
          onPress={manage.onClose}
          disabled={waits("close")}
          ref={openerRef}
          testID="manage-close"
        />
      ) : null}
    </View>
  );
}

/** The request's product as the questions show it (part 4's F12, F13): its kind's tag, title and
 * brand line beside its catalog photo (or the labelled missing photo, FQ19). */
export type AskProduct = AskedProduct;

/** "Fermer ta recherche ?" or "Rouvrir pour un autre article ?": what follows, before it's sent. */
export function ManageAsk({
  ask,
  product,
  category,
  onBack,
  onConfirm,
  busy,
  notice,
  onRetry,
}: {
  ask: "close" | "reopen";
  /** The request's product, so the question shows what it's about. */
  product: AskProduct;
  /** The category whose shops the request was sent to, if it was. */
  category: string | null;
  onBack: () => void;
  onConfirm: () => void;
  busy: boolean;
  notice?: ManageNotice | null | undefined;
  onRetry?: (() => void) | undefined;
}) {
  const closing = ask === "close";
  return (
    <Screen
      title={tb("mine.detailTitle")}
      onBack={onBack}
      backLabel={tb("manage.backAsk")}
      tabbed
      dock={
        <View style={styles.stack}>
          <Button
            label={closing ? tb("manage.close") : tb("manage.reopenAnother")}
            onPress={onConfirm}
            busy={busy}
            busyLabel={closing ? tb("manage.closing") : tb("manage.reopening")}
            testID="manage-confirm"
          />
          <Button
            kind="secondary"
            label={closing ? tb("manage.closeKeep") : tb("manage.reopenKeep")}
            onPress={onBack}
            disabled={busy}
            testID="manage-keep"
          />
        </View>
      }
      testID={closing ? "manage-ask-close" : "manage-ask-reopen"}
    >
      <Txt variant="title" accessibilityRole="header">
        {closing ? tb("manage.closeTitle") : tb("manage.reopenTitle")}
      </Txt>
      {notice ? <ManageNoticePanel notice={notice} category={category} onRetry={onRetry} /> : null}
      <Card testID="manage-ask-product">
        <ProductHead product={product} />
      </Card>
      <Notice icon={closing ? "warning" : "info"} testID="manage-ask-body">
        {closing ? tb("manage.closeBody") : reaches("reopenBody", category)}
      </Notice>
      {/* F12: closing can't be undone, in bold; F13: the offers' new confirmation. */}
      <Txt variant={closing ? "strong" : "body"} testID="manage-ask-note">
        {closing ? tb("manage.closeNote") : tb("manage.reopenNote")}
      </Txt>
    </Screen>
  );
}

export type AddZonesProps = {
  onBack: () => void;
  title: string;
  /** The category whose shops the request was sent to, if it was. */
  category: string | null;
  /** The request's zones now, fixed. */
  zones: readonly Zone[];
  /** The zones ticked to add. */
  picked: readonly Zone[];
  /** The city's open zones not in the request; null while they're read or once that stopped. */
  others: readonly Place[] | null;
  othersStopped: boolean;
  onToggle: (zone: Zone) => void;
  search: string;
  onSearch: (text: string) => void;
  onSend: () => void;
  busy: boolean;
  /** The request no longer takes zones (expired or changed since): nothing can be sent. */
  blocked?: boolean | undefined;
  notice?: ManageNotice | null | undefined;
  onRetry?: (() => void) | undefined;
  /** Once added: the request's zones as the answer gives them, and the way back. */
  done?: { zones: readonly string[] } | undefined;
};

/** B08 · Ajouter des zones: the request's zones fixed, the city's others to tick, then "Ajouter ces
 * zones" (T17: Mes zones never change here). No count before sending: the server's preview counts Mes
 * zones as they are now, which may not be the request's (T73); the answer's shows on the detail. */
export function AddZones(props: AddZonesProps) {
  if (props.done)
    return (
      <Screen
        title={tb("manage.zonesTitle")}
        onBack={props.onBack}
        backLabel={tb("manage.backAsk")}
        tabbed
        dock={<Button label={tb("manage.backAsk")} onPress={props.onBack} testID="manage-zones-done" />}
        testID="manage-zones-added"
      >
        <Txt variant="title" accessibilityRole="header">
          {props.title}
        </Txt>
        <ManageNoticePanel notice={{ kind: "zonesAdded" }} category={props.category} />
        <ZonesLine names={props.done.zones} testID="manage-zones-now" />
      </Screen>
    );
  return (
    <Screen
      title={tb("manage.zonesTitle")}
      onBack={props.onBack}
      backLabel={tb("manage.backAsk")}
      tabbed
      dock={
        <Button
          label={tb("manage.zonesSend")}
          onPress={props.onSend}
          busy={props.busy}
          busyLabel={tb("manage.zonesSending")}
          disabled={props.picked.length === 0 || Boolean(props.blocked)}
          {...(props.picked.length === 0 ? { hint: tb("manage.zonesPick") } : {})}
          testID="manage-zones-send"
        />
      }
      testID="manage-zones-form"
    >
      <Txt variant="title" accessibilityRole="header">
        {tb("manage.zonesTitle")}
      </Txt>
      <Txt variant="sub">{props.title}</Txt>
      {props.notice ? (
        <ManageNoticePanel notice={props.notice} category={props.category} onRetry={props.onRetry} />
      ) : null}
      <ZoneChoice
        defaultsTitle={tb("manage.zonesNow")}
        defaults={props.zones}
        extra={props.picked}
        others={props.others}
        othersStopped={props.othersStopped}
        onToggle={props.onToggle}
        search={props.search}
        onSearch={props.onSearch}
      />
      <Txt variant="sub">{reaches("zonesNote", props.category)}</Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
});
