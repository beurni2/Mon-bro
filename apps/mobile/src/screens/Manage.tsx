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
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ComponentRef, RefObject } from "react";
import { type Pressable, StyleSheet, View } from "react-native";

import type { Zone } from "../api/intents.ts";
import { tb } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { FailurePanel, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { tooManyTitle } from "./failures.ts";
import type { Place } from "./Places.tsx";
import { ZoneChoice, ZonesLine } from "./Publish.tsx";

/** A command that's under way. */
export type ManageBusy = "extend" | "close" | "reopen" | null;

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
        | "noZones";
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
  /** F25: when a fulfilled request was opened again, by the answer's time. */
  reopenedAt?: string | null | undefined;
};

/** The button that opens a question, for the reader's focus to come back to when it closes. */
export type OpenerRef = RefObject<ComponentRef<typeof Pressable> | null>;

/** A notice's words: its title and what follows, as shown and as a screen reader is told them. */
export function noticeWords(notice: ManageNotice): { title: string; body: string } {
  switch (notice.kind) {
    case "extended":
      return { title: tb("manage.extendedTitle"), body: tb("manage.extendedBody") };
    case "reopened":
      return { title: tb("manage.reopenedExpiredTitle"), body: tb("manage.reopenedExpiredBody") };
    case "zonesAdded":
      return { title: tb("manage.zonesAddedTitle"), body: tb("manage.zonesAddedBody") };
    case "changed":
    case "noneNow":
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
    case "rateLimited":
      return {
        title: tooManyTitle(notice.wait),
        body: tb(notice.held ? "manage.lostBody" : "manage.rateLimitedBody"),
      };
  }
}

/** The result or failure of the last command, above the request. "Réessayer" only where trying
 * again can do something: after no answer, offline, or a failure the server may not repeat. */
export function ManageNoticePanel({ notice, onRetry }: { notice: ManageNotice; onRetry?: (() => void) | undefined }) {
  const words = noticeWords(notice);
  switch (notice.kind) {
    case "extended":
    case "reopened":
    case "zonesAdded":
      return (
        <StatusCard icon="check" edge="confirmed" title={words.title} testID={`manage-${notice.kind}`}>
          <Txt>{words.body}</Txt>
        </StatusCard>
      );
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
          icon={notice.kind === "failed" ? "warning" : "offline"}
          title={words.title}
          retry={onRetry ? { label: tb("manage.retry"), onPress: onRetry, testID: "manage-retry" } : undefined}
          testID={`manage-${notice.kind}`}
        >
          {words.body}
        </FailurePanel>
      );
    case "rateLimited":
      return (
        <FailurePanel tone="wait" icon="clock" title={words.title} testID="manage-rateLimited">
          {words.body}
        </FailurePanel>
      );
    default:
      return (
        <FailurePanel tone="stopped" icon="warning" title={words.title} testID={`manage-${notice.kind}`}>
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

/** F20's commands under an active request. */
export function ActiveCommands({ manage, openerRef }: { manage: RequestManage; openerRef?: OpenerRef | undefined }) {
  const busy = manage.busy ?? null;
  return (
    <View style={styles.stack} testID="manage-commands">
      {manage.onEdit ? (
        <Button
          kind="secondary"
          label={tb("manage.edit")}
          onPress={manage.onEdit}
          disabled={busy !== null}
          testID="manage-edit"
        />
      ) : null}
      {manage.onZones ? (
        <Button
          kind="secondary"
          label={tb("manage.addZones")}
          onPress={manage.onZones}
          disabled={busy !== null}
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
          disabled={busy !== null && busy !== "extend"}
          testID="manage-extend"
        />
      ) : null}
      {manage.onClose ? (
        <Button
          kind="text"
          label={tb("manage.close")}
          onPress={manage.onClose}
          disabled={busy !== null}
          ref={openerRef}
          testID="manage-close"
        />
      ) : null}
    </View>
  );
}

/** "Fermer ta recherche ?" or "Rouvrir pour un autre article ?": what follows, before it's sent. */
export function ManageAsk({
  ask,
  title,
  onBack,
  onConfirm,
  busy,
  notice,
  onRetry,
}: {
  ask: "close" | "reopen";
  /** The request's product, so the question names what it's about. */
  title: string;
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
            kind="text"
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
      {notice ? <ManageNoticePanel notice={notice} onRetry={onRetry} /> : null}
      <StatusCard icon={closing ? "warning" : "info"} edge={closing ? "warn" : undefined} title={title}>
        <Txt>{closing ? tb("manage.closeBody") : tb("manage.reopenBody")}</Txt>
        <Txt variant="sub">{closing ? tb("manage.closeNote") : tb("manage.reopenNote")}</Txt>
      </StatusCard>
    </Screen>
  );
}

export type AddZonesProps = {
  onBack: () => void;
  title: string;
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
        <Txt variant="strong">{props.title}</Txt>
        <ManageNoticePanel notice={{ kind: "zonesAdded" }} />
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
      {props.notice ? <ManageNoticePanel notice={props.notice} onRetry={props.onRetry} /> : null}
      <ZoneChoice
        withDefaults
        open
        defaultsTitle={tb("manage.zonesNow")}
        defaults={props.zones}
        extra={props.picked}
        others={props.others}
        othersStopped={props.othersStopped}
        adding
        onAdding={() => undefined}
        onToggle={props.onToggle}
        search={props.search}
        onSearch={props.onSearch}
      />
      <Txt variant="sub">{tb("manage.zonesNote")}</Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
});
