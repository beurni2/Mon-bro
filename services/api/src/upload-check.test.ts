// A private photo's small copy (T52), beside tests/src/uploads/worker.test.ts, which runs the whole job.
import { describe, expect, it } from "vitest";
import { plantedPhoto } from "./media/testing.ts";
import { smallOf } from "./upload-check.ts";

describe("a private photo's small copy", () => {
  it("is made at 640 pixels, and is none, never an error, when it can't be: the photo itself is good", async () => {
    expect(await smallOf(await plantedPhoto(1280, 960, "jpeg"))).toMatchObject({ width: 640, height: 480 });
    expect(await smallOf(new Uint8Array([0xff, 0xd8, 0xff]))).toBeUndefined();
  });
});
