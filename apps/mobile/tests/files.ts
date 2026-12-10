// The phone's files and pickers for the tests (tests/setup.ts mocks them): a picked photo or
// document is a copy in the app's cache, by address and size, which the next picker call gives.
const FileSystem = jest.requireMock<{ __files: Map<string, number> }>("expo-file-system");
const ImagePicker = jest.requireMock<{ __queue: unknown[]; __camera: { granted: boolean } }>("expo-image-picker");
const DocumentPicker = jest.requireMock<{ __queue: unknown[] }>("expo-document-picker");

export const CACHE = "file:///data/app/cache/";

export function resetFiles(): void {
  FileSystem.__files.clear();
  ImagePicker.__queue.length = 0;
  DocumentPicker.__queue.length = 0;
  ImagePicker.__camera.granted = true;
}

/** The next photo the gallery or the camera gives: its copy in the picker's folder. */
export function nextPhoto({ name = "facade.jpg", size = 240_000, mimeType = "image/jpeg" } = {}): string {
  const uri = `${CACHE}ImagePicker/${name}`;
  FileSystem.__files.set(uri, size);
  ImagePicker.__queue.push({ canceled: false, assets: [{ uri, mimeType, fileSize: size, width: 1200, height: 900 }] });
  return uri;
}

/** The next document the files picker gives. */
export function nextDocument({ name = "piece.pdf", size = 180_000, mimeType = "application/pdf" } = {}): string {
  const uri = `${CACHE}DocumentPicker/${name}`;
  FileSystem.__files.set(uri, size);
  DocumentPicker.__queue.push({ canceled: false, assets: [{ uri, name, size, mimeType }] });
  return uri;
}

export const refuseCamera = () => {
  ImagePicker.__camera.granted = false;
};

/** The copies still in the app's cache. */
export const filesLeft = () => [...FileSystem.__files.keys()];
export const putFile = (uri: string, size: number) => {
  FileSystem.__files.set(uri, size);
};
