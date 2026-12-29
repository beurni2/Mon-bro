"use client";
// The photo of a product, chosen on the product's own pages (cat §3.2, §4.1, §4.2; ADR-082; T14, T71): the file,
// shown at once at a card's size, then what Mon Bro records of it before anyone sees it: whether it's this very
// product or one like it, why Mon Bro may show it and who made it, and its French description. The file is drawn
// here, from the operator's own computer: nothing is sent before the form is.
import { useEffect, useRef, type ReactNode, type Ref } from "react";

import {
  ALT_MAX,
  CONTENT_TYPES,
  MIN_SIDE,
  RIGHTS,
  SOURCE_MAX,
  type PhotoWords,
  type WordField,
} from "../../../src/photos.ts";
import { t, type StringKey } from "../../../src/strings.ts";
import { FileField } from "../file-field.tsx";

/** What the operator says of the photo, as the fields hold it: its description is the product's name until another is
 * typed. */
export type TypedWords = Omit<PhotoWords, "alt"> & { readonly alt: string | null };

export const NO_WORDS: TypedWords = { kind: null, rights: null, source: "", alt: null };

/** The description until one is typed: the product's name. For an exact product's photo of another like it there's
 * none: it would be read aloud under a name that isn't its own, here and on every product that takes it. */
const altOf = ({ alt, kind }: TypedWords, title: string, family: boolean): string =>
  alt ?? (kind === "representative" && !family ? "" : title);

/** The words as they're sent. */
export const wordsOf = (typed: TypedWords, title: string, family: boolean): PhotoWords => ({
  ...typed,
  alt: altOf(typed, title, family),
});

/** What's wrong with the file: before it's sent, or once the service checked it. */
export type FileWrong = "none" | "type" | "size" | "empty" | "small" | "unreadable";
const FILE_WORDS = {
  none: "photos.upload.missingFile",
  type: "photos.upload.badType",
  size: "photos.upload.tooLarge",
  empty: "photos.upload.empty",
  small: "photos.upload.tooSmall",
  unreadable: "photos.upload.unreadable",
} as const satisfies Readonly<Record<FileWrong, StringKey>>;

/** The size a photo is shown at beside its fields, in points. */
const SHOWN = 160;

/** The file, whole in its square on the neutral ground, as the app draws a product's photo. */
function LocalPhoto({
  file,
  onWrong,
}: {
  readonly file: File;
  readonly onWrong: (wrong: "small" | "unreadable") => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrong = useRef(onWrong);
  useEffect(() => {
    wrong.current = onWrong;
  }, [onWrong]);
  useEffect(() => {
    let left = false;
    void createImageBitmap(file).then(
      (picture) => {
        const drawn = canvas.current;
        const pen = drawn?.getContext("2d");
        if (left || drawn === null || pen == null) return;
        const side = SHOWN * Math.min(3, Math.ceil(devicePixelRatio));
        drawn.width = side;
        drawn.height = side;
        const scale = Math.min(side / picture.width, side / picture.height);
        const [width, height] = [picture.width * scale, picture.height * scale];
        pen.imageSmoothingQuality = "high";
        pen.drawImage(picture, (side - width) / 2, (side - height) / 2, width, height);
        if (Math.min(picture.width, picture.height) < MIN_SIDE) wrong.current("small");
        picture.close();
      },
      () => {
        if (!left) wrong.current("unreadable");
      },
    );
    return () => {
      left = true;
    };
  }, [file]);
  return <canvas ref={canvas} className="photo-shown" role="img" aria-label={t("photos.fields.chosen")} />;
}

export function PhotoFields({
  file,
  field,
  wrong,
  words,
  missing,
  shown,
  family,
  title,
  busy,
  held,
  kept,
  onFile,
  onWrong,
  onWords,
}: {
  readonly file: File | null;
  readonly field: Ref<HTMLInputElement>;
  readonly wrong: FileWrong | null;
  readonly words: TypedWords;
  /** The words that lack something. */
  readonly missing: readonly WordField[];
  /** The photo the product shows now, or the one chosen among those already approved. */
  readonly shown: ReactNode;
  /** A general product takes a photo of one like it alone. */
  readonly family: boolean;
  /** The product's name, its photo's description until another is typed. */
  readonly title: string;
  /** While it's being sent nothing changes. */
  readonly busy: boolean;
  /** Once a send is in doubt, or the photo approved, its words stay as they were sent; the file too while it's in
   * doubt. */
  readonly held: boolean;
  readonly kept: boolean;
  readonly onFile: (file: File | null) => void;
  readonly onWrong: (wrong: FileWrong) => void;
  readonly onWords: (words: TypedWords) => void;
}) {
  const fixed = busy || held;
  const lacks = (name: WordField) => missing.includes(name);
  const drawn = file !== null && wrong !== "unreadable" && wrong !== "type" && wrong !== "empty";
  return (
    <div className="photo-pick photo-fields">
      {drawn ? <LocalPhoto file={file} onWrong={onWrong} /> : shown}
      <div className="stack">
        <FileField
          label={t("photos.fields.file")}
          field={field}
          types={CONTENT_TYPES}
          fileName={file?.name ?? null}
          held={kept && file !== null}
          problem={wrong === null ? null : t(FILE_WORDS[wrong])}
          help={t("photos.fields.fileHelp")}
          disabled={busy || kept}
          onChoose={onFile}
        />
        {!drawn ? null : (
          <>
            <fieldset className="choices" aria-invalid={lacks("kind")} aria-describedby="error-kind" disabled={fixed}>
              <legend>{t(family ? "photos.fields.kindFamily" : "photos.fields.kind")}</legend>
              {family ? (
                <label className="choice">
                  <input
                    id="field-kind"
                    type="checkbox"
                    name="kind"
                    value="representative"
                    checked={words.kind !== null}
                    onChange={(event) => {
                      onWords({ ...words, kind: event.target.checked ? "representative" : null });
                    }}
                  />
                  <span>{t("photos.fields.family")}</span>
                </label>
              ) : (
                (["exact", "representative"] as const).map((kind, at) => (
                  <label key={kind} className="choice">
                    <input
                      id={at === 0 ? "field-kind" : undefined}
                      type="radio"
                      name="kind"
                      value={kind}
                      checked={words.kind === kind}
                      onChange={() => {
                        onWords({ ...words, kind });
                      }}
                    />
                    <span>{t(`photos.fields.${kind}`)}</span>
                  </label>
                ))
              )}
              <p id="error-kind" className="field-error" role="alert">
                {lacks("kind") ? t(family ? "photos.fields.missingFamily" : "photos.fields.missingKind") : null}
              </p>
            </fieldset>
            <div className="fieldgrid">
              <div className="fieldbox">
                <label htmlFor="field-rights">{t("photos.fields.rights")}</label>
                <select
                  id="field-rights"
                  name="rights"
                  className="select-input"
                  value={words.rights ?? ""}
                  disabled={fixed}
                  aria-invalid={lacks("rights")}
                  aria-describedby="error-rights"
                  onChange={(event) => {
                    const rights = RIGHTS.find((right) => right === event.target.value) ?? null;
                    onWords({ ...words, rights });
                  }}
                >
                  <option value="">{t("photos.fields.choose")}</option>
                  {RIGHTS.map((right) => (
                    <option key={right} value={right}>
                      {t(`photos.fields.right.${right}`)}
                    </option>
                  ))}
                </select>
                <p id="error-rights" className="field-error" role="alert">
                  {lacks("rights") ? t("photos.fields.missingRights") : null}
                </p>
              </div>
              {words.rights === null || words.rights === "owned" ? null : (
                <div className="fieldbox">
                  <label htmlFor="field-source">{t("photos.fields.source")}</label>
                  <input
                    id="field-source"
                    name="source"
                    type="text"
                    className="text-input"
                    maxLength={SOURCE_MAX}
                    autoComplete="off"
                    value={words.source}
                    readOnly={fixed}
                    aria-invalid={lacks("source")}
                    aria-describedby="error-source"
                    onChange={(event) => {
                      onWords({ ...words, source: event.target.value });
                    }}
                  />
                  <p id="error-source" className="field-error" role="alert">
                    {lacks("source") ? t("photos.fields.missingSource") : null}
                  </p>
                </div>
              )}
              <div className="fieldbox wide">
                <label htmlFor="field-alt">{t("photos.fields.alt")}</label>
                <input
                  id="field-alt"
                  name="alt"
                  type="text"
                  className="text-input"
                  maxLength={ALT_MAX}
                  autoComplete="off"
                  value={altOf(words, title, family)}
                  readOnly={fixed}
                  aria-invalid={lacks("alt")}
                  aria-describedby="error-alt help-alt"
                  onChange={(event) => {
                    onWords({ ...words, alt: event.target.value });
                  }}
                />
                <p id="error-alt" className="field-error" role="alert">
                  {lacks("alt") ? t("photos.fields.missingAlt") : null}
                </p>
                <p id="help-alt" className="secondary">
                  {t("photos.fields.altHelp")}
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
