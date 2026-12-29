"use client";
// "Ajouter un produit", whole on one page (ADR-083; cat §2.1, §2.2, §3.2; studio §6.3; FQ53; T14, T54, T64, T71): its
// category; the general product a buyer asks for without a brand, chosen or created with it; what it is; its photo;
// then one press, which publishes it or keeps it for later (./steps.ts). Its name is written from what's typed until
// another is given, and what its general product already says isn't asked again.
// - A press after a stop takes up where it stopped. While a send is in doubt, or once the product is made, everything
//   stays as it was sent, and the same press goes on; once a new general product is made, it no longer changes.
// - What the form lacks is said at each field, before anything is sent, and the first takes the focus.
// - For a shop's proposal, the page gives what it says to start from, and its description beside the form.
// All of it needs the page's scripts, so its buttons wait for them.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import { entryHref, FROM_LIST, type Attribute } from "../../../../../src/entries.ts";
import {
  CONDITIONS,
  EMPTY,
  statedOtherwise,
  stillInvalid,
  type FormValues,
  type InvalidFields,
  type SchemaAttribute,
} from "../../../../../src/entry-form.ts";
import { askedBy } from "../../../../../src/live-search.ts";
import {
  askedOf,
  commonOf,
  generalOf,
  knownAs,
  lacking,
  byPiece,
  nameOf,
  PIECE,
  statedLine,
  type FamilyAsked,
  type General,
  type NewProduct,
  type OfferedFamily,
} from "../../../../../src/new-product.ts";
import { approvalBody, CONTENT_TYPES, type WordField } from "../../../../../src/photos.ts";
import { t, type StringKey } from "../../../../../src/strings.ts";
import { fileProblem } from "../../../../../src/upload.ts";
import { Icon } from "../../../../icons.tsx";
import { useHydrated } from "../../../../use-hydrated.ts";
import { Leave } from "../../../leave.tsx";
import { useLiveForm } from "../../../live-form.tsx";
import { Refused } from "../../../refused.tsx";
import { askedUntil, sendFile, unsentFile, type SendEnd, type SentFile } from "../../../send-file.ts";
import { StatusPanel } from "../../../status.tsx";
import { NO_WORDS, PhotoFields, wordsOf, type FileWrong } from "../../photo-fields.tsx";
import { ProductPhoto } from "../../photo-square.tsx";
import { ticketStep } from "../[id]/photo/actions.ts";
import { AttributeField, PackFields, placed, TextField, Ticks } from "../entry-fields.tsx";
import { NEW_PRODUCT, proposalHref } from "../links.ts";
import { addStep } from "./actions.ts";
import type { AddOutcome, AddState } from "./steps.ts";

/** The general product's choice, once it's another to create. */
const NEW = "new";

/** Why the press stopped, a line under one title. */
const STOPS = {
  notSent: "photos.fields.stop.notSent",
  noAnswer: "photos.fields.stop.noAnswer",
  lost: "photos.fields.stop.lost",
  updated: "interrupted.note",
  waiting: "photos.fields.stop.checking",
  unconfigured: "photos.fields.stop.unconfigured",
  mismatch: "photos.fields.stop.unconfigured",
  unread: "photos.fields.stop.unread",
  gone: "catalog.entries.new.gone",
  changed: "catalog.entries.new.changed",
  fields: "catalog.entries.new.refused",
  maybe: "catalog.entries.new.maybe",
} as const satisfies Readonly<Record<string, StringKey>>;

/** What the worker found wrong with the file, as its field says it. */
const REFUSED = { type: "type", size: "size", dimensions: "small", unreadable: "unreadable" } as const;

/** How the last press ended, when the page stays. */
type End =
  | { readonly kind: "stop"; readonly why: keyof typeof STOPS }
  | { readonly kind: "refused"; readonly reference: string }
  | Omit<Extract<AddOutcome, { readonly kind: "forbidden" }>, "state">;

const newAdd = (): AddState => ({ keys: { family: crypto.randomUUID(), product: crypto.randomUUID() } });

export function AddProduct({
  categories,
  category,
  schema: ofCategory,
  narrower,
  families,
  more,
  family: preset,
  proposal,
  aside,
}: {
  readonly categories: readonly { readonly id: string; readonly label: string }[];
  readonly category: string | null;
  /** What its category describes its products by; null when it has published none, so no product is created in it. */
  readonly schema: readonly SchemaAttribute[] | null;
  /** The first category under it that has. */
  readonly narrower: string | null;
  /** The general products of the category; `more`, others aren't listed. */
  readonly families: readonly OfferedFamily[];
  readonly more: boolean;
  /** The general product it was opened for. */
  readonly family: string | null;
  /** The shop's proposal it's made for: what the form starts from, and what the proposal says of the product. */
  readonly proposal: {
    readonly id: string;
    readonly start: FormValues;
    readonly attributes: readonly Attribute[];
  } | null;
  readonly aside: ReactNode;
}) {
  const hydrated = useHydrated();
  const router = useRouter();

  const [picked, setPicked] = useState(preset ?? "");
  const [familyName, setFamilyName] = useState("");
  const [values, setValues] = useState<FormValues>(proposal?.start ?? EMPTY);
  const [named, setNamed] = useState(false);
  const [packed, setPacked] = useState(() => !byPiece(values));
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [wrong, setWrong] = useState<FileWrong | null>(null);
  const [words, setWords] = useState(NO_WORDS);
  const [missing, setMissing] = useState<readonly WordField[]>([]);

  const [busy, setBusy] = useState<"sending" | "adding" | null>(null);
  const [end, setEnd] = useState<End | null>(null);
  // The fields refused, and the form as it was then: one changed since is no longer said refused.
  const [refused, setRefused] = useState<{ readonly fields: InvalidFields; readonly values: FormValues } | null>(null);
  // A send in doubt, how far the product has come, and what the new general product was created with.
  const [doubt, setDoubt] = useState(false);
  const [state, setState] = useState(newAdd);
  const [created, setCreated] = useState<FamilyAsked | null>(null);
  const [publish, setPublish] = useState(true);
  const held = doubt || state.product !== undefined;
  const fixed = busy !== null || held;
  // The category and the general product no longer change once a new one is created.
  const settled = fixed || created !== null;

  const {
    form: categoryForm,
    drawn,
    status,
  } = useLiveForm({
    action: NEW_PRODUCT,
    shown: askedBy([
      ["proposition", proposal?.id ?? ""],
      ["categorie", category ?? ""],
    ]),
    held: busy !== null,
  });
  // Another category: a general product it doesn't offer is no longer chosen.
  const chosen = families.find((one) => one.id === picked);
  const family = chosen === undefined && (picked !== NEW || ofCategory === null) ? "" : picked;
  const schema = chosen?.schema ?? ofCategory ?? [];
  const isNew = family === NEW;
  const made = created !== null && "title" in created ? created : null;
  const general: General =
    chosen === undefined ? { title: familyName, stated: made?.attributes ?? {}, required: [] } : generalOf(chosen);
  const common = made?.attributes ?? (isNew ? commonOf(schema, values) : general.stated);
  const title = named ? values.title : nameOf(values, schema, { title: general.title, stated: common });
  const now: FormValues = { ...values, title };
  const asked = askedOf(schema, general);
  const invalid = stillInvalid(refused?.fields, refused?.values ?? null, now);
  const other = proposal === null || isNew ? [] : statedOtherwise(proposal, chosen?.attributes ?? []);
  const set = (patch: Partial<FormValues>) => {
    setValues({ ...values, ...patch });
  };
  // Another category may take more of what the shop's proposal says: that starts it too, beside what's been typed.
  const [from, setFrom] = useState(category);
  if (category !== from) {
    setFrom(category);
    // What was emptied stays empty.
    if (proposal !== null) set({ attributes: { ...proposal.start.attributes, ...values.attributes } });
  }
  // A general product still in draft is published with the product, and shows its photo when it has none.
  const drafted = chosen !== undefined && chosen.draft !== null ? chosen : null;

  // A file chosen before the page's scripts ran.
  useEffect(() => {
    const before = input.current?.files?.[0];
    if (before === undefined) return;
    setFile(before);
    setWrong(fileProblem(before, CONTENT_TYPES));
  }, []);

  const [first] = useState(() => ({ photo: unsentFile(), copy: unsentFile() }));
  const sentPhoto = useRef<SentFile>(first.photo);
  const sentCopy = useRef<SentFile>(first.copy);
  const here = useRef(true);
  const unsettled = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      // Left in doubt: the page reached is read again, as the product may be there.
      if (unsettled.current) router.refresh();
    };
  }, [router]);
  const left = () => !here.current;
  const holds = (inDoubt: boolean) => {
    unsettled.current = inDoubt;
    setDoubt(inDoubt);
  };

  // A press that ended takes the focus to what it says, or to the first field refused, once it can be typed in again.
  const form = useRef<HTMLFormElement>(null);
  const [focus, setFocus] = useState<{ readonly on: "end" | "field" } | null>(null);
  useEffect(() => {
    if (focus === null || busy !== null) return;
    if (focus.on === "end") {
      document.getElementById("result-title")?.focus();
      return;
    }
    const bad = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const field = bad?.matches("fieldset") === true ? bad.querySelector("input") : bad;
    const folded = field?.closest("details");
    if (folded != null) folded.open = true;
    field?.focus();
  }, [focus, busy]);
  const ends = (how: End) => {
    setEnd(how);
    setFocus({ on: "end" });
  };
  const wrongFile = (what: FileWrong) => {
    setWrong(what);
    // The same file may be chosen again, once put right.
    if (input.current !== null) input.current.value = "";
    setFocus({ on: "field" });
  };

  /** A file sent: its photo's id, or null once the page says why not. */
  function arrivedOf(how: SendEnd): string | null {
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
        ends({ ...how, operation: "createStudioCatalogUpload" });
        return null;
      case "refused":
      case "stop":
        ends(how);
        return null;
    }
  }

  async function put(sent: NewProduct): Promise<void> {
    // Each look goes on from the last one.
    let reached = state;
    const outcome = await askedUntil(
      async () => {
        const one = await addStep(reached, sent, doubt);
        if (one !== null && one.kind !== "ended") reached = one.state;
        return one;
      },
      (one) => one !== "lost" && one !== "updated" && one?.kind === "waiting",
      left,
    );
    if (left()) return;
    setState(reached);
    if (reached.family !== undefined) setCreated(sent.family);
    if (outcome === "updated") {
      ends({ kind: "stop", why: "updated" });
      return;
    }
    if (outcome === "lost") {
      holds(true);
      ends({ kind: "stop", why: "maybe" });
      return;
    }
    if (outcome === null) {
      ends({ kind: "stop", why: "fields" });
      return;
    }
    if (outcome.kind === "ended") {
      router.replace(outcome.to);
      return;
    }
    // A read with no answer, or a refusal by the role or of another kind, says nothing of an earlier send with none.
    const silent =
      outcome.kind === "unread" ||
      outcome.kind === "forbidden" ||
      outcome.kind === "refused" ||
      outcome.kind === "changed";
    holds(outcome.kind === "maybe" || (doubt && silent));
    switch (outcome.kind) {
      case "made":
        router.replace(
          entryHref(
            outcome.id,
            { ...FROM_LIST, proposal: proposal?.id ?? null },
            null,
            sent.publish ? "publie" : "cree",
          ),
        );
        return;
      case "fields":
        setRefused({ fields: outcome.fields, values: sent.values });
        if (Object.keys(outcome.fields).every((name) => name === "family_name" || placed(name))) {
          setFocus({ on: "field" });
          return;
        }
        ends({ kind: "stop", why: "fields" });
        return;
      case "file":
        sentPhoto.current = unsentFile();
        sentCopy.current = unsentFile();
        wrongFile(REFUSED[outcome.refusal]);
        return;
      case "lost":
        sentPhoto.current = unsentFile();
        sentCopy.current = unsentFile();
        ends({ kind: "stop", why: "lost" });
        return;
      case "refused":
      case "forbidden":
        ends(outcome);
        return;
      case "changed":
        // What it says now, for the next press.
        router.refresh();
        ends({ kind: "stop", why: "changed" });
        return;
      default:
        ends({ kind: "stop", why: outcome.kind });
    }
  }

  async function press(publishing: boolean): Promise<void> {
    if (category === null) return;
    setEnd(null);
    setFocus(null);
    const asks: FamilyAsked =
      made ??
      (chosen === undefined
        ? { title: familyName, attributes: common }
        : { id: chosen.id, ...(chosen.draft === null ? {} : { draft: chosen.draft }) });
    const said = wordsOf(words, title, false);
    // Kept for later, the product goes without a file that can't be used: its page says it has no photo.
    const chosenFile = wrong !== null && !publishing ? null : file;
    if (!held) {
      const fields = lacking({
        category,
        schema,
        offered: made === null ? families : [],
        family: asks,
        general,
        values: now,
        packed,
        written: !named,
        publish: publishing,
      });
      const built = chosenFile === null ? { missing: [] } : approvalBody(said, "new");
      const lacks = "missing" in built ? built.missing : [];
      const fileWrong = file === null ? (publishing ? "none" : null) : wrong;
      setRefused({ fields, values: now });
      setMissing(lacks);
      setWrong(fileWrong);
      if (Object.keys(fields).length > 0 || lacks.length > 0 || (publishing && fileWrong !== null)) {
        setFocus({ on: "field" });
        return;
      }
    }
    let photo: NewProduct["photo"] = null;
    if (chosenFile !== null) {
      setBusy("sending");
      // Held, it has arrived: the file is read no more.
      const id =
        (held ? sentPhoto.current.arrived : null) ?? arrivedOf(await sendFile(sentPhoto, chosenFile, ticketStep, left));
      if (id === null || left()) return;
      const twice = said.kind === "exact" && ("title" in asks || (publishing && drafted !== null && !drafted.pictured));
      const copy = twice
        ? ((held ? sentCopy.current.arrived : null) ??
          arrivedOf(await sendFile(sentCopy, chosenFile, ticketStep, left)))
        : null;
      if ((twice && copy === null) || left()) return;
      photo = { id, copy, words: said };
    }
    setBusy("adding");
    await put({ category, family: asks, values: now, photo, publish: publishing });
  }
  const run = (publishing: boolean) => {
    if (busy !== null) return;
    setPublish(publishing);
    void press(publishing).finally(() => {
      setBusy(null);
    });
  };
  const onSubmit = (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    event.preventDefault();
    const button = event.nativeEvent.submitter;
    run(held ? publish : !(button instanceof HTMLButtonElement && button.value === "keep"));
  };

  const back = proposal === null ? "/catalogue/produits" : proposalHref(proposal.id);
  const product =
    state.product === undefined ? null : entryHref(state.product, { ...FROM_LIST, proposal: proposal?.id ?? null });
  const out = product !== null ? "photos.fields.toProduct" : doubt ? "catalog.entries.entry.back" : null;
  const far =
    state.product !== undefined
      ? "catalog.entries.new.far.product"
      : state.family !== undefined
        ? "catalog.entries.new.far.family"
        : null;
  if (end?.kind === "forbidden") {
    return (
      <Refused
        operation={end.operation}
        scope="action"
        roles={end.roles}
        reference={end.reference}
        titleId="result-title"
        earlier={doubt}
      >
        {doubt || far === null ? null : <p>{t(far)}</p>}
        <Leave href={product ?? back} pending={false} words={t(out ?? "catalog.entries.entry.back")} />
      </Refused>
    );
  }
  const attribute = (one: SchemaAttribute) => (
    <AttributeField
      key={one.key}
      attribute={one}
      value={values.attributes[one.key] ?? ""}
      invalid={invalid}
      stated={undefined}
      note={undefined}
      onChange={(typed) => {
        set({ attributes: { ...values.attributes, [one.key]: typed } });
      }}
    />
  );
  const text = (name: "brand" | "model" | "grade" | "gtin", label: StringKey, help?: StringKey) => (
    <TextField
      name={name}
      label={t(label)}
      {...(help === undefined ? {} : { help: t(help) })}
      value={values[name]}
      onChange={(typed) => {
        set({ [name]: typed });
      }}
      invalid={invalid}
      maxLength={name === "gtin" ? 14 : 60}
      {...(name === "gtin" ? { inputMode: "numeric" as const } : {})}
    />
  );
  const waiting = hydrated ? null : (
    <p id="add-waiting" className="secondary">
      {t("catalog.entries.new.waiting")}
    </p>
  );
  const filled =
    proposal !== null &&
    [proposal.start.grade, ...asked.more.map((one) => proposal.start.attributes[one.key] ?? "")].some(
      (value) => value !== "",
    );
  // The general product published with it.
  const along = isNew ? familyName.trim() : (drafted?.title ?? "");
  const shared = Object.keys(common).length === 0 ? null : statedLine(schema, common);
  return (
    <>
      {end === null ? null : <EndPanel end={end} far={far} doubt={doubt} />}
      {/* The category asks for its own general products, and its fields, as soon as it's chosen. */}
      <form ref={categoryForm} id="category-form" method="get" action={NEW_PRODUCT} hidden>
        {proposal === null ? null : <input type="hidden" name="proposition" value={proposal.id} />}
        {/* Disabled, its field isn't sent: the page keeps the category it shows. */}
        {settled && category !== null ? <input type="hidden" name="categorie" value={category} /> : null}
      </form>
      <div className={aside === null ? undefined : "record"}>
        {/* Its buttons wait for the scripts; were it sent without them, nothing typed would go in the address. */}
        <form
          ref={form}
          method="post"
          className="edit-form add-product"
          onSubmit={onSubmit}
          // Only a press on its button publishes: what's published can't all be changed again.
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target.type !== "file") {
              event.preventDefault();
            }
          }}
          noValidate
        >
          <section className="stack" aria-labelledby="what">
            <h2 id="what">{t("catalog.entries.new.what")}</h2>
            <div className="fieldgrid">
              <div className="fieldbox">
                <label htmlFor="field-category">{t("catalog.entries.new.category")}</label>
                <select
                  key={drawn}
                  id="field-category"
                  form="category-form"
                  name="categorie"
                  className="select-input"
                  defaultValue={category ?? ""}
                  disabled={settled}
                >
                  {category === null ? <option value="">{t("photos.fields.choose")}</option> : null}
                  {categories.map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.label}
                    </option>
                  ))}
                </select>
                {status}
                {category === null || ofCategory !== null || chosen !== undefined ? null : (
                  <p className="field-note">
                    {narrower === null ? (
                      <>
                        {t("catalog.entries.new.noSchema")}{" "}
                        <Link href={`/catalogue/schemas/${encodeURIComponent(category)}`} prefetch={false}>
                          {t("catalog.entries.new.toSchema")}
                        </Link>
                      </>
                    ) : (
                      t("catalog.entries.new.narrower", { category: narrower })
                    )}
                  </p>
                )}
              </div>
              {category === null || (ofCategory === null && families.length === 0) ? null : (
                <div className="fieldbox">
                  <label htmlFor="field-family">{t("catalog.entries.new.family")}</label>
                  <select
                    id="field-family"
                    className="select-input"
                    aria-describedby="help-family"
                    value={family}
                    disabled={settled || !hydrated}
                    onChange={(event) => {
                      setPicked(event.target.value);
                    }}
                  >
                    <option value="">{t("photos.fields.choose")}</option>
                    {families.map((one) => (
                      <option key={one.id} value={one.id}>
                        {one.draft === null ? one.title : t("catalog.entries.new.familyDraft", { title: one.title })}
                      </option>
                    ))}
                    {ofCategory === null ? null : <option value={NEW}>{t("catalog.entries.new.familyNew")}</option>}
                  </select>
                  <div id="help-family" className="secondary">
                    <p>{t("catalog.entries.new.familyHelp")}</p>
                    {more ? <p>{t("catalog.entries.new.familyMore")}</p> : null}
                    {isNew || shared === null ? null : (
                      <p>{t("catalog.entries.new.familyStates", { values: shared })}</p>
                    )}
                  </div>
                  {other.length === 0 ? null : (
                    <p className="field-note">
                      {t("catalog.entries.new.differs", {
                        values: other
                          .map((one) => t("catalog.entries.attribute", { label: one.label, value: one.value }))
                          .join("\u00A0· "),
                      })}
                    </p>
                  )}
                </div>
              )}
              {!isNew ? null : (
                <fieldset className="fieldset fieldbox wide" disabled={settled}>
                  <TextField
                    name="family_name"
                    label={t("catalog.entries.new.familyName")}
                    value={familyName}
                    onChange={(typed) => {
                      setFamilyName(typed);
                      if (refused !== null) {
                        const kept = Object.entries(refused.fields).filter(([name]) => name !== "family_name");
                        setRefused({ ...refused, fields: Object.fromEntries(kept) });
                      }
                    }}
                    invalid={invalid}
                    known={knownAs(families, familyName)?.title}
                    maxLength={80}
                    wide
                    help={
                      shared === null
                        ? t("catalog.entries.edit.nameHelp")
                        : t("catalog.entries.new.familyCommon", { values: shared })
                    }
                  />
                </fieldset>
              )}
            </div>
          </section>
          {category === null || family === "" ? (
            <div className="stack">
              {waiting}
              <div className="actions-row">
                <Leave href={back} pending={false} />
              </div>
            </div>
          ) : (
            <>
              <section className="stack" aria-labelledby="product">
                <h2 id="product">{t("catalog.entries.new.product")}</h2>
                <fieldset className="fieldset edit-fields" disabled={fixed || !hydrated}>
                  <div className="fieldgrid">
                    {values.generic ? null : (
                      <>
                        {text("brand", "catalog.entries.entry.fieldBrand")}
                        {text("model", "catalog.entries.entry.fieldModel")}
                      </>
                    )}
                    <div className="fieldbox wide">
                      <label className="choice">
                        <input
                          type="checkbox"
                          name="generic"
                          checked={values.generic}
                          onChange={(event) => {
                            set({ generic: event.target.checked });
                          }}
                        />
                        <span>{t("catalog.entries.new.generic")}</span>
                      </label>
                    </div>
                    {asked.first.map(attribute)}
                    <fieldset className="fieldbox wide fieldset choices">
                      <legend className="field-label">{t("catalog.entries.new.sold")}</legend>
                      {[false, true].map((pack) => (
                        <label key={String(pack)} className="choice">
                          <input
                            type="radio"
                            name="sold"
                            checked={packed === pack}
                            onChange={() => {
                              setPacked(pack);
                              if (!pack) set(PIECE);
                            }}
                          />
                          <span>{t(pack ? "catalog.entries.new.soldPack" : "catalog.entries.new.soldPiece")}</span>
                        </label>
                      ))}
                    </fieldset>
                    {packed ? <PackFields values={values} set={set} invalid={invalid} note={undefined} /> : null}
                    <TextField
                      name="title"
                      label={t("catalog.entries.new.name")}
                      help={t(named ? "catalog.entries.edit.titleHelp" : "catalog.entries.new.nameHelp")}
                      value={title}
                      onChange={(typed) => {
                        // Emptied, it's written from the rest again.
                        setNamed(typed !== "");
                        set({ title: typed });
                      }}
                      invalid={invalid}
                      maxLength={120}
                      wide
                    />
                    <Ticks
                      name="conditions"
                      legend={t("catalog.entries.new.conditions")}
                      options={CONDITIONS.map((c) => ({ value: c, label: t(`catalog.entries.condition.${c}`) }))}
                      ticked={values.conditions}
                      fixed={() => false}
                      onChange={(conditions) => {
                        set({ conditions });
                      }}
                      invalid={invalid}
                    />
                  </div>
                </fieldset>
                {/* What a shop's proposal filled there is read before the press. */}
                <details className="action" open={filled}>
                  <summary>
                    {t("catalog.entries.new.more")}
                    <Icon name="chevron" />
                  </summary>
                  <fieldset className="fieldset edit-fields" disabled={fixed || !hydrated}>
                    <div className="fieldgrid">
                      {asked.more.map(attribute)}
                      {text("grade", "catalog.entries.entry.fieldGrade", "catalog.entries.edit.gradeHelp")}
                      {text("gtin", "catalog.entries.entry.fieldGtin", "catalog.entries.edit.gtinHelp")}
                      <TextField
                        name="aliases"
                        label={t("catalog.entries.entry.fieldAliases")}
                        help={t("catalog.entries.edit.aliasesHelp")}
                        value={values.aliases}
                        onChange={(aliases) => {
                          set({ aliases });
                        }}
                        invalid={invalid}
                        maxLength={2700}
                        wide
                      />
                    </div>
                  </fieldset>
                </details>
              </section>
              <section className="stack" aria-labelledby="photo">
                <h2 id="photo">{t("catalog.entries.new.photo")}</h2>
                <PhotoFields
                  file={file}
                  field={input}
                  wrong={wrong}
                  words={words}
                  missing={missing}
                  shown={<ProductPhoto photo={null} />}
                  family={false}
                  title={title}
                  busy={busy !== null}
                  held={held}
                  kept={held}
                  onFile={(next) => {
                    sentPhoto.current = unsentFile();
                    sentCopy.current = unsentFile();
                    setFile(next);
                    // What was said of the last one says nothing of this one.
                    setWords(NO_WORDS);
                    setMissing([]);
                    // Said at once, not at the press.
                    setWrong(next === null ? null : fileProblem(next, CONTENT_TYPES));
                  }}
                  onWrong={(what) => {
                    // What its facts already say stands.
                    setWrong((before) => before ?? what);
                  }}
                  onWords={(next) => {
                    setWords(next);
                    setMissing([]);
                  }}
                />
              </section>
              <div className="stack">
                <p>{t("catalog.entries.new.submitHelp")}</p>
                {along === "" ? null : (
                  <p>
                    {t(
                      drafted?.pictured === true ? "catalog.entries.new.familyAlong" : "catalog.entries.new.familyToo",
                      {
                        title: along,
                      },
                    )}
                  </p>
                )}
                {waiting}
                <p role="status" className="visually-hidden">
                  {busy === null ? null : t(WAITS[busy])}
                </p>
                <div className="actions-row">
                  {held ? (
                    <button type="submit" className="primary" disabled={busy !== null}>
                      {t(busy === null ? "common.retry" : WAITS[busy])}
                    </button>
                  ) : (
                    (["publish", "keep"] as const).map((one) => (
                      <button
                        key={one}
                        type="submit"
                        value={one}
                        className={one === "publish" ? "primary" : "secondary-button"}
                        disabled={!hydrated || busy !== null}
                        aria-describedby={hydrated ? undefined : "add-waiting"}
                      >
                        {t(
                          busy !== null && publish === (one === "publish") ? WAITS[busy] : `catalog.entries.new.${one}`,
                        )}
                      </button>
                    ))
                  )}
                  <Leave
                    href={product ?? (doubt ? "/catalogue/produits" : back)}
                    pending={busy !== null}
                    words={out === null ? null : t(out)}
                  />
                </div>
              </div>
            </>
          )}
        </form>
        {aside}
      </div>
    </>
  );
}

const WAITS = {
  sending: "photos.fields.sending",
  adding: "catalog.entries.new.adding",
} as const satisfies Readonly<Record<string, StringKey>>;

/** How the last press ended, over the form. */
function EndPanel({
  end,
  far,
  doubt,
}: {
  readonly end: Exclude<End, { readonly kind: "forbidden" }>;
  /** What's made already. */
  readonly far: StringKey | null;
  readonly doubt: boolean;
}) {
  const refused = end.kind === "refused";
  const ours = refused || end.why === "unconfigured" || end.why === "mismatch";
  const came = doubt && (refused || end.why !== "maybe") ? "common.earlier" : far;
  const title =
    refused || end.why !== "updated"
      ? doubt
        ? "photos.fields.maybeTitle"
        : "catalog.entries.new.stoppedTitle"
      : "interrupted.updatedTitle";
  return (
    <StatusPanel tone={ours ? "critical" : "neutral"} title={t(title)} role="alert" titleId="result-title">
      {refused ? null : <p>{t(STOPS[end.why])}</p>}
      {came === null ? refused ? <p>{t("common.unchangedRefused")}</p> : null : <p>{t(came)}</p>}
      {refused ? <p className="secondary">{t("common.reference", { reference: end.reference })}</p> : null}
      {ours ? <p className="secondary">{t("common.help")}</p> : null}
    </StatusPanel>
  );
}
