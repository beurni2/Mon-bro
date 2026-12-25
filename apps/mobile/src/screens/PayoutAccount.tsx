// The account that receives a shop's payouts (Stage 4, slice 5; ux §16; spec §32; FQ129;
// docs/plans/stage-4-app-payout-account.md), as handoff 7's F10 draws it, its button in the bar at the foot (its check's
// D6):
// - `AccountPage`, M18 / Compte de versement: the account by its last two digits (T13), whether the partner has checked
//   it, and what the payouts wait for. The button is an owner's alone.
// - `AccountNumber` and `AccountCode`, its change in two steps: the new number, then the code sent to the owner's own.
//   No frame draws them: they're B02's fields and M21's form, in vous.
// Every word comes from src/pro/accountWords.ts and the strings; the flow is src/pro/AccountFlow.tsx.
import { useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import type { PayoutHolder, PayoutNetwork } from "../api/payoutAccount.ts";
import { tp } from "../copy/index.ts";
import type { AccountPageView } from "../pro/accountWords.ts";
import { countdown } from "../signin/clock.ts";
import { pairs } from "../ui/fields.ts";
import { useFocusOnAttempt, type Focusable } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Notice } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { CodeField } from "../ui/CodeField.tsx";
import { Link } from "../ui/Link.tsx";
import { PhoneField } from "../ui/PhoneField.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Room, Txt } from "../ui/Txt.tsx";
import { Unread, type Stops } from "./Money.tsx";
import { Simulated } from "./Payments.tsx";
import { Dock, Refreshing } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

export type AccountPageProps = Stops & {
  view: AccountPageView | null;
  /** « Changer de numéro », for an owner alone. */
  onChange: (() => void) | null;
  /** Why an owner can't give one yet (FQ129). */
  reason?: string | null;
  /** It serves other branches of the shop too, and the page stands under one of them. */
  several?: boolean;
  offline: boolean;
};

/** M18 · « Compte de versement ». */
export function AccountPage({
  header,
  stale,
  refreshing,
  failed,
  view,
  onChange,
  reason,
  several,
  offline,
}: AccountPageProps) {
  const account = view?.account ?? null;
  return (
    <Screen
      testID={view ? "account" : "account-waiting"}
      tabbed
      header={header}
      dock={
        view && onChange ? (
          <Dock>
            <Offline offline={offline} />
            <Button
              label={tp(account ? "account.change" : "account.give")}
              onPress={onChange}
              disabled={offline}
              testID="account-change"
            />
          </Dock>
        ) : undefined
      }
    >
      {view?.simulated ? <Simulated /> : null}
      <Txt variant="title">{tp("account.title")}</Txt>
      <Unread stale={stale} failed={failed} waiting={view === null} id="account" title={tp("account.failed")} />
      {account ? (
        <View style={styles.account}>
          <Txt variant="strong" accessibilityLabel={account.line.spoken} testID="account-line">
            {account.line.text}
            <Room />
          </Txt>
          <Txt variant="sub" testID="account-state">
            {account.state}
          </Txt>
          {account.waits ? (
            <Txt accessibilityLabel={account.waits.spoken} testID="account-waits">
              {account.waits.text}
            </Txt>
          ) : null}
          <Txt variant="sub" accessibilityLabel={account.given.spoken} testID="account-given">
            {account.given.text}
          </Txt>
        </View>
      ) : null}
      {view && !account ? (
        <View style={styles.account} testID="account-none">
          <Txt variant="strong">{tp("account.none")}</Txt>
          {onChange || reason ? null : <Txt variant="sub">{tp("account.noneBody")}</Txt>}
        </View>
      ) : null}
      {view && several ? (
        <Txt variant="sub" testID="account-several">
          {tp("account.several")}
        </Txt>
      ) : null}
      {view && reason ? <Txt testID="account-reason">{reason}</Txt> : null}
      {view && onChange ? (
        <Txt variant="sub" testID="account-body">
          {tp(account ? "account.changeBody" : "account.giveBody")}
        </Txt>
      ) : null}
      <Refreshing since={refreshing} id="account" />
    </Screen>
  );
}

type StepProps = {
  header: ReactNode;
  simulated: boolean;
  busy: boolean;
  offline: boolean;
  stopped: Stopped | null;
  refusal?: string | undefined;
  /** « Trop d'essais. Réessayez dans … », or « plus tard » when the server gives no wait. */
  tooMany: string | null;
  /** While that wait runs, the page's own request isn't sent. */
  held: boolean;
  /** The submits a field refused: the focus goes to the first one on each (ux §03). */
  attempt: number;
  onSubmit: () => void;
};

export type AccountNumberProps = StepProps & {
  /** True for a first account. */
  first: boolean;
  networks: readonly PayoutNetwork[];
  network: string | null;
  onNetwork: (id: string) => void;
  networkError?: string | undefined;
  phone: string;
  onPhone: (digits: string) => void;
  phoneError?: string | undefined;
  holders: readonly PayoutHolder[];
  holder: PayoutHolder | null;
  onHolder: (holder: PayoutHolder) => void;
  holderError?: string | undefined;
  /** The code sent a moment ago still works: no other is sent. */
  coded: boolean;
};

function Choices<T extends string>({
  label,
  hint,
  items,
  chosen,
  onChoose,
  error,
  first,
  attempt,
  disabled,
  id,
}: {
  label: string;
  hint?: string;
  items: readonly { id: T; name: string }[];
  chosen: T | null;
  onChoose: (id: T) => void;
  error?: string | undefined;
  /** No field over it was refused too. */
  first: boolean;
  attempt: number;
  disabled: boolean;
  id: string;
}) {
  const group = useRef<Focusable>(null);
  useFocusOnAttempt(attempt, first && error !== undefined, group);
  return (
    <View
      ref={group}
      style={styles.group}
      accessibilityRole="radiogroup"
      accessibilityLabel={[label, error].filter(Boolean).join(". ")}
    >
      <Txt variant="strong">{label}</Txt>
      {hint ? <Txt variant="sub">{hint}</Txt> : null}
      {items.map((one) => (
        <RadioRow
          key={one.id}
          label={one.name}
          checked={chosen === one.id}
          onPress={() => {
            onChoose(one.id);
          }}
          disabled={disabled}
          testID={`${id}-${one.id}`}
        />
      ))}
      {error ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID={`${id}-error`}>
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

/** The new account: its network, its number and whose it is. */
export function AccountNumber(props: AccountNumberProps) {
  const { busy, offline, tooMany, networkError, phoneError, attempt } = props;
  return (
    <Screen
      testID="account-number"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Offline offline={offline} />
          <Button
            label={tp(props.coded ? "account.goOn" : "account.ask")}
            onPress={props.onSubmit}
            busy={busy}
            busyLabel={tp("account.asking")}
            disabled={busy || offline || props.held}
            testID="account-ask"
          />
        </Dock>
      }
    >
      {props.simulated ? <Simulated /> : null}
      <Txt variant="title">{tp(props.first ? "account.title" : "account.newTitle")}</Txt>
      <Choices
        label={tp("account.network")}
        items={props.networks}
        chosen={props.network}
        onChoose={props.onNetwork}
        error={networkError}
        first
        attempt={attempt}
        disabled={busy}
        id="account-network"
      />
      <PhoneField
        label={tp("account.phone")}
        country={tp("staff.country")}
        countryLabel={tp("staff.countryLabel")}
        value={props.phone}
        onChange={props.onPhone}
        error={phoneError}
        focusOnError={!networkError}
        attempt={attempt}
        editable={!busy}
        testID="account-phone"
      />
      <Choices
        label={tp("account.holder")}
        hint={tp("account.holderHint")}
        items={props.holders.map((one) => ({ id: one, name: tp(`account.holders.${one}`) }))}
        chosen={props.holder}
        onChoose={props.onHolder}
        error={props.holderError}
        first={!networkError && !phoneError}
        attempt={attempt}
        disabled={busy}
        id="account-holder"
      />
      {tooMany ? (
        <Notice icon="clock" testID="account-too-many">
          {tooMany}
        </Notice>
      ) : null}
      <Problems stopped={props.stopped} refusal={props.refusal} id="account" />
    </Screen>
  );
}

export type AccountCodeProps = StepProps & {
  /** The last two digits of the owner's own number, which the code went to. */
  suffix: string;
  /** The new account as it was typed, to read once more before it's confirmed. */
  network: string;
  phone: string;
  holder: PayoutHolder;
  onEdit: () => void;
  /** A change whose answer never came: it alone is sent again, and `onEdit` leaves for the account as it stands. */
  lost: boolean;
  code: string;
  onCode: (code: string) => void;
  codeError?: string | undefined;
  /** Seconds before another code can be asked for (T21); 0 when it can. */
  resendIn: number;
  resending: boolean;
  /** The server's wait before another code runs. */
  resendHeld: boolean;
  onResend: () => void;
  /** Opens the keyboard on arrival; the Lab turns it off so the screenshot shows the screen. */
  autoFocus?: boolean;
};

/** The code, over the account it confirms. */
export function AccountCode(props: AccountCodeProps) {
  const { busy, offline, tooMany, resending, resendIn, suffix, lost } = props;
  // On one line whatever the text's size: a number cut in two is hard to check.
  const number = pairs(props.phone).replaceAll(" ", "\u00A0");
  const holder = tp(`account.heldBy.${props.holder}`);
  return (
    <Screen
      testID="account-code"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Offline offline={offline} />
          <Button
            label={tp("account.confirm")}
            onPress={props.onSubmit}
            busy={busy}
            busyLabel={tp("account.confirming")}
            disabled={busy || resending || offline || props.held}
            testID="account-confirm"
          />
        </Dock>
      }
    >
      {props.simulated ? <Simulated /> : null}
      <Txt variant="title">{tp("account.codeTitle")}</Txt>
      <Txt variant="sub" accessibilityLabel={tp("account.sentToSpoken", { suffix })}>
        {tp("account.sentTo", { suffix })}
      </Txt>
      <CodeField
        label={tp("account.codeLabel")}
        value={props.code}
        onChange={props.onCode}
        error={props.codeError}
        progressLabel={(count) => tp(count < 2 ? "account.codeDigitsOne" : "account.codeDigits", { count })}
        autoFocus={props.autoFocus ?? true}
        editable={!lost && !busy}
        testID="account-code-field"
      />
      <View style={styles.account}>
        <Txt
          variant="strong"
          accessibilityLabel={`${tp("account.newTitle")}, ${props.network}, ${number}, ${holder}`}
          testID="account-new"
        >
          {`${props.network} · ${number}`}
          <Room />
        </Txt>
        <Txt variant="sub" accessible={false} importantForAccessibility="no" testID="account-held">
          {holder}
        </Txt>
        <Link
          label={tp(lost ? "account.see" : "account.edit")}
          role="button"
          onPress={props.onEdit}
          disabled={busy}
          testID="account-edit"
        />
      </View>
      {tooMany ? (
        <Notice icon="clock" testID="account-too-many">
          {tooMany}
        </Notice>
      ) : null}
      <Problems stopped={props.stopped} refusal={props.refusal} id="account" />
      {lost ? null : resendIn > 0 ? (
        <Button
          kind="secondary"
          icon="clock"
          disabled
          label={tp("account.resendIn", { time: countdown(resendIn) })}
          testID="account-resend"
        />
      ) : (
        <Button
          kind="secondary"
          label={tp("account.resend")}
          onPress={props.onResend}
          busy={resending}
          busyLabel={tp("account.asking")}
          disabled={busy || offline || props.resendHeld}
          testID="account-resend"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  account: { gap: 4 },
  group: { gap: 4 },
});
