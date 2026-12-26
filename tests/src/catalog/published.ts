// Published catalog entries made through Studio's own routes, for the tests of what reads them
// (search, brands, shop types; docs/plans/stage-2-catalog.md section 4): a category with a published
// schema, a family or a variant created as a draft with `dev`'s placeholder, then published, each
// command as the admin's, with the fake clock moved on a second before each.
import { randomBytes, randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { Kit, Json } from "../identity/kit.ts";
import { call, type Places } from "../geography/places.ts";

/** The schema the tests' categories publish: a required screen size, an optional Wi-Fi. */
export const ATTRIBUTES = [
  {
    type: "number",
    key: "ecran_pouces",
    label: "Écran",
    required: true,
    on_card: true,
    comparison: "at_least",
    unit: "pouces",
  },
  { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: true, comparison: "equal" },
];

export const size = (value: number) => ({ type: "number", key: "ecran_pouces", value });

/** A word of letters alone (ten from a to p after `start`), new each time, that no other test's entry holds. */
export const word = (start: string) =>
  `${start}${randomBytes(5)
    .toString("hex")
    .replace(/./gu, (digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)))}`;

export class Catalog {
  readonly #kit: Kit;
  readonly #places: Places;
  readonly #admin: () => { access: string; id: string };

  constructor(kit: Kit, places: Places, admin: () => { access: string; id: string }) {
    this.#kit = kit;
    this.#places = places;
    this.#admin = admin;
  }

  /** A category (offered unless `active` is false), under `parent` if given, with `attributes` published as version 1. */
  async category(name: string, parent?: string, active = true, attributes = ATTRIBUTES): Promise<string> {
    const made = await this.#places.category(active, parent, name);
    const by = this.#admin().id;
    await this.#kit.sql`
      INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
      VALUES (${made.id}, 1, 'draft', ${this.#kit.sql.json(attributes)}, now(), ${by})`;
    await this.#kit.sql`
      UPDATE app.category_schema SET state = 'published', published_at = now(), published_by = ${by}
      WHERE category_id = ${made.id} AND number = 1`;
    return made.id;
  }

  /** A Studio command as the admin, a second after the last. */
  send(
    method: "GET" | "POST" | "PUT" | "PATCH",
    url: string,
    payload?: Json,
    headers: Record<string, string> = {},
  ): Promise<LightMyRequestResponse> {
    this.#kit.clock.advance(1_000);
    return call(this.#kit, method, url, this.#admin().access, {
      ...(payload === undefined ? {} : { payload }),
      headers,
    });
  }

  async #made(url: string, payload: Json): Promise<Json> {
    const answer = await this.send("POST", url, payload, { "idempotency-key": randomUUID() });
    if (answer.statusCode !== 201) throw new Error(`published: ${url} answered ${answer.body}`);
    return answer.json<Json>();
  }

  /** A family's draft in `categoryId`. */
  familyDraft(categoryId: string, title: string, overrides: Json = {}): Promise<Json> {
    return this.#made("/v1/studio/catalog-families", {
      category_id: categoryId,
      title,
      attributes: [size(43)],
      required_attribute_keys: ["ecran_pouces"],
      aliases: [],
      image: { source: "placeholder" },
      ...overrides,
    });
  }

  /** An exact variant's draft in `familyId` (a generic one when `overrides` says so). */
  variantDraft(familyId: string, title: string, overrides: Json = {}): Promise<Json> {
    return this.#made("/v1/studio/catalog-variants", {
      family_id: familyId,
      title,
      brand: "Écranor",
      model: `EX ${word("m")}`,
      generic: false,
      pack: { count: 1 },
      attributes: [size(43)],
      conditions: ["new"],
      aliases: [],
      image: { source: "placeholder" },
      ...overrides,
    });
  }

  /** Publishes the entry's draft as read; the entry as Studio reads it after. */
  async publish(entry: Json, notDuplicates: string[] = []): Promise<Json> {
    const draft = entry["draft"] as Json;
    const answer = await this.send(
      "POST",
      `/v1/studio/catalog-entries/${entry["id"] as string}/publications`,
      {
        draft_number: draft["number"] as number,
        ...(notDuplicates.length > 0 ? { not_duplicate_ids: notDuplicates } : {}),
      },
      { "idempotency-key": randomUUID(), "if-match": `"${String(entry["version"])}"` },
    );
    if (answer.statusCode !== 201) throw new Error(`published: publishing answered ${answer.body}`);
    return answer.json<Json>();
  }

  /** A published family. */
  async family(categoryId: string, title: string, overrides: Json = {}): Promise<Json> {
    return this.publish(await this.familyDraft(categoryId, title, overrides));
  }

  /** A published variant. */
  async variant(familyId: string, title: string, overrides: Json = {}): Promise<Json> {
    return this.publish(await this.variantDraft(familyId, title, overrides));
  }

  /** Saves the entry's next draft with `change`; the entry after. */
  async save(entry: Json, change: Json): Promise<Json> {
    const answer = await this.send("PUT", `/v1/studio/catalog-entries/${entry["id"] as string}/draft`, change, {
      "if-match": `"${String(entry["version"])}"`,
    });
    if (answer.statusCode !== 200) throw new Error(`published: saving answered ${answer.body}`);
    return answer.json<Json>();
  }

  /** Archives a published entry through its preview. */
  async archive(id: string): Promise<void> {
    const preview = await this.send("POST", "/v1/studio/catalog-archive-previews", { entry_id: id });
    if (preview.statusCode !== 200) throw new Error(`published: the archive preview answered ${preview.body}`);
    const answer = await this.send(
      "POST",
      "/v1/studio/catalog-archives",
      { preview_id: preview.json<Json>()["preview_id"] as string, reason: "Retiré du catalogue" },
      { "idempotency-key": randomUUID() },
    );
    if (answer.statusCode !== 201) throw new Error(`published: archiving answered ${answer.body}`);
  }
}
