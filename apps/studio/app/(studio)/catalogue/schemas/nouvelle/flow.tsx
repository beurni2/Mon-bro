"use client";
// The new category's form (./page.tsx): its name, the category it goes under ("Aucune : catégorie
// principale" for a top one), "Créer la catégorie" (./create.ts, through ./actions.ts) and the way
// back. A creation that got no answer says the category may have been created; only the same form is
// sent again, under the same key, and a changed one says to look in the tree first (T54). Built from
// components (T50).
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import { invalidWords, NAME_MAX } from "../../../../../src/schemas.ts";
import { t } from "../../../../../src/strings.ts";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { sendWith } from "../../produits/[id]/flow.tsx";
import { createStep } from "./actions.ts";
import type { CreateInvalid, CreateProblem, CreateState } from "./create.ts";

export function CreateFlow({
  parents,
  initial,
}: {
  readonly parents: readonly { readonly id: string; readonly path: string }[];
  readonly initial: CreateState;
}) {
  const [state, act, pending] = useActionState(createStep, initial);
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  // The form as last sent, so a refusal shows only while its field is as sent.
  const [sent, setSent] = useState<{ readonly name: string; readonly parent: string } | null>(null);
  const shown = useRef<CreateState | null>(null);
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.view !== "form") return;
    // The button pressed was disabled while the step ran, so focus would be lost (T51).
    if (state.problem !== undefined) document.getElementById("problem-title")?.focus();
    else if (state.invalid?.name !== undefined) document.getElementById("field-name")?.focus();
    else if (state.invalid?.parent !== undefined) document.getElementById("field-parent")?.focus();
  }, [state]);

  if (state.view === "refused") {
    return (
      <Refused operation="createStudioCategory" scope="action" roles={state.roles} reference={state.reference}>
        <Link className="secondary-button" href="/catalogue/schemas" prefetch={false}>
          {t("catalog.schemas.back")}
        </Link>
      </Refused>
    );
  }
  const invalid: CreateInvalid = {
    ...(state.invalid?.name !== undefined && sent?.name === name ? { name: state.invalid.name } : {}),
    ...(state.invalid?.parent !== undefined && sent?.parent === parent ? { parent: state.invalid.parent } : {}),
  };
  const nameWords =
    invalid.name === undefined
      ? null
      : invalid.name === "taken"
        ? t("catalog.schemas.nameTaken")
        : invalidWords(invalid.name, "name");
  const parentWords =
    invalid.parent === undefined
      ? null
      : t(invalid.parent === "tooDeep" ? "catalog.schemas.tooDeep" : "catalog.schemas.parentGone");
  return (
    <form
      action={act}
      onSubmit={(event) => {
        setSent({ name, parent });
        sendWith(act)(event);
      }}
      className="stack"
      noValidate
    >
      {state.problem === undefined ? null : (
        <ProblemPanel problem={state.problem} doubt={state.unanswered !== undefined} />
      )}
      {state.problem === undefined && state.unanswered !== undefined ? (
        <p className="strong" role="status">
          {t("catalog.schemas.createUnknown")}
        </p>
      ) : null}
      {/* Part 7's F41: the fields in their card, the actions beside it, under it on a narrow screen. */}
      <div className="recordgrid">
        <section className="card stack" aria-labelledby="create-title">
          <h2 id="create-title" className="visually-hidden">
            {t("catalog.schemas.createTitle")}
          </h2>
          <div className="fieldbox">
            <label htmlFor="field-name">{t("catalog.schemas.name")}</label>
            <input
              id="field-name"
              name="name"
              type="text"
              className={nameWords === null ? "text-input" : "text-input invalid"}
              value={name}
              maxLength={NAME_MAX + 20}
              autoComplete="off"
              aria-invalid={nameWords !== null}
              aria-describedby="error-name help-name"
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
            <p id="error-name" className="field-error">
              {nameWords}
            </p>
            <p id="help-name" className="secondary">
              {t("catalog.schemas.nameHelp")}
            </p>
          </div>
          <div className="fieldbox">
            <label htmlFor="field-parent">{t("catalog.schemas.parent")}</label>
            <select
              id="field-parent"
              name="parent"
              className={parentWords === null ? "select-input" : "select-input invalid"}
              value={parent}
              aria-invalid={parentWords !== null}
              aria-describedby="error-parent help-parent"
              onChange={(event) => {
                setParent(event.target.value);
              }}
            >
              <option value="">{t("catalog.schemas.parentNone")}</option>
              {parents.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.path}
                </option>
              ))}
            </select>
            <p id="error-parent" className="field-error">
              {parentWords}
            </p>
            <p id="help-parent" className="secondary">
              {t("catalog.schemas.parentHelp")}
            </p>
          </div>
        </section>
        <div className="stack">
          <button type="submit" className="primary" disabled={pending}>
            {pending ? t("catalog.schemas.creating") : t("catalog.schemas.createSubmit")}
          </button>
          <Link className="secondary-button wide-button" href="/catalogue/schemas" prefetch={false}>
            {t("catalog.schemas.cancel")}
          </Link>
        </div>
      </div>
    </form>
  );
}

function ProblemPanel({ problem, doubt }: { readonly problem: CreateProblem; readonly doubt: boolean }) {
  switch (problem.kind) {
    case "unreachable":
      return (
        <StatusPanel
          tone="critical"
          icon="clock"
          title={t("catalog.schemas.createUnknownTitle")}
          role="alert"
          titleId="problem-title"
        >
          <p>{t("catalog.schemas.createUnknown")}</p>
        </StatusPanel>
      );
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("catalog.schemas.createFailedTitle")}
          role="alert"
          titleId="problem-title"
        >
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("catalog.schemas.createMaybe")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </StatusPanel>
      );
    case "doubtChanged":
      return (
        <StatusPanel
          tone="critical"
          icon="warning"
          title={t("catalog.schemas.createFailedTitle")}
          role="alert"
          titleId="problem-title"
        >
          <p>{t("catalog.schemas.doubtChanged")}</p>
          <Link className="link-button" href="/catalogue/schemas" prefetch={false}>
            {t("catalog.schemas.toTree")}
          </Link>
        </StatusPanel>
      );
  }
}
