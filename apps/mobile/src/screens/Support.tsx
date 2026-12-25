// B30 · Assistance (ux §25, §15; spec §14, §17; T13, T14, T47 to T51; docs/plans/stage-2-app-support.md),
// as handoff 3's part 1 draws it:
// - F51 · Joindre une preuve: « Signaler un problème », what it's about with its reference carried,
//   « Que s’est-il passé ? », « Joindre une preuve » and « Envoyer mon dossier » in the dock.
// - F52 · Envoi à reprendre: the case is open and only its photo isn't there: « Renvoyer cette photo ».
// - F53 · Pris en charge, F54 · Résolu, F55 · Recours: the case's own page, its history in steps.
// The photo itself is never drawn, before or after it's sent: only its labelled place (T14). What
// sending does to a pickup is said before the button. Every computed word comes from
// src/requests/supportWords.ts; the flows (src/requests/CaseFormFlow.tsx, CaseFlow.tsx) decide.
import { Fragment, type ComponentRef, type RefObject } from "react";
import { StyleSheet, View, type Pressable } from "react-native";

import type { PaymentProblem } from "../api/payments.ts";
import type { CaseAbout } from "../api/support.ts";
import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import type { AboutView, CaseView, MoneyRow } from "../requests/supportWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, StatusCard, useStacked } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { News } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Timeline } from "../ui/Timeline.tsx";
import { Room, Txt } from "../ui/Txt.tsx";
import type { PhotoState } from "./Compose.tsx";
import { Simulated } from "./Payments.tsx";

/** The contract's longest statement, precision and appeal. */
const LONGEST = 1000;

/** The evidence as its flow holds it: one photo at a time. */
export type EvidenceProps = {
  photo: PhotoState;
  onPick: (source: "gallery" | "camera") => void;
  onRetry: () => void;
  onRemove: () => void;
  /** While its case is being sent: nothing changes under it. */
  held: boolean;
};

export type SendNotice = { text: string; wait: boolean };

export type CaseStop =
  | { kind: "loading" }
  | { kind: "gone" }
  | { kind: "offline"; onRetry: () => void }
  | { kind: "failed"; onRetry: () => void };

const Words = ({ said, testID }: { said: Said; testID?: string }) => (
  <Txt variant="sub" accessibilityLabel={said.spoken} testID={testID}>
    {said.text}
  </Txt>
);

/** Amounts in rows, each heard with its amount in words. */
function Money({ rows, testID }: { rows: readonly MoneyRow[]; testID: string }) {
  const stacked = useStacked();
  return (
    <View testID={testID}>
      {rows.map((row, index) => (
        <View
          key={row.label}
          accessible
          accessibilityLabel={row.spoken}
          style={[styles.money, stacked && styles.moneyStacked, index > 0 && styles.rule]}
        >
          <Txt variant="sub" style={stacked ? undefined : styles.grow}>
            {row.label}
            <Room />
          </Txt>
          <Txt variant="strong">
            {row.value}
            <Room />
          </Txt>
        </View>
      ))}
    </View>
  );
}

function PhotoPlace() {
  return (
    <View style={styles.photo} accessible accessibilityLabel={tb("support.photoBox")} testID="support-photo-box">
      <Icon name="image" color={color.ink} size={28} />
      <Txt variant="fine" tone="ink" style={styles.centered}>
        {tb("support.photoBox")}
      </Txt>
    </View>
  );
}

/** F51's evidence: « Ajouter une photo » or « Prendre une photo », then where it stands. */
function Evidence({ evidence }: { evidence: EvidenceProps }) {
  const { photo, onPick, onRetry, onRemove, held } = evidence;
  const placed =
    photo.kind === "sending" || photo.kind === "sent" || photo.kind === "failed" || photo.kind === "checking";
  return (
    <View style={styles.stack} testID="support-evidence">
      <Txt variant="section" accessibilityRole="header">
        {tb("support.evidence")}
      </Txt>
      {placed ? (
        <>
          <PhotoPlace />
          {photo.kind === "sending" ? (
            <Txt variant="sub" accessibilityLiveRegion="polite" testID="support-photo-sending">
              {tb("compose.photoSending")}
            </Txt>
          ) : photo.kind === "sent" ? (
            <Txt accessibilityLiveRegion="polite" testID="support-photo-sent">
              {tb("support.photoReady")}
            </Txt>
          ) : (
            <>
              <View accessibilityLiveRegion="polite" style={styles.badges}>
                <Badge
                  label={photo.kind === "checking" ? tb("compose.photoErrors.slow") : tb("support.photoFailed")}
                  testID={`support-photo-${photo.kind}`}
                />
              </View>
              <Button
                kind="secondary"
                icon="refresh"
                label={photo.kind === "checking" ? tb("find.retry") : tb("compose.photoRetry")}
                onPress={onRetry}
                disabled={held}
                testID="support-photo-retry"
              />
            </>
          )}
          {photo.kind === "sending" ? null : (
            <Link
              label={tb("compose.photoRemove")}
              role="button"
              onPress={onRemove}
              disabled={held}
              testID="support-photo-remove"
            />
          )}
        </>
      ) : (
        <>
          {photo.kind === "gone" ? (
            <Txt variant="strong" accessibilityRole="alert" testID="support-photo-gone">
              {tb("compose.photoGone")}
            </Txt>
          ) : null}
          <Button
            kind="secondary"
            icon="image"
            label={tb("support.photoAdd")}
            onPress={() => {
              onPick("gallery");
            }}
            disabled={held}
            testID="support-photo-add"
          />
          <Link
            label={tb("compose.photoCamera")}
            role="button"
            onPress={() => {
              onPick("camera");
            }}
            disabled={held}
            testID="support-photo-camera"
          />
          {photo.kind === "none" && photo.refusal ? (
            <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="support-photo-refused">
              {tb(`compose.photoErrors.${photo.refusal}`)}
            </Txt>
          ) : null}
        </>
      )}
      <Txt variant="sub">{tb("support.photoNote")}</Txt>
    </View>
  );
}

/** Why a send can't go, or didn't: one line each, before its button. */
function SendLines({ notice, offline, id }: { notice: SendNotice | null; offline: boolean; id: string }) {
  return (
    <>
      {notice ? (
        <Notice icon={notice.wait ? "clock" : "warning"} testID={`${id}-notice`}>
          {notice.text}
        </Notice>
      ) : null}
      {offline ? (
        <Txt variant="sub" testID={`${id}-offline`}>
          {tb("support.offline")}
        </Txt>
      ) : null}
    </>
  );
}

/** What a page says while there's nothing to show: a case's, the form's, or Moi's list's. */
export function Stopped({
  stopped,
  loading = tb("support.loading"),
  failed = tb("support.failed"),
  gone = tb("support.gone"),
  id,
}: {
  stopped: CaseStop;
  loading?: string;
  failed?: string;
  gone?: string;
  id: string;
}) {
  if (stopped.kind === "loading")
    return (
      <Txt variant="sub" accessibilityLiveRegion="polite" testID={`${id}-loading`}>
        {loading}
      </Txt>
    );
  if (stopped.kind === "gone") return <Notice testID={`${id}-gone`}>{gone}</Notice>;
  return (
    <FailurePanel
      look="notice"
      tone="stopped"
      icon={stopped.kind === "offline" ? "offline" : "warning"}
      title={failed}
      retry={{ label: tb("receipt.retry"), onPress: stopped.onRetry, testID: `${id}-${stopped.kind}-retry` }}
      testID={`${id}-${stopped.kind}`}
    >
      {stopped.kind === "offline" ? tb("receipt.failedBody") : undefined}
    </FailurePanel>
  );
}

/** What was last read, offline or after a read that failed, with when (T49). */
export type StaleCase = { reason: "offline" | "failed"; refreshedAt: Said | null; onRetry: () => void };

export function StaleNotice({ stale, failed, id }: { stale: StaleCase; failed: string; id: string }) {
  return (
    <FailurePanel
      look="notice"
      tone="wait"
      icon={stale.reason === "offline" ? "offline" : "warning"}
      title={stale.reason === "offline" ? tb("home.offlineTitle") : failed}
      when={stale.refreshedAt ?? undefined}
      retry={{ label: tb("receipt.retry"), onPress: stale.onRetry, testID: `${id}-retry` }}
      testID={id}
    >
      {tb("receipt.staleBody")}
    </FailurePanel>
  );
}

/** What the form says while what it's about can't be shown. */
const formWords = (type: CaseAbout["type"]) =>
  type === "payment"
    ? { loading: tb("payments.loadingOne"), failed: tb("payments.failedOne"), gone: tb("payments.gone") }
    : type === "intent" || type === "none"
      ? { loading: tb("edit.loading"), failed: tb("mine.failedTitle"), gone: tb("support.requestGone") }
      : { loading: tb("support.loading"), failed: tb("support.failed"), gone: tb("support.formGone") };

export type CaseFormProps = {
  onBack: () => void;
  /** What it's about. A request or nothing in particular isn't a problem to report: « Contacter
   * l’assistance », and where the answer will be. A pickup's case stops its handover: said before
   * « Envoyer mon dossier ». */
  type: CaseAbout["type"];
  about: AboutView | null;
  /** About a payment that several things may be wrong with: which one, asked first and alone. */
  problem: {
    choices: readonly { value: PaymentProblem; label: string }[];
    chosen: PaymentProblem | null;
    onChoose: (problem: PaymentProblem) => void;
  } | null;
  stopped: CaseStop | null;
  text: string;
  onText: (text: string) => void;
  evidence: EvidenceProps;
  notice: SendNotice | null;
  /** A try's answer is unknown: the text is held as sent. */
  held: boolean;
  busy: boolean;
  offline: boolean;
  onSend: () => void;
  /** It can't be opened: a case stands already (« Suivre mon dossier »), or it ended meanwhile. */
  refused: { title: string; body: string | null; onFollow: (() => void) | null } | null;
};

/** B30 / Joindre une preuve (F51), and on its components B30 / Paiement and B30 / Contacter l’assistance. */
export function CaseForm(props: CaseFormProps) {
  const { onBack, type, about, problem, stopped, refused, text, busy, held, offline } = props;
  const contact = type === "intent" || type === "none";
  const shown = stopped === null;
  const unsaid = problem !== null && problem.chosen === null;
  // The problem first, then what happened. What's written stays in sight, whatever becomes of the choice above it.
  const later = text === "" && (unsaid || refused !== null);
  const follow = refused?.onFollow ?? null;
  return (
    <Screen
      title={tb("support.pageTitle")}
      onBack={onBack}
      backLabel={tb("support.pageTitle")}
      testID={shown ? "support-form" : "support-form-waiting"}
      dock={
        !shown ? undefined : refused ? (
          follow ? (
            <Button label={tb("support.follow")} onPress={follow} testID="support-follow" />
          ) : undefined
        ) : (
          <Button
            label={tb("support.send")}
            onPress={props.onSend}
            busy={busy}
            busyLabel={tb("support.sending")}
            disabled={offline || unsaid || text.trim() === ""}
            testID="support-send"
          />
        )
      }
    >
      {stopped ? <Stopped stopped={stopped} {...formWords(type)} id="support-form" /> : null}
      {shown ? (
        <>
          {about?.simulated ? <Simulated /> : null}
          <Txt variant="title">{contact ? tb("support.contactTitle") : tb("support.formTitle")}</Txt>
          {contact ? <Txt testID="support-contact-note">{tb("support.contactNote")}</Txt> : null}
          {about ? (
            <Card testID="support-about">
              <Txt variant="strong" accessibilityLabel={about.reference.spoken}>
                {about.reference.text}
                <Room />
              </Txt>
              <Txt variant="sub">{about.line}</Txt>
              {about.money.length > 0 ? <Money rows={about.money} testID="support-about-money" /> : null}
              {about.note ? (
                <View style={styles.ruled}>
                  <Txt variant="sub">{about.note}</Txt>
                </View>
              ) : null}
            </Card>
          ) : null}
          {refused ? (
            <StatusCard icon="info" title={refused.title} testID="support-refused">
              {refused.body ? <Txt>{refused.body}</Txt> : null}
            </StatusCard>
          ) : null}
          {problem ? (
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={tb("support.whichProblem")}
              testID="support-problem"
            >
              <Txt variant="section" accessibilityRole="header">
                {tb("support.whichProblem")}
              </Txt>
              {problem.choices.map(({ value, label }) => (
                <RadioRow
                  key={value}
                  label={label}
                  checked={problem.chosen === value}
                  onPress={() => {
                    problem.onChoose(value);
                  }}
                  disabled={busy || held}
                  testID={`support-problem-${value}`}
                />
              ))}
            </View>
          ) : null}
          <News said={later ? null : tb("support.what")}>
            <TextField
              label={contact ? tb("support.message") : tb("support.what")}
              value={text}
              onChange={props.onText}
              multiline
              maxLength={LONGEST}
              autoCapitalize="sentences"
              editable={!busy}
              held={held || refused !== null}
              testID="support-text"
            />
          </News>
          {refused ? null : (
            <>
              {later ? null : <Evidence evidence={props.evidence} />}
              {type === "reservation" ? (
                <Txt variant="sub" testID="support-holds">
                  {tb("support.holds")}
                </Txt>
              ) : null}
              <SendLines notice={props.notice} offline={offline} id="support-send" />
            </>
          )}
        </>
      ) : null}
    </Screen>
  );
}

export type PhotoPendingProps = {
  onBack: () => void;
  simulated: boolean;
  title: Said;
  about: readonly Said[];
  opened: Said;
  statement: string;
  evidence: EvidenceProps;
  notice: SendNotice | null;
  offline: boolean;
  onSee: () => void;
};

/** B30 / Envoi à reprendre (F52): the case is open; its photo is on its way, or didn't arrive. */
export function PhotoPending(props: PhotoPendingProps) {
  const { photo } = props.evidence;
  const failed = photo.kind === "failed" || photo.kind === "checking";
  return (
    <Screen
      title={tb("support.pageTitle")}
      onBack={props.onBack}
      backLabel={tb("support.pageTitle")}
      testID="support-photo-pending"
    >
      {props.simulated ? <Simulated /> : null}
      <Txt variant="title" accessibilityLabel={props.title.spoken}>
        {props.title.text}
        <Room />
      </Txt>
      <View style={styles.badges}>
        <Badge
          label={photo.kind === "sending" ? tb("support.badges.open") : tb("support.badges.photo")}
          testID="support-state"
        />
      </View>
      {props.about.map((line, index) => (
        <Words key={index} said={line} />
      ))}
      <StatusCard
        icon={failed ? "warning" : "check"}
        title={tb("support.savedTitle")}
        edge={failed ? "warn" : "confirmed"}
        testID="support-saved"
      >
        {failed ? <Txt>{tb("support.photoFailedBody")}</Txt> : null}
        <Words said={props.opened} />
      </StatusCard>
      <Card testID="support-statement">
        <Txt variant="section" accessibilityRole="header">
          {tb("support.statement")}
        </Txt>
        <Txt>{props.statement}</Txt>
      </Card>
      <Evidence evidence={props.evidence} />
      <SendLines notice={props.notice} offline={props.offline} id="support-photo" />
      <Link label={tb("support.see")} chevron onPress={props.onSee} testID="support-see" />
    </Screen>
  );
}

/** One text the buyer adds to their case: a precision or their appeal. */
export type AddingProps = {
  kind: "add" | "contest";
  text: string;
  onText: (text: string) => void;
  /** A precision may carry a photo; an appeal is words alone (the contract). */
  evidence: EvidenceProps | null;
  notice: SendNotice | null;
  held: boolean;
  busy: boolean;
  offline: boolean;
  /** Nothing to send yet, or its photo is still on its way. */
  ready: boolean;
  onSend: () => void;
  onCancel: () => void;
};

const ADDING = {
  add: { label: "support.addLabel", send: "support.addSend", sending: "support.addSending" },
  contest: { label: "support.contestLabel", send: "support.contestSend", sending: "support.contestSending" },
} as const;

function Adding({ adding }: { adding: AddingProps }) {
  const words = ADDING[adding.kind];
  return (
    <View style={styles.stack} testID={`case-${adding.kind}`}>
      <TextField
        label={tb(words.label)}
        value={adding.text}
        onChange={adding.onText}
        multiline
        maxLength={LONGEST}
        autoCapitalize="sentences"
        editable={!adding.busy}
        held={adding.held}
        opens
        testID={`case-${adding.kind}-text`}
      />
      {adding.kind === "contest" ? <Txt variant="sub">{tb("support.contestNote")}</Txt> : null}
      {adding.evidence ? <Evidence evidence={adding.evidence} /> : null}
      <SendLines notice={adding.notice} offline={adding.offline} id={`case-${adding.kind}`} />
      <Button
        label={tb(words.send)}
        onPress={adding.onSend}
        busy={adding.busy}
        busyLabel={tb(words.sending)}
        disabled={adding.offline || !adding.ready}
        testID={`case-${adding.kind}-send`}
      />
      <Button
        kind="text"
        label={tb("support.cancel")}
        onPress={adding.onCancel}
        disabled={adding.busy}
        testID={`case-${adding.kind}-cancel`}
      />
    </View>
  );
}

export type CasePageProps = {
  onBack: () => void;
  view: CaseView | null;
  stopped: CaseStop | null;
  /** The case as last read, with when (T49). */
  stale: StaleCase | null;
  /** What just happened, or why a send changed nothing. */
  notice: string | null;
  adding: AddingProps | null;
  onAdd: () => void;
  onContest: () => void;
  /** Whichever of the two is there: the focus comes back to it once the text is sent or given up (T51). */
  openerRef?: RefObject<ComponentRef<typeof Pressable> | null> | undefined;
  /** Where the case leads: the reservation, the receipt, or the search it came from. */
  ways: readonly { label: string; onPress: () => void; testID: string }[];
};

/** B30 / Pris en charge, Résolu, Recours (F53 to F55): the buyer's case. */
export function CasePage(props: CasePageProps) {
  const { onBack, view, stopped, stale, notice, adding, onAdd, onContest, openerRef, ways } = props;
  return (
    <Screen
      title={tb("support.pageTitle")}
      onBack={onBack}
      backLabel={tb("support.pageTitle")}
      testID={view ? "case" : "case-waiting"}
    >
      {stale ? <StaleNotice stale={stale} failed={tb("support.failed")} id="case-stale" /> : null}
      {stopped ? <Stopped stopped={stopped} id="case" /> : null}
      {view ? (
        <>
          {view.simulated ? <Simulated /> : null}
          <Txt variant="title" accessibilityLabel={view.title.spoken} testID="case-title">
            {view.title.text}
            <Room />
          </Txt>
          <View style={styles.badges}>
            <Badge label={view.badge} testID="case-state" />
          </View>
          {view.about.map((line, index) => (
            <Words key={index} said={line} testID={`case-about-${String(index)}`} />
          ))}
          {notice ? <Notice testID="case-notice">{notice}</Notice> : null}
          {view.appeal ? (
            <>
              <Card testID="case-contested">
                <Txt variant="section" accessibilityRole="header">
                  {tb("support.contested")}
                </Txt>
                <Txt>{view.appeal.contested.title}</Txt>
                <Txt>{view.appeal.contested.body}</Txt>
                <Words said={view.appeal.contested.line} />
              </Card>
              <Card testID="case-appeal">
                <Txt variant="section" accessibilityRole="header">
                  {tb("support.appeal")}
                </Txt>
                <Txt>{view.appeal.statement}</Txt>
                <Words said={view.appeal.sent} />
              </Card>
              {view.appeal.answer ? (
                <StatusCard icon="check" edge="confirmed" title={tb("support.answered")} testID="case-answer">
                  <Txt>{view.appeal.answer.text}</Txt>
                  {view.appeal.answer.line ? <Words said={view.appeal.answer.line} /> : null}
                </StatusCard>
              ) : null}
            </>
          ) : null}
          {view.status ? (
            <StatusCard icon={view.status.icon} title={view.status.title} edge={view.status.edge} testID="case-status">
              {view.status.body ? <Txt>{view.status.body}</Txt> : null}
              {view.status.line ? <Words said={view.status.line} /> : null}
            </StatusCard>
          ) : null}
          {view.consequences ? (
            <Card testID="case-consequences">
              <Txt variant="section" accessibilityRole="header">
                {tb("support.consequences")}
              </Txt>
              {view.consequences.rows.length > 0 ? (
                <Money rows={view.consequences.rows} testID="case-consequences-money" />
              ) : null}
              {view.consequences.lines.map((line, index) => (
                <Fragment key={index}>
                  <Words said={line} />
                </Fragment>
              ))}
            </Card>
          ) : null}
          <Txt variant="section" accessibilityRole="header">
            {tb("support.history")}
          </Txt>
          <Timeline
            steps={view.steps}
            words={{ done: tb("support.stepDone"), now: tb("support.stepNow") }}
            testID="case-step"
          />
          {adding ? (
            <Adding adding={adding} />
          ) : view.mayAdd ? (
            <Button ref={openerRef} kind="secondary" label={tb("support.add")} onPress={onAdd} testID="case-add-open" />
          ) : view.mayContest ? (
            <Button
              ref={openerRef}
              kind="secondary"
              label={tb("support.contest")}
              onPress={onContest}
              testID="case-contest-open"
            />
          ) : null}
          {ways.map((way) => (
            <Link key={way.testID} label={way.label} chevron onPress={way.onPress} testID={way.testID} />
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  grow: { flex: 1 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  centered: { alignSelf: "stretch", textAlign: "center" },
  // `.evidence`: the photo's labelled place, dashed.
  photo: {
    minHeight: 200,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.control,
    borderRadius: radius.card,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 16,
  },
  money: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  moneyStacked: { flexDirection: "column", alignItems: "stretch", gap: 2, paddingVertical: 8 },
  rule: { borderTopWidth: 1, borderTopColor: hairline.card },
  ruled: { borderTopWidth: 1, borderTopColor: hairline.card, paddingTop: 10 },
});
