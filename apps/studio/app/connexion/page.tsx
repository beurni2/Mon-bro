// S01 / Connexion: staff sign-in, the phone code then the second factor (ux §27; spec §32; T21).
// Built from handoff 1's frame F46 ("S01 / Connexion", the third step), whose layout carries to the
// first two: a forest panel with the three steps, then the step's title, "Étape n sur 3" and its
// cards (docs/plans/stage-0-web-studio-frames.md).
import type { Metadata } from "next";

import { secondFactorState, signInState } from "../../src/cookies.ts";
import { secondsUntil } from "../../src/session.ts";
import { t } from "../../src/strings.ts";
import { Wordmark } from "../wordmark.tsx";
import { CodeStep, PhoneStep, SecondFactorStep, type Step } from "./forms.tsx";

export const metadata: Metadata = { title: t("signin.title") };

/** Why the sign-in starts again (`?motif=`): signed out, the session ended, an account without
 * Studio's access, or a step that expired. A Map, so that "constructor" or "__proto__" is nothing. */
const NOTICES: ReadonlyMap<string, string> = new Map([
  ["fin", t("signin.signedOut")],
  ["session", t("signin.sessionExpired")],
  ["refus", t("signin.notStaff")],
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

  let title = t("signin.title");
  if (step === "code") title = t("signin.verifyTitle");
  if (step === "secondFactor")
    title = secondFactor?.enrollment_required ? t("signin.enrol.title") : t("signin.verifyTitle");

  return (
    <div className="signin">
      <header className="signin-brand">
        <Wordmark tone="cream" />
        <p className="signin-product">{t("app.name")}</p>
        <p className="signin-lead">{t("signin.lead")}</p>
        <Steps current={step} />
        <p className="signin-opens">{t("signin.opens")}</p>
      </header>
      <main id="contenu" className="signin-body">
        <div className="signin-head">
          <h1>{title}</h1>
          <p className="secondary">{t(`signin.stepOf.${step}`)}</p>
        </div>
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
          <SecondFactorStep suffix={secondFactor.phone_suffix} enrol={secondFactor.enrollment_required} />
        ) : null}
      </main>
    </div>
  );
}
