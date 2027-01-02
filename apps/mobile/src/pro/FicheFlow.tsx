// M20 · Fiche de la boutique, one page (ADR-108; docs/plans/stage-6-app-pro-shop-page.md; spec §18; ux §17): the photo
// buyers know the shop by, its name, its address, its hours, a few written words and its voice, 30 seconds at most, for
// whoever holds `manage_branches` at the active branch (FQ35).
// - One button saves it. Nothing leaves the phone before: then the photo goes up with the recording, then the branch
//   changes, once, with only what changed (`updateBranch`; T14, T54). The hours have their page, and save there.
// - Its words are for anyone: a link, an address and, unlike a product's note, a phone number are refused (T13; the founder,
//   31 December 2026: no number for now).
// - What's typed and not saved is kept for the branch while the app runs: back on the page it's there, or the page says
//   that the fiche changed meanwhile. Someone else's change is shown, with what was typed here kept (T54); what Mon Bro
//   took off is said, and the words start empty (S04).
import { givesPhoneNumber, holdsLink, tidyNote } from "@monbro/domain/text";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { branchPlansQuery } from "../api/branchPlans.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { BranchChange, OwnBranch } from "../api/pro.ts";
import { shownDetails } from "../api/shopDetails.ts";
import { previewKey, previewQuery } from "../api/storefront.ts";
import { tp } from "../copy/index.ts";
import { ProWaiting } from "../screens/Pro.tsx";
import { StorefrontFiche } from "../screens/Storefront.tsx";
import { useAttachment } from "./attach.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import { hoursLines } from "./hours.ts";
import { pickPhoto } from "./picked.ts";
import { isTaken, standingShops } from "./place.ts";
import { useSending } from "./sending.ts";
import { usePlanRights } from "./ShopPlanFlow.tsx";
import { takesBuyers } from "./shopPlanWords.ts";
import { stopOf, useBranch, useGate, useSave, useStale, useStart } from "./StorefrontFlow.tsx";
import { useVoiceBox } from "./voiceBox.ts";
import { oneLine } from "./words.ts";

/** The longest note, in characters, as a product's (ADR-092). */
const NOTE_MOST = 300;

/** What the page's three fields hold, or what was typed in each: null for one left alone. */
type Fields = { name: string; address: string; note: string };
type TypedFields = { [Field in keyof Fields]: string | null };
/** What's typed and not saved, with the fiche it was typed over: in memory, under its branch (src/api/cache.ts: it goes
 * with the branch's access and at sign-out, and never reaches the phone's storage). */
type Typed = TypedFields & { over: Fields };
export const typedKey = (branchId: string) => keys.branch(branchId, "fiche-typed");
/** The fiche left before its save was known to be done, for Boutique to say: kept the same way. */
export const unsureKey = (branchId: string) => keys.branch(branchId, "fiche-unsure");

const noteOf = (branch: OwnBranch) => shownDetails(branch.presentation)?.note ?? "";
const heldBy = (branch: OwnBranch): Fields => ({ name: branch.name, address: branch.address, note: noteOf(branch) });
const tidied = (fields: Fields): Fields => ({
  name: oneLine(fields.name),
  address: oneLine(fields.address),
  note: tidyNote(fields.note),
});
const FIELDS = ["name", "address", "note"] as const;
/** The fields as the page shows them: what was typed over what the fiche holds. */
const shownOver = (typed: TypedFields, held: Fields): Fields => ({
  name: typed.name ?? held.name,
  address: typed.address ?? held.address,
  note: typed.note ?? held.note,
});
/** Whether saving them would change the fiche. */
const changes = (typed: TypedFields, held: Fields) => {
  const next = tidied(shownOver(typed, held));
  return FIELDS.some((field) => next[field] !== held[field]);
};
/** What was typed, without the fields that would change nothing. */
const changed = (typed: TypedFields, held: Fields): TypedFields => {
  const next = tidied(shownOver(typed, held));
  return {
    name: next.name === held.name ? null : typed.name,
    address: next.address === held.address ? null : typed.address,
    note: next.note === held.note ? null : typed.note,
  };
};
const NOTHING: TypedFields = { name: null, address: null, note: null };
const voiceOf = (branch: OwnBranch) => shownDetails(branch.presentation)?.voice?.recordingId ?? null;
const photosOf = (branch: OwnBranch) => branch.photos.map(({ id }) => id);
/** What a file's sending came to, so that two may go at once and neither is left behind by the other's end. */
const outcome = <T,>(sending: Promise<T>) =>
  sending.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
const same = (a: OwnBranch, b: OwnBranch) =>
  a.name === b.name &&
  a.address === b.address &&
  a.presentation?.id === b.presentation?.id &&
  a.presentation?.takenOffAt === b.presentation?.takenOffAt &&
  photosOf(a).join(" ") === photosOf(b).join(" ");

/** Whether the fiche's last save, left before its answer, isn't known to be done. */
export const useUnsure = (branchId: string) =>
  useQuery({ queryKey: unsureKey(branchId), queryFn: () => false, enabled: false }).data === true;

export function FicheFlow() {
  const context = useProContext();
  const gate = useGate(context, "fiche-waiting");
  if (gate || !context.active) return gate;
  return <Fiche key={context.active.branch.id} context={context} active={context.active} />;
}

function Fiche({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const branchId = active.branch.id;
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { reads: readsPlans } = usePlanRights();
  const branch = useBranch(branchId);
  const stale = useStale(branch);
  const [start, setStart] = useStart(branch, same);
  // The photo as buyers see it, for its owner: asked for this page, and kept in memory alone (T14).
  const preview = useQuery({
    queryKey: previewKey(branchId),
    queryFn: previewQuery(send, branchId),
    refetchOnMount: "always",
  });
  const [typed, setTyped] = useState(() => client.getQueryData<Typed>(typedKey(branchId)));
  const [fields, setFields] = useState<TypedFields>(typed ?? NOTHING);
  /** The words buyers read when these were typed. */
  const [noteOver, setNoteOver] = useState<string | null>(typed?.over.note ?? null);
  const [errors, setErrors] = useState<Partial<Fields>>({});
  const [attempt, setAttempt] = useState(0);
  /** The save that the photo stopped, brought into view with what's wrong with it. */
  const [photoStopped, setPhotoStopped] = useState<number | null>(null);
  /** The page is closing on what it saved. */
  const [closing, setClosing] = useState(false);
  /** The shop changed since the page was read, with something here not saved yet. */
  const [overtaken, setOvertaken] = useState(false);
  const photo = useAttachment();
  const sending = useSending();
  const own = shownDetails(start?.presentation);
  // What the last visit left unsure is said here until something is saved; Boutique has said it enough.
  const [unsureBefore, setUnsureBefore] = useState(() => client.getQueryData(unsureKey(branchId)) === true);
  const unsure = useUnsure(branchId) || unsureBefore;
  const sure = () => {
    client.setQueryData(unsureKey(branchId), false);
    setUnsureBefore(false);
  };
  const { busy, stopped, refusal, save, settle } = useSave(
    branchId,
    typedKey(branchId),
    () => {
      sure();
      setClosing(true);
      router.back();
    },
    {
      // Saved while another tab was in front: the page starts again from what the shop has now.
      aside: (now) => {
        sure();
        setTyped(undefined);
        setStart(now);
        setFields(NOTHING);
        setOvertaken(false);
        photo.remove();
        voice.clear();
        void preview.refetch();
      },
      lost: () => {
        client.setQueryData(unsureKey(branchId), true);
      },
    },
  );
  const voice = useVoiceBox(branchId, own, settle);
  useEffect(() => {
    client.setQueryData(unsureKey(branchId), false);
  }, [client, branchId]);
  // A newer copy of the shop: the page goes on from it, with what was changed here kept and said, as after a refused save.
  // It may be this page's own earlier visit, whose save ended since.
  const latest = branch.data?.data;
  if (start && latest && latest.version > start.version && !same(latest, start) && !busy && !closing) {
    // A field typed back to what the fiche held was no change: it takes what the fiche holds now.
    const kept = changed(fields, heldBy(start));
    setFields(kept);
    setStart(latest);
    if (photo.file !== null || voice.touched || changes(kept, heldBy(latest))) setOvertaken(true);
  }
  /** What was typed is what the fiche holds by now: an earlier save whose answer was lost. Nothing is kept or said for it. */
  const settled = typed !== undefined && start !== null && !changes(typed, heldBy(start));
  /** Until something is typed on this visit: that is kept in its place. */
  const asFound = typed !== undefined && FIELDS.every((field) => fields[field] === typed[field]);
  useEffect(() => {
    if (settled && asFound) client.removeQueries({ queryKey: typedKey(branchId), exact: true });
  }, [settled, asFound, client, branchId]);
  // A new address holds the plans that take buyers, until it's confirmed on each (FQ176): said as it's typed, and read only then.
  const address = oneLine(fields.address ?? "");
  const moving = start !== null && address !== "" && address !== start.address;
  const plans = useQuery({
    queryKey: keys.branch(branchId, "plans"),
    queryFn: branchPlansQuery(send, branchId),
    enabled: moving && readsPlans,
  });
  if (!start)
    return <ProWaiting header={header} testID="fiche-waiting" stopped={stopOf(branch, () => void branch.refetch())} />;
  const shown = shownOver(fields, heldBy(start));
  /** Typed earlier over a name or an address that has changed since: said, as after a refused save. The words say it
   * under themselves. */
  const moved =
    typed !== undefined && !settled && (typed.over.name !== start.name || typed.over.address !== start.address);

  /** Typed, and kept for the next visit. A field typed back to what the fiche holds is no change: it would come back over
   * a name saved from another phone since. */
  function onField(field: keyof Fields, text: string) {
    if (!start) return;
    const over = heldBy(start);
    const next = { ...fields, [field]: text };
    setFields(next);
    setErrors((now) => ({ ...now, [field]: undefined }));
    if (field === "note") setNoteOver(over.note);
    const kept = changed(next, over);
    if (FIELDS.every((one) => kept[one] === null)) client.removeQueries({ queryKey: typedKey(branchId), exact: true });
    else client.setQueryData<Typed>(typedKey(branchId), { ...kept, over });
  }

  function onSave() {
    // While it records, only « Arrêter » ends it.
    if (!start || busy || voice.recording) return;
    const turn = attempt + 1;
    setAttempt(turn);
    setPhotoStopped(null);
    setOvertaken(false);
    const next = tidied(shown);
    const renamed = next.name !== start.name;
    const readdressed = next.address !== start.address;
    const words = next.note;
    const renoted = words !== noteOf(start);
    const told = renoted || voice.changed;
    const something = told || renamed || readdressed || photo.file !== null;
    // Only what was refused is left: the page stays, and says it again.
    if (!something && (photo.error || voice.refused)) {
      if (photo.error) setPhotoStopped(turn);
      return;
    }
    voice.leaves();
    // The words Mon Bro took off, typed again alone, change nothing for the server: buyers still wouldn't read them.
    const off = own === undefined ? start.presentation : undefined;
    const { version, merchant_id: merchantId, zone } = start;
    const taken =
      renamed &&
      isTaken(
        next.name,
        { id: branchId, merchantId, zone, business: context.merchant?.business_name ?? "" },
        standingShops(context.pro),
      );
    const noteError =
      renoted && givesPhoneNumber(words)
        ? tp("storefront.errors.noNumber")
        : renoted && holdsLink(words)
          ? tp("products.page.details.address")
          : renoted && off?.note === words && !off.voice && !voice.fresh
            ? tp("products.page.details.sameWords")
            : undefined;
    const refused = {
      ...(next.name === "" ? { name: tp("storefront.errors.name") } : {}),
      ...(taken ? { name: tp("storefront.errors.sameName", { zone: zone.name }) } : {}),
      ...(next.address === "" ? { address: tp("storefront.errors.address") } : {}),
      ...(noteError ? { note: noteError } : {}),
    };
    setErrors(refused);
    if (Object.keys(refused).length > 0) return;
    if (!something) {
      sure();
      client.removeQueries({ queryKey: typedKey(branchId), exact: true });
      router.back();
      return;
    }
    const others = photosOf(start).slice(1);
    const chosen = context.chosen();
    const ready = async (): Promise<BranchChange | null> => {
      // Both at once, so that each is read before the page can be left, which takes it off the phone.
      const [up, spoken] = await Promise.all([
        photo.file ? outcome(sending.upload(photo, "branch_photo", merchantId)) : null,
        told ? outcome(voice.toSend()) : null,
      ]);
      // A file refused is said first: what the other met is met again at the next press.
      const photoRefused = up !== null && "value" in up && up.value === null;
      if (photoRefused) setPhotoStopped(turn);
      if (photoRefused || (spoken !== null && "value" in spoken && spoken.value === null)) return null;
      if (up !== null && "error" in up) throw up.error;
      if (spoken !== null && "error" in spoken) throw spoken.error;
      const photoId = up?.value ?? null;
      const recording = spoken?.value ?? null;
      // Files take a while: another branch chosen meanwhile stops it (T20).
      const since = context.chosen();
      if (since !== chosen && since !== branchId) return null;
      return {
        ...(renamed ? { name: next.name } : {}),
        ...(readdressed ? { address: next.address } : {}),
        // The first photo is the one a shop is known by; the others stay behind it.
        ...(photoId === null ? {} : { photo_upload_ids: [photoId, ...others] }),
        ...(recording === null
          ? {}
          : {
              presentation: {
                ...(words ? { note: words } : {}),
                ...(recording.id ? { recording_id: recording.id } : {}),
              },
            }),
      };
    };
    void save(version, ready, {
      conflict: (now, { name, address, presentation, photo_upload_ids: photoIds }) => {
        const saidSo =
          !presentation ||
          (noteOf(now) === (presentation.note ?? "") && voiceOf(now) === (presentation.recording_id ?? null));
        const placed = (name ?? now.name) === now.name && (address ?? now.address) === now.address;
        if (saidSo && placed && (!photoIds || photosOf(now)[0] === photoIds[0])) return "saved";
        const untouched = same(now, start);
        setStart(now);
        if (untouched) return "again";
        // What was changed here stays, over what's there now.
        setFields({
          name: renamed ? fields.name : null,
          address: readdressed ? fields.address : null,
          note: renoted ? fields.note : null,
        });
        void preview.refetch();
        return { said: tp("storefront.conflict") };
      },
      field: (failure) => {
        const at = "param" in failure ? failure.param : null;
        if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") {
          if (at === "photo_upload_ids") {
            photo.fail("slow");
            setPhotoStopped(turn);
          } else voice.stillChecking();
          return true;
        }
        if (failure.kind === "invalid" && at === "presentation.note") {
          setErrors({ note: tp("storefront.errors.noNumber") });
          // The field takes the focus, as at a press that refuses it (ux §03).
          setAttempt(turn + 1);
          return true;
        }
        const field = at === "name" || at === "address" ? at : null;
        if (field && (failure.kind === "invalid" || failure.kind === "rule")) {
          setErrors({ [field]: tp("storefront.errors.noNumber") });
          setAttempt(turn + 1);
          return true;
        }
        if (failure.kind === "missing" && at === "presentation.recording_id") {
          voice.refuse();
          return true;
        }
        if (failure.kind === "missing" && at?.startsWith("photo_upload_ids")) {
          photo.fail("again");
          setPhotoStopped(turn);
          return true;
        }
        return false;
      },
    });
  }

  return (
    <StorefrontFiche
      header={header}
      stale={stale}
      name={{
        value: shown.name,
        error: errors.name,
        onChange: (text) => {
          onField("name", text);
        },
      }}
      address={{
        value: shown.address,
        error: errors.address,
        onChange: (text) => {
          onField("address", text);
        },
      }}
      plansWait={moving && (plans.data?.data.items.some(takesBuyers) ?? false)}
      known={start.name}
      zone={start.zone.name}
      hours={hoursLines(start.hours)}
      onHours={() => {
        router.push("/pro/boutique/horaires");
      }}
      onPreview={() => {
        router.push("/pro/boutique/apercu");
      }}
      unsure={unsure}
      photo={{
        // Its address is signed afresh at each reading: drawn once this visit's is in, so it comes down once (T52).
        shown: photo.file?.uri ?? (preview.isFetchedAfterMount ? (preview.data?.data.photo ?? null) : null),
        had: photo.file !== null || start.photos.length > 0,
        chosen: photo.file !== null,
        error: photo.error,
        stopped: photoStopped,
        onGallery: () => void photo.pick(() => pickPhoto("gallery")),
        onCamera: () => void photo.pick(() => pickPhoto("camera")),
        onRemove: photo.remove,
      }}
      details={{
        note: {
          value: shown.note,
          onChange: (text) => {
            onField("note", text);
          },
          most: NOTE_MOST,
          moved:
            fields.note !== null &&
            noteOver !== null &&
            noteOver !== noteOf(start) &&
            tidyNote(fields.note) !== noteOf(start),
          takenOff: start.presentation?.takenOffAt !== undefined,
          // Refused at the save, and said there: never only a warning.
          phone: false,
          error: errors.note,
        },
        voice: voice.view(attempt),
      }}
      attempt={attempt}
      onSave={onSave}
      busy={busy}
      stopped={stopped ? { kind: stopped, retry: onSave } : null}
      refusal={refusal ?? (overtaken || moved ? tp("storefront.conflict") : undefined)}
      offline={!online}
    />
  );
}
