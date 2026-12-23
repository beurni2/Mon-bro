// S01 / Connexion: staff sign-in, the phone code then the second factor (ux §27; spec §32; T21).
// A forest panel with the three steps, then the step as its frame draws it (./forms.tsx): handoff 2's
// F21 to F25, and handoff 1's F46 for the authenticator's code; at 320 points and 200 % text, F51 and F52.
// The frames' "Ben · Administration" isn't here: nobody is signed in yet (handoff 2's D1).
import type { Metadata } from "next";

import { secondFactorState, signInState } from "../../src/cookies.ts";
import { secondsUntil } from "../../src/session.ts";
import { t } from "../../src/strings.ts";
import { Wordmark } from "../wordmark.tsx";
import { CodeStep, PhoneStep, SecondFactorStep, type Step } from "./forms.tsx";

export const metadata: Metadata = { title: t("signin.title") };

/** Why the sign-in starts again (`?motif=`): signed out, the session ended, or a step that expired. A
 * Map, so that "constructor" or "__proto__" is nothing. An account without Studio's access ("refus")
 * is said at the number's field (F25). */
const NOTICES: ReadonlyMap<string, string> = new Map([
  ["fin", t("signin.signedOut")],
  ["session", t("signin.sessionExpired")],
  ["etape", t("signin.stepExpired")],
]);

const ORDER: readonly Step[] = ["phone", "code", "secondFactor"];

/** The three steps, in the forest panel: the current one marked, the ones before it done. */
function Steps({ current }: { readonly current: Step }) {
  const at = ORDER.indexOf(current);
  return (
    <ol className="signin-steps" aria-label={t("signin.steps.label")}>
      {ORDER.map((step, index) => (
        <li key={step} aria-current={index === at ? "step" : undefined}>
          {t("signin.steps.item", { number: index + 1, name: t(`signin.steps.${step}`) })}
          {index < at ? <span className="visually-hidden">{t("signin.steps.done")}</span> : null}
        </li>
      ))}
    </ol>
  );
}

interface Props {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SignInPage({ searchParams }: Props) {
  const query = await searchParams;
  const [signIn, secondFactor] = await Promise.all([signInState(), secondFactorState()]);
  const motif = query["motif"];
  const notice = typeof motif === "string" ? NOTICES.get(motif) : undefined;

  let step: Step = "phone";
  if (secondFactor !== null && secondsUntil(secondFactor.expires_at, secondFactor) > 0) step = "secondFactor";
  else if (signIn !== null && secondsUntil(signIn.expires_at, signIn) > 0) step = "code";

  return (
    <div className="signin">
      <header className="signin-brand">
        {/* Cream on the forest panel; forest on the cream bar the panel becomes on a narrow screen. Both are
            loaded and one shown, as in Studio's rail: a picture swapping its file drew forest on forest meanwhile. */}
        <span className="signin-mark">
          <Wordmark tone="cream" />
        </span>
        <span className="signin-mark-bar">
          <Wordmark />
        </span>
        <p className="signin-product">{t("app.name")}</p>
        <p className="signin-lead">{t("signin.lead")}</p>
        <Steps current={step} />
        <p className="signin-opens">{t("signin.opens")}</p>
      </header>
      <main id="contenu" className="signin-body">
        {step === "phone" ? (
          <PhoneStep refused={motif === "refus"} {...(notice === undefined ? {} : { notice })} />
        ) : null}
        {step === "code" && signIn !== null ? (
          <CodeStep
            suffix={signIn.phone_suffix}
            resendInSeconds={Math.max(0, Math.ceil(secondsUntil(signIn.resend_available_at, signIn)))}
          />
        ) : null}
        {step === "secondFactor" && secondFactor !== null ? (
          <SecondFactorStep suffix={secondFactor.phone_suffix} enrol={secondFactor.enrollment_required} />
        ) : null}
      </main>
    </div>
  );
}
