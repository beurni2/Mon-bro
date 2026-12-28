"use client";
// Ajouter ou changer la photo d'un produit (cat §3.2, §4.1, §4.2; ADR-082; T14, T15, T54, T71): a file, or a photo
// Mon Bro already approved, put on the product with one press. For a file, the page asks Studio's server where to put
// it and puts it there itself (../../../../send-file.ts); then, once the service has checked it, the photo is approved
// with what was said of it and put on the product (./steps.ts), which publishes it when the product is published and
// its photo is all that changes. The product's page then shows it.
// - A press after a stop takes up where it stopped: a file that arrived isn't sent again, and what's done isn't done
//   twice. While a send is in doubt, or once the photo is approved, the file and its words stay as they were sent.
// - The ticket lives only in the send's own scope: never in the page's state, its address, a cookie or a log. All of
//   it needs the page's scripts, so the button waits for them.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { entryHref, removalHref, type EntryPlace } from "../../../../../../src/entries.ts";
import {
  approvalBody,
  CONTENT_TYPES,
  LONG_LIST,
  matchingChoices,
  type PhotoChoice,
  type ShownPhoto,
  type WordField,
} from "../../../../../../src/photos.ts";
import { t, type StringKey } from "../../../../../../src/strings.ts";
import { fileProblem } from "../../../../../../src/upload.ts";
import { Icon } from "../../../../../icons.tsx";
import { useHydrated } from "../../../../../use-hydrated.ts";
import { Leave } from "../../../../leave.tsx";
import { Refused } from "../../../../refused.tsx";
import { askedUntil, sendFile, unsentFile, type SentFile } from "../../../../send-file.ts";
import { StatusPanel } from "../../../../status.tsx";
import { ChoiceImage } from "../../../photo-choice.tsx";
import { NO_WORDS, PhotoFields, wordsOf, type FileWrong } from "../../../photo-fields.tsx";
import { ProductPhoto } from "../../../photo-square.tsx";
import { placeStep, ticketStep } from "./actions.ts";
import type { PlaceOutcome, PlaceState, Placing } from "./steps.ts";

/** Why the press stopped, a line under one title. */
const STOPS = {
  notSent: "photos.fields.stop.notSent",
  noAnswer: "photos.fields.stop.noAnswer",
  lost: "photos.fields.stop.lost",
  updated: "interrupted.note",
  checking: "photos.fields.stop.checking",
  unconfigured: "photos.fields.stop.unconfigured",
  mismatch: "photos.fields.stop.unconfigured",
  unfit: "photos.fields.stop.unfit",
  changed: "photos.fields.stop.changed",
  moved: "photos.fields.stop.moved",
  unread: "photos.fields.stop.unread",
  archived: "photos.fields.stop.archived",
  gone: "photos.fields.stop.gone",
} as const satisfies Readonly<Record<string, StringKey>>;

/** How the last press ended, when the page stays. */
type End =
  | { readonly kind: "stop"; readonly why: keyof typeof STOPS }
  | { readonly kind: "maybe" }
  /** `earlier`: the file's send had already gone once with no answer. */
  | { readonly kind: "refused"; readonly reference: string; readonly earlier?: true }
  | (Omit<Extract<PlaceOutcome, { readonly kind: "forbidden" }>, "state"> & {
      readonly kind: "forbidden";
      readonly earlier?: true;
    });

/** What the worker found wrong with the file, as its field says it. */
const REFUSED = { type: "type", size: "size", dimensions: "small", unreadable: "unreadable" } as const;

/** The photo chosen among those already approved: its id, or null for `dev`'s placeholder. */
type Approved = { readonly id: string | null } | null;

export function PhotoFlow({
  entryId,
  family,
  heading,
  title,
  place,
  named,
  photo,
  latest,
  choices,
  more,
  placeholder,
  note,
}: {
  readonly entryId: string;
  readonly family: boolean;
  /** The page's title: its photo added, or changed. */
  readonly heading: string;
  readonly title: string;
  /** Where the product's page was opened from. */
  readonly place: EntryPlace;
  /** The photo its latest version names, or null. */
  readonly named: string | null;
  /** The photo buyers see, or null without one; and its latest version's, the draft's when it holds another. */
  readonly photo: ShownPhoto | null;
  readonly latest: ShownPhoto | null;
  /** The approved photos it may take, but its own; null when they couldn't be read. */
  readonly choices: readonly PhotoChoice[] | null;
  readonly more: boolean;
  /** Studio is on `dev`, where the labelled placeholder may stand for a photo (FQ56). */
  readonly placeholder: boolean;
  /** What putting the photo does, under the fields. */
  readonly note: string;
}) {
  const back = entryHref(entryId, place);
  const hydrated = useHydrated();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [wrong, setWrong] = useState<FileWrong | null>(null);
  // A file chosen before the page's scripts ran.
  useEffect(() => {
    const before = input.current?.files?.[0];
    if (before === undefined) return;
    setFile(before);
    setWrong(fileProblem(before, CONTENT_TYPES));
  }, []);
  const [words, setWords] = useState(NO_WORDS);
  const [missing, setMissing] = useState<readonly WordField[]>([]);
  const [approved, setApproved] = useState<Approved>(null);
  const [busy, setBusy] = useState<"sending" | "placing" | null>(null);
  const [end, setEnd] = useState<End | null>(null);
  // A send in doubt, and how far the photo has come.
  const [doubt, setDoubt] = useState(false);
  const [state, setState] = useState<PlaceState>({});
  // What's said of a photo no longer changes once it's approved; the file neither, while it may be in place.
  const held = doubt || state.approved === true;
  const [first] = useState(unsentFile);
  const sent = useRef<SentFile>(first);
  const here = useRef(true);
  const unsettled = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      // Left in doubt: the page reached is read again, as the photo may be in place.
      if (unsettled.current) router.refresh();
    };
  }, [router]);
  const left = () => !here.current;
  const holds = (inDoubt: boolean) => {
    unsettled.current = inDoubt;
    setDoubt(inDoubt);
  };

  // A press that ended takes the focus to what it says, or to the field that lacks something, once it can be typed in
  // again.
  const [focus, setFocus] = useState<{ readonly id: string } | null>(null);
  useEffect(() => {
    if (focus !== null && busy === null) document.getElementById(focus.id)?.focus();
  }, [focus, busy]);
  const ends = (how: End) => {
    setEnd(how);
    setFocus({ id: "result-title" });
  };
  const wrongFile = (what: FileWrong) => {
    setWrong(what);
    // The same file may be chosen again, once put right.
    if (input.current !== null) input.current.value = "";
    setFocus({ id: "field-file" });
  };
  const wrongWords = (fields: readonly WordField[]) => {
    setMissing(fields);
    setFocus({ id: `field-${fields[0] ?? "kind"}` });
  };
  /** Another photo: nothing of the last one holds. */
  const anew = () => {
    sent.current = unsentFile();
    setState({});
    setMissing([]);
    setWrong(null);
    setEnd(null);
  };

  /** Sends the file unless it has arrived: the photo's id, or null once the page says why not. */
  async function send(chosen: File): Promise<string | null> {
    const how = await sendFile(sent, chosen, ticketStep, left);
    const earlier = sent.current.state.unanswered === undefined ? {} : ({ earlier: true } as const);
    switch (how.kind) {
      case "arrived":
        return how.id;
      case "left":
        return null;
      case "file":
        wrongFile(how.problem);
        return null;
      case "ended":
        router.replace(how.to);
        return null;
      case "forbidden":
        ends({ ...how, ...earlier, operation: "createStudioCatalogUpload" });
        return null;
      case "refused":
        ends({ ...how, ...earlier });
        return null;
      case "stop":
        ends(how);
        return null;
    }
  }

  /** Puts the photo on the product, once the service has checked it. */
  async function put(what: Placing): Promise<void> {
    // Each look goes on from the last one: its keys, and how far the photo has come.
    let reached = state;
    const outcome = await askedUntil(
      async () => {
        const one = await placeStep(reached, what, doubt);
        if (one.kind !== "ended") reached = one.state;
        return one;
      },
      (one) => one !== "lost" && one !== "updated" && one.kind === "waiting",
      left,
    );
    if (outcome === null) {
      return;
    }
    // A photo that can't go on this product leaves the place to another.
    setState(outcome !== "updated" && outcome !== "lost" && outcome.kind === "unfit" ? {} : reached);
    if (outcome === "updated") {
      ends({ kind: "stop", why: "updated" });
      return;
    }
    if (outcome === "lost") {
      holds(true);
      ends({ kind: "maybe" });
      return;
    }
    if (outcome.kind === "ended") {
      router.replace(outcome.to);
      return;
    }
    // A read with no answer, or a refusal by the role or of another kind, says nothing of an earlier send with none.
    const silent = outcome.kind === "unread" || outcome.kind === "forbidden" || outcome.kind === "refused";
    holds(outcome.kind === "maybe" || (doubt && silent));
    switch (outcome.kind) {
      case "done":
        // `dev`'s placeholder is no photo: the product's page says there's none.
        router.replace(entryHref(entryId, place, null, what.photo === null ? null : "photo"));
        return;
      case "words":
        wrongWords(outcome.fields);
        return;
      case "file":
        sent.current = unsentFile();
        wrongFile(REFUSED[outcome.refusal]);
        return;
      case "waiting":
        ends({ kind: "stop", why: "checking" });
        return;
      case "maybe":
      case "refused":
      case "forbidden":
        ends(outcome);
        return;
      default:
        ends({ kind: "stop", why: outcome.kind });
    }
  }

  async function press(): Promise<void> {
    setEnd(null);
    setFocus(null);
    const target = { entryId, shown: named };
    if (approved !== null) {
      setBusy("placing");
      await put({ ...target, photo: approved.id, words: null });
      return;
    }
    if (file === null || wrong !== null) {
      wrongFile(wrong ?? "none");
      return;
    }
    const said = wordsOf(words, title, family);
    const built = approvalBody(said, entryId);
    if ("missing" in built) {
      wrongWords(built.missing);
      return;
    }
    setMissing([]);
    setBusy("sending");
    // While it may be in place, or once it's approved, the file has arrived: it's read no more.
    const arrived = (held ? sent.current.arrived : null) ?? (await send(file));
    if (arrived === null || left()) return;
    setBusy("placing");
    await put({ ...target, photo: arrived, words: said });
  }
  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy !== null) return;
    void press().finally(() => {
      setBusy(null);
    });
  };

  const far = farOf(state);
  if (end?.kind === "forbidden") {
    return (
      <Refused
        operation={end.operation}
        scope="action"
        roles={end.roles}
        reference={end.reference}
        titleId="result-title"
        earlier={doubt || end.earlier === true}
      >
        {doubt || far === null ? null : <p>{t(far)}</p>}
        <Link className="secondary-button" href={back} prefetch={false}>
          {t("photos.fields.toProduct")}
        </Link>
      </Refused>
    );
  }
  const chosen = choices?.find((choice) => choice.id === approved?.id);
  return (
    <>
      {end === null ? null : <EndPanel end={end} far={far} doubt={doubt} current={<ProductPhoto photo={latest} />} />}
      <form className="edit-form" onSubmit={onSubmit} noValidate aria-label={heading}>
        <PhotoFields
          file={file}
          field={input}
          wrong={wrong}
          words={words}
          missing={missing}
          shown={
            <ProductPhoto
              photo={
                approved === null
                  ? photo
                  : chosen === undefined
                    ? null
                    : {
                        square: chosen.thumb === null ? null : { url: chosen.thumb, side: 160, alt: chosen.alt },
                        preparing: false,
                      }
              }
            />
          }
          family={family}
          title={title}
          busy={busy !== null}
          held={held}
          kept={doubt}
          onFile={(picked) => {
            anew();
            setApproved(null);
            setFile(picked);
            // What was said of the last one says nothing of this one.
            setWords(NO_WORDS);
            // Said at once, not at the press.
            setWrong(picked === null ? null : fileProblem(picked, CONTENT_TYPES));
          }}
          onWrong={(what) => {
            // What its facts already say stands.
            setWrong((now) => now ?? what);
          }}
          onWords={(next) => {
            setWords(next);
            setMissing([]);
          }}
        />
        {doubt && file !== null ? null : (
          <ApprovedPhotos
            choices={choices}
            more={more}
            placeholder={placeholder}
            chosen={approved}
            fixed={busy !== null || doubt}
            removal={(id) => removalHref(entryId, place, id)}
            onChoose={(id) => {
              anew();
              // The file is given up for it.
              setFile(null);
              if (input.current !== null) input.current.value = "";
              setApproved({ id });
            }}
          />
        )}
        <p>{note}</p>
        {hydrated ? null : (
          <p id="put-waiting" className="secondary">
            {t("photos.upload.waiting")}
          </p>
        )}
        <p role="status" className="visually-hidden">
          {busy === null ? null : t(`photos.fields.${busy}`)}
        </p>
        <div className="actions-row">
          <button
            type="submit"
            className="primary"
            disabled={!hydrated || busy !== null}
            aria-describedby={hydrated ? undefined : "put-waiting"}
          >
            {t(busy !== null ? `photos.fields.${busy}` : held ? "common.retry" : "photos.fields.put")}
          </button>
          <Leave href={back} pending={busy !== null} words={held ? t("photos.fields.toProduct") : null} />
        </div>
      </form>
    </>
  );
}

/** How far a photo that stopped on the way had come; null when nothing of it is recorded. */
const farOf = ({ approved, saved }: PlaceState) =>
  saved === true ? "photos.fields.far.saved" : approved === true ? "photos.fields.far.approved" : null;

/** The photos Mon Bro already approved that this product may take, folded: most products take a new one. The one chosen
 * may also be withdrawn, whether a product shows it or not (cat §4.3). */
function ApprovedPhotos({
  choices,
  more,
  placeholder,
  chosen,
  fixed,
  removal,
  onChoose,
}: {
  readonly choices: readonly PhotoChoice[] | null;
  readonly more: boolean;
  readonly placeholder: boolean;
  readonly chosen: Approved;
  readonly fixed: boolean;
  /** Where a photo is withdrawn. */
  readonly removal: (id: string) => string;
  readonly onChoose: (id: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const offered = choices ?? [];
  const unread = choices === null;
  if (offered.length === 0 && !placeholder && !unread) return null;
  const long = offered.length > LONG_LIST;
  const listed = long ? matchingChoices(offered, search, chosen?.id ?? null) : offered;
  const unmatched = long && matchingChoices(offered, search, null).length === 0;
  return (
    <details className="action">
      <summary>
        {t("photos.fields.approved")}
        <Icon name="chevron" />
      </summary>
      <fieldset className="choices" disabled={fixed}>
        <legend className="visually-hidden">{t("photos.fields.approved")}</legend>
        {long ? (
          <div className="fieldbox">
            <label htmlFor="photo-q">{t("photos.fields.search")}</label>
            <input
              id="photo-q"
              type="search"
              className="text-input"
              maxLength={100}
              autoComplete="off"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
              onKeyDown={(event) => {
                // Enter looks for nothing more, and never sends the form.
                if (event.key === "Enter") event.preventDefault();
              }}
            />
          </div>
        ) : null}
        {unread ? <p>{t("photos.fields.unread")}</p> : null}
        {more ? <p className="secondary">{t("photos.fields.more")}</p> : null}
        <div className={long ? "long-list" : undefined}>
          <p role="status">{unmatched ? t("photos.fields.unmatched") : null}</p>
          {listed.map((choice) => (
            <label key={choice.id} className="choice photochoice">
              <input
                type="radio"
                name="approved"
                value={choice.id}
                checked={chosen?.id === choice.id}
                onChange={() => {
                  onChoose(choice.id);
                }}
              />
              <ChoiceImage url={choice.thumb} />
              <span>
                <span className="block">{choice.alt}</span>
                <span className="block secondary">{t(`photos.fields.shows.${choice.kind}`)}</span>
              </span>
            </label>
          ))}
        </div>
        {placeholder ? (
          <label className="choice">
            <input
              type="radio"
              name="approved"
              value=""
              checked={chosen !== null && chosen.id === null}
              onChange={() => {
                onChoose(null);
              }}
            />
            <span>{t("photos.fields.placeholder")}</span>
          </label>
        ) : null}
      </fieldset>
      {chosen === null || chosen.id === null || fixed ? null : (
        <Link className="link-button" href={removal(chosen.id)} prefetch={false}>
          {t("photos.fields.withdraw")}
        </Link>
      )}
    </details>
  );
}

/** How the last press ended, over the form. */
function EndPanel({
  end,
  far,
  doubt,
  current,
}: {
  readonly end: Exclude<End, { readonly kind: "forbidden" }>;
  /** How far the photo has come. */
  readonly far: StringKey | null;
  readonly doubt: boolean;
  /** The photo the product has now, read again when someone else changed it. */
  readonly current: ReactNode;
}) {
  if (end.kind === "maybe") {
    return (
      <StatusPanel tone="neutral" title={t("photos.fields.maybeTitle")} role="alert" titleId="result-title">
        <p>{t("photos.fields.maybe")}</p>
      </StatusPanel>
    );
  }
  const refused = end.kind === "refused";
  const ours = refused || end.why === "unconfigured" || end.why === "mismatch";
  // Never that nothing changed when something did, or may have.
  const came = doubt || (refused && end.earlier === true) ? "common.earlier" : far;
  return (
    <StatusPanel
      tone={ours ? "critical" : "neutral"}
      title={t(!refused && end.why === "updated" ? "interrupted.updatedTitle" : "photos.fields.stoppedTitle")}
      role="alert"
      titleId="result-title"
    >
      {refused ? null : <p>{t(STOPS[end.why])}</p>}
      {!refused && end.why === "changed" ? current : null}
      {came === null ? refused ? <p>{t("common.unchangedRefused")}</p> : null : <p>{t(came)}</p>}
      {refused ? <p className="secondary">{t("common.reference", { reference: end.reference })}</p> : null}
      {ours ? <p className="secondary">{t("common.help")}</p> : null}
    </StatusPanel>
  );
}
