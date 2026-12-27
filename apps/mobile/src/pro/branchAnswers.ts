// What a branch's owner answers about it before Studio looks (or looks again), wherever it's asked: the
// shop's file sent back (M02 / Informations demandées, src/pro/ResendFlow.tsx) or an address's own check
// (src/pro/AddressCheckFlow.tsx). Four items: the address, the zone, the hours and the façade's photo.
// - The branch is read before anything is typed, and again just before it's written; what someone
//   changed elsewhere meanwhile is shown, never written over (docs/plans/app-send-again.md).
// - The address, the zone and the photo go in one `PATCH /v1/branches/{id}`, each only if it was changed
//   here, at the version just read. The hours are changed on their own page (F41).
// - The zone is one of its city's open zones. The server says when it can't move any more: it was
//   judged, or it has answered a buyer (docs/plans/stage-4-branch-check.md).
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import type { Failure } from "../api/failures.ts";
import { keys } from "../api/keys.ts";
import { branchQuery, merchantQuery, updateBranch, type OwnBranch } from "../api/pro.ts";
import { zonesQuery } from "../api/profile.ts";
import { FailureError } from "../api/query.ts";
import type { MerchantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { isRule } from "../prefs/save.ts";
import type { Place } from "../screens/Places.tsx";
import type { ResendProps } from "../screens/Verification.tsx";
import { useAttachment } from "./attach.ts";
import { hoursLines } from "./hours.ts";
import { pickPhoto } from "./picked.ts";
import type { useSending } from "./sending.ts";

export const failureOf = (error: unknown): Failure =>
  error instanceof FailureError ? error.failure : { kind: "unavailable" };

/** What the person typed or chose, and what the server had when they began; null: nothing yet. */
export type Typed<T> = { value: T; from: T } | null;
export const typedOver = <T>(typed: Typed<T>, now: T, value: T): Typed<T> => ({
  value,
  from: typed ? typed.from : now,
});
export const same = (a: string, b: string) => a === b;
const samePlace = (a: Place, b: Place) => a.id === b.id;
/** The zone isn't one of its city's open ones any more. */
export const isClosed = (open: readonly Place[], zone: Place) => !open.some((one) => samePlace(one, zone));
/** Changed elsewhere meanwhile: the server has neither what it had then nor what's typed. */
export const elsewhere = <T>(typed: Typed<T>, now: T, equal: (a: T, b: T) => boolean) =>
  typed !== null && !equal(typed.from, now) && !equal(typed.value, now);

/** The items about the branch, in the contract's names (`VerificationItem`). */
const BRANCH_ITEMS = ["branch_address", "branch_zone", "branch_hours", "branch_photo"] as const;

/** The shop the business's file is answered from, by its name and zone: the first one it covers. One added
 * since the file was sent has its own check, and the file says nothing of it. */
export function fileShop(merchant: MerchantBody): string | undefined {
  const apart = new Set(merchant.branch_checks?.map((one) => one.branch.id));
  const covered = merchant.branches.find((one) => !apart.has(one.id));
  return covered && tp("branches.scope", { business: covered.name, zone: covered.zone.name });
}

/** Reads the business or the branch now, whatever the cache holds; without the network it fails at once,
 * rather than waiting and going on by itself (T52). */
export function useFresh() {
  const send = useApi();
  const client = useQueryClient();
  async function fresh<T>(queryKey: QueryKey, queryFn: () => Promise<T>): Promise<T> {
    await client.cancelQueries({ queryKey, exact: true });
    return client.query({ queryKey, queryFn, staleTime: 0, retry: false, networkMode: "always" });
  }
  return {
    business: (id: string) => fresh(keys.merchant(id), merchantQuery(send, id)),
    branch: async (id: string) => (await fresh(keys.branch(id), branchQuery(send, id))).data,
    /** A city's open zones: none once the city itself is closed. */
    zones: async (cityId: string): Promise<readonly Place[]> => {
      try {
        return (await fresh(keys.zones(cityId), zonesQuery(send, cityId))).data.items;
      } catch (error) {
        if (isRule(error, "LOCALITY_NOT_ACTIVE")) return [];
        throw error;
      }
    },
  };
}

type Errors = { address?: string | undefined; zone?: string | undefined; hours?: string | undefined };

export type BranchAnswersProps = {
  branchId: string;
  /** What's asked, and what the last try said is missing (VERIFICATION_INCOMPLETE): the hours and the
   * photo are offered for the second only where the branch has none. */
  asked: readonly string[];
  lacked: readonly string[];
  /** Sent for the first time: the photo the branch already has will do. */
  first?: boolean | undefined;
  onHours: () => void;
};

export function useBranchAnswers({ branchId, asked, lacked, first = false, onHours }: BranchAnswersProps) {
  const send = useApi();
  const client = useQueryClient();
  const needed = BRANCH_ITEMS.some((item) => asked.includes(item) || lacked.includes(item));
  const branch = useQuery({ queryKey: keys.branch(branchId), queryFn: branchQuery(send, branchId), enabled: needed });
  const read = branch.data?.data;
  const zones = useQuery({
    queryKey: keys.zones(read?.locality.id ?? ""),
    queryFn: zonesQuery(send, read?.locality.id ?? ""),
    enabled: (asked.includes("branch_zone") || lacked.includes("branch_zone")) && read !== undefined,
  });
  /** The city's open zones; none when the city itself has closed. */
  const open: readonly Place[] | null = isRule(zones.error, "LOCALITY_NOT_ACTIVE")
    ? []
    : (zones.data?.data.items ?? null);
  /** The branch's own zone has closed: only another one can answer. */
  const closed = read !== undefined && open !== null && isClosed(open, read.zone);
  const asks = {
    address: asked.includes("branch_address"),
    zone: asked.includes("branch_zone") || (lacked.includes("branch_zone") && closed),
    hours: asked.includes("branch_hours") || (lacked.includes("branch_hours") && read?.hours.length === 0),
    photo: asked.includes("branch_photo") || (lacked.includes("branch_photo") && read?.photos.length === 0),
  };
  const [address, setAddress] = useState<Typed<string>>(null);
  const [zone, setZone] = useState<Typed<Place>>(null);
  const [zonesOpen, setZonesOpen] = useState(false);
  const photo = useAttachment();
  /** The photos the branch had when this one was picked. */
  const [photosThen, setPhotosThen] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const hasPhoto = first && (read?.photos.length ?? 0) > 0;
  const photosOf = (shop: OwnBranch | undefined) => (shop?.photos ?? []).map((one) => one.id).join(" ");
  const pickFrom = (source: "gallery" | "camera") => {
    setPhotosThen(photosOf(read));
    void photo.pick(() => pickPhoto(source));
  };
  const shownAddress = address?.value ?? read?.address ?? "";
  const chosen = zone?.value ?? read?.zone ?? null;
  /** Said at once where the zone has closed, before any try. */
  const zoneClosed = chosen !== null && open !== null && isClosed(open, chosen);

  /** Nothing is sent before each item is answered; what's missing is said on it. */
  function ready(): boolean {
    const found: Errors = {
      address: asks.address && shownAddress.trim() === "" ? tp("resend.errors.address") : undefined,
      zone: asks.zone && zoneClosed ? tp("register.errors.zoneClosed") : undefined,
      hours: asks.hours && read?.hours.length === 0 ? tp("resend.errors.hours") : undefined,
    };
    setErrors(found);
    const photoNeeded = asks.photo && !photo.file && !hasPhoto;
    if (photoNeeded) photo.fail("needed");
    return !photoNeeded && Object.values(found).every((one) => one === undefined);
  }

  /** Whether the photo picked here is still to put on the branch: never one the page doesn't ask for any
   * more. */
  const photoGoes = (sending: ReturnType<typeof useSending>) => asks.photo && sending.photoPending(photo);

  /** Whether anything here goes onto the branch, which is then read again first. */
  const pending = (sending: ReturnType<typeof useSending>) =>
    photoGoes(sending) || (asks.address && address !== null) || (asks.zone && zone !== null);

  /** What someone changed elsewhere since it was answered here is shown as it is now, and only that. A photo
   * isn't shown here: the one picked stays, and replaces theirs only at the next press. True when there's
   * something for the person to look at first. */
  function changedElsewhere(shop: OwnBranch, sending: ReturnType<typeof useSending>): boolean {
    const typed: Typed<string> = address && { ...address, value: address.value.trim() };
    const itsAddress = asks.address && elsewhere(typed, shop.address, same);
    const itsZone = asks.zone && elsewhere<Place>(zone, shop.zone, samePlace);
    if (itsAddress) setAddress(null);
    if (itsZone) setZone(null);
    // A try whose answer was lost may have put this very photo there.
    const itsPhoto =
      photoGoes(sending) &&
      photosOf(shop) !== photosThen &&
      !shop.photos.some((one) => one.id === sending.photoSentAs(photo));
    if (itsPhoto) setPhotosThen(photosOf(shop));
    return itsAddress || itsZone || itsPhoto;
  }

  /** Puts what was answered here on the branch as just read (`shop`), if anything was; false when it
   * couldn't, said on its item, or when the page isn't `wanted` any more. */
  async function write(
    shop: OwnBranch,
    merchantId: string,
    sending: ReturnType<typeof useSending>,
    wanted: () => boolean,
  ): Promise<boolean> {
    const typed = shownAddress.trim();
    const moves = asks.zone && zone !== null && zone.value.id !== shop.zone.id;
    const change = {
      ...(asks.address && address && typed !== shop.address ? { address: typed } : {}),
      ...(moves ? { zone_id: zone.value.id } : {}),
    };
    try {
      if (photoGoes(sending)) {
        const saved = { merchantId, branchId };
        if (!(await sending.attachPhoto(photo, saved, { change, version: shop.version, wanted }))) return false;
      } else if (Object.keys(change).length > 0) {
        const answer = await updateBranch(send, branchId, shop.version, change);
        client.setQueryData(keys.branch(answer.data.id), answer);
      }
    } catch (error) {
      const failure = failureOf(error);
      // It can't move: judged meanwhile, or it has answered a buyer. The rest can still be sent.
      if (moves && failure.kind === "stateConflict") {
        setZone(null);
        setErrors({ zone: tp("resend.errors.zoneKept") });
        return false;
      }
      if (moves && failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE") {
        void zones.refetch();
        setErrors({ zone: tp("register.errors.zoneClosed") });
        return false;
      }
      throw error;
    }
    // The zone's name is in Espace Pro's header and lists, and in the business.
    if (moves) {
      void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      void client.invalidateQueries({ queryKey: keys.merchant(merchantId), exact: true });
    }
    setAddress(null);
    setZone(null);
    return true;
  }

  /** The branch and its city's zones are read again: something of them went missing since they were shown. */
  function readAgain() {
    void client.invalidateQueries({ queryKey: keys.branch(branchId), exact: true });
    if (read) void client.invalidateQueries({ queryKey: keys.zones(read.locality.id), exact: true });
  }

  /** Says a refusal about the address on its field; false when it's about something else. */
  function refusedHere(failure: Failure): boolean {
    if ((failure.kind !== "invalid" && failure.kind !== "rule") || !failure.param?.endsWith("address")) return false;
    setErrors({ address: tp("register.errors.noNumber") });
    return true;
  }

  const fields: Pick<ResendProps, "address" | "zone" | "hours" | "photo"> = {
    ...(asks.address
      ? {
          address: {
            value: shownAddress,
            onChange: (text: string) => {
              setAddress(typedOver(address, read?.address ?? "", text));
              setErrors((now) => ({ ...now, address: undefined }));
            },
            error: errors.address,
          },
        }
      : {}),
    ...(asks.zone
      ? {
          zone: {
            zones: open,
            zone: chosen && { id: chosen.id, name: chosen.name },
            open: zonesOpen,
            onOpen: () => {
              setZonesOpen((now) => !now);
            },
            onZone: (one: Place) => {
              setZonesOpen(false);
              if (read) setZone(typedOver(zone, { id: read.zone.id, name: read.zone.name }, one));
              setErrors((now) => ({ ...now, zone: undefined }));
            },
            error: errors.zone ?? (zoneClosed ? tp("register.errors.zoneClosed") : undefined),
          },
        }
      : {}),
    ...(asks.hours
      ? {
          hours: {
            lines: read ? hoursLines(read.hours) : null,
            onEdit: onHours,
            error: read?.hours.length === 0 ? errors.hours : undefined,
          },
        }
      : {}),
    ...(asks.photo
      ? {
          photo: {
            state: photo.file ? ("chosen" as const) : hasPhoto ? ("saved" as const) : ("none" as const),
            replace: (read?.photos.length ?? 0) > 0,
            error: photo.error,
            onGallery: () => {
              pickFrom("gallery");
            },
            onCamera: () => {
              pickFrom("camera");
            },
            onRemove: photo.remove,
          },
        }
      : {}),
  };
  /** The reads the fields need and don't have: the branch, then its city's zones. */
  const waiting = [...(needed && !read ? [branch] : []), ...(asks.zone && read && !open ? [zones] : [])];
  return { read, asks, fields, waiting, ready, pending, changedElsewhere, write, refusedHere, readAgain };
}

/** What a refusal says when no field shows it, whatever was being sent. */
export function refusalWords(failure: Failure): string {
  switch (failure.kind) {
    case "rateLimited":
      return tp("cases.tooManyLater");
    case "forbidden":
      return tp("register.errors.forbidden");
    // Already sent (an earlier try reached the server) or answered meanwhile: the page, read again,
    // shows where it stands.
    case "stateConflict":
      return tp("register.errors.submitted");
    case "idempotencyMismatch":
      return tp("register.errors.alreadySaved");
    case "missing":
      return tp("register.errors.gone");
    default:
      return tp(
        failure.kind === "rule" && failure.code === "MEDIA_NOT_READY"
          ? "attach.errors.slow"
          : "register.errors.invalid",
      );
  }
}
