// openapi.json as text: the document from `document.ts`, two-space indented, with a final newline.
// JSON has no comments, so the document's own description says it's generated (ADR-005).
import { buildDocument } from "./document.ts";

export function renderOpenApi(): string {
  return `${JSON.stringify(buildDocument(), null, 2)}\n`;
}
