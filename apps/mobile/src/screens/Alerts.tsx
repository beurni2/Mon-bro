// « Mes alertes » (Stage 3, slice 8; ux §15, §25; spec §20; docs/plans/stage-3-app-alerts.md), as handoff 6 draws
// B25, its differences in docs/design/handoff-6/check.md:
// - B25 / Créer une alerte: the pack, one amount, the lowest price confirmed with its hour (D10), the zones
//   and for how long, and one button.
// - B25 / Prix cible atteint: each alert's own facts together, the same way on both, apart from the price that
//   reached it (D9), with the chevron every line that opens a page has (D8).
// - One alert's page, in pause, over, on a pack no longer followed or gone, and the question before it's
//   deleted: built from components, one filled button a page at most.
// The flow (src/daily/AlertFlow.tsx) holds every piece of state and src/daily/alertWords.ts the words.
import { useRef, type ComponentRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import type { AlertView } from "../daily/alertWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { budgetEdited, budgetGrouped, CURRENCY } from "../requests/terms.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { News } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { NoticeLine, type AskNotice } from "./Ask.tsx";
import { PackHead, Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";

const Line = ({ said, testID }: { said: Said; testID?: string }) => (
  <Txt variant="sub" accessibilityLabel={said.spoken} testID={testID}>
    {said.text}
  </Txt>
);

export type AlertsPageProps = {
  onBack: () => void;
  /** Null until they're read. */
  alerts: readonly AlertView[] | null;
  stopped: DayStopped | null;
  stale: DayStale | null;
  onOpen: (alertId: string) => void;
  /** « Voir le prix »: the pack's prices. */
  onPrice: (alertId: string) => void;
};

function AlertBlock({ alert, onOpen, onPrice }: { alert: AlertView } & Pick<AlertsPageProps, "onOpen" | "onPrice">) {
  const { reached, stands } = alert;
  return (
    <View style={styles.alert} testID={`alert-${alert.id}`}>
      <Pressable
        onPress={() => {
          onOpen(alert.id);
        }}
        accessibilityRole="link"
        accessibilityLabel={[alert.title, alert.detail, stands?.spoken, alert.target.spoken, alert.facts.spoken]
          .filter(Boolean)
          .join(". ")}
        testID={`alert-open-${alert.id}`}
        style={({ pressed }) => [styles.open, pressed && styles.pressed]}
      >
        <View style={styles.words}>
          <Txt variant="strong">{alert.title}</Txt>
          {alert.detail === "" ? null : <Txt variant="sub">{alert.detail}</Txt>}
          {stands ? <Txt>{stands.text}</Txt> : null}
          <Txt variant="sub">{alert.target.text}</Txt>
          <Txt variant="sub">{alert.facts.text}</Txt>
        </View>
        <Icon name="forward" color={color.ink} />
      </Pressable>
      {reached ? (
        <View testID={`alert-reached-${alert.id}`}>
          <View
            style={styles.words}
            accessible
            accessibilityLabel={`${tb("alerts.reached")}. ${reached.spoken}`}
            testID={`alert-reached-${alert.id}-words`}
          >
            <Txt variant="strong">{tb("alerts.reached")}</Txt>
            <Txt variant="sub">{reached.shop}</Txt>
            <Txt variant="amount">{reached.amount}</Txt>
            <Txt variant="sub">{reached.says}</Txt>
          </View>
          <Link
            label={tb("alerts.seePrice")}
            accessibilityLabel={tb("alerts.seePriceOf", { product: alert.title })}
            onPress={() => {
              onPrice(alert.id);
            }}
            testID={`alert-price-${alert.id}`}
          />
        </View>
      ) : null}
    </View>
  );
}

/** B25 · Prix cible atteint, En pause, Expirée. */
export function AlertsPage({ onBack, alerts, stopped, stale, onOpen, onPrice }: AlertsPageProps) {
  return (
    <Screen
      title={tb("alerts.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      testID={alerts ? "alerts" : "alerts-waiting"}
    >
      {stale ? <Stale stale={stale} /> : null}
      {stopped ? <Stopped stopped={stopped} loading={tb("alerts.loading")} /> : null}
      {alerts?.length === 0 ? <Txt testID="alerts-empty">{tb("alerts.empty")}</Txt> : null}
      {alerts && alerts.length > 0 ? (
        <View>
          {alerts.map((alert) => (
            <AlertBlock key={alert.id} alert={alert} onOpen={onOpen} onPrice={onPrice} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

export type AlertPageProps = {
  onBack: () => void;
  /** An alert to make, or one to change. */
  kind: "new" | "own";
  /** The pack; null until it's read, or when it can't be. */
  pack: { entry: BuyerEntry; detail: string } | null;
  /** `gone`: deleted since, or another buyer's, alike (T7). `full`: as many as a buyer may keep. */
  stopped: DayStopped | { kind: "gone" } | { kind: "full"; limit: number } | null;
  /** « En pause », « Terminée le 1er janvier 2027 »; null while it watches. */
  stands: Said | null;
  /** The amount as typed; null when the alert can't be changed any more. */
  field: { typed: string; onType: (typed: string) => void; error: string | undefined; attempt: number } | null;
  /** The lowest price confirmed in its zones; null when it isn't known. */
  lowest: Said | null;
  /** « Gounghin et Pissy · pendant 30 jours ». */
  facts: Said | null;
  /** « Utiliser mes zones : Pissy et Tampouy », when the alert watches others. */
  myZones: { label: string; onUse: () => void } | null;
  /** What the page's own press came to. */
  notice: AskNotice | null;
  /** The page's button: « Créer l’alerte », « Enregistrer », « Reprendre l’alerte », « Renouveler… ». */
  main: { label: string; onPress: () => void } | null;
  onPause: (() => void) | null;
  /** « Supprimer l’alerte », asked first. */
  remove: {
    asking: boolean;
    onAsk: () => void;
    onKeep: () => void;
    onConfirm: () => void;
    /** What the deletion came to. */
    notice: AskNotice | null;
  } | null;
  /** What's on its way. */
  busy: "main" | "pause" | "remove" | null;
  offline: boolean;
  /** The server asked to wait: the notice counts it down. */
  held: boolean;
  /** « Voir mes alertes », from a page that has nothing of its own. */
  onAlerts: () => void;
};

/** B25 · Créer une alerte, and one alert's own page. */
export function AlertPage(props: AlertPageProps) {
  const { kind, pack, stopped, field, busy, main, remove, offline } = props;
  const opener = useRef<ComponentRef<typeof Pressable>>(null);
  const shown = field ? budgetGrouped(field.typed) : "";
  const still = offline || props.held || busy !== null;
  const over = stopped?.kind === "gone" || stopped?.kind === "full" ? stopped : null;
  const cutOff = offline ? (
    <Txt variant="sub" testID="alert-offline">
      {tb("alerts.offline")}
    </Txt>
  ) : null;
  return (
    <Screen
      title={tb(kind === "new" ? "alerts.createTitle" : "alerts.editTitle")}
      onBack={props.onBack}
      backLabel={tb("daily.back")}
      testID={over ? `alert-page-${over.kind}` : stopped ? "alert-page-waiting" : "alert-page"}
    >
      {pack ? <PackHead entry={pack.entry} detail={pack.detail} /> : null}
      {over ? (
        <>
          <Txt variant="strong" testID="alert-over">
            {over.kind === "gone" ? tb("alerts.gone") : tb("alerts.full", { count: over.limit })}
          </Txt>
          <Link label={tb("alerts.see")} onPress={props.onAlerts} testID="alert-see" />
        </>
      ) : stopped ? (
        <Stopped stopped={stopped as DayStopped} loading={tb("alerts.loading")} />
      ) : (
        <>
          {props.stands ? (
            <Txt variant="strong" accessibilityLabel={props.stands.spoken} testID="alert-stands">
              {props.stands.text}
            </Txt>
          ) : null}
          {field ? (
            <TextField
              label={tb("alerts.field")}
              value={shown}
              onChange={(text) => {
                field.onType(budgetEdited(shown, text));
              }}
              keyboardType="number-pad"
              returnKeyType="done"
              suffix={CURRENCY}
              maxLength={13}
              error={field.error}
              attempt={field.attempt}
              held={busy !== null}
              testID="alert-target"
            />
          ) : null}
          <View style={styles.facts}>
            {props.lowest ? <Line said={props.lowest} testID="alert-lowest" /> : null}
            {props.facts ? <Line said={props.facts} testID="alert-facts" /> : null}
            {props.myZones ? (
              <Link
                label={props.myZones.label}
                role="button"
                onPress={props.myZones.onUse}
                disabled={busy !== null}
                testID="alert-my-zones"
              />
            ) : null}
            {kind === "new" ? <Txt variant="sub">{tb("alerts.where")}</Txt> : null}
          </View>
          {remove?.asking ? null : (
            <News said={props.notice?.text ?? null} sending={busy !== null}>
              <View style={styles.facts}>
                <NoticeLine notice={props.notice} />
              </View>
            </News>
          )}
          {main ? (
            <Button
              label={main.label}
              onPress={main.onPress}
              busy={busy === "main"}
              busyLabel={tb("alerts.busy")}
              disabled={still && busy !== "main"}
              testID="alert-main"
            />
          ) : null}
          {remove?.asking ? null : cutOff}
          {props.onPause ? (
            <Button
              kind="text"
              label={tb("alerts.pause")}
              onPress={props.onPause}
              busy={busy === "pause"}
              busyLabel={tb("alerts.busy")}
              disabled={still && busy !== "pause"}
              testID="alert-pause"
            />
          ) : null}
          {remove ? (
            <>
              <Button
                kind="text"
                label={tb("alerts.remove")}
                onPress={remove.onAsk}
                disabled={still}
                ref={opener}
                testID="alert-remove"
              />
              <Sheet
                open={remove.asking}
                title={tb("alerts.removeTitle")}
                onClose={busy === null ? remove.onKeep : () => undefined}
                returnTo={opener}
                testID="alert-remove-ask"
              >
                <NoticeLine notice={remove.notice} />
                <Button
                  label={tb("alerts.remove")}
                  onPress={remove.onConfirm}
                  busy={busy === "remove"}
                  busyLabel={tb("alerts.busy")}
                  disabled={still && busy !== "remove"}
                  testID="alert-remove-confirm"
                />
                <Button
                  kind="secondary"
                  label={tb("alerts.keep")}
                  onPress={remove.onKeep}
                  disabled={busy !== null}
                  testID="alert-keep"
                />
                {cutOff}
              </Sheet>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Handoff 6's lines: no card, a rule after each.
  alert: { paddingVertical: 12, gap: 8, borderBottomWidth: 1, borderBottomColor: hairline.row },
  open: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: touch },
  pressed: { opacity: 0.7 },
  words: { flexGrow: 1, flexShrink: 1, gap: 4 },
  facts: { gap: 4 },
});
