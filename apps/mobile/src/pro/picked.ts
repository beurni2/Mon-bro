// Files picked on the phone for Espace Pro (docs/plans/stage-1-app-pro-documents.md; T14): the
// branch's façade photo, from the gallery or the camera (`expo-image-picker`), and a verification
// document, PDF, JPEG or PNG (`expo-document-picker`). Both pickers copy the file into the app's cache
// (`ImagePicker/`, `DocumentPicker/`); what's kept of a pick is that copy's address, its type, its
// exact size and the key of its upload, in the screen's memory only, never on the phone's storage.
// The type is the one the copy's first bytes say (a photo the picker re-encoded as JPEG is a JPEG,
// whatever type it reports), so the type the server is asked for is the bytes' own. A type the
// contract doesn't take, an empty file or one over 10 MB is refused before anything is sent, and its
// copy deleted. `forgetPicked` deletes a copy once its screen is done with it (sent, refused, removed,
// or the screen left); `purgePicked` deletes both folders, and every copy a picker gave since the app
// started, at sign-out and when the app starts. Only a picker's copies are ever deleted: a file
// elsewhere is the person's own. iOS keeps one more copy of a document, out of the app's reach
// (docs/LIMITATIONS.md, "A picked document's copy in iOS's temporary folder").
import { randomUUID } from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";

import { MAX_BYTES, type LocalFile, type UploadType } from "../api/uploads.ts";
import { inSession } from "../session/over.ts";

export type PickRefusal = "type" | "size" | "unreadable" | "camera";
export type PickResult =
  { kind: "picked"; file: LocalFile } | { kind: "cancelled" } | { kind: "refused"; reason: PickRefusal };

const FOLDERS = ["ImagePicker", "DocumentPicker"] as const;

const PHOTO_TYPES: readonly UploadType[] = ["image/jpeg", "image/png"];
const DOCUMENT_TYPES: readonly UploadType[] = ["image/jpeg", "image/png", "application/pdf"];

/** The type a file's first bytes say it is, of the three the contract takes; null for any other. */
export function sniffed(head: Uint8Array): UploadType | null {
  const starts = (...bytes: number[]) => bytes.every((byte, at) => head[at] === byte);
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  return null;
}

/** The copies the pickers gave since the app started, by address, in memory only. */
const given = new Set<string>();

/** A file's own address, decoded once more than the URI is (so an encoded "/" or "." counts), and
 * null when it isn't a plain file of the phone or climbs out of its folder. */
function pathOf(uri: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(uri);
  } catch {
    return null;
  }
  if (!path.startsWith("file://") || path.split("/").includes("..")) return null;
  return path;
}

/** Whether a copy is one of the pickers': one a picker gave since the app started, or one inside
 * their folders in the app's cache (compared decoded: in Expo Go the cache is inside the project's
 * own folder, whose name each module may encode its own way). */
export function isPickerCopy(uri: string): boolean {
  const path = pathOf(uri);
  if (path === null) return false;
  if (given.has(uri)) return true;
  const cache = (pathOf(Paths.cache.uri) ?? "").replace(/\/?$/, "/");
  return cache !== "/" && FOLDERS.some((folder) => path.startsWith(`${cache}${folder}/`));
}

/** Deletes a pick's copy, if it's a picker's; never throws. */
export function forgetPicked(file: Pick<LocalFile, "uri"> | null | undefined): void {
  if (!file || !isPickerCopy(file.uri)) return;
  given.delete(file.uri);
  try {
    const copy = new File(file.uri);
    if (copy.exists) copy.delete();
  } catch {
    // Already gone, or the system cleared the cache: nothing left to delete.
  }
}

/** Deletes every copy the pickers left: their folders in the app's cache, and any copy a picker
 * gave elsewhere since the app started. */
export function purgePicked(): void {
  for (const uri of [...given]) forgetPicked({ uri });
  for (const folder of FOLDERS) {
    try {
      const directory = new Directory(Paths.cache, folder);
      if (directory.exists) directory.delete();
    } catch {
      // Nothing there, or already deleted.
    }
  }
}

/** The first bytes of a copy; empty when it can't be read. */
function headOf(copy: File): Uint8Array {
  try {
    const handle = copy.open(FileMode.ReadOnly);
    try {
      return handle.readBytesSync(8);
    } finally {
      handle.close();
    }
  } catch {
    return new Uint8Array(0);
  }
}

function checked(uri: string, allowed: readonly UploadType[]): PickResult {
  if (pathOf(uri) === null) return { kind: "refused", reason: "unreadable" };
  given.add(uri);
  let size = 0;
  let head: Uint8Array = new Uint8Array(0);
  try {
    const copy = new File(uri);
    if (copy.exists) {
      size = copy.size;
      head = headOf(copy);
    }
  } catch {
    size = 0;
  }
  const type = sniffed(head);
  const refusal: PickRefusal | null =
    size <= 0 || head.length === 0
      ? "unreadable"
      : type === null || !allowed.includes(type)
        ? "type"
        : size > MAX_BYTES
          ? "size"
          : null;
  if (refusal !== null || type === null) {
    forgetPicked({ uri });
    return { kind: "refused", reason: refusal ?? "type" };
  }
  return { kind: "picked", file: { uri, type, size, key: randomUUID() } };
}

const PHOTO_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  allowsEditing: false,
  allowsMultipleSelection: false,
  exif: false,
  base64: false,
  // Re-encoded as JPEG (a HEIC photo on an iPhone included), and lighter on a weak connection.
  quality: 0.8,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

/** Deletes copies a picker just gave that nothing will use. */
function discard(copies: readonly { uri: string }[]): void {
  for (const one of copies) {
    given.add(one.uri);
    forgetPicked(one);
  }
}

/** The façade's photo, from the gallery or, once the person allows it, the camera. A copy given once the
 * session is over is deleted at once: its page is closed, and nobody else would (T14). */
export async function pickPhoto(source: "gallery" | "camera"): Promise<PickResult> {
  const still = inSession();
  if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { kind: "refused", reason: "camera" };
  }
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(PHOTO_OPTIONS)
      : await ImagePicker.launchImageLibraryAsync(PHOTO_OPTIONS);
  const [asset, ...more] = result.canceled ? [] : result.assets;
  if (!asset || !still()) {
    discard(result.assets ?? []);
    return { kind: "cancelled" };
  }
  discard(more);
  return checked(asset.uri, PHOTO_TYPES);
}

/** A verification document: a PDF or a photo of it, one file; deleted like a photo once the session is over. */
export async function pickDocument(): Promise<PickResult> {
  const still = inSession();
  const result = await DocumentPicker.getDocumentAsync({
    type: [...DOCUMENT_TYPES],
    copyToCacheDirectory: true,
    multiple: false,
  });
  const [asset, ...more] = result.canceled ? [] : result.assets;
  if (!asset || !still()) {
    discard(result.assets ?? []);
    return { kind: "cancelled" };
  }
  discard(more);
  return checked(asset.uri, DOCUMENT_TYPES);
}
