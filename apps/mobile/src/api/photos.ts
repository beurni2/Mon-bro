// A private photo as a page shows it (the contract's PrivatePhoto; T14): a request's reference photo, an
// offer's photos of the actual item. Its two addresses are signed for this reader and last an hour at most:
// `small`, 640 pixels a side at most, for the page, and `url`, the whole photo, for the person who opens it
// (T52, ux §22). They're in memory only, never in the phone's copy of the answers. What's done with them:
// src/ui/PrivatePhoto.tsx.
export type PrivatePhoto = {
  id: string;
  small: string;
  url: string;
  /** When the answer it's in was given, by the server's clock: one that couldn't be loaded is tried again
   * with the next. */
  read: string;
};

type PhotoBody = { id: string; url: string; small_url?: string | undefined };

/** A photo sent before small copies were made answers with the whole one for both. */
export const privatePhoto = ({ id, url, small_url }: PhotoBody, read: string): PrivatePhoto => ({
  id,
  small: small_url ?? url,
  url,
  read,
});
