// M01 · Inscription as a person goes through it (docs/plans/stage-1-app-pro-setup.md; handoff 1's
// F21 to F23; spec §18).
// - Step 1 (`BusinessFlow`): the business's name, its number and its categories, kept on the phone
//   (src/pro/kept.ts) by "Continuer vers la boutique" (once each is given) and by "Enregistrer le
//   dossier" (as it stands: "Le dossier peut être enregistré avant d'être complet."), since the
//   merchant can't exist before its first branch.
// - Step 2 (`BranchFlow`): the city, one zone, the address and the hours. Both actions save the
//   application first: a new business with `POST /v1/merchants` (step 1's details and the first
//   branch, named as the business), a business with no branch with `POST /v1/merchants/{id}/
//   branches`, or, when the branch exists ("Compléter mon dossier"), its address and hours with
//   `PATCH /v1/branches/{id}` (If-Match), nothing else. Each idempotent command keeps its key for
//   every retry of the same action (T54): a retry after a lost answer returns the first receipt, and
//   if the details changed meanwhile, IDEMPOTENCY_MISMATCH says the first went through, so Espace
//   Pro's context is read again instead of creating a second business. "Soumettre le dossier" then
//   sends `POST /v1/merchants/{id}/verification-submissions` (5a: no document); VERIFICATION_INCOMPLETE
//   names what's missing, which Boutique's M01 / Dossier incomplet shows. Either way the person lands
//   on Boutique, which shows the application where it stands.
// A name, number or address the server refuses (a phone number in public text: T13) is said where it
// belongs; a zone closed meanwhile reads the zones again. Offline nothing is sent (T52).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  branchQuery,
  createBranch,
  createMerchant,
  keepMerchant,
  keepVerification,
  submissionKey,
  submitVerification,
  updateBranch,
  type BranchChange,
  type Day,
  type Period,
  type Submission,
} from "../api/pro.ts";
import { categoriesQuery } from "../api/profile.ts";
import { FailureError } from "../api/query.ts";
import type { BranchBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { usePlaces } from "../prefs/places.ts";
import { BranchStep, BusinessStep, type Place, type Stopped } from "../screens/Register.tsx";
import { ProHeader, ProWaiting } from "../screens/Pro.tsx";
import { toE164 } from "../ui/fields.ts";
import { useProContext, type ProContextState } from "./context.tsx";
import type { Draft } from "./kept.ts";
import { parseTime, periodsFor, timeWord } from "./words.ts";

const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };
const stops = (failure: Failure) => failure.kind === "offline" || failure.kind === "unavailable";

/** Step 1 is complete: a name, the number's eight digits and a category. */
export const complete = (draft: Draft | null): draft is Draft =>
  draft !== null &&
  draft.business_name.trim() !== "" &&
  toE164(draft.business_phone) !== null &&
  draft.category_ids.length > 0;

export function BusinessFlow() {
  const context = useProContext();
  if (context.merchant) return <Redirect href="/pro/boutique" />;
  if (context.reading)
    return (
      <ProWaiting
        header={<ProHeader business={tp("header.noBusiness")} branch={tp("header.firstBranch")} />}
        tabbed={false}
        testID="register-reading"
      />
    );
  return <BusinessForm initial={context.draft} keep={context.keepDraft} />;
}

function BusinessForm({ initial, keep }: { initial: Draft | null; keep: ProContextState["keepDraft"] }) {
  const send = useApi();
  const router = useRouter();
  const online = useOnline();
  const [name, setName] = useState(initial?.business_name ?? "");
  const [phone, setPhone] = useState(initial?.business_phone ?? "");
  const [chosen, setChosen] = useState<string[]>(initial?.category_ids ?? []);
  const [errors, setErrors] = useState<{
    name?: string | undefined;
    phone?: string | undefined;
    categories?: string | undefined;
  }>({});
  const [busy, setBusy] = useState(false);
  const categories = useQuery({ queryKey: keys.categories(), queryFn: categoriesQuery(send) });
  /** The catalog's top categories: a business names what it sells broadly (F21). */
  const offered: Place[] | null =
    categories.data?.data.items
      .filter((one) => one.parent_id === undefined)
      .map(({ id, name: label }) => ({ id, name: label })) ?? null;
  /** A category no longer offered is dropped, never sent. */
  const kept = offered ? chosen.filter((id) => offered.some((one) => one.id === id)) : chosen;
  const draft: Draft = { business_name: name.trim(), business_phone: phone, category_ids: kept };
  const failed = !offered && categories.error ? failureOf(categories.error) : null;

  async function save(): Promise<boolean> {
    setBusy(true);
    try {
      await keep(draft);
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <BusinessStep
      header={<ProHeader business={name.trim() || tp("header.noBusiness")} branch={tp("header.firstBranch")} />}
      name={name}
      onName={(text) => {
        setName(text);
        setErrors((now) => ({ ...now, name: undefined }));
      }}
      nameError={errors.name}
      phone={phone}
      onPhone={(digits) => {
        setPhone(digits);
        setErrors((now) => ({ ...now, phone: undefined }));
      }}
      phoneError={errors.phone}
      categories={offered}
      chosen={kept}
      onCategory={(id) => {
        setChosen(kept.includes(id) ? kept.filter((one) => one !== id) : [...kept, id]);
        setErrors((now) => ({ ...now, categories: undefined }));
      }}
      categoriesError={errors.categories}
      stopped={
        failed
          ? {
              kind: failed.kind === "offline" ? "offline" : "unavailable",
              retry: () => {
                void categories.refetch();
              },
            }
          : null
      }
      offline={!online && !offered}
      busy={busy}
      onContinue={() => {
        const found = {
          name: draft.business_name === "" ? tp("register.errors.name") : undefined,
          phone: toE164(phone) === null ? tp("register.errors.phone") : undefined,
          categories: kept.length === 0 ? tp("register.errors.categories") : undefined,
        };
        setErrors(found);
        if (found.name || found.phone || found.categories) return;
        void save().then((ok) => {
          if (ok) router.push("/inscription/boutique");
        });
      }}
      onSave={() => {
        void save().then(() => {
          router.dismissTo("/pro/boutique");
        });
      }}
    />
  );
}

type Mode =
  | { kind: "new"; draft: Draft }
  | { kind: "add"; merchantId: string; business: string }
  | { kind: "edit"; merchantId: string; business: string; branch: BranchBody };

export function BranchFlow() {
  const context = useProContext();
  const send = useApi();
  const merchant = context.merchant;
  const active = context.active;
  const editing = Boolean(merchant && active && context.owner);
  const branch = useQuery({
    queryKey: keys.branch(active?.branch.id ?? ""),
    queryFn: branchQuery(send, active?.branch.id ?? ""),
    enabled: editing,
  });
  const waiting = (failed: unknown) => (
    <ProWaiting
      header={
        <ProHeader
          business={merchant?.business_name ?? context.draft?.business_name}
          branch={tp("header.firstBranch")}
        />
      }
      tabbed={false}
      testID="register-reading"
      stopped={
        failed
          ? {
              kind: failureOf(failed).kind === "offline" ? "offline" : "unavailable",
              retry: editing ? () => void branch.refetch() : context.retry,
            }
          : null
      }
    />
  );
  if (context.reading || !context.pro) return waiting(context.failed);
  if (!merchant) {
    if (!complete(context.draft)) return <Redirect href="/inscription" />;
    return <BranchForm mode={{ kind: "new", draft: context.draft }} />;
  }
  if (!active || active.branch.merchant_id !== merchant.id)
    return <BranchForm mode={{ kind: "add", merchantId: merchant.id, business: merchant.business_name }} />;
  if (!context.owner) return <Redirect href="/pro/boutique" />;
  if (!branch.data) return waiting(branch.error);
  return (
    <BranchForm
      mode={{ kind: "edit", merchantId: merchant.id, business: merchant.business_name, branch: branch.data.data }}
    />
  );
}

type Text = string | undefined;
type Errors = { city?: Text; zone?: Text; address?: Text; hours?: Text; refusal?: Text };
type EditorErrors = { days?: Text; opens?: Text; closes?: Text };

function BranchForm({ mode: given }: { mode: Mode }) {
  const send = useApi();
  const client = useQueryClient();
  const router = useRouter();
  const online = useOnline();
  const context = useProContext();
  /** The mode the screen opened in: creating the merchant changes the context, never the screen. */
  const [mode] = useState(given);
  const [savedMerchant, setSavedMerchant] = useState<string | null>(mode.kind === "new" ? null : mode.merchantId);
  /** Saved once: a retry or "Soumettre" after "Enregistrer" doesn't save the branch again. */
  const [saved, setSaved] = useState(false);
  const create = useCommand();
  const submit = useCommand();
  const places = usePlaces({ city: null, zones: [] }, mode.kind !== "edit");
  const [zone, setZone] = useState<Place | null>(null);
  const [zonesOpen, setZonesOpen] = useState(false);
  const [address, setAddress] = useState(mode.kind === "edit" ? mode.branch.address : "");
  const [hours, setHours] = useState<Period[]>(mode.kind === "edit" ? [...mode.branch.hours] : []);
  const [editorOpen, setEditorOpen] = useState(false);
  const [days, setDays] = useState<Day[]>(() => [...new Set(hours.map((one) => one.day))]);
  const [opens, setOpens] = useState(hours[0] ? timeWord(hours[0].opens) : "");
  const [closes, setCloses] = useState(hours[0] ? timeWord(hours[0].closes) : "");
  const [editorErrors, setEditorErrors] = useState<EditorErrors>({});
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState<"submit" | "save" | null>(null);
  const [stopped, setStopped] = useState<{ kind: Stopped["kind"]; action: "submit" | "save" } | null>(null);

  const business = mode.kind === "new" ? mode.draft.business_name : mode.business;
  const city = places.city;
  /** The zone chosen, if the city's list still offers it. */
  const chosenZone = zone && places.zoneList?.some((one) => one.id === zone.id) ? zone : null;
  const headerZone = mode.kind === "edit" ? mode.branch.zone.name : (chosenZone?.name ?? tp("header.firstBranch"));

  function validate(): boolean {
    const found: Errors = {
      city: mode.kind !== "edit" && !city ? tp("register.errors.city") : undefined,
      zone: mode.kind !== "edit" && city && !chosenZone ? tp("register.errors.zone") : undefined,
      address: address.trim() === "" ? tp("register.errors.address") : undefined,
    };
    setErrors(found);
    return !found.city && !found.zone && !found.address;
  }

  /** Says a refusal where it belongs; answers whether the screen can go on. */
  function refused(failure: Failure, action: "submit" | "save"): void {
    if (stops(failure)) {
      setStopped({ kind: failure.kind === "offline" ? "offline" : "unavailable", action });
      return;
    }
    if (failure.kind === "invalid" || failure.kind === "rule" || failure.kind === "missing") {
      const param = failure.param ?? "";
      if (failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE") {
        setZone(null);
        setErrors({ zone: tp("register.errors.zoneClosed") });
        void places.zones.refetch();
        return;
      }
      if (failure.kind === "missing" && param === "category_ids") {
        void client.invalidateQueries({ queryKey: keys.categories() });
        setErrors({ refusal: tp("register.errors.categoryClosed") });
        return;
      }
      if (param === "business_name" || param.endsWith("name")) {
        setErrors({ refusal: tp("register.errors.nameNumber") });
        return;
      }
      if (param === "business_phone") {
        setErrors({ refusal: tp("register.errors.phoneStep") });
        return;
      }
      if (param.endsWith("address")) {
        setErrors({ address: tp("register.errors.noNumber") });
        return;
      }
      if (param.endsWith("hours")) {
        setErrors({ hours: tp("register.errors.hours") });
        return;
      }
    }
    if (failure.kind === "versionConflict") {
      void client.invalidateQueries({ queryKey: keys.branch(mode.kind === "edit" ? mode.branch.id : "") });
      setErrors({ refusal: tp("register.errors.conflict") });
      return;
    }
    if (failure.kind === "idempotencyMismatch") {
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      setErrors({ refusal: tp("register.errors.alreadySaved") });
      return;
    }
    if (failure.kind === "forbidden") {
      setErrors({ refusal: tp("register.errors.forbidden") });
      return;
    }
    if (failure.kind === "missing") {
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      setErrors({ refusal: tp("register.errors.gone") });
      return;
    }
    setStopped({ kind: "unavailable", action });
  }

  /** The application saved: the merchant's id, or null if the save didn't go through. */
  async function saveBranch(action: "submit" | "save"): Promise<string | null> {
    if (saved && savedMerchant) return savedMerchant;
    const fields = { name: business, address: address.trim(), hours };
    try {
      if (mode.kind === "new") {
        const answer = await createMerchant(send, create.key(), {
          business_name: mode.draft.business_name,
          business_phone: toE164(mode.draft.business_phone) ?? "",
          category_ids: mode.draft.category_ids,
          first_branch: { ...fields, zone_id: chosenZone?.id ?? "" },
        });
        create.settle();
        await keepMerchant(client, answer);
        await context.dropDraft().catch(() => undefined);
        const first = answer.data.branches[0];
        if (first) context.choose(first.id);
        setSavedMerchant(answer.data.id);
        setSaved(true);
        return answer.data.id;
      }
      if (mode.kind === "add") {
        const answer = await createBranch(send, create.key(), mode.merchantId, {
          ...fields,
          zone_id: chosenZone?.id ?? "",
        });
        create.settle();
        client.setQueryData(keys.branch(answer.data.id), answer);
        context.choose(answer.data.id);
        await client.invalidateQueries({ queryKey: keys.merchant(mode.merchantId), exact: true });
        await client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        setSaved(true);
        return mode.merchantId;
      }
      const change: BranchChange = {};
      if (fields.address !== mode.branch.address) change.address = fields.address;
      if (JSON.stringify(hours) !== JSON.stringify(mode.branch.hours)) change.hours = hours;
      if (Object.keys(change).length > 0) {
        const answer = await updateBranch(send, mode.branch.id, mode.branch.version, change);
        client.setQueryData(keys.branch(answer.data.id), answer);
      }
      setSaved(true);
      return mode.merchantId;
    } catch (error) {
      create.settle(error);
      refused(failureOf(error), action);
      return null;
    }
  }

  async function run(action: "submit" | "save") {
    setStopped(null);
    setErrors({});
    if (!validate()) return;
    setBusy(action);
    try {
      const merchantId = await saveBranch(action);
      if (merchantId === null) return;
      if (action === "save") {
        router.dismissTo("/pro/boutique");
        return;
      }
      try {
        const answer = await submitVerification(send, submit.key(), merchantId);
        submit.settle();
        keepVerification(client, merchantId, answer);
      } catch (error) {
        submit.settle(error);
        const failure = failureOf(error);
        const said: Submission =
          failure.kind === "rule" && failure.code === "VERIFICATION_INCOMPLETE"
            ? { missing: failure.missing, unsent: false }
            : { missing: [], unsent: stops(failure) };
        client.setQueryData(submissionKey(merchantId), said);
        if (failure.kind === "stateConflict")
          await client.invalidateQueries({ queryKey: keys.merchant(merchantId), exact: true });
      }
      router.dismissTo("/pro/boutique");
    } finally {
      setBusy(null);
    }
  }

  const editor = {
    open: editorOpen,
    onOpen: () => {
      setEditorOpen((now) => !now);
    },
    days,
    onDay: (day: Day) => {
      setDays((now) => (now.includes(day) ? now.filter((one) => one !== day) : [...now, day]));
      setEditorErrors((now) => ({ ...now, days: undefined }));
    },
    opens,
    onOpens: (text: string) => {
      setOpens(text);
      setEditorErrors((now) => ({ ...now, opens: undefined, closes: undefined }));
    },
    closes,
    onCloses: (text: string) => {
      setCloses(text);
      setEditorErrors((now) => ({ ...now, closes: undefined }));
    },
    daysError: editorErrors.days,
    opensError: editorErrors.opens,
    closesError: editorErrors.closes,
    onDone: () => {
      const from = parseTime(opens);
      const to = parseTime(closes);
      const found: EditorErrors = {
        days: days.length === 0 ? tp("register.errors.days") : undefined,
        opens: from === null ? tp("register.errors.time") : undefined,
        closes:
          to === null
            ? tp("register.errors.time")
            : from !== null && to <= from
              ? tp("register.errors.closesBefore")
              : undefined,
      };
      setEditorErrors(found);
      if (found.days || found.opens || found.closes || from === null || to === null) return;
      setHours(periodsFor(days, from, to));
      setErrors((now) => ({ ...now, hours: undefined }));
      setEditorOpen(false);
    },
    onClear: () => {
      setHours([]);
      setDays([]);
      setOpens("");
      setCloses("");
      setEditorErrors({});
      setEditorOpen(false);
    },
  };

  return (
    <BranchStep
      header={<ProHeader business={business} branch={headerZone} />}
      kept={mode.kind === "edit" ? { city: mode.branch.locality.name, zone: mode.branch.zone.name } : null}
      cities={places.active}
      city={city ? { ...city, active: true } : null}
      citiesOpen={places.open}
      onCities={places.toggleOpen}
      onCity={(one) => {
        places.pickCity(one);
        setZone(null);
        setErrors((now) => ({ ...now, city: undefined, zone: undefined }));
      }}
      cityError={errors.city}
      zones={places.zoneList}
      zone={chosenZone}
      zonesOpen={zonesOpen}
      onZones={() => {
        setZonesOpen((now) => !now);
      }}
      onZone={(one) => {
        setZone({ id: one.id, name: one.name });
        setZonesOpen(false);
        setErrors((now) => ({ ...now, zone: undefined }));
      }}
      zoneError={errors.zone}
      noPlace={places.active?.length === 0 ? "city" : city && places.cityClosed ? "zone" : null}
      address={address}
      onAddress={(text) => {
        setAddress(text);
        setErrors((now) => ({ ...now, address: undefined }));
      }}
      addressError={errors.address}
      hours={hours}
      editor={editor}
      hoursError={errors.hours}
      busy={busy}
      onSubmit={() => {
        void run("submit");
      }}
      onSaveLater={() => {
        void run("save");
      }}
      refusal={errors.refusal}
      offline={!online}
      stopped={
        stopped
          ? {
              kind: stopped.kind,
              retry: () => {
                void run(stopped.action);
              },
            }
          : null
      }
    />
  );
}
