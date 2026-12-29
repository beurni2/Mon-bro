// The project's storage origin (src/config.ts storageOrigin), the one Studio's CSP names: the URLs the API signs or
// publishes there, and nothing else of Supabase (T14, T15). src/photos.test.ts tests it.

/**
 * A URL kept only when it's under the storage origin and the path the contract gives it: the public
 * derivatives under `/storage/v1/object/public/`, an upload under `/storage/v1/object/upload/sign/`. Anything else, or no storage origin, is none:
 * the CSP would refuse it, and Studio sends nothing elsewhere (T14, T15).
 */
export function underStorage(value: unknown, storage: string | null, path: string): string | null {
  if (storage === null || typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.origin !== storage || url.username !== "" || url.password !== "") return null;
  return url.pathname.startsWith(path) ? url.href : null;
}

export const PUBLIC_PATH = "/storage/v1/object/public/";
/** A private file's address, signed for one reader. */
export const SIGNED_PATH = "/storage/v1/object/sign/";
export const UPLOAD_PATH = "/storage/v1/object/upload/sign/";
