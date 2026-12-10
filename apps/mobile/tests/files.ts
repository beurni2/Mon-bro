// The phone's files and pickers for the tests (tests/setup.ts mocks them): a picked photo or
// document is a copy in the app's cache, by address and size, which the next picker call gives.
const FileSystem = jest.requireMock<{ __files: Map<string, { size: number; head: number[] }> }>("expo-file-system");
const ImagePicker = jest.requireMock<{ __queue: unknown[]; __camera: { granted: boolean } }>("expo-image-picker");
const DocumentPicker = jest.requireMock<{ __queue: unknown[] }>("expo-document-picker");

export const CACHE = "file:///data/app/cache/";

/** The first bytes of a file of each kind, as its name's extension says: what src/pro/picked.ts
 * reads its type from. */
export const HEADS = {
  jpg: [0xff, 0xd8, 0xff, 0xe0],
  jpeg: [0xff, 0xd8, 0xff, 0xe0],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37],
  heic: [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70],
  gif: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
} satisfies Record<string, number[]>;
const byExtension: Readonly<Record<string, number[]>> = HEADS;
const headFor = (name: string) => byExtension[/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ""] ?? [];

export function resetFiles(): void {
  FileSystem.__files.clear();
  ImagePicker.__queue.length = 0;
  DocumentPicker.__queue.length = 0;
  ImagePicker.__camera.granted = true;
}

/** The next photo the gallery or the camera gives: its copy in the picker's folder. */
export function nextPhoto({
  name = "facade.jpg",
  size = 240_000,
  mimeType = "image/jpeg",
  head = headFor(name),
  at = `${CACHE}ImagePicker/${name}`,
}: { name?: string; size?: number; mimeType?: string; head?: number[]; at?: string } = {}): string {
  const uri = at;
  FileSystem.__files.set(uri, { size, head });
  ImagePicker.__queue.push({ canceled: false, assets: [{ uri, mimeType, fileSize: size, width: 1200, height: 900 }] });
  return uri;
}

/** The next document the files picker gives. */
export function nextDocument({
  name = "piece.pdf",
  size = 180_000,
  mimeType = "application/pdf",
  head = headFor(name),
}: { name?: string; size?: number; mimeType?: string; head?: number[] } = {}): string {
  const uri = `${CACHE}DocumentPicker/${name}`;
  FileSystem.__files.set(uri, { size, head });
  DocumentPicker.__queue.push({ canceled: false, assets: [{ uri, name, size, mimeType }] });
  return uri;
}

export const refuseCamera = () => {
  ImagePicker.__camera.granted = false;
};

/** The copies still in the app's cache. */
export const filesLeft = () => [...FileSystem.__files.keys()];
export const putFile = (uri: string, size: number, head: number[] = headFor(uri)) => {
  FileSystem.__files.set(uri, { size, head });
};
/** A copy gone from the cache (the system cleared it, say). */
export const loseFile = (uri: string) => {
  FileSystem.__files.delete(uri);
};
