// Files picked on the phone for Espace Pro (docs/plans/stage-1-app-pro-documents.md; T14): the
// branch's façade photo, from the gallery or the camera (`expo-image-picker`), and a verification
// document, PDF, JPEG or PNG (`expo-document-picker`). Both pickers copy the file into the app's cache
// (`ImagePicker/`, `DocumentPicker/`); what's kept of a pick is that copy's address, its type, its
// exact size and the key of its upload, in the screen's memory only, never on the phone's storage.
// A type the contract doesn't take, an empty file or one over 10 MB is refused before anything is
// sent, and its copy deleted. `forgetPicked` deletes a copy once its screen is done with it (sent,
// refused, removed, or the screen left); `purgePicked` deletes both folders at sign-out and when the
// app starts, so no document outlives the person's session on the phone. Only copies inside those two
// folders are ever deleted: a file elsewhere is the person's own.
import { randomUUID } from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";

import { MAX_BYTES, type LocalFile, type UploadType } from "../api/uploads.ts";

export type PickRefusal = "type" | "size" | "unreadable" | "camera";
export type PickResult =
  { kind: "picked"; file: LocalFile } | { kind: "cancelled" } | { kind: "refused"; reason: PickRefusal };

const FOLDERS = ["ImagePicker", "DocumentPicker"] as const;

const PHOTO_TYPES: readonly UploadType[] = ["image/jpeg", "image/png"];
const DOCUMENT_TYPES: readonly UploadType[] = ["image/jpeg", "image/png", "application/pdf"];

const EXTENSIONS: Readonly<Record<string, UploadType>> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  pdf: "application/pdf",
};

/** The picker's own type when it gives one, else the copy's extension; null when it isn't allowed. */
export function typeOf(
  mime: string | null | undefined,
  uri: string,
  allowed: readonly UploadType[],
): UploadType | null {
  const given = mime?.toLowerCase().split(";")[0]?.trim();
  const type =
    given !== undefined && given !== ""
      ? given === "image/jpg"
        ? "image/jpeg"
        : given
      : EXTENSIONS[/\.([a-z0-9]+)$/i.exec(uri)?.[1]?.toLowerCase() ?? ""];
  return allowed.find((one) => one === type) ?? null;
}

const decoded = (uri: string) => {
  try {
    return decodeURI(uri);
  } catch {
    return uri;
  }
};

/** Whether a copy is one of the pickers', inside the app's cache (compared decoded: in Expo Go the
 * cache is inside the project's own folder, whose name each module may encode its own way). */
export function isPickerCopy(uri: string): boolean {
  const path = decoded(uri);
  const cache = decoded(Paths.cache.uri).replace(/\/?$/, "/");
  return !path.includes("/../") && FOLDERS.some((folder) => path.startsWith(`${cache}${folder}/`));
}

/** Deletes a pick's copy, if it's a picker's; never throws. */
export function forgetPicked(file: Pick<LocalFile, "uri"> | null | undefined): void {
  if (!file || !isPickerCopy(file.uri)) return;
  try {
    const copy = new File(file.uri);
    if (copy.exists) copy.delete();
  } catch {
    // Already gone, or the system cleared the cache: nothing left to delete.
  }
}

/** Deletes every copy the pickers left in the app's cache. */
export function purgePicked(): void {
  for (const folder of FOLDERS) {
    try {
      const directory = new Directory(Paths.cache, folder);
      if (directory.exists) directory.delete();
    } catch {
      // Nothing there, or already deleted.
    }
  }
}

function checked(uri: string, mime: string | null | undefined, allowed: readonly UploadType[]): PickResult {
  const type = typeOf(mime, uri, allowed);
  let size: number;
  try {
    const copy = new File(uri);
    size = copy.exists ? copy.size : 0;
  } catch {
    size = 0;
  }
  const refusal: PickRefusal | null =
    type === null ? "type" : size <= 0 ? "unreadable" : size > MAX_BYTES ? "size" : null;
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

/** The façade's photo, from the gallery or, once the person allows it, the camera. */
export async function pickPhoto(source: "gallery" | "camera"): Promise<PickResult> {
  if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { kind: "refused", reason: "camera" };
  }
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(PHOTO_OPTIONS)
      : await ImagePicker.launchImageLibraryAsync(PHOTO_OPTIONS);
  const [asset, ...more] = result.canceled ? [] : result.assets;
  for (const extra of more) forgetPicked(extra);
  if (!asset) return { kind: "cancelled" };
  return checked(asset.uri, asset.mimeType, PHOTO_TYPES);
}

/** A verification document: a PDF or a photo of it, one file. */
export async function pickDocument(): Promise<PickResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [...DOCUMENT_TYPES],
    copyToCacheDirectory: true,
    multiple: false,
  });
  const [asset, ...more] = result.canceled ? [] : result.assets;
  for (const extra of more) forgetPicked(extra);
  if (!asset) return { kind: "cancelled" };
  return checked(asset.uri, asset.mimeType, DOCUMENT_TYPES);
}
