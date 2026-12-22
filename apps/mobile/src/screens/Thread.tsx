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
//   message » (T20), as part 6 draws them again (F19 to F22): the report's button in the buyer's
//   message, its panel in the reply's place, and the reply in the dock with its send.
// Built from components: older messages, and being read, offline or failed; and part 6d's « Signaler
// ce message » under the other side's messages, with its panel, its thanks and what became of a report
// that stopped. Handoff 4's part 3 draws the buyer's other states (F31 to F39, slice 8.3c): a closed
// thread, a hidden message, the contact-details note, a message not confirmed, a conversation not
// there, the report, its thanks and a report not confirmed, and a conversation with no offer; with
// them the messages' shape and the report's panel, which part 6 draws the same for Espace Pro. Every
// word comes from src/requests/threadWords.ts, src/pro/threadWords.ts and the flows; these screens
// only draw it.
import { useEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Screen, useLabAnchor } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { useFocusOnClose, type Focusable } from "../ui/a11y.ts";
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
  | {
      kind: "gone";
      title: string;
      body?: string | undefined;
      /** The buyer's way back to the request, in the dock (part 3's F35), whatever the reason (T7). */
      back?: { label: string; onPress: () => void } | undefined;
    };

/** What became of a send or a report, in part 3's notice (src/ui/Card.tsx `FailurePanel`
 * `look="notice"`): `lost`, nobody knows the end of it (the clock in its circle, F34, F38); `wait`,
 * too many tries (the clock alone); `refused` (the warning). « Réessayer » sends the same key again,
 * held while offline (T52). */
export type NoticeView = {
  kind: "lost" | "wait" | "refused";
  title: string;
  body: string;
  retry?: { label: string; onPress: () => void; disabled?: boolean | undefined } | undefined;
};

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
  /** Nothing to send yet, offline (T52: a command never waits in a queue), or a send in doubt. */
  held: boolean;
  /** A send nobody knows the end of: its words wait as they were (the field read-only), and only the
   * notice's « Réessayer » sends them again, under the same delivery id (part 3's F34; T10, T54). */
  locked?: boolean | undefined;
  /** The words look like a phone or an address: said, not refused (the api lane's rule). */
  contact?: { title: string; body: string } | null | undefined;
  /** The buyer's: a send nobody knows the end of (« Réessayer » with the same delivery id, T10), too
   * many tries, or a refusal. */
  notice?: NoticeView | null | undefined;
};

/** Part 6d: the panel that reports one of the other side's messages, open under it. */
export type ReportPanelView = {
  messageId: string;
  title: string;
  question: string;
  reasons: readonly { value: string; label: string }[];
  reason: string | null;
  onReason: (value: string) => void;
  noteLabel: string;
  noteHint: string;
  note: string;
  onNote: (text: string) => void;
  /** The other side never learns of it. */
  privacy: string;
  sendLabel: string;
  sendingLabel: string;
  onSend: () => void;
  busy: boolean;
  /** Being sent, or sent with no answer yet (« Réessayer » alone settles it): its choices wait. */
  locked: boolean;
  /** No reason yet, « Autre motif » without a note, or offline (T52). */
  held: boolean;
  cancelLabel: string;
  onCancel: () => void;
  /** The buyer's: a report nobody knows the end of (« Réessayer », the same key, T54), too many tries,
   * or a refusal. */
  notice?: NoticeView | null | undefined;
  /** Espace Pro's own panel for a report that stopped (the same key), and a refusal in words. */
  proStopped?: Stopped | null | undefined;
  refusal?: string | undefined;
};

/** Part 6d: « Signaler ce message » under each of the other side's messages that isn't hidden, still
 * there above its panel while it's open (part 3's F36, part 6's F20); once reported, « Message signalé »
 * in its place, and the thanks under the one just reported (F37). */
export type ReportView = {
  label: string;
  /** What a screen reader hears for one message's button: whose message, and when. */
  spoken: (view: MessageView) => string;
  doneLabel: string;
  reported: readonly string[];
  thanked: string | null;
  thanks: { title: string; body: string };
  /** Every message's button waits while a report is sent or in doubt. */
  held: boolean;
  onOpen: (messageId: string) => void;
  panel: ReportPanelView | null;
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
  /** Part 6d: reporting the other side's messages; left out where nothing can be reported. */
  report?: ReportView | null | undefined;
  /** The buyer's way back to the request from a conversation opened by its thread, under « Envoyer »
   * (part 3's F39). */
  backToRequest?: { label: string; onPress: () => void } | null | undefined;
};

/** A message, heard as one; `children`, Espace Pro's report button, inside it but heard apart (part
 * 6's F20). Its time is lighter in Espace Pro (F19 to F22) than for the buyer (part 3). */
function Message({ view, pro, children }: { view: MessageView; pro: boolean; children?: ReactNode }) {
  return (
    <View
      style={[styles.message, view.mine ? styles.mine : styles.theirs, view.hidden ? styles.hidden : null]}
      testID={`thread-bubble-${view.id}`}
    >
      <View accessible accessibilityLabel={view.spoken} style={styles.words} testID={`thread-message-${view.id}`}>
        <Txt variant="fine">{view.author}</Txt>
        <Txt tone={view.hidden ? "secondary" : "ink"} testID={`thread-message-${view.id}-body`}>
          {view.body}
        </Txt>
        <Txt variant={pro ? "sub" : "fine"}>{view.when.text}</Txt>
      </View>
      {children}
    </View>
  );
}

/** One message and, for the other side's, its report: the button (in Espace Pro's message, under the
 * buyer's), then its panel while open, or what came of it. A message reported is the block the Lab's
 * « Message signalé » states open at. For a screen reader (T51, ux §03): the panel takes the focus as
 * it opens, gives it back to the button when it closes, and the thanks takes it once the report is
 * received. */
function Entry({
  view,
  report,
  pro,
  place,
}: {
  view: MessageView;
  report: ReportView | null | undefined;
  pro: boolean;
  place: string | undefined;
}) {
  const anchor = useLabAnchor();
  if (!report || view.mine || view.hidden)
    return (
      <View style={styles.entry}>
        <Message view={view} pro={pro} />
      </View>
    );
  const reported = report.reported.includes(view.id);
  return (
    <View ref={reported ? anchor : undefined} style={styles.entry}>
      <Reported view={view} report={report} pro={pro} place={place} />
    </View>
  );
}

function Reported({
  view,
  report,
  pro,
  place,
}: {
  view: MessageView;
  report: ReportView;
  pro: boolean;
  place: string | undefined;
}) {
  const reported = report.reported.includes(view.id);
  const thanked = reported && report.thanked === view.id;
  const panel = !reported && report.panel?.messageId === view.id ? report.panel : null;
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  const thanks = useRef<Focusable | null>(null);
  useFocusOnClose(panel !== null, opener);
  useEffect(() => {
    if (thanked && thanks.current) AccessibilityInfo.sendAccessibilityEvent(thanks.current, "focus");
  }, [thanked]);
  // Once reported, written words in the button's place, not a held button (one is struck through),
  // then the thanks (part 3's F37; Espace Pro's the same, part 6 drawing none).
  const action = reported ? (
    <View style={styles.done}>
      <Txt variant="strong" tone="secondary" style={styles.doneText} testID={`thread-reported-${view.id}`}>
        {report.doneLabel}
      </Txt>
    </View>
  ) : (
    <Button
      ref={opener}
      kind="text"
      label={report.label}
      spoken={report.spoken(view)}
      disabled={report.held}
      onPress={() => {
        report.onOpen(view.id);
      }}
      testID={`thread-report-${view.id}`}
    />
  );
  return (
    <>
      <Message view={view} pro={pro}>
        {pro ? action : null}
      </Message>
      {pro ? null : action}
      {thanked ? (
        <View
          ref={thanks}
          accessible
          accessibilityLabel={`${report.thanks.title}. ${report.thanks.body}`}
          testID={`thread-report-thanks-${view.id}`}
        >
          <StatusCard icon="check" title={report.thanks.title} edge="confirmed">
            <Txt>{report.thanks.body}</Txt>
          </StatusCard>
        </View>
      ) : null}
      {panel ? <OpenPanel panel={panel} pro={pro} place={place} /> : null}
    </>
  );
}

/** The panel, the block the Lab's « Signaler un message » states open at, so its reasons show. */
function OpenPanel(props: { panel: ReportPanelView; pro: boolean; place: string | undefined }) {
  const anchor = useLabAnchor();
  return (
    <View ref={anchor}>
      <ReportPanel {...props} />
    </View>
  );
}

function ReportPanel({ panel, pro, place }: { panel: ReportPanelView; pro: boolean; place: string | undefined }) {
  const group = useRef<Focusable | null>(null);
  useEffect(() => {
    if (group.current) AccessibilityInfo.sendAccessibilityEvent(group.current, "focus");
  }, []);
  return (
    <Card testID="thread-report-panel" style={styles.panel}>
      <Txt variant="section" accessibilityRole="header">
        {panel.title}
      </Txt>
      <Txt variant="strong">{panel.question}</Txt>
      <View ref={group} accessibilityRole="radiogroup" accessibilityLabel={panel.question}>
        {panel.reasons.map((reason) => (
          <RadioRow
            key={reason.value}
            label={reason.label}
            checked={panel.reason === reason.value}
            onPress={() => {
              panel.onReason(reason.value);
            }}
            disabled={panel.locked}
            testID={`thread-report-reason-${reason.value}`}
          />
        ))}
      </View>
      <TextField
        label={panel.noteLabel}
        hint={panel.noteHint}
        value={panel.note}
        onChange={panel.onNote}
        multiline
        maxLength={500}
        autoCapitalize="sentences"
        returnKeyType="default"
        held={panel.locked}
        testID="thread-report-note"
      />
      <Txt variant="sub" testID="thread-report-privacy">
        {panel.privacy}
      </Txt>
      {/* The branch the report is sent for (part 6's F20; T20). */}
      {pro && place ? <Txt variant="fine">{place}</Txt> : null}
      {panel.notice ? <NoticePanel notice={panel.notice} id="thread-report" /> : null}
      {pro ? <Problems stopped={panel.proStopped} refusal={panel.refusal} id="thread-report" /> : null}
      <Button
        kind={pro ? "primary" : "secondary"}
        label={panel.sendLabel}
        onPress={panel.onSend}
        busy={panel.busy}
        busyLabel={panel.sendingLabel}
        disabled={panel.held}
        testID="thread-report-send"
      />
      <Button
        kind="text"
        label={panel.cancelLabel}
        onPress={panel.onCancel}
        disabled={panel.locked}
        testID="thread-report-cancel"
      />
    </Card>
  );
}

function Stopped({ stopped, pro }: { stopped: ThreadStopped; pro: boolean }) {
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
          {...(pro ? { look: "outlined" as const } : {})}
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

/** Whether Espace Pro's reply sits in the dock with its send, as part 6's F22 draws it: with the phone's
 * own text size on a window tall enough to keep messages in view above the keyboard; else at the foot
 * of the messages, as F27 drew it, its send alone in the dock. */
const ROOMY = 780;
function useReplyInDock(pro: boolean) {
  const stacked = useStacked();
  const { height } = useWindowDimensions();
  return pro && !stacked && height >= ROOMY;
}

/** The composer's parts: its field, what's said of the words, and its send (in Espace Pro's dock under
 * the branch's name; under the field for the buyer, F35). */
function composerParts(composer: ComposerView, inDock: boolean) {
  const send = (
    <Button
      kind="primary"
      label={composer.sendLabel}
      onPress={composer.onSend}
      busy={composer.busy}
      busyLabel={composer.sendingLabel}
      disabled={composer.held}
      testID="thread-send"
    />
  );
  return {
    field: <ComposerField composer={composer} inDock={inDock} />,
    said: <ComposerSaid composer={composer} />,
    send,
  };
}

/** Part 3's notice for what became of a send or a report (F34, F38). */
function NoticePanel({ notice, id }: { notice: NoticeView; id: string }) {
  return (
    <FailurePanel
      look="notice"
      tone={notice.kind === "wait" ? "wait" : "stopped"}
      icon={notice.kind === "refused" ? "warning" : "clock"}
      title={notice.title}
      retry={
        notice.retry
          ? {
              label: notice.retry.label,
              onPress: notice.retry.onPress,
              disabled: notice.retry.disabled,
              testID: `${id}-retry`,
            }
          : undefined
      }
      testID={`${id}-notice`}
    >
      {notice.body}
    </FailurePanel>
  );
}

function ComposerField({ composer, inDock }: { composer: ComposerView; inDock: boolean }) {
  return (
    <TextField
      label={composer.label}
      value={composer.value}
      onChange={composer.onChange}
      placeholder={composer.placeholder}
      multiline
      // In the dock it grows by a few lines, then scrolls, so the messages keep their room.
      bounded={inDock}
      maxLength={1000}
      autoCapitalize="sentences"
      returnKeyType="default"
      editable={!composer.busy}
      held={composer.locked === true}
      testID="thread-field"
    />
  );
}

/** What's said of the words: contact details in them (part 3's F33, neutral on both sides), and what
 * became of the last send. */
function ComposerSaid({ composer }: { composer: ComposerView }) {
  return (
    <>
      {composer.contact ? (
        <StatusCard icon="info" title={composer.contact.title} testID="thread-contact">
          <Txt>{composer.contact.body}</Txt>
        </StatusCard>
      ) : null}
      {composer.notice ? <NoticePanel notice={composer.notice} id="thread" /> : null}
    </>
  );
}

/** F35, F36 and F27, with their states built from components. */
export function ThreadScreen(props: ThreadProps) {
  const pro = props.audience === "pro";
  const replyInDock = useReplyInDock(pro);
  // Espace Pro's report is written in the reply's place, whose words wait (part 6's F20, F21).
  const reporting = pro && Boolean(props.report?.panel);
  const composer = props.composer && !reporting ? composerParts(props.composer, replyInDock) : null;
  const docked = replyInDock && composer !== null;
  // With the reply in the dock, what's said of it (contact details in its words, what became of the
  // last send) stands at the body's foot: each brings the foot into view as it appears.
  const said = docked
    ? [
        props.composer?.contact ? "contact" : "",
        props.proStopped ? "stopped" : "",
        props.refusal === undefined ? "" : "refusal",
      ].join("·")
    : "··";
  const endKey = props.followEnd === undefined || said === "··" ? props.followEnd : `${props.followEnd ?? ""} ${said}`;
  const back = !pro && props.stopped?.kind === "gone" ? props.stopped.back : undefined;
  const dock =
    pro && composer && props.dockPlace ? (
      <Dock place={props.dockPlace}>
        {replyInDock ? composer.field : null}
        {composer.send}
      </Dock>
    ) : back ? (
      <Button label={back.label} onPress={back.onPress} testID="thread-gone-back" />
    ) : undefined;
  return (
    <Screen
      {...(pro ? {} : { title: props.title })}
      {...(props.onBack ? { onBack: props.onBack } : {})}
      {...(props.backLabel ? { backLabel: props.backLabel } : {})}
      header={props.header}
      tabbed
      dock={dock}
      endKey={endKey}
      {...(replyInDock ? { keepsFoot: docked } : {})}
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
      {/* Its own ids: offline, it shows beside the notice of a send in doubt (`thread-retry`). */}
      {props.stale && !pro ? <StalePanel stale={props.stale} id="thread-read" /> : null}
      {props.stale && pro ? <ProStalePanel stale={props.stale} id="thread" /> : null}
      {props.stopped ? <Stopped stopped={props.stopped} pro={pro} /> : null}
      {props.card ? (
        <Card testID="thread-card">
          <Txt
            variant={pro ? "section" : "strong"}
            accessibilityLabel={props.card.reference.spoken}
            testID="thread-reference"
          >
            {props.card.reference.text}
          </Txt>
          <Txt variant="sub">{props.card.request}</Txt>
          {props.card.rows.length > 0 ? <Rows bare rows={props.card.rows} testID="thread-rows" /> : null}
          {props.card.link ? (
            // Part 3's F31 to F38: a text button across the card, centred, no chevron.
            <Button kind="text" label={props.card.link.label} onPress={props.card.link.onPress} testID="thread-offer" />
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
        <Entry key={view.id} view={view} report={props.report} pro={pro} place={props.dockPlace} />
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
      {composer && !replyInDock ? composer.field : null}
      {composer ? composer.said : null}
      {composer && !pro ? composer.send : null}
      {props.backToRequest && !pro ? (
        <Button
          kind="text"
          label={props.backToRequest.label}
          onPress={props.backToRequest.onPress}
          testID="thread-back-request"
        />
      ) : null}
      {pro ? <Problems stopped={props.proStopped} refusal={props.refusal} id="thread-command" /> : null}
      {props.offline ? <Txt variant="sub">{props.offline}</Txt> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 4 },
  entry: { gap: 8 },
  // « Message signalé » in its button's place, across the screen or the message (part 3's F37).
  done: { minHeight: touch, justifyContent: "center", paddingHorizontal: 14 },
  doneText: { textAlign: "center", fontFamily: "SourceSans3_600SemiBold" },
  // Part 3's and part 6's panel: a forest edge of 2 points.
  panel: { borderWidth: 2, borderColor: color.forest },
  message: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  words: { gap: 6 },
  // F35 and F27 set the reader's own messages in from the left, on the screen's cream with a darker
  // edge; the other side's on the card's surface. Part 3 (F31 to F39) and part 6 (F19 to F22) cut the
  // corner on the author's side small: the other side's at the bottom left, one's own at the bottom
  // right.
  mine: { marginLeft: 28, borderColor: color.control, backgroundColor: color.cream, borderBottomRightRadius: 4 },
  theirs: { marginRight: 28, borderColor: hairline.card, borderBottomLeftRadius: 4 },
  // A message Mon Bro hid: its edge dashed (part 3's F32; part 6 draws it the same).
  hidden: { borderStyle: "dashed" },
});
