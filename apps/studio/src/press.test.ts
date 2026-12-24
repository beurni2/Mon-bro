// The press a form is sent by (src/command.ts; T54): Studio's page marks each one and sends it again as it
// was when the connection drops, so the command it makes keeps one key, whatever the first send became.
import { describe, expect, it } from "vitest";

import { digestOf, keyFor, PRESS, pressOf, secondOf, unansweredAfter, type CommandKey, type Press } from "./command.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
/** Version 4, the one the browser makes too. */
const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const KEY = "0b8f8f6e-3c9d-4c0e-9a51-0d2f6f1f7c11";
const EARLIER = "6d1e2f3a-4b5c-4d6e-8f70-819203a4b5c6";
const first: Press = { key: KEY, again: false };
const again: Press = { key: KEY, again: true };

const formOf = (fields: Readonly<Record<string, string>>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
};

describe("a form's press", () => {
  it("is what the page marked, its first send and the same one sent again", () => {
    expect(pressOf(formOf({ [PRESS.key]: KEY }))).toEqual(first);
    expect(pressOf(formOf({ [PRESS.key]: KEY, [PRESS.again]: "1" }))).toEqual(again);
  });

  it("is a new one for a form that holds none, or marked with anything but a key", () => {
    for (const form of [
      null,
      formOf({}),
      formOf({ [PRESS.key]: "key-1" }),
      formOf({ [PRESS.key]: KEY.toUpperCase() }),
    ]) {
      const press = pressOf(form);
      expect(press.key).toMatch(UUID);
      expect(press.key).not.toBe(KEY);
      expect(press.again).toBe(false);
    }
  });

  it("takes a key made of the form's own and the changed body where the form holds none, the same each time it's sent (T54)", async () => {
    const current = { key: KEY, sentFor: await digestOf({ reason: "Avant" }) };
    const digest = await digestOf({ reason: "Après" });
    const once = await keyFor(current, digest, pressOf(formOf({})));
    expect(once.key).toMatch(V4);
    expect(once.key).not.toBe(KEY);
    expect(once.sentFor).toBe(digest);
    expect(await keyFor(current, digest, pressOf(formOf({})))).toEqual(once);
    // Other words, or another form, make another.
    const other = await digestOf({ reason: "Ensuite" });
    expect((await keyFor(current, other, pressOf(formOf({})))).key).not.toBe(once.key);
    expect((await keyFor({ ...current, key: secondOf(first).key }, digest, pressOf(formOf({})))).key).not.toBe(
      once.key,
    );
    // The form's own key while the words are the same; the press's where it holds one.
    expect((await keyFor(current, current.sentFor, pressOf(formOf({})))).key).toBe(KEY);
    expect((await keyFor({ ...current, key: secondOf(first).key }, digest, first)).key).toBe(KEY);
  });

  it("never takes a key already sent with other words, when they're changed and changed back (T54)", async () => {
    const digests = await Promise.all(["A", "B", "C", "B", "C", "A"].map(async (reason) => digestOf({ reason })));
    const keys: string[] = [];
    let current: CommandKey = { key: KEY, sentFor: null };
    for (const digest of digests) {
      current = await keyFor(current, digest, pressOf(formOf({})));
      keys.push(current.key);
    }
    expect(keys[0]).toBe(KEY);
    expect(new Set(keys).size).toBe(digests.length);
  });

  it("gives its second command a key of its own, the same each time it's sent", () => {
    const second = secondOf(again);
    expect(second.key).toMatch(UUID);
    expect(second.key).not.toBe(KEY);
    expect(second).toEqual({ ...secondOf(first), again: true });
    // A press made here says so of both its commands: a key for changed words is then the form's own.
    expect(secondOf(pressOf(formOf({}))).made).toBe(true);
    expect(secondOf(first).made).toBeUndefined();
  });
});

describe("a command's key, sent again", () => {
  it("is the press's when the form holds none, or once its words changed, and so the same when it's sent again", async () => {
    const digest = await digestOf({ reason: "Motif" });
    for (const press of [first, again]) {
      expect(await keyFor(undefined, digest, press)).toEqual({ key: KEY, sentFor: digest });
      expect((await keyFor({ key: EARLIER, sentFor: await digestOf({ reason: "Autre" }) }, digest, press)).key).toBe(
        KEY,
      );
      expect((await keyFor({ key: EARLIER, sentFor: digest }, digest, press)).key).toBe(EARLIER);
    }
  });

  it("was in doubt before it's answered: settled by its own answer, kept by a refusal of the role or a throttle", () => {
    expect(unansweredAfter(undefined, KEY, true, again)).toBeUndefined();
    expect(unansweredAfter(undefined, KEY, null, again)).toBe(KEY);
    expect(unansweredAfter(undefined, KEY, null, first)).toBeUndefined();
    expect(unansweredAfter(undefined, KEY, false, again)).toBe(KEY);
    // Another attempt in doubt before it stays so, whatever answers this one.
    expect(unansweredAfter(EARLIER, KEY, true, again)).toBe("*");
  });
});
