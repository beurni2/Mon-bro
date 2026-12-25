// A shop's cases (Stage 4, slices 6a and 6b; M19; ux §15, §26; spec §17, §18; docs/plans/stage-4-app-shop-disputes.md,
// docs/plans/stage-4-app-shop-cases.md), as handoff 7's F11 and F12 draw them, their button in the bar at the foot and
// Espace Pro's tabs kept (its check's D1, D6):
// - `CasesPage`, M19 / Assistance: the branch's cases, the ones waiting for an answer first.
// - `ShopCasePage`, M19 / Preuves and M19 / Décision: what's reported, the money it holds, Mon Bro's question over the
//   answer's field, or what was decided, and the way to contest it. What was written before stands over what's asked now.
// - `NewCasePage`, M19 / Nouveau dossier: what it's about, over the shop's first message.
// The photo itself is never drawn, before or after it's sent (T14). Every word comes from src/pro/caseWords.ts and the
// strings; the flow is src/pro/CasesFlow.tsx.
import type { ComponentRef, ReactNode, RefObject } from "react";
import { StyleSheet, View, type Pressable } from "react-native";

import { LONGEST } from "../api/shopCases.ts";
import { tp } from "../copy/index.ts";
import type { CaseListView, NewCaseView, ShopCaseView } from "../pro/caseWords.ts";
import type { Said } from "../pro/counterWords.ts";
import { Button } from "../ui/Button.tsx";
import { Notice } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { News } from "../ui/News.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { hairline } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { PhotoProblem } from "./Attachments.tsx";
import type { PhotoState } from "./Compose.tsx";
import { Unread, type Stops } from "./Money.tsx";
import { Simulated } from "./Payments.tsx";
import { Dock, Refreshing } from "./Pro.tsx";
import { Offline } from "./Register.tsx";
import type { SendNotice } from "./Support.tsx";

export type CasesPageProps = Stops & { view: CaseListView | null; onOpen: (id: string) => void };

/** M19 · « Assistance ». */
export function CasesPage({ header, stale, refreshing, failed, view, onOpen }: CasesPageProps) {
  return (
    <Screen testID={view ? "cases" : "cases-waiting"} tabbed header={header}>
      {view?.simulated ? <Simulated /> : null}
      <Txt variant="title">{tp("cases.title")}</Txt>
      <Unread stale={stale} failed={failed} waiting={view === null} id="cases" title={tp("cases.failed")} />
      {view && view.rows.length === 0 ? <Txt testID="cases-none">{tp("cases.none")}</Txt> : null}
      {view && view.rows.length > 0 ? (
        <View>
          {view.rows.map((row) => (
            <RowLink
              key={row.id}
              title={row.title}
              detail={row.line}
              spoken={row.spoken}
              onPress={() => {
                onOpen(row.id);
              }}
              testID={`case-row-${row.id}`}
            >
              <Txt variant={row.waits ? "strong" : "sub"}>
                {row.status}
                <Room />
              </Txt>
            </RowLink>
          ))}
        </View>
      ) : null}
      <Refreshing since={refreshing} id="cases" />
    </Screen>
  );
}

/** What the shop writes: its answer to the question that waits, something it adds, its appeal, or a case's first message. */
export type AnsweringProps = {
  kind: "answer" | "add" | "contest" | "new";
  text: string;
  onText: (text: string) => void;
  /** Null for an appeal: words alone (the contract). */
  photo: PhotoState | null;
  onPick: (source: "gallery" | "camera") => void;
  onPhotoAgain: () => void;
  onPhotoRemove: () => void;
  notice: SendNotice | null;
  /** Its last try's answer never came: what it sent stays as it is, to be sent again (T54). */
  held: boolean;
  busy: boolean;
  offline: boolean;
  ready: boolean;
  onSend: () => void;
  /** Closes what it adds or contests; an answer to a question isn't closed, nor a first message. */
  onCancel: (() => void) | null;
};

/** One photo, in words alone: added, on its way, ready, or to send again. */
function Photo({ answering, photo }: { answering: AnsweringProps; photo: PhotoState }) {
  const { onPick, onPhotoAgain, onPhotoRemove } = answering;
  const off = answering.busy || answering.held;
  if (photo.kind === "sending")
    return (
      <Txt variant="sub" accessibilityLiveRegion="polite" testID="case-photo-sending">
        {tp("cases.photo.sending")}
      </Txt>
    );
  if (photo.kind === "sent" || photo.kind === "failed" || photo.kind === "checking")
    return (
      <View style={styles.close}>
        <Txt accessibilityLiveRegion="polite" testID={`case-photo-${photo.kind}`}>
          {photo.kind === "sent"
            ? tp("cases.photo.ready")
            : photo.kind === "failed"
              ? tp("cases.photo.failed")
              : tp("attach.errors.slow")}
        </Txt>
        {photo.kind === "sent" ? null : (
          <Link
            label={photo.kind === "failed" ? tp("cases.photo.again") : tp("stopped.retry")}
            role="button"
            onPress={onPhotoAgain}
            disabled={off}
            testID="case-photo-again"
          />
        )}
        <Link
          label={tp("cases.photo.remove")}
          role="button"
          onPress={onPhotoRemove}
          disabled={off}
          testID="case-photo-remove"
        />
      </View>
    );
  return (
    <View style={styles.close}>
      {photo.kind === "gone" ? (
        <Txt accessibilityRole="alert" testID="case-photo-gone">
          {tp("cases.photo.gone")}
        </Txt>
      ) : null}
      <Link
        label={tp("attach.gallery")}
        role="button"
        onPress={() => {
          onPick("gallery");
        }}
        disabled={off}
        testID="case-photo-add"
      />
      <Link
        label={tp("attach.camera")}
        role="button"
        onPress={() => {
          onPick("camera");
        }}
        disabled={off}
        testID="case-photo-camera"
      />
      <PhotoProblem error={photo.kind === "none" ? photo.refusal : null} testID="case-photo" />
    </View>
  );
}

const Words = ({ said, strong, testID }: { said: Said; strong?: boolean; testID?: string }) => (
  <Txt variant={strong ? "strong" : "sub"} accessibilityLabel={said.spoken} testID={testID}>
    {said.text}
    <Room />
  </Txt>
);

/** The bar at the foot: the one button. */
const Sender = ({ answering }: { answering: AnsweringProps }) => (
  <Dock>
    <Offline offline={answering.offline} />
    <Button
      label={tp(`cases.${answering.kind}.send`)}
      onPress={answering.onSend}
      busy={answering.busy}
      busyLabel={tp(`cases.${answering.kind}.sending`)}
      disabled={answering.busy || answering.offline || !answering.ready}
      testID="case-send"
    />
  </Dock>
);

/** The field and its photo. `under`: said between them and what the last try did. */
const Field = ({ answering, under }: { answering: AnsweringProps; under?: ReactNode }) => (
  <>
    <TextField
      label={tp(`cases.${answering.kind}.label`)}
      value={answering.text}
      onChange={answering.onText}
      multiline
      maxLength={LONGEST}
      autoCapitalize="sentences"
      editable={!answering.busy}
      held={answering.held}
      opens={answering.kind === "add" || answering.kind === "contest"}
      testID="case-text"
    />
    {answering.photo ? <Photo answering={answering} photo={answering.photo} /> : null}
    {under}
    {answering.notice ? (
      <News said={answering.notice.text}>
        <Notice icon={answering.notice.wait ? "clock" : "warning"} testID="case-notice">
          {answering.notice.text}
        </Notice>
      </News>
    ) : null}
    {answering.onCancel ? (
      <Link
        label={tp("cases.add.cancel")}
        role="button"
        onPress={answering.onCancel}
        disabled={answering.busy}
        testID="case-cancel"
      />
    ) : null}
  </>
);

/** What a send did, or that things moved on. */
const Told = ({ told }: { told: string | null }) =>
  told ? (
    <News said={told}>
      <Notice testID="shop-case-told">{told}</Notice>
    </News>
  ) : null;

export type ShopCasePageProps = Stops & {
  view: ShopCaseView | null;
  /** The case isn't there, or isn't this person's to read (T7). */
  gone: boolean;
  /** What a send did, or that the case moved on. */
  told: string | null;
  /** The field is open: a question waits, or something is being added. */
  answering: AnsweringProps | null;
  onAdd: () => void;
  /** « Ajouter une précision »: the focus comes back to it once the field is closed (T51). */
  openerRef?: RefObject<ComponentRef<typeof Pressable> | null> | undefined;
  /** « Contester cette décision », while it may be, by whoever may. */
  onContest: (() => void) | null;
  contesterRef?: RefObject<ComponentRef<typeof Pressable> | null> | undefined;
};

/** M19 / Preuves and M19 / Décision. */
export function ShopCasePage(props: ShopCasePageProps) {
  const { header, stale, refreshing, failed, view, gone, told, answering } = props;
  const { onAdd, openerRef, onContest, contesterRef } = props;
  return (
    <Screen
      testID={view ? "shop-case" : "shop-case-waiting"}
      tabbed
      header={header}
      dock={view && answering ? <Sender answering={answering} /> : undefined}
    >
      {view ? (
        <>
          {view.simulated ? <Simulated /> : null}
          <Txt variant="title" testID="shop-case-title">
            {view.title}
          </Txt>
          <Words said={view.reference} testID="shop-case-reference" />
        </>
      ) : (
        <Txt variant="title">{tp("cases.title")}</Txt>
      )}
      <Unread
        stale={stale}
        failed={failed}
        waiting={view === null && !gone}
        id="shop-case"
        title={tp("cases.oneFailed")}
      />
      {gone ? <Txt testID="shop-case-gone">{tp("cases.gone")}</Txt> : null}
      <Told told={told} />
      {view ? (
        <>
          {view.about || view.money.length > 0 || view.decision ? (
            <View style={styles.about}>
              {view.about ? (
                <>
                  <Words said={view.about.title} strong testID="shop-case-about" />
                  {view.about.line ? <Words said={view.about.line} testID="shop-case-line" /> : null}
                </>
              ) : null}
              {view.money.map((line) => (
                <Words key={line.text} said={line} strong testID="shop-case-money" />
              ))}
              {view.toReturn ? (
                <>
                  <Txt variant="sub">{view.toReturn.why}</Txt>
                  <Words said={view.toReturn.reference} strong testID="shop-case-to-return" />
                </>
              ) : null}
              {view.decision ? <Words said={view.decision.on} testID="shop-case-decided" /> : null}
            </View>
          ) : null}
          {view.reason ? <Txt testID="shop-case-reason">{view.reason}</Txt> : null}
          {view.decision ? <Txt testID="shop-case-message">{view.decision.message}</Txt> : null}
          {view.written.map((one) => (
            <View key={one.id} style={styles.close} testID={`written-${one.id}`}>
              <Words said={one.who} />
              {one.text ? <Txt>{one.text}</Txt> : null}
              {one.photos ? <Txt variant="sub">{one.photos}</Txt> : null}
            </View>
          ))}
          {view.status ? (
            <View style={styles.close}>
              <Txt variant="strong" testID="shop-case-status">
                {view.status}
                <Room />
              </Txt>
              {view.meanwhile ? (
                <Txt variant="sub" testID="shop-case-meanwhile">
                  {view.meanwhile}
                </Txt>
              ) : null}
            </View>
          ) : null}
          {view.question && answering?.kind !== "contest" ? (
            <Txt variant="strong" testID="shop-case-question">
              {view.question.text}
              <Room />
            </Txt>
          ) : null}
          {answering ? (
            <Field
              answering={answering}
              under={
                answering.kind === "contest" ? (
                  <Txt variant="sub">{tp("cases.contest.note")}</Txt>
                ) : view.question ? (
                  <Words said={view.question.by} testID="shop-case-by" />
                ) : null
              }
            />
          ) : null}
          {onContest && (answering === null || answering.kind === "answer") ? (
            <View style={styles.close}>
              <Link
                ref={contesterRef}
                label={tp("cases.contest.open")}
                role="button"
                onPress={onContest}
                testID="case-contest"
              />
              <Txt variant="sub">{tp("cases.contest.note")}</Txt>
            </View>
          ) : null}
          {view.mayAdd && !answering ? (
            <Link ref={openerRef} label={tp("cases.add.open")} role="button" onPress={onAdd} testID="case-add" />
          ) : null}
        </>
      ) : null}
      <Refreshing since={refreshing} id="shop-case" />
    </Screen>
  );
}

export type NewCasePageProps = Stops & {
  /** Null until the sale it's about is read. */
  view: NewCaseView | null;
  /** The sale isn't among the blocked ones. */
  gone: boolean;
  /** Nothing was sent, and why. */
  told: string | null;
  answering: AnsweringProps;
};

/** M19 / Nouveau dossier. */
export function NewCasePage({ header, stale, refreshing, failed, view, gone, told, answering }: NewCasePageProps) {
  return (
    <Screen
      testID={view ? "new-case" : "new-case-waiting"}
      tabbed
      header={header}
      dock={view ? <Sender answering={answering} /> : undefined}
    >
      {view?.simulated ? <Simulated /> : null}
      <Txt variant="title">{tp("cases.new.title")}</Txt>
      <Unread
        stale={view ? null : stale}
        failed={failed}
        waiting={view === null && !gone}
        id="new-case"
        title={tp("cases.new.failed")}
      />
      {gone ? <Txt testID="new-case-gone">{tp("cases.new.gone")}</Txt> : null}
      <Told told={told} />
      {view ? (
        <>
          <View style={styles.about}>
            <Words said={view.title} strong testID="new-case-about" />
            {view.line ? <Words said={view.line} /> : null}
          </View>
          <Field answering={answering} under={<Txt variant="sub">{tp("cases.new.note")}</Txt>} />
        </>
      ) : null}
      <Refreshing since={view ? null : refreshing} id="new-case" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  close: { gap: 4 },
  // F11 and F12: what the case is about, closed by a thin line.
  about: { gap: 4, borderBottomWidth: 1, borderBottomColor: hairline.row, paddingBottom: 12 },
});
