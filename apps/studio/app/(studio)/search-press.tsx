// The button of a search the page sends by itself (./use-live-search.ts): what Enter presses in its field.
// Out of sight, so neither the Tab key nor a screen reader stops at it, until a search fails and is to
// send again.
import type { ComponentProps } from "react";

export function SearchPress({
  shown,
  className = "",
  ...button
}: ComponentProps<"button"> & {
  /** The search failed: it's seen, to send it again. */
  readonly shown: boolean;
}) {
  return <button type="submit" className={shown ? className : `${className} search-press`} {...button} />;
}
