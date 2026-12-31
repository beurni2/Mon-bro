// M20 / Photo et présentation (docs/plans/stage-6-app-shop-presentation.md; the founder's « Mes boutiques », §9.1): what
// makes a shop known at a glance on its page, all optional and saved by one button: the photo buyers know it by, a few
// written words about itself and its voice, 30 seconds at most.
// - Nothing leaves the phone before « Enregistrer »: then the photo goes up, then the recording, then the branch changes,
//   once (`updateBranch`; T14, T54).
// - Its words are for anyone: a link, an address and, unlike a product's note, a phone number are refused (T13; the founder,
//   31 December 2026: no number for now).
// - Someone else's change meanwhile is shown, with what was typed here kept (T54); what Mon Bro took off is said, and the
//   page starts empty (S04).
import { givesPhoneNumber, holdsLink, tidyNote } from "@monbro/domain/text";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { BranchChange, OwnBranch } from "../api/pro.ts";
import { shownDetails } from "../api/shopDetails.ts";
import { previewKey, previewQuery } from "../api/storefront.ts";
import { tp } from "../copy/index.ts";
import { ProWaiting } from "../screens/Pro.tsx";
import { StorefrontPresentation } from "../screens/Storefront.tsx";
import { useAttachment } from "./attach.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import { pickPhoto } from "./picked.ts";
import { useSending } from "./sending.ts";
import { stopOf, unsureKey, useBranch, useGate, useSave, useStale, useStart } from "./StorefrontFlow.tsx";
import { useVoiceBox } from "./voiceBox.ts";

/** The longest note, in characters, as a product's (ADR-092). */
const NOTE_MOST = 300;

/** The words typed and not saved, with those they were typed over: in memory, under the branch, as the fiche's are. */
type TypedNote = { note: string; over: string };
const typedNoteKey = (branchId: string) => keys.branch(branchId, "presentation-typed");

const noteOf = (branch: OwnBranch) => shownDetails(branch.presentation)?.note ?? "";
const voiceOf = (branch: OwnBranch) => shownDetails(branch.presentation)?.voice?.recordingId ?? null;
const photosOf = (branch: OwnBranch) => branch.photos.map(({ id }) => id);
/** What a file's sending came to, so that two may go at once and neither is left behind by the other's end. */
const outcome = <T,>(sending: Promise<T>) =>
  sending.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
const same = (a: OwnBranch, b: OwnBranch) =>
  a.presentation?.id === b.presentation?.id &&
  a.presentation?.takenOffAt === b.presentation?.takenOffAt &&
  photosOf(a).join(" ") === photosOf(b).join(" ");

export function PresentationFlow() {
  const context = useProContext();
  const gate = useGate(context, "presentation-waiting");
  if (gate || !context.active) return gate;
  return <Presentation key={context.active.branch.id} context={context} active={context.active} />;
}

function Presentation({ context, active }: { context: ProContextState; active: BranchAccess }) {
  const branchId = active.branch.id;
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const branch = useBranch(branchId);
  const stale = useStale(branch);
  const [start, setStart] = useStart(branch, same);
  // The photo as buyers see it, for its owner: asked for this page, and kept in memory alone (T14).
  const preview = useQuery({
    queryKey: previewKey(branchId),
    queryFn: previewQuery(send, branchId),
    refetchOnMount: "always",
  });
  const [typed] = useState(() => client.getQueryData<TypedNote>(typedNoteKey(branchId)));
  const [note, setNote] = useState<string | null>(typed?.note ?? null);
  const [over, setOver] = useState<string | null>(typed?.over ?? null);
  const [error, setError] = useState<string | undefined>(undefined);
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
  const { busy, stopped, refusal, save, settle } = useSave(
    branchId,
    typedNoteKey(branchId),
    () => {
      setClosing(true);
      router.back();
    },
    {
      // Saved while another tab was in front: the page starts again from what the shop has now.
      aside: (now) => {
        setStart(now);
        setNote(null);
        setOver(null);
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
  // Back here: what the last visit left unsure is on the page.
  useEffect(() => {
    client.setQueryData(unsureKey(branchId), false);
  }, [client, branchId]);
  // A newer copy of the shop: the page goes on from it, with what was changed here kept and said, as after a refused save.
  // It may be this page's own earlier visit, whose save ended since.
  const latest = branch.data?.data;
  if (start && latest && latest.version > start.version && !same(latest, start) && !busy && !closing) {
    setStart(latest);
    if (photo.file !== null || voice.touched || (note !== null && tidyNote(note) !== noteOf(latest)))
      setOvertaken(true);
  }
  /** What was typed is what the shop says by now: an earlier save whose answer was lost. Nothing is kept or said for it. */
  const settled = typed !== undefined && note === typed.note && start !== null && tidyNote(note) === noteOf(start);
  useEffect(() => {
    if (settled) client.removeQueries({ queryKey: typedNoteKey(branchId), exact: true });
  }, [settled, client, branchId]);
  if (!start)
    return (
      <ProWaiting header={header} testID="presentation-waiting" stopped={stopOf(branch, () => void branch.refetch())} />
    );
  const shownNote = note ?? own?.note ?? "";

  function onNote(next: string) {
    if (!start) return;
    const held = noteOf(start);
    setNote(next);
    setOver(held);
    setError(undefined);
    if (next === held) client.removeQueries({ queryKey: typedNoteKey(branchId), exact: true });
    else client.setQueryData<TypedNote>(typedNoteKey(branchId), { note: next, over: held });
  }

  function onSave() {
    // While it records, only « Arrêter » ends it.
    if (!start || busy || voice.recording) return;
    const turn = attempt + 1;
    setAttempt(turn);
    setPhotoStopped(null);
    setOvertaken(false);
    const words = tidyNote(shownNote);
    const renoted = words !== (own?.note ?? "");
    const told = renoted || voice.changed;
    // Only what was refused is left: the page stays, and says it again.
    if (!told && !photo.file && (photo.error || voice.refused)) {
      if (photo.error) setPhotoStopped(turn);
      return;
    }
    voice.leaves();
    // The words Mon Bro took off, typed again alone, change nothing for the server: buyers still wouldn't read them.
    const off = own === undefined ? start.presentation : undefined;
    const refused =
      renoted && givesPhoneNumber(words)
        ? tp("storefront.errors.noNumber")
        : renoted && holdsLink(words)
          ? tp("products.page.details.address")
          : renoted && off?.note === words && !off.voice && !voice.fresh
            ? tp("products.page.details.sameWords")
            : undefined;
    setError(refused);
    if (refused) return;
    if (!told && !photo.file) {
      client.removeQueries({ queryKey: typedNoteKey(branchId), exact: true });
      router.back();
      return;
    }
    const { version, merchant_id: merchantId } = start;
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
      conflict: (now, { presentation, photo_upload_ids: photoIds }) => {
        const saidSo =
          !presentation ||
          (noteOf(now) === (presentation.note ?? "") && voiceOf(now) === (presentation.recording_id ?? null));
        if (saidSo && (!photoIds || photosOf(now)[0] === photoIds[0])) return "saved";
        const untouched = same(now, start);
        setStart(now);
        if (untouched) return "again";
        // What was typed here stays, over what's there now.
        if (note !== null) onNote(note);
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
          setError(tp("storefront.errors.noNumber"));
          // The field takes the focus, as at a press that refuses it (ux §03).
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
    <StorefrontPresentation
      header={header}
      stale={stale}
      name={start.name}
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
          value: shownNote,
          onChange: onNote,
          most: NOTE_MOST,
          moved: note !== null && over !== null && over !== noteOf(start) && tidyNote(note) !== noteOf(start),
          takenOff: start.presentation?.takenOffAt !== undefined,
          // Refused at the save, and said there: never only a warning.
          phone: false,
          error,
        },
        voice: voice.view(attempt),
      }}
      attempt={attempt}
      onSave={onSave}
      busy={busy}
      stopped={stopped ? { kind: stopped, retry: onSave } : null}
      refusal={refusal ?? (overtaken ? tp("storefront.conflict") : undefined)}
      offline={!online}
    />
  );
}
