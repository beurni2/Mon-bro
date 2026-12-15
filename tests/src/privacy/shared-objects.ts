// The fake Storage's objects, shared by the privacy matrix's parts (./matrix-part.ts) through a directory
// the run makes for them (./parts-setup.ts). Each part runs in its own process with its own world and its
// own fake Storage, but Studio's queues list every world's rows: a part signing a read URL for another
// world's photo must find that world's object, as Storage would. Each object is a file named by its
// `<bucket>/<path>`, holding its bytes and headers; this process's own objects are kept in memory too.
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { StoredObject } from "@monbro/api/testing";

export class SharedObjects extends Map<string, StoredObject> {
  readonly #directory: string;

  constructor(directory: string) {
    super();
    this.#directory = directory;
  }

  #file(name: string): string {
    return join(this.#directory, encodeURIComponent(name));
  }

  override set(name: string, object: StoredObject): this {
    super.set(name, object);
    const stored = { ...object, bytes: Buffer.from(object.bytes).toString("base64") };
    writeFileSync(this.#file(name), JSON.stringify(stored));
    return this;
  }

  override has(name: string): boolean {
    return super.has(name) || existsSync(this.#file(name));
  }

  override get(name: string): StoredObject | undefined {
    const own = super.get(name);
    if (own !== undefined || !existsSync(this.#file(name))) return own;
    const stored = JSON.parse(readFileSync(this.#file(name), "utf8")) as Omit<StoredObject, "bytes"> & {
      bytes: string;
    };
    return { ...stored, bytes: new Uint8Array(Buffer.from(stored.bytes, "base64")) };
  }

  override delete(name: string): boolean {
    const had = this.has(name);
    super.delete(name);
    if (existsSync(this.#file(name))) unlinkSync(this.#file(name));
    return had;
  }
}
