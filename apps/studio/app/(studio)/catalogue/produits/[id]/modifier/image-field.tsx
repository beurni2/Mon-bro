// The editor's image (cat §4.1, §8.2; T64, T71; FQ56): the one the version shows, or none, kept unless
// another is chosen; the approved images of the library allowed on the entry (any representative one,
// an exact one only on its own variant); and on `dev` the labelled placeholder. Taking an image away
// isn't offered: the contract can't. One withdrawn since is said, and no longer a choice: none is
// chosen until another is, and the API refuses a draft that keeps it. The save sends the image only
// when it changed, and the API decides (INVALID_REQUEST naming `image`).
import Link from "next/link";

import type { EntryVersion } from "../../../../../../src/entries.ts";
import { libraryImage, PLACEHOLDER_IMAGE, type Invalid } from "../../../../../../src/entry-form.ts";
import type { CurrentImage, PhotoChoice } from "../../../../../../src/photos.ts";
import { t } from "../../../../../../src/strings.ts";
import { ChoiceImage, choiceLine } from "../../../photos/photo-choice.tsx";
import { FieldNote, invalidText } from "../../entry-fields.tsx";

/** The images the editor offers. */
export interface EditorImages {
  /** The approved images allowed on the entry (src/photos.ts choicesFor), or null when the library
   * couldn't be read. */
  readonly choices: readonly PhotoChoice[] | null;
  /** More approved images than the page read. */
  readonly more: boolean;
  /** Studio is on `dev`, where the labelled placeholder may be chosen. */
  readonly placeholder: boolean;
  /** The version's image is no longer approved (withdrawn since, cat §4.3). */
  readonly withdrawn: boolean;
  /** The version's image, read; null when it has none or it couldn't be read. */
  readonly current: CurrentImage | null;
}

export function ImageField({
  image,
  images,
  current,
  value,
  onChange,
  invalid,
  collided,
}: {
  /** The image the version names, or null. */
  readonly image: NonNullable<EntryVersion["image"]> | null;
  readonly images: EditorImages;
  /** The version's image as the form's value says it. */
  readonly current: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid: Invalid | undefined;
  /** Someone else changed the image too, saved meanwhile (rebase): the version's is theirs. */
  readonly collided: boolean;
}) {
  const others = (images.choices ?? []).filter((choice) => libraryImage(choice.id) !== current);
  const placeholder = images.placeholder && current !== PLACEHOLDER_IMAGE;
  const withdrawn = images.withdrawn && image !== null;
  const radio = (option: string) => ({
    type: "radio" as const,
    name: "image",
    value: option,
    checked: value === option,
    onChange: () => {
      onChange(option);
    },
  });
  const named =
    image === null
      ? t(current === PLACEHOLDER_IMAGE ? "catalog.entries.photo.placeholder" : "catalog.entries.image.none")
      : choiceLine({ ...image, entry: images.current?.entry ?? null });
  const square = images.current?.square ?? null;
  const help =
    images.choices === null
      ? [t(withdrawn ? "catalog.entries.image.unreadWithdrawn" : "catalog.entries.image.unread")]
      : others.length === 0 && !placeholder
        ? [t("catalog.entries.image.noOther")]
        : [t("catalog.entries.image.help"), ...(images.more ? [t("catalog.entries.image.more")] : [])];
  const describedBy = [
    withdrawn ? "image-withdrawn" : null,
    "error-image",
    collided ? "note-image" : null,
    "help-image",
  ];
  return (
    <fieldset
      id="image"
      className="choices"
      aria-invalid={invalid !== undefined}
      aria-describedby={describedBy.filter((one) => one !== null).join(" ")}
    >
      <legend>
        <h2>{t("catalog.entries.image.label")}</h2>
      </legend>
      <p id="help-image" className="secondary">
        {help.join(" ")}
      </p>
      {withdrawn ? (
        <p id="image-withdrawn" className="strong">
          {t("catalog.entries.image.withdrawn")}
        </p>
      ) : null}
      <label className="choice photochoice">
        <input {...radio(current)} {...(withdrawn ? { checked: false, disabled: true } : {})} />
        {image === null ? null : <ChoiceImage choice={{ thumb: square }} size={64} />}
        <span className="code">{t("catalog.entries.image.now", { image: named })}</span>
      </label>
      {others.map((choice) => (
        <label key={choice.id} className="choice photochoice">
          <input {...radio(libraryImage(choice.id))} />
          <ChoiceImage choice={choice} size={64} />
          <span className="code">{choiceLine(choice)}</span>
        </label>
      ))}
      {placeholder ? (
        <label className="choice">
          <input {...radio(PLACEHOLDER_IMAGE)} />
          <span>
            {t("catalog.entries.photo.placeholder")}
            <span className="block secondary">{t("catalog.entries.image.placeholderHelp")}</span>
          </span>
        </label>
      ) : null}
      <p id="error-image" className="field-error" role="alert">
        {invalid === undefined ? null : invalidText("image", invalid)}
      </p>
      <FieldNote name="image" note={collided ? t("catalog.entries.edit.meanwhile", { value: named }) : undefined} />
      <Link className="link-button" href="/catalogue/photos" prefetch={false}>
        {t("catalog.entries.image.library")}
      </Link>
    </fieldset>
  );
}
