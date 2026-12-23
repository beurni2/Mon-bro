// Reporting to Mon Bro (spec §19), wherever something offers it: a message of the other side in a private
// thread (B09, M06; src/screens/Thread.tsx) and a request a shop received (M05; src/screens/Leads.tsx). The
// button, its panel with the reasons, the thanks, and what became of a report that stopped, as handoff 4's
// part 3 (F36 to F38) and part 6 (F20, F21) draw them for messages. The words come from the flows
// (src/requests/reportFlow.ts); this file only draws them.
import { useEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";

import { useFocusOnClose, type Focusable } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, StatusCard } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { useLabAnchor } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { Problems, type Stopped } from "./Register.tsx";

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

/** The panel that reports one thing, open under its button: a message of the other side (part 6d), or a
 * request, for a shop (M05). */
export type ReportPanelView = {
  /** What it reports: the message's id, or the request's. */
  target: string;
  title: string;
  question: string;
  reasons: readonly { value: string; label: string }[];
  reason: string | null;
  onReason: (value: string) => void;
  /** Whether the reason chosen takes words: a request that isn't for the shop takes none (FQ102). */
  takesNote: boolean;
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

/** One thing's report: its button, still there above its panel while it's open (part 3's F36, part 6's
 * F20); once reported, « Message signalé » in its place, and the thanks under what was just reported
 * (F37). */
export type ReportItemView = {
  label: string;
  /** What a screen reader hears for the button, when more than its label. */
  spoken?: string | undefined;
  doneLabel: string;
  reported: boolean;
  thanked: boolean;
  thanks: { title: string; body: string };
  /** The button waits while a report is sent or in doubt. */
  held: boolean;
  onOpen: () => void;
  panel: ReportPanelView | null;
};

type PanelProps = {
  /** The tests' names: "thread-report", "lead-report". */
  name: string;
  panel: ReportPanelView;
  /** Espace Pro's: its send is the screen's main action, under the branch it's sent for (T20). */
  pro: boolean;
  place: string | undefined;
};

/** A report's parts, for the screen to place: `action`, the button or what became of it; `after`, the
 * thanks or the open panel, under it. For a screen reader (T51, ux §03): the panel takes the focus as it
 * opens, gives it back to the button when it closes, and the thanks takes it once the report is received.
 * `suffix` tells one message's from another's in the tests' names. */
export function useReportParts(
  report: ReportItemView,
  { name, suffix = "", pro, place }: Omit<PanelProps, "panel"> & { suffix?: string },
): { action: ReactNode; after: ReactNode } {
  const { reported } = report;
  const thanked = reported && report.thanked;
  const panel = reported ? null : report.panel;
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
      <Txt variant="strong" tone="secondary" style={styles.doneText} testID={`${name}ed${suffix}`}>
        {report.doneLabel}
      </Txt>
    </View>
  ) : (
    <Button
      ref={opener}
      kind="text"
      label={report.label}
      {...(report.spoken === undefined ? {} : { spoken: report.spoken })}
      disabled={report.held}
      onPress={report.onOpen}
      testID={`${name}${suffix}`}
    />
  );
  const after = (
    <>
      {thanked ? (
        <View
          ref={thanks}
          accessible
          accessibilityLabel={`${report.thanks.title}. ${report.thanks.body}`}
          testID={`${name}-thanks${suffix}`}
        >
          <StatusCard icon="check" title={report.thanks.title} edge="confirmed">
            <Txt>{report.thanks.body}</Txt>
          </StatusCard>
        </View>
      ) : null}
      {panel ? <OpenPanel name={name} panel={panel} pro={pro} place={place} /> : null}
    </>
  );
  return { action, after };
}

/** The panel, the block the Lab's « Signaler » states open at, so its reasons show. */
function OpenPanel(props: PanelProps) {
  const anchor = useLabAnchor();
  return (
    <View ref={anchor}>
      <ReportPanel {...props} />
    </View>
  );
}

function ReportPanel({ name, panel, pro, place }: PanelProps) {
  const group = useRef<Focusable | null>(null);
  useEffect(() => {
    if (group.current) AccessibilityInfo.sendAccessibilityEvent(group.current, "focus");
  }, []);
  return (
    <Card testID={`${name}-panel`} style={styles.panel}>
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
            testID={`${name}-reason-${reason.value}`}
          />
        ))}
      </View>
      {panel.takesNote ? (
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
          testID={`${name}-note`}
        />
      ) : null}
      <Txt variant="sub" testID={`${name}-privacy`}>
        {panel.privacy}
      </Txt>
      {/* The branch the report is sent for (part 6's F20; T20). */}
      {pro && place ? <Txt variant="fine">{place}</Txt> : null}
      {panel.notice ? <NoticePanel notice={panel.notice} id={name} /> : null}
      {pro ? <Problems stopped={panel.proStopped} refusal={panel.refusal} id={name} /> : null}
      <Button
        kind={pro ? "primary" : "secondary"}
        label={panel.sendLabel}
        onPress={panel.onSend}
        busy={panel.busy}
        busyLabel={panel.sendingLabel}
        disabled={panel.held}
        testID={`${name}-send`}
      />
      <Button
        kind="text"
        label={panel.cancelLabel}
        onPress={panel.onCancel}
        disabled={panel.locked}
        testID={`${name}-cancel`}
      />
    </Card>
  );
}

/** Part 3's notice for what became of a send or a report (F34, F38). */
export function NoticePanel({ notice, id }: { notice: NoticeView; id: string }) {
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

const styles = StyleSheet.create({
  // « Message signalé » in its button's place, across the screen or the message (part 3's F37).
  done: { minHeight: touch, justifyContent: "center", paddingHorizontal: 14 },
  doneText: { textAlign: "center", fontFamily: "SourceSans3_600SemiBold" },
  // Part 3's and part 6's panel: a forest edge of 2 points.
  panel: { borderWidth: 2, borderColor: color.forest },
});
