// B09 / Conversation (F35), B09 / Conversation sans réponse (F36) and M06 / Conversation (F27): the
// private thread between a request's buyer and one branch (spec §5; ux §06, §16; T10, FQ48;
// docs/plans/stage-2-app-offers.md, part 6c), as the frames draw it:
// - the buyer's: the branch's name, « Gounghin · Offre TCL 43″ … », the request's card with the offer's
//   total and « Voir l’offre », the messages (« Toi » set in on the right, the branch's « Maison Awa ·
//   Gounghin » on the left), F36's « En attente de réponse » after the buyer's last message, « Seule
//   cette boutique peut lire cet échange. », « Comparer les 2 offres », « Ton message » and « Envoyer »;
// - the shop's: Espace Pro's header and role, « Conversation privée », the request's card with « Votre
//   offre … » and « Garantie », the messages (« Acheteur · RCH-4827 » on the left, « Votre boutique ·
//   Gounghin » set in on the right), « Votre réponse », and the branch named above « Envoyer le
//   message » (T20).
// Built from components: a closed thread (read-only), a hidden message, the contact-details note, a
// message not confirmed, older messages, and being read, offline, failed or gone. Every word comes
// from src/requests/threadWords.ts and src/pro/threadWords.ts; these screens only draw it.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Rows, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { ProStalePanel } from "./Pro.tsx";
import { Dock, RoleLine } from "./Products.tsx";
import { Problems, type Stopped } from "./Register.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

/** Words shown, and the same in full for a screen reader. */
export type Said = { text: string; spoken: string };

/** One message, as either side's screen draws it. */
export type MessageView = {
  id: string;
  /** Written by the person reading: set in on the right (F35, F27). */
  mine: boolean;
  author: string;
  /** The words, or a hidden message's note (spec §19). */
  body: string;
  hidden: boolean;
  when: Said;
  /** The whole card as a screen reader hears it, in one. */
  spoken: string;
};

/** The request's card above the messages. */
export type ThreadCardView = {
  reference: Said;
  request: string;
  rows: readonly { label: string; value: string; testID?: string }[];
  link?: { label: string; onPress: () => void } | undefined;
};

/** What a read shows when there's nothing to show yet: being read, stopped, or not there (T7). */
export type ThreadStopped =
  | { kind: "loading"; words: string }
  | { kind: "failed" | "offline"; title: string; body: string; retryLabel: string; onRetry: () => void }
  | { kind: "gone"; title: string; body?: string | undefined };

/** The composer, with what became of the last send. */
export type ComposerView = {
  label: string;
  placeholder: string;
  value: string;
  onChange: (text: string) => void;
  sendLabel: string;
  sendingLabel: string;
  onSend: () => void;
  busy: boolean;
  /** Nothing to send yet, or offline (T52: a command never waits in a queue). */
  held: boolean;
  /** The words look like a phone or an address: said, not refused (the api lane's rule). */
  contact?: { title: string; body: string } | null | undefined;
  /** A send nobody knows the end of ("Réessayer" with the same delivery id, T10), or a refusal. */
  notice?: { title: string; body: string; retry?: { label: string; onPress: () => void } | undefined } | null;
};

export type ThreadProps = {
  /** "buyer": B09's stack with its title bar; "pro": Espace Pro's header, role and title. */
  audience: "buyer" | "pro";
  title: string;
  onBack?: (() => void) | undefined;
  backLabel?: string | undefined;
  header?: ReactNode;
  /** The member's roles at the branch (« Vente »), shown « Rôle · Vente ». */
  role?: string | undefined;
  /** F35's branch name and its line, above the card. */
  heading?: { name: string; line: string } | null | undefined;
  card: ThreadCardView | null;
  messages: readonly MessageView[] | null;
  older?: { label: string; onPress: () => void; busy: boolean; busyLabel: string } | null | undefined;
  /** F36: the buyer's last message waits for the branch. */
  waiting?: { title: string; body: string; when: Said } | null | undefined;
  privateNote?: string | undefined;
  compare?: { label: string; onPress: () => void } | null | undefined;
  /** Read-only: the request ended for the branch; still read, no longer written. */
  closed?: { title: string; body: string } | null | undefined;
  composer: ComposerView | null;
  /** Espace Pro names the branch above its send (T20). */
  dockPlace?: string | undefined;
  stopped?: ThreadStopped | null | undefined;
  /** A read again stopped while the last answer shows (T52). */
  stale?: Stale | null | undefined;
  /** Espace Pro's own panel for a send that stopped (offline or unavailable, same key), and a refusal
   * in words. */
  proStopped?: Stopped | null | undefined;
  refusal?: string | undefined;
  offline?: string | null | undefined;
  /** The newest message's id: each new one scrolls the conversation to its end (src/ui/Screen.tsx
   * `endKey`). The Lab leaves it out, so its states open at their top. */
  followEnd?: string | null | undefined;
};

function Message({ view }: { view: MessageView }) {
  return (
    <View
      accessible
      accessibilityLabel={view.spoken}
      style={[styles.message, view.mine ? styles.mine : styles.theirs]}
      testID={`thread-message-${view.id}`}
    >
      <Txt variant="fine">{view.author}</Txt>
      <Txt tone={view.hidden ? "secondary" : "ink"} testID={`thread-message-${view.id}-body`}>
        {view.body}
      </Txt>
      <Txt variant="fine">{view.when.text}</Txt>
    </View>
  );
}

function Stopped({ stopped }: { stopped: ThreadStopped }) {
  switch (stopped.kind) {
    case "loading":
      return <Txt testID="thread-loading">{stopped.words}</Txt>;
    case "gone":
      return (
        <StatusCard icon="info" title={stopped.title} testID="thread-gone">
          {stopped.body ? <Txt>{stopped.body}</Txt> : null}
        </StatusCard>
      );
    case "offline":
    case "failed":
      return (
        <FailurePanel
          tone="stopped"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={stopped.title}
          retry={{ label: stopped.retryLabel, onPress: stopped.onRetry, testID: "thread-stopped-retry" }}
          testID={`thread-${stopped.kind}`}
        >
          {stopped.body}
        </FailurePanel>
      );
  }
}

/** The composer's field and its send: the send goes in the dock under the branch's name in Espace Pro
 * (F27), under the field for the buyer (F35). */
function composerParts(composer: ComposerView, inDock: boolean) {
  const send = (
    <Button
      kind={inDock ? "primary" : "secondary"}
      label={composer.sendLabel}
      onPress={composer.onSend}
      busy={composer.busy}
      busyLabel={composer.sendingLabel}
      disabled={composer.held}
      testID="thread-send"
    />
  );
  return { field: <ComposerField composer={composer} />, send };
}

function ComposerField({ composer }: { composer: ComposerView }) {
  return (
    <>
      <TextField
        label={composer.label}
        value={composer.value}
        onChange={composer.onChange}
        placeholder={composer.placeholder}
        multiline
        maxLength={1000}
        autoCapitalize="sentences"
        returnKeyType="default"
        editable={!composer.busy}
        testID="thread-field"
      />
      {composer.contact ? (
        <StatusCard icon="warning" title={composer.contact.title} edge="warn" testID="thread-contact">
          <Txt>{composer.contact.body}</Txt>
        </StatusCard>
      ) : null}
      {composer.notice ? (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={composer.notice.title}
          retry={
            composer.notice.retry
              ? { label: composer.notice.retry.label, onPress: composer.notice.retry.onPress, testID: "thread-retry" }
              : undefined
          }
          testID="thread-notice"
        >
          {composer.notice.body}
        </FailurePanel>
      ) : null}
    </>
  );
}

/** F35, F36 and F27, with their states built from components. */
export function ThreadScreen(props: ThreadProps) {
  const pro = props.audience === "pro";
  const composer = props.composer ? composerParts(props.composer, pro) : null;
  const dock = pro && composer && props.dockPlace ? <Dock place={props.dockPlace}>{composer.send}</Dock> : undefined;
  return (
    <Screen
      {...(pro ? {} : { title: props.title })}
      {...(props.onBack ? { onBack: props.onBack } : {})}
      {...(props.backLabel ? { backLabel: props.backLabel } : {})}
      header={props.header}
      tabbed
      dock={dock}
      endKey={props.followEnd}
      testID={props.messages ? "thread" : "thread-waiting"}
    >
      {pro ? <RoleLine role={props.role} /> : null}
      {pro ? (
        <Txt variant="title" accessibilityRole="header">
          {props.title}
        </Txt>
      ) : null}
      {props.heading ? (
        <View style={styles.heading}>
          <Txt variant="title" accessibilityRole="header" testID="thread-branch">
            {props.heading.name}
          </Txt>
          <Txt variant="sub" testID="thread-line">
            {props.heading.line}
          </Txt>
        </View>
      ) : null}
      {props.stale && !pro ? <StalePanel stale={props.stale} id="thread" /> : null}
      {props.stale && pro ? <ProStalePanel stale={props.stale} id="thread" /> : null}
      {props.stopped ? <Stopped stopped={props.stopped} /> : null}
      {props.card ? (
        <Card testID="thread-card">
          <Txt variant="strong" accessibilityLabel={props.card.reference.spoken} testID="thread-reference">
            {props.card.reference.text}
          </Txt>
          <Txt variant="sub">{props.card.request}</Txt>
          <Rows bare rows={props.card.rows} testID="thread-rows" />
          {props.card.link ? (
            <Link label={props.card.link.label} onPress={props.card.link.onPress} chevron testID="thread-offer" />
          ) : null}
        </Card>
      ) : null}
      {props.older ? (
        <Button
          kind="text"
          label={props.older.label}
          onPress={props.older.onPress}
          busy={props.older.busy}
          busyLabel={props.older.busyLabel}
          testID="thread-older"
        />
      ) : null}
      {props.messages?.map((view) => (
        <Message key={view.id} view={view} />
      ))}
      {props.waiting ? (
        <StatusCard icon="clock" title={props.waiting.title} edge="confirmed" testID="thread-waiting-reply">
          <Txt>{props.waiting.body}</Txt>
          <Txt variant="sub" accessibilityLabel={props.waiting.when.spoken}>
            {props.waiting.when.text}
          </Txt>
        </StatusCard>
      ) : null}
      {props.privateNote && props.messages ? (
        <Txt variant="sub" testID="thread-private">
          {props.privateNote}
        </Txt>
      ) : null}
      {props.compare ? (
        <Button kind="secondary" label={props.compare.label} onPress={props.compare.onPress} testID="thread-compare" />
      ) : null}
      {props.closed ? (
        <StatusCard icon="lock" title={props.closed.title} testID="thread-closed">
          <Txt>{props.closed.body}</Txt>
        </StatusCard>
      ) : null}
      {composer ? composer.field : null}
      {composer && !pro ? composer.send : null}
      {pro ? <Problems stopped={props.proStopped} refusal={props.refusal} id="thread-command" /> : null}
      {props.offline ? <Txt variant="sub">{props.offline}</Txt> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 4 },
  message: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  // F35 and F27 set the reader's own messages in from the left, on the screen's cream with a darker
  // edge; the other side's on the card's surface.
  mine: { marginLeft: 28, borderColor: color.control, backgroundColor: color.cream },
  theirs: { marginRight: 28, borderColor: hairline.card },
});
