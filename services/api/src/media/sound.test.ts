// A shop's recording with its sound alone (./sound.ts; ADR-092; T14): the same frames, in a file made here that
// holds nothing else of the phone's; and no copy of a file whose tables point outside its sound.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mp4LengthMs, recordingIn } from "./mp4.ts";
import { soundAlone } from "./sound.ts";
import { ENCODED_M4A, PLANTED_PDF, plainM4a } from "./testing.ts";

const ascii = (value: string) => new TextEncoder().encode(value);
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Where `needle` first is in `bytes`, or -1. */
const placeOf = (bytes: Uint8Array, needle: Uint8Array | string) =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).indexOf(needle);
const payloadOf = (bytes: Uint8Array, type: string) => {
  const at = placeOf(bytes, type);
  if (at === -1) throw new Error(`no ${type} box`);
  return at + 4;
};

/** A file with `box` put in its `moov`, at the end; every size and place in it made right again. */
function planted(file: Uint8Array, box: Uint8Array): Uint8Array {
  const moov = payloadOf(file, "moov") - 8;
  const end = moov + view(file).getUint32(moov);
  const out = new Uint8Array(file.length + box.length);
  out.set(file.subarray(0, end));
  out.set(box, end);
  out.set(file.subarray(end), end + box.length);
  view(out).setUint32(moov, end - moov + box.length);
  // `moov` before the sound: the sound moved by as much.
  if (moov < payloadOf(file, "mdat")) {
    const stco = payloadOf(out, "stco") + 8;
    view(out).setUint32(stco, view(out).getUint32(stco) + box.length);
  }
  return out;
}

function boxOf(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.length);
  view(out).setUint32(0, out.length);
  out.set(ascii(type), 4);
  out.set(payload, 8);
  return out;
}

const made = (file: Uint8Array) => {
  const sound = soundAlone(file);
  if (sound === null) throw new Error("no copy");
  return sound;
};

const joined = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));
const words = (...values: number[]) =>
  joined(...values.map((value) => Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value)));

/** A box and all in it, with each table `tables` names written anew. */
function rewritten(bytes: Uint8Array, tables: Readonly<Record<string, Uint8Array>>): Uint8Array {
  const out: Uint8Array[] = [];
  for (let at = 0; at < bytes.length;) {
    const size = view(bytes).getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const payload = bytes.subarray(at + 8, at + size);
    const table = tables[type];
    const holds = ["moov", "trak", "mdia", "minf", "stbl"].includes(type);
    out.push(table ?? boxOf(type, holds ? rewritten(payload, tables) : payload));
    at += size;
  }
  return joined(...out);
}

/**
 * The real encoder's file as a phone that writes as it records lays it out: its 17 frames in chunks of 5, 5 and 7, other
 * bytes between them, each chunk's place in 32 bits, or in 64 (`co64`).
 */
function inChunks(wide: boolean): Uint8Array {
  const sound = soundOf(ENCODED_M4A);
  const sizes = Array.from({ length: 17 }, (_, i) =>
    view(ENCODED_M4A).getUint32(payloadOf(ENCODED_M4A, "stsz") + 12 + i * 4),
  );
  const upTo = (frames: number) => sizes.slice(0, frames).reduce((sum, size) => sum + size, 0);
  const between = ascii("+22670000001");
  const chunks = [sound.subarray(0, upTo(5)), sound.subarray(upTo(5), upTo(10)), sound.subarray(upTo(10), upTo(17))];
  const mdat = boxOf("mdat", joined(...chunks.flatMap((chunk) => [between, chunk])));
  const ftyp = ENCODED_M4A.subarray(0, view(ENCODED_M4A).getUint32(0));
  let at = ftyp.length + 8;
  const places = chunks.map((chunk) => {
    const start = at + between.length;
    at = start + chunk.length;
    return start;
  });
  const moov = ENCODED_M4A.subarray(payloadOf(ENCODED_M4A, "moov") - 8);
  return joined(
    ftyp,
    mdat,
    rewritten(moov.subarray(0, view(moov).getUint32(0)), {
      stsc: boxOf("stsc", words(0, 2, 1, 5, 1, 3, 7, 1)),
      stco: wide
        ? boxOf("co64", words(0, 3, ...places.flatMap((place) => [0, place])))
        : boxOf("stco", words(0, 3, ...places)),
    }),
  );
}

/** The frames a file plays, one after the other. */
const soundOf = (bytes: Uint8Array) => {
  const mdat = payloadOf(bytes, "mdat");
  return bytes.subarray(mdat, mdat - 8 + view(bytes).getUint32(mdat - 8));
};

describe("soundAlone", () => {
  it("keeps a real encoder's frames, byte for byte, and how long they play", () => {
    const copy = made(ENCODED_M4A);
    expect(copy.ms).toBe(1088);
    expect(mp4LengthMs(copy.bytes)).toBe(1088);
    expect(Buffer.compare(soundOf(copy.bytes), soundOf(ENCODED_M4A))).toBe(0);
    expect(recordingIn(copy.bytes)?.track.config).toEqual(recordingIn(ENCODED_M4A)?.track.config);
    // The file FFmpeg 6.1.1 decoded to the same 34 816 bytes of sound as the first (its edit list aside).
    expect(createHash("sha256").update(copy.bytes).digest("hex")).toBe(
      "0cb73fb9b652059f531fbdd96e8967c792a4724efff056d24e52115ad33414dd",
    );
  });

  it("gathers a sound written in several chunks, wherever they are, and leaves what's between them", () => {
    for (const wide of [false, true]) {
      const file = inChunks(wide);
      expect(placeOf(file, "+22670000001")).toBeGreaterThan(0);
      expect(made(file).bytes).toEqual(made(ENCODED_M4A).bytes);
    }
  });

  it("holds nothing the phone wrote beside the sound: a place, a date, a name, a box nobody knows", () => {
    const place = boxOf("udta", boxOf("©xyz", ascii("+12.3714-001.5197/")));
    const model = boxOf("meta", ascii("com.example.model Boutique A"));
    const unknown = boxOf("zzzz", ascii("+22670000001"));
    for (const [file, planted_] of [
      [planted(ENCODED_M4A, place), "+12.3714"],
      [planted(plainM4a({ ms: 3000 }), model), "Boutique"],
      [planted(plainM4a({ ms: 3000, moovLast: true }), unknown), "+22670000001"],
    ] as const) {
      expect(placeOf(file, planted_)).toBeGreaterThan(0);
      const copy = made(file);
      expect(placeOf(copy.bytes, planted_)).toBe(-1);
      for (const type of ["udta", "meta", "zzzz", "free", "edts", "sgpd"]) expect(placeOf(copy.bytes, type)).toBe(-1);
    }
    // Dates in the movie's, the track's and the sound's headers.
    const dated = plainM4a({ ms: 3000 });
    for (const type of ["mvhd", "tkhd", "mdhd"]) view(dated).setUint32(payloadOf(dated, type) + 4, 0xdead_beef);
    const date = Uint8Array.of(0xde, 0xad, 0xbe, 0xef);
    expect(placeOf(dated, date)).toBeGreaterThan(0);
    expect(placeOf(made(dated).bytes, date)).toBe(-1);
  });

  it("makes the same copy of a copy, and of the same sound laid out otherwise", () => {
    const first = made(plainM4a({ ms: 3000 }));
    expect(made(first.bytes).bytes).toEqual(first.bytes);
    expect(made(plainM4a({ ms: 3000, moovLast: true })).bytes).toEqual(first.bytes);
  });

  it("copies nothing from outside the file's sound, whatever its tables say", () => {
    const at = (file: Uint8Array, type: string, offset: number, value: number) => {
      const copy = file.slice();
      view(copy).setUint32(payloadOf(copy, type) + offset, value);
      return copy;
    };
    const file = plainM4a({ ms: 3000 });
    expect(soundAlone(file)).not.toBeNull();
    const start = view(file).getUint32(payloadOf(file, "stco") + 8);
    // A chunk that starts before the sound, one byte too far, or past the file.
    for (const place of [0, start - 1, start + 1, 0xffff_fff0])
      expect(soundAlone(at(file, "stco", 8, place))).toBeNull();
    // A frame larger than the sound left, or of nothing.
    expect(soundAlone(at(file, "stsz", 4, 2))).toBeNull();
    expect(soundAlone(at(ENCODED_M4A, "stsz", 12, 0))).toBeNull();
    // A chunk of more frames than there are, or fewer; an entry for a chunk that isn't there, or for none.
    const frames = view(file).getUint32(payloadOf(file, "stsz") + 8);
    for (const held of [frames + 1, frames - 1, 0]) expect(soundAlone(at(file, "stsc", 12, held))).toBeNull();
    expect(soundAlone(at(file, "stsc", 8, 2))).toBeNull();
    expect(soundAlone(at(file, "stsc", 4, 0))).toBeNull();
    // Another sample description than the one read.
    expect(soundAlone(at(file, "stsc", 16, 2))).toBeNull();
  });

  it("makes none of what isn't a recording, or is far too long", () => {
    expect(soundAlone(PLANTED_PDF)).toBeNull();
    expect(soundAlone(new Uint8Array(0))).toBeNull();
    expect(soundAlone(plainM4a({ fragmented: true }))).toBeNull();
    expect(soundAlone(plainM4a({ ms: 1000, frames: 6000, audioBytes: 6000 }))).not.toBeNull();
    expect(soundAlone(plainM4a({ ms: 1000, frames: 6001, audioBytes: 6001 }))).toBeNull();
  });
});
