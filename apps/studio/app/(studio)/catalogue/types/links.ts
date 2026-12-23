// The addresses of the shop types' pages (./page.tsx, ./[id]/page.tsx, ./[id]/modifier/page.tsx).
export const TYPES = "/catalogue/types";

export const typeHref = (typeId: string) => `${TYPES}/${encodeURIComponent(typeId)}`;

/** A type's form, with the words its family search was given. */
export const editTypeHref = (typeId: string, words: string | null = null) =>
  `${typeHref(typeId)}/modifier${words === null ? "" : `?${new URLSearchParams({ famille: words }).toString()}`}`;
