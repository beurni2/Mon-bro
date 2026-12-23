// An account's number as S04 shows it (T13): "+226 •• •• •• 27" from the two digits the API answers,
// read by assistive technology as words ("Numéro masqué, se terminant par 27"), never the bullets.
import { maskedPhone } from "../../../src/support.ts";
import { t } from "../../../src/strings.ts";

export function MaskedPhone({ suffix }: { readonly suffix: string }) {
  return (
    <>
      <span aria-hidden="true">{maskedPhone(suffix)}</span>
      <span className="visually-hidden">{t("support.phoneSpoken", { suffix })}</span>
    </>
  );
}

const REFERENCE = /([A-Z0-9]{4}-[A-Z0-9]{4})/u;

/** A line of words with each reference ("B3KD-5RWU") kept on one line, never broken at its hyphen
 * (200 % text, 320 points). */
export function WithReferences({ text }: { readonly text: string }) {
  return (
    <>
      {text.split(REFERENCE).map((part, index) =>
        index % 2 === 1 ? (
          // The parts alternate: words, a reference, words; the line is fixed, so its order is the key.
          <span key={index} className="reference">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}
