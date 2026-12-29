"use client";
// A product's photos, one to five, on the product's own pages (cat §3.2, §4.1, §4.2; ADR-082, ADR-084; T14, T71): the
// list in its order, the first its main one, those Mon Bro approved and the files just chosen together; what's done with
// each; and, once for all the new ones, what Mon Bro records before anyone sees them: whether they show this very
// product or one like it, why Mon Bro may show them and who made them. Each new one has its own French description,
// the product's name until another is typed. A file is drawn here, from the operator's own computer: nothing is sent
// before the form is.
import { useEffect, useEffectEvent, useRef, useState } from "react";

import {
  ALT_MAX,
  altsOf,
  approvalBody,
  CONTENT_TYPES,
  MIN_SIDE,
  PHOTOS_MAX,
  RIGHTS,
  SOURCE_MAX,
  type PhotoChoice,
  type PhotoWords,
  type PlacedPhoto,
  type Refusal,
  type WordField,
} from "../../../src/photos.ts";
import { t, type StringKey } from "../../../src/strings.ts";
import { fileProblem, type FileProblem } from "../../../src/upload.ts";
import { Icon } from "../../icons.tsx";
import { FileField } from "../file-field.tsx";
import { sendFile, unsentFile, type SendEnd, type SentFile } from "../send-file.ts";
import { ticketStep } from "./produits/[id]/photo/actions.ts";

/** A photo Mon Bro approved, as the list shows it. */
export interface KeptPhoto extends PhotoChoice {
  /** Its public sizes are still being made. */
  readonly preparing?: boolean;
}

/** What's wrong with a photo of the list: its file, before it's sent or once the service checked it, or the photo. */
type Wrong = FileProblem | "small" | "unreadable" | "unfit";
const WRONG = {
  none: "photos.upload.missingFile",
  type: "photos.upload.badType",
  size: "photos.upload.tooLarge",
  empty: "photos.upload.empty",
  small: "photos.upload.tooSmall",
  unreadable: "photos.upload.unreadable",
  unfit: "photos.fields.stop.unfit",
} as const satisfies Readonly<Record<Wrong, StringKey>>;
/** What the worker found wrong with a file, as the list says it. */
const REFUSED = { type: "type", size: "size", dimensions: "small", unreadable: "unreadable" } as const satisfies Record<
  Refusal,
  Wrong
>;

/** A photo of the list: one approved, a file just chosen, or a file approved since. */
export interface Row {
  readonly key: string;
  readonly kept: KeptPhoto | null;
  readonly file: File | null;
  readonly wrong: Wrong | null;
  /** The description typed; null while it's the product's name. */
  readonly alt: string | null;
}

const keptRow = (kept: KeptPhoto): Row => ({ key: kept.id, kept, file: null, wrong: null, alt: null });

/** What's said once for all the new photos. */
type Shared = Omit<PhotoWords, "alt">;
const UNSAID: Shared = { kind: null, rights: null, source: "" };

/** What the new photos lack: the shared fields, and the photos without a description. */
interface Lacking {
  readonly shared: readonly WordField[];
  readonly alts: readonly string[];
}
const COMPLETE: Lacking = { shared: [], alts: [] };

/** Where the focus goes once the list has changed under it: a photo's line, never one of its buttons, which the same key
 * would press again. */
const rowId = (key: string) => `photo-${key}`;

/** What was chosen that the list doesn't take. */
type LeftOut = "over" | "same";
const sameFile = (one: File | null, other: File): boolean =>
  one?.name === other.name && one.size === other.size && one.lastModified === other.lastModified;

/** The photos that are left once the files that can't be used are. */
const usable = (rows: readonly Row[]) => rows.filter((row) => row.wrong === null);

/** Each photo's description: the one given, or the product's name, numbered by its place past the first. */
function descriptionsOf(rows: readonly Row[], base: string): ReadonlyMap<string, string> {
  const told = usable(rows);
  const alts = altsOf(
    told.map((row) => row.kept?.alt ?? row.alt),
    (at) => (at === 0 || base === "" ? base : t("photos.list.nth", { title: base, number: at + 1 })),
  );
  return new Map(told.map(({ key }, at) => [key, alts[at] ?? ""]));
}

/** Why a file hasn't arrived, for the page to say; `earlier`: its send had already gone once with no answer. */
export interface Unsent {
  readonly end: Exclude<SendEnd, { readonly kind: "arrived" | "file" | "left" }>;
  readonly earlier: boolean;
}

/** The list, what's said of its new photos, and what a press does with them. `titles`: what the photos are described by
 * until another is typed, this product and, for a photo of one like it, its general product. */
export function usePhotoList(
  kept: readonly KeptPhoto[],
  titles: { readonly own: string; readonly like: string },
  left: () => boolean,
) {
  const [rows, setRows] = useState<readonly Row[]>(() => kept.map(keptRow));
  const [shared, setShared] = useState(UNSAID);
  const [lacking, setLacking] = useState(COMPLETE);
  const [leftOut, setLeftOut] = useState<LeftOut | null>(null);
  /** The photos approved since the page was read. */
  const [since, setSince] = useState<readonly Row[]>([]);
  /** The list has none, and a press needed one. */
  const [bare, setBare] = useState(false);
  const [focus, setFocus] = useState<{ readonly id: string } | null>(null);
  useEffect(() => {
    if (focus !== null) document.getElementById(focus.id)?.focus();
  }, [focus]);
  const made = useRef(0);
  const boxes = useRef(new Map<string, { current: SentFile }>());

  const boxOf = (key: string) => {
    const box = boxes.current.get(key) ?? { current: unsentFile() };
    boxes.current.set(key, box);
    return box;
  };
  const setRow = (key: string, patch: Partial<Row>) => {
    setRows((now) => now.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };
  /** The photo the list sent under this id. */
  const rowOf = (id: string) => rows.find((row) => row.kept?.id === id || boxOf(row.key).current.arrived === id);

  /** Sends a file unless it has arrived: its photo's id, or why not yet; null once the list says it, or the page is left. */
  async function sendOne(row: Row, key: string, held: boolean): Promise<string | Unsent | null> {
    const box = boxOf(key);
    if (held || row.file === null) return box.current.arrived;
    const how = await sendFile(box, row.file, ticketStep, left);
    switch (how.kind) {
      case "arrived":
        return how.id;
      case "left":
        return null;
      case "file":
        setRow(row.key, { wrong: how.problem });
        return null;
      default:
        return { end: how, earlier: box.current.state.unanswered !== undefined };
    }
  }

  const base = shared.kind === "representative" ? titles.like : titles.own;
  const descriptions = descriptionsOf(rows, base);
  const altOf = (row: Row): string => descriptions.get(row.key) ?? "";
  const wordsOf = (row: Row): PhotoWords => ({ ...shared, alt: altOf(row) });

  return {
    rows,
    shared,
    lacking,
    leftOut,
    bare,
    altOf,
    /** The main photo: the first that can be used. */
    main: usable(rows)[0],
    since: since.flatMap(({ kept: photo }) => photo ?? []),
    full: rows.length >= PHOTOS_MAX,
    /** Files chosen, at the end of the list, as many as there's room for. */
    pick: (files: readonly File[]) => {
      if (files.length === 0) return;
      const others = files.filter((file) => !rows.some((row) => sameFile(row.file, file)));
      const room = others.slice(0, PHOTOS_MAX - rows.length);
      setBare(false);
      setLeftOut(room.length < others.length ? "over" : others.length < files.length ? "same" : null);
      if (room.length === 0) return;
      // These haven't been compared with the product yet; and what was said of the last ones says nothing of these, once
      // those are approved or gone.
      setShared(usable(rows).every((row) => row.kept !== null) ? UNSAID : { ...shared, kind: null });
      setRows([
        ...rows,
        ...room.map((file): Row => {
          made.current += 1;
          // Said at once, not at the press.
          const wrong = fileProblem(file, CONTENT_TYPES);
          return { key: `new-${String(made.current)}`, kept: null, file, wrong, alt: null };
        }),
      ]);
      if (rows.length + room.length >= PHOTOS_MAX) setFocus({ id: "photos-count" });
    },
    /** A photo already approved, put at the end of the list. */
    add: (photo: KeptPhoto) => {
      if (rows.length >= PHOTOS_MAX || rows.some((row) => row.kept?.id === photo.id)) return;
      setRows([...rows, since.find((row) => row.key === photo.id) ?? keptRow(photo)]);
      setLeftOut(null);
      setBare(false);
    },
    remove: (key: string, focused = true) => {
      const at = rows.findIndex((row) => row.key === key);
      const next = rows[at + 1] ?? rows[at - 1];
      setRows(rows.filter((row) => row.key !== key));
      setLacking(COMPLETE);
      setLeftOut(null);
      if (focused) setFocus({ id: next === undefined ? "field-file" : rowId(next.key) });
    },
    lead: (key: string) => {
      const row = rows.find((one) => one.key === key);
      if (row === undefined) return;
      setRows([row, ...rows.filter((one) => one !== row)]);
      setFocus({ id: rowId(key) });
    },
    describe: (key: string, alt: string) => {
      setRow(key, { alt });
      setLacking(COMPLETE);
    },
    say: (words: Shared) => {
      setShared(words);
      setLacking(COMPLETE);
    },
    /** What drawing a file found: what its facts already say stands, and once approved the file is needed no more. */
    drawn: (key: string, wrong: Wrong) => {
      setRows((now) =>
        now.map((row) => (row.key === key && row.kept === null ? { ...row, wrong: row.wrong ?? wrong } : row)),
      );
    },
    /** Whether the list can be sent, each thing it lacks said at its place. */
    ready: (sent: readonly Row[], needed: boolean): boolean => {
      const missing = sent
        .filter((row) => row.kept === null)
        .map((row) => {
          const built = approvalBody(wordsOf(row), "new");
          return { key: row.key, fields: "missing" in built ? built.missing : [] };
        });
      const lacks: Lacking = {
        shared: (["kind", "rights", "source"] as const).filter((name) =>
          missing.some(({ fields }) => fields.includes(name)),
        ),
        alts: missing.flatMap(({ key, fields }) => (fields.includes("alt") ? [key] : [])),
      };
      setLacking(lacks);
      setBare(needed && sent.length === 0);
      return !(
        lacks.shared.length > 0 ||
        lacks.alts.length > 0 ||
        (needed && sent.length === 0) ||
        sent.some((row) => row.wrong !== null)
      );
    },
    /** Sends the files that haven't arrived, one after the other: the photos in order, or why not yet. `held`: they all
     * have, and are read no more. */
    send: async (sent: readonly Row[], held: boolean): Promise<readonly PlacedPhoto[] | Unsent | null> => {
      const photos: PlacedPhoto[] = [];
      for (const row of sent) {
        const id = row.kept?.id ?? (await sendOne(row, row.key, held));
        if (typeof id !== "string") return id;
        photos.push({ id, words: row.kept === null ? wordsOf(row) : null });
      }
      return photos;
    },
    /** Sends the main photo's file once more, for its general product: that photo's id. */
    sendCopy: (row: Row, held: boolean) => sendOne(row, "copy", held),
    /** The photos approved since: what was said of them no longer changes, so they're listed as such. */
    approve: (ids: readonly string[]) => {
      const fresh = new Map(
        rows.flatMap((row): (readonly [string, Row])[] => {
          const id = row.kept === null ? boxOf(row.key).current.arrived : null;
          if (id === null || !ids.includes(id)) return [];
          // Known by its photo from now on, as those already approved are.
          const photo = { id, kind: shared.kind ?? "representative", alt: altOf(row), thumb: null };
          return [[row.key, { ...row, key: id, kept: photo }]];
        }),
      );
      if (fresh.size === 0) return;
      setRows((now) => now.map((row) => fresh.get(row.key) ?? row));
      setSince([...since, ...fresh.values()]);
    },
    /** What the service said of a photo it was sent: its file refused, or the photo that can't go on this product. False
     * when the list doesn't hold it. */
    refuse: (id: string, why: Refusal | "unfit"): boolean => {
      const row = rowOf(id);
      if (row === undefined) return false;
      boxOf(row.key).current = unsentFile();
      boxOf("copy").current = unsentFile();
      const wrong = why === "unfit" ? why : REFUSED[why];
      // Approved in this same press, it's known by its photo already.
      setRows((now) => now.map((one) => (one.key === row.key || one.key === id ? { ...one, wrong } : one)));
      return true;
    },
    /** What the service said the words of a photo lack. */
    lacks: (id: string, fields: readonly WordField[]) => {
      const row = rowOf(id);
      setLacking({
        shared: fields.filter((name) => name !== "alt"),
        alts: row !== undefined && fields.includes("alt") ? [row.key] : [],
      });
    },
    /** The service no longer has a file: it's sent anew. */
    lose: (id: string) => {
      const row = rowOf(id);
      if (row !== undefined) boxOf(row.key).current = unsentFile();
      boxOf("copy").current = unsentFile();
    },
  };
}
export type PhotoListState = ReturnType<typeof usePhotoList>;

/** The first thing the list lacks, to take the focus once it can be typed in again. */
export const firstLacking = (form: HTMLElement | null): HTMLElement | null => {
  const bad = form?.querySelector<HTMLElement>('[aria-invalid="true"], [data-wrong] button');
  return (bad?.matches("fieldset") === true ? bad.querySelector("input") : bad) ?? null;
};

/** The side a photo is shown at in the list, in points. */
const SHOWN = 96;

/** The file, whole in its square on the neutral ground, as the app draws a product's photo. */
function LocalPhoto({
  file,
  name,
  onWrong,
}: {
  readonly file: File;
  readonly name: string;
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
  return <canvas ref={canvas} className="photo-shown" role="img" aria-label={name} />;
}

/** A photo's square in the list: the file, the approved one's smallest size, or an empty square. */
function RowSquare({ row, at, list }: { readonly row: Row; readonly at: number; readonly list: PhotoListState }) {
  const { file, kept, wrong } = row;
  if (file !== null && wrong !== "unreadable" && wrong !== "type" && wrong !== "empty") {
    return (
      <LocalPhoto
        file={file}
        name={t("photos.list.chosen", { number: at + 1 })}
        onWrong={(what) => {
          list.drawn(row.key, what);
        }}
      />
    );
  }
  if (kept?.thumb == null) {
    return (
      <span className="photo-shown none" aria-hidden="true">
        <Icon name="photo" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="square-image"
      src={kept.thumb}
      alt=""
      width={SHOWN}
      height={SHOWN}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}

/** A photo of the list: what's said of it, and what's done with it. */
function PhotoRow({
  row,
  at,
  list,
  fixed,
}: {
  readonly row: Row;
  readonly at: number;
  readonly list: PhotoListState;
  readonly fixed: boolean;
}) {
  const { key, kept, wrong, file } = row;
  const number = at + 1;
  const missing = list.lacking.alts.includes(key);
  const which = <span className="visually-hidden"> · {t("photos.list.number", { number })}</span>;
  return (
    <li id={rowId(key)} data-wrong={wrong === null ? undefined : ""} tabIndex={-1}>
      <RowSquare row={row} at={at} list={list} />
      <div className="stack">
        {row === list.main && list.rows.length > 1 ? <p className="strong">{t("photos.list.main")}</p> : null}
        {kept !== null ? (
          <div>
            <p>{kept.alt}</p>
            <p className="secondary">
              {kept.preparing === true
                ? t("photos.square.preparing")
                : kept.thumb === null && file === null
                  ? t("photos.square.missing")
                  : t(`photos.fields.shows.${kept.kind}`)}
            </p>
          </div>
        ) : wrong !== null ? (
          <p className="code">{file?.name}</p>
        ) : (
          <div className="fieldbox">
            <label htmlFor={`alt-${key}`}>
              {t("photos.fields.alt")}
              {which}
            </label>
            <input
              id={`alt-${key}`}
              type="text"
              className="text-input"
              maxLength={ALT_MAX}
              autoComplete="off"
              value={list.altOf(row)}
              readOnly={fixed}
              aria-invalid={missing}
              aria-describedby={`error-alt-${key} help-alt`}
              onChange={(event) => {
                list.describe(key, event.target.value);
              }}
            />
            <p id={`error-alt-${key}`} className="field-error" role="alert">
              {missing ? t("photos.fields.missingAlt") : null}
            </p>
          </div>
        )}
        <p id={`error-${key}`} className="field-error" role="alert">
          {wrong === null ? null : t(WRONG[wrong])}
        </p>
        <div className="actions-row">
          {row === list.main || wrong !== null ? null : (
            <button
              type="button"
              className="link-button"
              disabled={fixed}
              onClick={() => {
                list.lead(key);
              }}
            >
              {t("photos.list.lead")}
              {which}
            </button>
          )}
          <button
            type="button"
            className="link-button"
            disabled={fixed}
            aria-describedby={wrong === null ? undefined : `error-${key}`}
            onClick={() => {
              list.remove(key);
            }}
          >
            {t("photos.list.remove")}
            {which}
          </button>
        </div>
      </div>
    </li>
  );
}

/** What's said once for the new photos: what they show, and why Mon Bro may show them. */
function SharedWords({
  list,
  family,
  fixed,
  many,
}: {
  readonly list: PhotoListState;
  /** A general product takes photos of one like it alone. */
  readonly family: boolean;
  readonly fixed: boolean;
  /** There are several new photos. */
  readonly many: boolean;
}) {
  const { shared: words, lacking } = list;
  const lacks = (name: WordField) => lacking.shared.includes(name);
  return (
    <div className="stack">
      <fieldset className="choices" aria-invalid={lacks("kind")} aria-describedby="error-kind" disabled={fixed}>
        <legend>{t("photos.fields.kind")}</legend>
        {family ? (
          <label className="choice">
            <input
              id="field-kind"
              type="checkbox"
              name="kind"
              value="representative"
              checked={words.kind !== null}
              onChange={(event) => {
                list.say({ ...words, kind: event.target.checked ? "representative" : null });
              }}
            />
            <span>{t("photos.fields.representative")}</span>
          </label>
        ) : (
          (["exact", "representative"] as const).map((kind) => (
            <label key={kind} className="choice">
              <input
                id={kind === "exact" ? "field-kind" : undefined}
                type="radio"
                name="kind"
                value={kind}
                checked={words.kind === kind}
                onChange={() => {
                  list.say({ ...words, kind });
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
          <label htmlFor="field-rights">{t(many ? "photos.list.rights" : "photos.fields.rights")}</label>
          <select
            id="field-rights"
            name="rights"
            className="select-input"
            value={words.rights ?? ""}
            disabled={fixed}
            aria-invalid={lacks("rights")}
            aria-describedby="error-rights"
            onChange={(event) => {
              list.say({ ...words, rights: RIGHTS.find((right) => right === event.target.value) ?? null });
            }}
          >
            <option value="">{t("photos.fields.choose")}</option>
            {RIGHTS.map((right) => (
              <option key={right} value={right}>
                {t(many ? `photos.list.right.${right}` : `photos.fields.right.${right}`)}
              </option>
            ))}
          </select>
          <p id="error-rights" className="field-error" role="alert">
            {lacks("rights") ? t("photos.fields.missingRights") : null}
          </p>
        </div>
        {words.rights === null || words.rights === "owned" ? null : (
          <div className="fieldbox">
            <label htmlFor="field-source">{t(many ? "photos.list.source" : "photos.fields.source")}</label>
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
                list.say({ ...words, source: event.target.value });
              }}
            />
            <p id="error-source" className="field-error" role="alert">
              {lacks("source") ? t("photos.fields.missingSource") : null}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export function PhotoList({
  list,
  family,
  busy,
  held,
}: {
  readonly list: PhotoListState;
  readonly family: boolean;
  /** While they're being sent nothing changes. */
  readonly busy: boolean;
  /** Once a send is in doubt, everything stays as it was sent. */
  readonly held: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { rows, full, leftOut, bare } = list;
  const fixed = busy || held;
  const fresh = rows.filter((row) => row.kept === null && row.wrong === null);
  const { pick } = list;
  // Files chosen before the page's scripts ran.
  const early = useEffectEvent((files: readonly File[]) => {
    pick(files);
  });
  useEffect(() => {
    const field = input.current;
    early(Array.from(field?.files ?? []));
    if (field !== null) field.value = "";
  }, []);
  return (
    <div className="stack photo-fields">
      {rows.length === 0 ? null : (
        <ol className="photo-list" aria-label={t("photos.list.title")}>
          {rows.map((row, at) => (
            <PhotoRow key={row.key} row={row} at={at} list={list} fixed={fixed} />
          ))}
        </ol>
      )}
      {/* Said as the list changes, and where the focus goes once the field is gone. */}
      <p id="photos-count" className="secondary" role="status" tabIndex={-1}>
        {leftOut !== null
          ? t(`photos.list.${leftOut}`)
          : full
            ? t("photos.list.full")
            : rows.length === 0
              ? null
              : t("photos.list.count", { count: rows.length })}
      </p>
      {fresh.length === 0 ? null : (
        <p id="help-alt" className="secondary">
          {t("photos.fields.altHelp")}
        </p>
      )}
      {full ? null : (
        <FileField
          label={t("photos.list.add")}
          field={input}
          types={CONTENT_TYPES}
          multiple
          fileName={null}
          held={false}
          problem={bare ? t("photos.list.bare") : null}
          help={t("photos.fields.fileHelp")}
          disabled={fixed}
          onChoose={(files) => {
            pick(files);
            // Listed, they leave the field: the same one may be chosen again.
            if (input.current !== null) input.current.value = "";
          }}
        />
      )}
      {fresh.length === 0 ? null : <SharedWords list={list} family={family} fixed={fixed} many={fresh.length > 1} />}
    </div>
  );
}
