// The form's text as the server actions read it (./form.ts).
import { describe, expect, it } from "vitest";

import { cleanReason, REASON_MAX } from "./command.ts";
import { field } from "./form.ts";

const form = (values: Readonly<Record<string, string>>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.append(name, value);
  return data;
};

describe("a form's text field", () => {
  it("reads each line break as the field showed it, one LF", () => {
    expect(field(form({ reason: "Marque absente.\r\nPhoto floue.\r\n\r\nÀ refaire." }), "reason")).toBe(
      "Marque absente.\nPhoto floue.\n\nÀ refaire.",
    );
  });

  it("counts a reason over several lines as it was typed: 500 characters fit, 501 don't", () => {
    const typed = `${"x".repeat(249)}\n${"y".repeat(250)}`;
    expect(typed).toHaveLength(REASON_MAX);
    const posted = typed.replaceAll("\n", "\r\n");
    expect(cleanReason(field(form({ reason: posted }), "reason"))).toBe(typed);
    expect(cleanReason(field(form({ reason: `${posted}z` }), "reason"))).toBeNull();
  });

  it("is empty for a field the form doesn't have, or a file in its place", () => {
    expect(field(form({}), "reason")).toBe("");
    const data = new FormData();
    data.append("reason", new Blob(["x"]), "x.txt");
    expect(field(data, "reason")).toBe("");
  });
});
