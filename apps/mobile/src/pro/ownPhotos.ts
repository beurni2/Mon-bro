// A shop's own photos of a product it sells, three at most, beside the catalog's (ADR-104, ADR-105;
// docs/plans/stage-6-app-own-photos.md): those buyers see already, less the ones taken away here, then those picked here.
// - Nothing leaves the phone before the page's save (T14); each then goes up once however many tries it takes (T54).
// - A picked copy is deleted once it's saved, taken away or refused, or the page is left: while a save sends them, once
//   that ends.
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import type { OwnPhoto } from "../api/shopDetails.ts";
import { sendUpload, useProgress, type LocalFile } from "../api/uploads.ts";
import type { AttachError } from "../screens/Attachments.tsx";
import type { OwnPhotosView } from "../screens/OwnPhotos.tsx";
import { forgetPicked, pickPhoto } from "./picked.ts";
import { failureOf } from "./StorefrontFlow.tsx";

export const MOST_OWN_PHOTOS = 3;
/** How long the sheet that asks « camera or photos » takes to go, and a little more. */
const SHEET_GONE_MS = 600;

type Item = { key: string; uri: string; file: LocalFile | null; id: string | null };

/** `own`: those buyers see now. `onTouched`: what « Réessayer » would send isn't what the page says any more. */
export function useOwnPhotos(merchantId: string, own: readonly OwnPhoto[], onTouched: () => void) {
  const send = useApi();
  const progressOf = useProgress();
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [added, setAdded] = useState<readonly LocalFile[]>([]);
  const [error, setError] = useState<AttachError | "tooMany" | null>(null);
  /** The save that a photo stopped, by its press: brought into view, as the button is in the bar. */
  const [stopped, setStopped] = useState<number | null>(null);
  /** The phone is still copying the one picked: nothing else is picked, and nothing saved without it. */
  const [picking, setPicking] = useState(false);
  const held = useRef<readonly LocalFile[]>([]);
  const closed = useRef(false);
  const sending = useRef(false);
  /** Moves on when the page starts again: a photo picked for another condition isn't this one's. */
  const turn = useRef(0);
  useEffect(() => {
    held.current = added;
  }, [added]);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      if (!sending.current) held.current.forEach(forgetPicked);
    };
  }, []);

  const ids = own.map(({ id }) => id);
  const items: Item[] = [
    ...own.filter(({ id }) => !gone.has(id)).map(({ id, uri }) => ({ key: id, uri, file: null, id })),
    // One the server has kept since, by a save whose answer was lost, is among its own.
    ...added
      .filter(({ key }) => !ids.includes(progressOf(key).uploadId ?? ""))
      .map((file) => ({ key: file.key, uri: file.uri, file, id: null })),
  ];
  const changed = items.length !== own.length || items.some(({ file }) => file !== null);

  function touch() {
    setError(null);
    setStopped(null);
    onTouched();
  }

  async function pick(source: "gallery" | "camera") {
    if (picking) return;
    const since = turn.current;
    const stays = () => !closed.current && since === turn.current;
    // The same refusal twice is said twice.
    setError(null);
    setPicking(true);
    // iOS shows nothing over a sheet that is still closing.
    if (Platform.OS === "ios") await new Promise((go) => setTimeout(go, SHEET_GONE_MS));
    // The page left meanwhile, or another condition chosen: nothing opens over what came next.
    if (!stays()) {
      setPicking(false);
      return;
    }
    const result = await pickPhoto(source).catch(() => ({ kind: "refused", reason: "unreadable" }) as const);
    setPicking(false);
    const here = stays();
    if (result.kind === "picked") {
      if (!here) {
        forgetPicked(result.file);
        return;
      }
      touch();
      setAdded((now) => [...now, result.file]);
    } else if (result.kind === "refused" && here) {
      setStopped(null);
      setError(result.reason);
    }
  }

  function drop({ key, file, id }: Item) {
    if (id !== null) setGone((now) => new Set(now).add(id));
    else {
      forgetPicked(file);
      setAdded((now) => now.filter((one) => one.key !== key));
    }
  }

  /** One of them couldn't go: another has to be picked, unless it's only still being checked. */
  function refuse(item: Item | undefined, reason: AttachError, attempt: number) {
    if (item && reason !== "slow") drop(item);
    setError(reason);
    setStopped(attempt);
  }

  /** The photos a save names, in order, each up; nothing of them when they're as buyers see them. Null when one couldn't
   * go, said under them. Throws what isn't about a photo. */
  async function toSend(attempt: number): Promise<{ photo_upload_ids?: string[] } | null> {
    if (!changed) return {};
    sending.current = true;
    try {
      const up: string[] = [];
      for (const item of items) {
        if (item.id !== null) {
          up.push(item.id);
          continue;
        }
        if (!item.file) continue;
        let sent;
        try {
          sent = await sendUpload(send, item.file, "product_photo", merchantId, progressOf(item.file.key));
        } catch (failed) {
          const failure = failureOf(failed);
          const param = failure.kind === "invalid" ? failure.param : null;
          if (param !== "content_type" && param !== "byte_size") throw failed;
          refuse(item, param === "content_type" ? "type" : "size", attempt);
          return null;
        }
        if (sent.kind !== "ready") {
          refuse(
            item,
            sent.kind === "gone" ? "again" : sent.kind === "slow" ? "slow" : (sent.reason ?? "unreadable"),
            attempt,
          );
          return null;
        }
        up.push(sent.uploadId);
      }
      return { photo_upload_ids: up };
    } finally {
      sending.current = false;
      if (closed.current) held.current.forEach(forgetPicked);
    }
  }

  const full = items.length >= MOST_OWN_PHOTOS;
  const view: OwnPhotosView = {
    photos: items.map((item) => ({
      key: item.key,
      uri: item.uri,
      onRemove: () => {
        touch();
        drop(item);
      },
    })),
    full,
    error,
    stopped,
    picking,
    onGallery: () => void pick("gallery"),
    onCamera: () => void pick("camera"),
  };

  return {
    view,
    toSend,
    /** A save would change what buyers see. */
    changed,
    picking,
    /** A save is on its way: what stopped the last one is no longer said. */
    leaves: () => {
      setError(null);
      setStopped(null);
    },
    /** More than a product takes: a colleague added one since. */
    tooMany: (attempt: number) => {
      if (items.length <= MOST_OWN_PHOTOS) return false;
      setError("tooMany");
      setStopped(attempt);
      return true;
    },
    /** The server's refusal of the `at`-th photo sent: it doesn't have it, or it's still being checked. */
    refusedAt: (at: number, reason: "again" | "slow", attempt: number) => {
      refuse(items[at], reason, attempt);
    },
    /** Saved, their copies on the phone go; or another product's page now. */
    clear: () => {
      turn.current += 1;
      held.current.forEach(forgetPicked);
      setAdded([]);
      setGone(new Set());
      setError(null);
      setStopped(null);
    },
  };
}
