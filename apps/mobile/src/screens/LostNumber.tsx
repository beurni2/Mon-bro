// B02 / Numéro perdu, from handoff 1's F08. Account recovery has no route in Stage 0's contract
// (spec §32 names it; its support side comes with B30 and Studio's recovery queue), so the dock's
// "Commencer la récupération" stays disabled with its reason beside it (ux §03, action dock), and
// nothing typed here leaves the phone. "Contacter l’assistance" opens the site's help page (FQ28).
import { useState } from "react";

import { tb } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Notice } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { PhoneField } from "../ui/PhoneField.tsx";
import { Screen, Spacer } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";

export function LostNumber({
  onBack,
  onSupport,
  initialPhone = "",
}: {
  onBack: () => void;
  onSupport: () => void;
  initialPhone?: string;
}) {
  const [phone, setPhone] = useState(initialPhone);
  return (
    <Screen
      testID="signin-lost-screen"
      title={tb("signin.header")}
      onBack={onBack}
      backLabel={tb("signin.back")}
      dock={
        <>
          <Txt variant="sub">{tb("signin.lostUnavailable")}</Txt>
          <Button label={tb("signin.lostSubmit")} disabled testID="signin-lost-submit" />
        </>
      }
    >
      <Txt variant="title">{tb("signin.lostTitle")}</Txt>
      <Txt>{tb("signin.lostLead")}</Txt>
      <PhoneField
        label={tb("signin.lostLabel")}
        country={tb("signin.country")}
        countryLabel={tb("signin.countryLabel")}
        value={phone}
        onChange={setPhone}
        hint={tb("signin.numberHint")}
      />
      <Notice>{tb("signin.lostNotice")}</Notice>
      <Link label={tb("signin.support")} onPress={onSupport} testID="signin-support" />
      <Spacer />
      <Txt variant="sub">{tb("signin.lostAfter")}</Txt>
    </Screen>
  );
}
