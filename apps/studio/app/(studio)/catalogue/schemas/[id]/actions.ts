"use server";
// S02 / Schémas de catégorie's server action for the publication form (./publish.ts). The form names
// the category, the version the page read and the draft's number; each is checked, never trusted. A
// version published opens the category's page again, which says so. A session the API no longer takes
// is forgotten, and the sign-in says so.
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import { publish, publishStateOf, targetOf, type PublishResult } from "./publish.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function publishStep(previous: unknown, form: FormData): Promise<PublishResult> {
  // The state the browser sent back: its key and its doubt, checked (./publish.ts).
  const from = publishStateOf(
    typeof previous === "object" && previous !== null ? (previous as { state?: unknown }).state : null,
  );
  const target = targetOf(field(form, "category"), field(form, "version"), field(form, "draft"));
  // A form that names nothing Studio would send does nothing: the page keeps what it shows.
  if (target === null) return { state: from };
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const outcome = await publish(from, target, field(form, "reason"), session.access_token, await mockCookie());
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if ("published" in outcome) {
    redirect(`/catalogue/schemas/${encodeURIComponent(target.categoryId)}?publiee=${String(outcome.published)}`);
  }
  return outcome.reread === true ? { state: outcome.state, reread: true } : { state: outcome.state };
}
