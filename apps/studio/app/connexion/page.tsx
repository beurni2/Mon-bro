// S01 / Connexion: staff sign-in, the phone code then the second factor (ux §27; spec §32; T21).
// Built from spec and handoff 0's "10b / Numéro et code" sheet until handoff 1's frame arrives
// (design/reference/INVENTORY.md).
import type { Metadata } from "next";

import { secondFactorState, signInState } from "../../src/cookies.ts";
import { secondsUntil } from "../../src/session.ts";
import { t } from "../../src/strings.ts";
import { Wordmark } from "../wordmark.tsx";
import { CodeStep, PhoneStep, RestartButton, SecondFactorStep, Steps } from "./forms.tsx";

export const metadata: Metadata = { title: t("signin.title") };

/** Why the sign-in starts again (`?motif=`): signed out, the session ended, an account without
 * Studio's access, or a step that expired. A Map, so that "constructor" or "__proto__" is nothing. */
const NOTICES: ReadonlyMap<string, string> = new Map([
  ["fin", t("signin.signedOut")],
  ["session", t("signin.sessionExpired")],
  ["refus", t("signin.notStaff")],
  ["etape", t("signin.stepExpired")],
]);

interface Props {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SignInPage({ searchParams }: Props) {
  const query = await searchParams;
  const [signIn, secondFactor] = await Promise.all([signInState(), secondFactorState()]);
  const motif = query["motif"];
  const notice = typeof motif === "string" ? NOTICES.get(motif) : undefined;

  let step: "phone" | "code" | "secondFactor" = "phone";
  if (secondFactor !== null && secondsUntil(secondFactor.expires_at, secondFactor) > 0) step = "secondFactor";
  else if (signIn !== null && secondsUntil(signIn.expires_at, signIn) > 0) step = "code";

  return (
    <main id="contenu" className="signin">
      <div className="signin-panel">
        <Wordmark />
        <p className="signin-product">{t("app.name")}</p>
        <h1>{t("signin.title")}</h1>
        <p className="secondary">{t("signin.intro")}</p>
        <Steps current={step} />
        {notice !== undefined && step === "phone" ? (
          <p className="notice" role="status">
            {notice}
          </p>
        ) : null}
        {step === "phone" ? <PhoneStep /> : null}
        {step === "code" && signIn !== null ? (
          <CodeStep
            suffix={signIn.phone_suffix}
            resendInSeconds={Math.max(0, Math.ceil(secondsUntil(signIn.resend_available_at, signIn)))}
          />
        ) : null}
        {step === "secondFactor" && secondFactor !== null ? (
          <SecondFactorStep enrol={secondFactor.enrollment_required} />
        ) : null}
        {step !== "phone" ? <RestartButton changeNumber={step === "code"} /> : null}
      </div>
    </main>
  );
}
