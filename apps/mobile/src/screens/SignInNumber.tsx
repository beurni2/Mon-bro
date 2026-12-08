// B02 / Numéro, from handoff 1's F04: "Ton numéro, et c’est parti.", the +226 field, "J’ai perdu
// mon numéro", the terms line, and "Recevoir mon code" in the dock. F04's "Numéro fictif pour cette
// maquette." is the mock-up's note, not the screen's: the field's hint says what to type instead.
// F04's one link, "Conditions et confidentialité", is two here, FQ28's two pages, so the line that
// names both opens both. The field is read-only while the number is being sent.
// A refused number is the field's error; offline, a rate limit or the service down shows apart,
// and a rate limit's wait holds the button until it ends.
import { tb } from "../copy/index.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { FailureNotice } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { PhoneField } from "../ui/PhoneField.tsx";
import { Screen, Spacer } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { failureText, onField } from "./failures.ts";
import type { Failure } from "../signin/machine.ts";

export type SignInNumberProps = {
  phone: string;
  busy: boolean;
  error: Failure | null;
  /** Seconds left on a rate limit's wait, from the server's `retry_after_seconds`; 0 when none. */
  waitLeft: number;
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
  onPhone,
  onSubmit,
  onBack,
  onLost,
  onTerms,
  onPrivacy,
}: SignInNumberProps) {
  const message = error ? failureText(error, "number", waitLeft) : undefined;
  useAnnounce(error, message);
  return (
    <Screen
      testID="signin-number"
      title={tb("signin.header")}
      onBack={onBack}
      backLabel={tb("signin.back")}
      dock={
        <Button
          label={tb("signin.numberSubmit")}
          onPress={onSubmit}
          busy={busy}
          busyLabel={tb("signin.busy")}
          disabled={waitLeft > 0}
          testID="signin-number-submit"
        />
      }
    >
      <Txt variant="title">{tb("signin.numberTitle")}</Txt>
      <Txt>{tb("signin.numberLead")}</Txt>
      <PhoneField
        label={tb("signin.numberLabel")}
        country={tb("signin.country")}
        countryLabel={tb("signin.countryLabel")}
        value={phone}
        onChange={onPhone}
        editable={!busy}
        onSubmit={onSubmit}
        error={onField(error) ? message : undefined}
        hint={tb("signin.numberHint")}
        testID="signin-phone"
      />
      {message && !onField(error) ? (
        <FailureNotice icon={error === "offline" ? "offline" : "warning"} testID="signin-failure">
          {message}
        </FailureNotice>
      ) : null}
      <Link label={tb("signin.lost")} onPress={onLost} testID="signin-lost" />
      <Spacer />
      <Txt variant="sub">{tb("signin.termsLead")}</Txt>
      <Link label={tb("signin.terms")} onPress={onTerms} testID="signin-terms" />
      <Link label={tb("signin.privacy")} onPress={onPrivacy} testID="signin-privacy" />
    </Screen>
  );
}
