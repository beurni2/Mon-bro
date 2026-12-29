"use client";
// Les photos d'un produit (cat §3.2, §4.1, §4.2; ADR-082, ADR-084; T14, T15, T54, T71): one to five, in order, files or
// photos Mon Bro already approved, put on the product with one press (../../../photo-list.tsx is the list). For a file,
// the page asks Studio's server where to put it and puts it there itself (../../../../send-file.ts); then, once the
// service has checked them, the photos are approved with what was said of them and put on the product (./steps.ts),
// which publishes it when the product is published and its photos are all that changes. The product's page then shows
// them.
// - A press after a stop takes up where it stopped: a file that arrived isn't sent again, and what's done isn't done
//   twice. While a send is in doubt, the list stays as it was sent; a photo approved keeps what was said of it.
// - The ticket lives only in the send's own scope: never in the page's state, its address, a cookie or a log. All of
//   it needs the page's scripts, so the button waits for them.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";

import { entryHref, removalHref, type EntryPlace } from "../../../../../../src/entries.ts";
import { LONG_LIST, matchingChoices, sameOrder, type PhotoChoice } from "../../../../../../src/photos.ts";
import { t, type StringKey } from "../../../../../../src/strings.ts";
import { Icon } from "../../../../../icons.tsx";
import { useHydrated } from "../../../../../use-hydrated.ts";
import { Leave } from "../../../../leave.tsx";
import { Refused } from "../../../../refused.tsx";
import { askedUntil } from "../../../../send-file.ts";
import { StatusPanel } from "../../../../status.tsx";
import { ChoiceImage } from "../../../photo-choice.tsx";
import { firstLacking, PhotoList, usePhotoList, type KeptPhoto, type PhotoListState } from "../../../photo-list.tsx";
import { placeStep } from "./actions.ts";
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
  unfit: "photos.fields.stop.oneUnfit",
  changed: "photos.fields.stop.changed",
  moved: "photos.fields.stop.moved",
  unread: "photos.fields.stop.unread",
  archived: "photos.fields.stop.archived",
  gone: "photos.fields.stop.gone",
} as const satisfies Readonly<Record<string, StringKey>>;

/** The operation a file's place is asked with. */
const UPLOAD = "createStudioCatalogUpload";

/** How the last press ended, when the page stays. */
type End =
  | { readonly kind: "stop"; readonly why: keyof typeof STOPS }
  | { readonly kind: "maybe" }
  /** `earlier`: a file's send had already gone once with no answer. */
  | { readonly kind: "refused"; readonly reference: string; readonly earlier?: boolean }
  | (Omit<Extract<PlaceOutcome, { readonly kind: "forbidden" }>, "state"> & { readonly earlier?: boolean });

export function PhotoFlow({
  entryId,
  family,
  heading,
  titles,
  place,
  own,
  draft,
  apart,
  choices,
  more,
  note,
}: {
  readonly entryId: string;
  readonly family: boolean;
  /** The page's title: its photos added, or changed. */
  readonly heading: string;
  /** What a new photo is described by until another is typed. */
  readonly titles: { readonly own: string; readonly like: string };
  /** Where the product's page was opened from. */
  readonly place: EntryPlace;
  /** The photos its latest version shows, in order. */
  readonly own: readonly KeptPhoto[];
  /** That version is a draft. */
  readonly draft: boolean;
  /** Mon Bro shows others until the draft is published. */
  readonly apart: boolean;
  /** The approved photos it may take; null when they couldn't be read. */
  readonly choices: readonly PhotoChoice[] | null;
  readonly more: boolean;
  /** What the press does, under the list. */
  readonly note: string;
}) {
  const back = entryHref(entryId, place);
  const hydrated = useHydrated();
  const router = useRouter();
  const here = useRef(true);
  const left = () => !here.current;
  const list = usePhotoList(own, titles, left);
  // The list the page opened on: `own` is read again when someone else changed it.
  const [first] = useState(own);
  const [busy, setBusy] = useState<"sending" | "placing" | null>(null);
  const [end, setEnd] = useState<End | null>(null);
  // A send in doubt, and how far the photos have come.
  const [doubt, setDoubt] = useState(false);
  const [state, setState] = useState<PlaceState>({});
  const unsettled = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      // Left in doubt: the page reached is read again, as the photos may be in place.
      if (unsettled.current) router.refresh();
    };
  }, [router]);
  const holds = (inDoubt: boolean) => {
    unsettled.current = inDoubt;
    setDoubt(inDoubt);
  };

  // A press that ended takes the focus to what it says, or to the first thing the list lacks, once it can be typed in
  // again.
  const form = useRef<HTMLFormElement>(null);
  const [focus, setFocus] = useState<{ readonly on: "end" | "list" } | null>(null);
  useEffect(() => {
    if (focus === null || busy !== null) return;
    (focus.on === "end" ? document.getElementById("result-title") : firstLacking(form.current))?.focus();
  }, [focus, busy]);
  const ends = (how: End) => {
    setEnd(how);
    setFocus({ on: "end" });
  };

  /** Puts the photos on the product, once the service has checked them. */
  async function put(what: Placing): Promise<void> {
    // Each look goes on from the last one: its keys, and how far the photos have come.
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
    if (outcome === null) return;
    setState(reached);
    list.approve(reached.approved ?? []);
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
        router.replace(entryHref(entryId, place, null, "photo"));
        return;
      case "words":
        list.lacks(outcome.photo, outcome.fields);
        setFocus({ on: "list" });
        return;
      case "file":
        list.refuse(outcome.photo, outcome.refusal);
        setFocus({ on: "list" });
        return;
      case "unfit":
        if (outcome.photo !== null && list.refuse(outcome.photo, "unfit")) setFocus({ on: "list" });
        else ends({ kind: "stop", why: "unfit" });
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

  const shown = own.map(({ id }) => id);
  // A photo is listed under its own id, a file not yet approved never.
  const keys = list.rows.map(({ key }) => key);
  async function press(): Promise<void> {
    setEnd(null);
    setFocus(null);
    if (!doubt) {
      // Nothing to put, nor to publish: its page is where the rest is.
      if (own.length > 0 && !draft && state.saved === undefined && sameOrder(keys, shown)) {
        router.push(back);
        return;
      }
      if (!list.ready(list.rows, true)) {
        setFocus({ on: "list" });
        return;
      }
    }
    setBusy("sending");
    const sent = await list.send(list.rows, doubt);
    if (left()) return;
    if (sent === null) {
      setFocus({ on: "list" });
      return;
    }
    if ("end" in sent) {
      const { end: how, earlier } = sent;
      if (how.kind === "ended") router.replace(how.to);
      else if (how.kind === "stop") ends(how);
      else ends(how.kind === "refused" ? { ...how, earlier } : { ...how, earlier, operation: UPLOAD });
      return;
    }
    setBusy("placing");
    await put({ entryId, shown, photos: sent, ...(draft ? { again: true } : {}) });
  }
  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy !== null) return;
    void press().finally(() => {
      setBusy(null);
    });
  };

  const far = farOf(list, keys, state);
  // The same press once more; a list changed since is another.
  const again = doubt || (far !== null && far !== "photos.fields.far.earlier");
  const begun = doubt || state.saved !== undefined || list.since.length > 0;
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
  const off = first.filter(({ id }) => !keys.includes(id));
  return (
    <>
      {end === null ? null : <EndPanel end={end} far={far} doubt={doubt} current={own} />}
      <form
        ref={form}
        className="edit-form"
        onSubmit={onSubmit}
        // Enter in a field sends nothing: only the button does.
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target.type !== "file") {
            event.preventDefault();
          }
        }}
        noValidate
        aria-label={heading}
      >
        {apart ? <p className="secondary">{t("photos.list.apart")}</p> : null}
        <PhotoList list={list} family={family} busy={busy !== null} held={doubt} />
        {off.length === 0 ? null : (
          <div>
            <p>{t(list.rows.length === 0 ? "photos.list.least" : "photos.list.off")}</p>
            {off.map(({ id, alt }) => (
              <p key={id}>
                <Link href={removalHref(entryId, place, id)} prefetch={false}>
                  {t("photos.fields.withdraw")} · {alt}
                </Link>
              </p>
            ))}
          </div>
        )}
        <ApprovedPhotos
          own={own}
          choices={choices}
          more={more}
          list={list}
          fixed={busy !== null || doubt}
          removal={(id) => removalHref(entryId, place, id)}
        />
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
            {t(busy !== null ? `photos.fields.${busy}` : again ? "common.retry" : "photos.fields.put")}
          </button>
          <Leave href={back} pending={busy !== null} words={begun ? t("photos.fields.toProduct") : null} />
        </div>
      </form>
    </>
  );
}

/** How far the list as it is now has come; null when nothing of it, nor of the one before, is recorded. */
function farOf(list: PhotoListState, keys: readonly string[], { saved }: PlaceState) {
  if (saved !== undefined) return sameOrder(saved, keys) ? "photos.fields.far.saved" : "photos.fields.far.earlier";
  if (!list.since.some(({ id }) => keys.includes(id))) return null;
  return list.rows.every(({ kept }) => kept !== null) ? "photos.fields.far.approved" : "photos.fields.far.some";
}

/** The photos Mon Bro already approved that this product may take, and those of its own or approved since once taken off
 * the list, folded: most products take new ones. One taken may also be withdrawn, whether a product shows it or not
 * (cat §4.3). */
function ApprovedPhotos({
  own,
  choices,
  more,
  list,
  fixed,
  removal,
}: {
  readonly own: readonly KeptPhoto[];
  readonly choices: readonly PhotoChoice[] | null;
  readonly more: boolean;
  readonly list: PhotoListState;
  readonly fixed: boolean;
  /** Where a photo is withdrawn. */
  readonly removal: (id: string) => string;
}) {
  const [search, setSearch] = useState("");
  const listed = new Map(list.rows.flatMap(({ kept }, at) => (kept === null ? [] : [[kept.id, at + 1] as const])));
  const mine = [...own, ...list.since.filter(({ id }) => !own.some((one) => one.id === id))];
  // One of these taken off is offered from then on: taken back, its box stays where it was pressed (adjusting state
  // during render, React's own pattern).
  const [off, setOff] = useState<readonly string[]>([]);
  const left = mine.filter(({ id }) => !listed.has(id) && !off.includes(id));
  if (left.length > 0) setOff([...off, ...left.map(({ id }) => id)]);
  const offered = [
    ...mine.filter(({ id }) => off.includes(id)),
    ...(choices ?? []).filter(({ id }) => !mine.some((one) => one.id === id)),
  ];
  const unread = choices === null;
  if (offered.length === 0 && !unread) return null;
  const long = offered.length > LONG_LIST;
  // One in the list stays in sight, wherever the search leaves it.
  const found = new Set(matchingChoices(offered, search, null).map(({ id }) => id));
  const seen = long ? offered.filter(({ id }) => listed.has(id) || found.has(id)) : offered;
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
            />
          </div>
        ) : null}
        {unread ? <p>{t("photos.fields.unread")}</p> : null}
        {more ? <p className="secondary">{t("photos.fields.more")}</p> : null}
        <div className={long ? "long-list" : undefined}>
          <p role="status">{long && found.size === 0 ? t("photos.fields.unmatched") : null}</p>
          {seen.map((choice) => {
            const taken = listed.has(choice.id);
            return (
              <div key={choice.id}>
                <label className="choice photochoice">
                  <input
                    type="checkbox"
                    name="approved"
                    value={choice.id}
                    checked={taken}
                    disabled={!taken && list.full}
                    onChange={() => {
                      if (taken) list.remove(choice.id, false);
                      else list.add(choice);
                    }}
                  />
                  <ChoiceImage url={choice.thumb} />
                  <span>
                    <span className="block">{choice.alt}</span>
                    <span className="block secondary">{t(`photos.fields.shows.${choice.kind}`)}</span>
                  </span>
                </label>
                {!taken || fixed ? null : (
                  <Link className="link-button" href={removal(choice.id)} prefetch={false}>
                    {t("photos.fields.withdraw")}
                    <span className="visually-hidden">
                      {" "}
                      · {t("photos.list.number", { number: listed.get(choice.id) ?? 1 })}
                    </span>
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>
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
  /** How far the photos have come. */
  readonly far: StringKey | null;
  readonly doubt: boolean;
  /** The photos the product shows now, read again when someone else changed them. */
  readonly current: readonly KeptPhoto[];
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
      {!refused && end.why === "changed" ? (
        <ul className="photo-thumbs">
          {current.map(({ id, alt, thumb }) => (
            <li key={id}>
              <ChoiceImage url={thumb} alt={alt} />
            </li>
          ))}
        </ul>
      ) : null}
      {came === null ? refused ? <p>{t("common.unchangedRefused")}</p> : null : <p>{t(came)}</p>}
      {refused ? <p className="secondary">{t("common.reference", { reference: end.reference })}</p> : null}
      {ours ? <p className="secondary">{t("common.help")}</p> : null}
    </StatusPanel>
  );
}
