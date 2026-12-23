// A posted form's text, as Studio's server actions read it. A browser sends each line break of a field
// as CR LF, whatever was typed (HTML's form-data encoding): read as it comes, a reason of 500 characters
// over two lines is 501, refused as too long, and the API keeps, and a shop receives, a character nobody
// typed. A line break reads here as the field shows it, one LF.

/** `text` with its line breaks as a field holds them. */
const lineBreaks = (text: string): string => text.replace(/\r\n?/gu, "\n");

/** The form's text field `name`, or "" when the form has none. */
export function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? lineBreaks(value) : "";
}
