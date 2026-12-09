// B02 / Numéro, from handoff 1's F04: "Ton numéro, et c’est parti.", the +226 field, "J’ai perdu
// mon numéro", the terms line, and "Recevoir mon code" in the dock. F04's "Numéro fictif pour cette
// maquette." is the mock-up's note, not the screen's: the field's hint says what to type instead.
// F04's one link, "Conditions et confidentialité", is two here, FQ28's two pages, so the line that
// names both opens both. The field is read-only while the number is being sent.
// A refused number is the field's error. A failure no field is at fault for takes the dock's
// place, as handoff 2 draws it: offline or the service down (F02), the panel with what was kept,
// the time of the last try and "Réessayer", then "J’ai perdu mon numéro"; a rate limit (F03), the
// wait's panel, "Recevoir mon code" under it, held until the server's wait ends, and "Modifier mon
// numéro", which puts the focus back in the field. Neither shows the lead or the terms lines, as
// F02 and F03 don't; both come back with the next try.
import { type ComponentRef, useRef } from "react";
import type { TextInput } from "react-native";

import { tb } from "../copy/index.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { FailurePanel } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { PhoneField } from "../ui/PhoneField.tsx";
import { Screen, Spacer } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { fieldText, lastTry, panelText, spoken, stops } from "./failures.ts";
import type { Failure } from "../signin/machine.ts";

export type SignInNumberProps = {
  phone: string;
  busy: boolean;
  error: Failure | null;
  /** Seconds left on a rate limit's wait, from the server's `retry_after_seconds`; 0 when none. */
  waitLeft: number;
  /** The phone's clock (ms) when the last refusal arrived; null when none. */
  failedAt?: number | null;
  onPhone: (digits: string) => void;
  onSubmit: () => void;
  onBack: () => void;
  onLost: () => void;
  onTerms: () => void;
  onPrivacy: () => void;
};

export function SignInNumber({
  phone,
  busy,
  error,
  waitLeft,
  failedAt = null,
  onPhone,
  onSubmit,
  onBack,
  onLost,
  onTerms,
  onPrivacy,
}: SignInNumberProps) {
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const fieldError = error === "invalid" ? fieldText(error, "number") : undefined;
  const panel = error === "offline" || error === "unavailable" || error === "rateLimited" ? error : null;
  const words = panel ? panelText(panel, "send", waitLeft) : undefined;
  useAnnounce(error, fieldError ?? (words ? spoken(words) : undefined));
  const submit = (
    <Button
      label={tb("signin.numberSubmit")}
      onPress={onSubmit}
      busy={busy}
      busyLabel={tb("signin.busy")}
      disabled={waitLeft > 0}
      testID="signin-number-submit"
    />
  );
  return (
    <Screen
      testID="signin-number"
      title={tb("signin.header")}
      onBack={onBack}
      backLabel={tb("signin.back")}
      dock={panel ? undefined : submit}
    >
      <Txt variant="title">{tb("signin.numberTitle")}</Txt>
      {panel ? null : <Txt>{tb("signin.numberLead")}</Txt>}
      <PhoneField
        label={tb("signin.numberLabel")}
        country={tb("signin.country")}
        countryLabel={tb("signin.countryLabel")}
        value={phone}
        onChange={onPhone}
        editable={!busy}
        onSubmit={onSubmit}
        error={fieldError}
        hint={tb("signin.numberHint")}
        inputRef={field}
        testID="signin-phone"
      />
      {panel && words && stops(panel) ? (
        <>
          <FailurePanel
            tone="stopped"
            icon={panel === "offline" ? "offline" : "warning"}
            title={words.title}
            when={failedAt === null ? undefined : lastTry(failedAt)}
            retry={{ label: tb("signin.retry"), onPress: onSubmit, testID: "signin-retry" }}
            testID="signin-failure"
          >
            {words.body}
          </FailurePanel>
          <Link label={tb("signin.lost")} onPress={onLost} testID="signin-lost" />
        </>
      ) : null}
      {panel === "rateLimited" && words ? (
        <>
          <FailurePanel tone="wait" icon="clock" title={words.title} testID="signin-failure">
            {words.body}
          </FailurePanel>
          {submit}
          <Link
            label={tb("signin.changeNumber")}
            onPress={() => field.current?.focus()}
            role="button"
            testID="signin-change"
          />
        </>
      ) : null}
      {panel ? null : (
        <>
          <Link label={tb("signin.lost")} onPress={onLost} testID="signin-lost" />
          <Spacer />
          <Txt variant="sub">{tb("signin.termsLead")}</Txt>
          <Link label={tb("signin.terms")} onPress={onTerms} testID="signin-terms" />
          <Link label={tb("signin.privacy")} onPress={onPrivacy} testID="signin-privacy" />
        </>
      )}
    </Screen>
  );
}
