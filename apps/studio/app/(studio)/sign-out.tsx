"use client";
// "Se déconnecter", in the header: Studio's own step (./actions.ts), so a cut connection says so and
// leaves the page as it is (../use-step.ts).
import { t } from "../../src/strings.ts";
import { useStep } from "../use-step.ts";
import { signOut } from "./actions.ts";

export function SignOut() {
  const [, act] = useStep(signOut, null);
  return (
    <form action={act}>
      <button type="submit" className="text-button">
        {t("nav.signOut")}
      </button>
    </form>
  );
}
