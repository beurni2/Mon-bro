// The way out of each of the catalogue's forms with a page of its own (docs/mon-bro-studio-redesign-spec-v1.md
// §14.1; T54): while the form is being sent nothing leads off the page, since the answer would be lost
// with it; after a send with no answer there's nothing left to cancel, so the way out says where it
// goes; and a role refused on the next try still says that the first may have been recorded.
import { expect, test } from "@playwright/test";

import { FORMS } from "./own-page-forms.ts";
import { accessible, mock, plant, resetSeen, seenByApi, scripted, shoot, studioSession } from "./helpers.ts";

const FORM = "main form";
const EARLIER = "Un envoi précédent est resté sans réponse : il a peut-être été enregistré.";

for (const form of FORMS) {
  test(`The way out of ${form.name}: none while it's sent, where it goes once it may have been recorded, and that said if the role is then refused`, async ({
    page,
    context,
  }) => {
    const { answers, operation, leave = "Annuler", picture = operation } = form;
    await plant(context, "__Host-mb_session", studioSession());
    await mock(context, answers);
    await page.goto(form.path);
    const fields = page.locator(FORM, { has: page.getByRole("button", { name: form.send, exact: true }) });
    await scripted(page, FORM);
    const cancel = fields.getByRole("link", { name: leave, exact: true });
    await expect(cancel).toHaveAttribute("href", form.cancel);
    await form.fill(page);

    // Being sent: the way out is there and answers nothing, and no link of the form leads away.
    await mock(context, { ...answers, [operation]: "wait=2, code=502" });
    await resetSeen();
    await fields.getByRole("button", { name: form.send, exact: true }).click();
    // The button's own words change while it sends: the form is found by its way out from here.
    await expect(page.getByRole("button", { name: leave, exact: true })).toBeDisabled();
    await expect(page.getByRole("link", { name: leave, exact: true })).toHaveCount(0);

    // No answer: the form is kept, and the way out names its place.
    const [words, href] = form.after;
    await expect(page.locator(FORM).getByRole("link", { name: words, exact: true })).toHaveAttribute("href", href);
    await expect(page.getByRole("link", { name: leave, exact: true })).toHaveCount(0);
    await accessible(page);
    await shoot(page, `sortie-${picture}`, ["390"]);

    // The same form again, and the role is refused: this send recorded nothing, the first one may have.
    await mock(context, { ...answers, [operation]: "code=403, example=FORBIDDEN" });
    await fields.getByRole("button", { name: form.send, exact: true }).click();
    await expect(page.getByText(EARLIER, { exact: true })).toBeVisible();
    await expect(page.getByText(/Votre rôle est|Si le refus continue/u)).toBeVisible();
    await expect(page.getByText(/Rien n’a été (?:modifié|enregistré|envoyé)/u)).toHaveCount(0);
    // Both sends were the same one: its key, or for a record restated whole, the version it was made against.
    const sent = (await seenByApi()).filter((seen) => seen.idempotencyKey ?? seen.ifMatch);
    expect(sent).toHaveLength(2);
    expect([sent[1]?.idempotencyKey, sent[1]?.ifMatch]).toEqual([sent[0]?.idempotencyKey, sent[0]?.ifMatch]);
    await accessible(page);
  });
}
