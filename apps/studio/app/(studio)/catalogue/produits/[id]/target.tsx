// What the steps on a product of the catalog need of it (./flow.tsx, ./publication.tsx), and what each
// of their forms sends: the entry and the version the page read.
import type { EntryKind } from "../../../../../src/entries.ts";

export type Act = (form: FormData) => void;

/** What the steps need of the product as the page read it. */
export interface ProductRecord {
  readonly id: string;
  /** The version the page read (`If-Match`). */
  readonly version: number;
  readonly kind: EntryKind;
  readonly title: string;
  readonly category: string;
  readonly generic: boolean;
  readonly archived: boolean;
  /** The number of its draft, and of its published version, when it has one. */
  readonly draft: number | null;
  readonly published: number | null;
  /** Its latest version has no photo to show, which a publication asks for. */
  readonly needsPhoto: boolean;
  /** Whether Le Prix du Jour follows it; null for a product that is never compared, or not yet. */
  readonly followed: boolean | null;
}

/** The fields every form sends: the entry and the version the page read. */
export function Target({ record }: { readonly record: Pick<ProductRecord, "id" | "version"> }) {
  return (
    <>
      <input type="hidden" name="entry" value={record.id} />
      <input type="hidden" name="version" value={String(record.version)} />
    </>
  );
}
