// A recording's length from its MPEG-4 container (./mp4.ts; docs/plans/stage-2a-voice.md section 4; T70;
// FQ60): the longest of what the movie and its audio track state, the track's sample times and its frames
// as a decoder plays them, rounded up; a file that isn't one AAC recording in MPEG-4, or whose boxes don't
// fit together, has none.
import { describe, expect, it } from "vitest";
import { mp4LengthMs } from "./mp4.ts";
import { ENCODED_M4A, PLANTED_PDF, plainM4a, plainPng } from "./testing.ts";

/** Where the payload of the first box of `type` starts in `bytes`. */
function payloadOf(bytes: Uint8Array, type: string): number {
  const code = new TextEncoder().encode(type);
  for (let at = 4; at + 4 <= bytes.length; at += 1) {
    if (code.every((byte, i) => bytes[at + i] === byte)) return at + 4;
  }
  throw new Error(`no ${type} box`);
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const join = (...parts: Uint8Array[]) => {
  const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
};

/** A copy of `file` with every `mvhd`, `mdhd` and `stts` time understated to one unit. */
function understated(file: Uint8Array): Uint8Array {
  const copy = file.slice();
  const data = view(copy);
  for (const type of ["mvhd", "mdhd"]) data.setUint32(payloadOf(copy, type) + 16, 1);
  const stts = payloadOf(copy, "stts");
  for (let entry = 0; entry < data.getUint32(stts + 4); entry++) data.setUint32(stts + 8 + entry * 8 + 4, 1);
  return copy;
}

describe("mp4LengthMs", () => {
  it("reads a recording's length from 32-bit and 64-bit headers, wherever its moov box is", () => {
    expect(mp4LengthMs(plainM4a({ ms: 3000 }))).toBe(3000);
    expect(mp4LengthMs(plainM4a({ ms: 29_999, version: 1 }))).toBe(29_999);
    expect(mp4LengthMs(plainM4a({ ms: 12_000, moovLast: true }))).toBe(12_000);
  });

  it("reads a real encoder's file as a decoder plays it: its 17 frames, the priming the edit list trims too", () => {
    // 17 frames of 1 024 samples at 16 000 Hz: 1 088 ms, where its headers state 1 000.
    expect(mp4LengthMs(ENCODED_M4A)).toBe(1088);
    expect(mp4LengthMs(understated(ENCODED_M4A))).toBe(1088);
  });

  it("takes the longest of the movie's and the audio track's lengths, so neither can understate one", () => {
    expect(mp4LengthMs(plainM4a({ movieMs: 1000, trackMs: 31_000 }))).toBe(31_000);
    expect(mp4LengthMs(plainM4a({ movieMs: 31_000, trackMs: 1000 }))).toBe(31_000);
    expect(mp4LengthMs(plainM4a({ movieMs: null, trackMs: 4000 }))).toBe(4000);
    expect(mp4LengthMs(plainM4a({ movieMs: "unknown", trackMs: 4000 }))).toBe(4000);
    expect(mp4LengthMs(plainM4a({ movieMs: 5000, trackMs: "unknown" }))).toBe(5000);
    expect(mp4LengthMs(plainM4a({ movieMs: 5000, trackMs: "unknown", version: 1 }))).toBe(5000);
  });

  it("counts the frames a decoder plays, at the rate the esds states, whatever the headers and sample times say", () => {
    // Every stated time one unit: the 1 407 frames at 48 000 Hz still last 30 016 ms.
    expect(mp4LengthMs(understated(plainM4a({ ms: 1000, frames: 1407 })))).toBe(30_016);
    // Headers of 5 s over 3 000 frames: 64 s.
    expect(mp4LengthMs(plainM4a({ ms: 5000, frames: 3000 }))).toBe(64_000);
    // The same 140 frames at 8 000 Hz, where the headers count 48 000 a second: 17 920 ms.
    expect(mp4LengthMs(plainM4a({ ms: 3000, rate: 8000 }))).toBe(17_920);
    // The table's lowest rate; then one outside it, stated in 24 bits, within AAC's: read as stated.
    expect(mp4LengthMs(plainM4a({ ms: 3000, rate: 7_350 }))).toBe(19_505);
    expect(mp4LengthMs(plainM4a({ ms: 1000, frames: 100, rate: 25_600 }))).toBe(4000);
    // One frame at least: a millisecond stated is a frame's 22.
    expect(mp4LengthMs(plainM4a({ ms: 1 }))).toBe(22);
    // Every header's length unknown: the sample times and the frames give it.
    expect(mp4LengthMs(plainM4a({ movieMs: "unknown", trackMs: "unknown" }))).toBe(3000);
  });

  it("rounds a length up to the millisecond", () => {
    const file = plainM4a({ ms: 1000 });
    // mdhd v0: version and flags, creation, modification, timescale (48 000), then duration.
    view(file).setUint32(payloadOf(file, "mdhd") + 16, 48_001);
    expect(mp4LengthMs(file)).toBe(1001);
  });

  it("states a huge 64-bit length as the largest safe number, never a smaller one", () => {
    const file = plainM4a({ ms: 1000, version: 1, movieMs: null });
    const mdhd = payloadOf(file, "mdhd");
    view(file).setUint32(mdhd + 20, 1);
    view(file).setBigUint64(mdhd + 24, 2n ** 62n);
    expect(mp4LengthMs(file)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("has no length for a fragmented file, two moov boxes, two audio tracks or none", () => {
    expect(mp4LengthMs(plainM4a({ fragmented: true }))).toBeNull();
    expect(mp4LengthMs(plainM4a({ fragmented: true, moovLast: true }))).toBeNull();
    expect(mp4LengthMs(plainM4a({ moovs: 2 }))).toBeNull();
    expect(mp4LengthMs(plainM4a({ tracks: 2 }))).toBeNull();
    expect(mp4LengthMs(plainM4a({ handler: "vide" }))).toBeNull();
  });

  it("has no length for audio that isn't AAC: another sample entry, MP3 in MPEG-4, another object type, a rate past AAC's", () => {
    expect(mp4LengthMs(plainM4a({ codec: "Opus" }))).toBeNull();
    expect(mp4LengthMs(plainM4a({ indication: 0x6b }))).toBeNull();
    expect(mp4LengthMs(plainM4a({ objectType: 1 }))).toBeNull();
    expect(mp4LengthMs(plainM4a({ rate: 100_000 }))).toBeNull();
    expect(mp4LengthMs(plainM4a({ rate: 7_000 }))).toBeNull();
    // HE-AAC (SBR, PS) plays its frames at the core rate it states first.
    expect(mp4LengthMs(plainM4a({ objectType: 5 }))).toBe(3000);
    expect(mp4LengthMs(plainM4a({ objectType: 29 }))).toBe(3000);
  });

  it("has no length when the sample tables list no frame or disagree, or a box read here comes twice", () => {
    expect(mp4LengthMs(plainM4a({ frames: 0 }))).toBeNull();
    const disagree = plainM4a({ frames: 140 });
    // stsz: version and flags, the one size, then the number of samples.
    view(disagree).setUint32(payloadOf(disagree, "stsz") + 8, 141);
    expect(mp4LengthMs(disagree)).toBeNull();
    const twice = plainM4a();
    // A second mdhd where the track's hdlr was: two of a box read here.
    twice.set(new TextEncoder().encode("mdhd"), payloadOf(twice, "hdlr") - 4);
    expect(mp4LengthMs(twice)).toBeNull();
  });

  it("has no length for a file that isn't MPEG-4", async () => {
    expect(mp4LengthMs(new Uint8Array(0))).toBeNull();
    expect(mp4LengthMs(PLANTED_PDF)).toBeNull();
    expect(mp4LengthMs(await plainPng(4, 4))).toBeNull();
    expect(mp4LengthMs(new TextEncoder().encode("Un téléviseur de 43 pouces"))).toBeNull();
    // A moov box with no ftyp first.
    const file = plainM4a();
    expect(mp4LengthMs(file.subarray(payloadOf(file, "moov") - 8))).toBeNull();
  });

  it("has no length when a box runs past its parent, is too small for its header, or the file is cut", () => {
    const file = plainM4a({ moovLast: true });
    expect(mp4LengthMs(file.subarray(0, file.length - 1))).toBeNull();
    const tooSmall = plainM4a();
    view(tooSmall).setUint32(payloadOf(tooSmall, "mdat") - 8, 4);
    expect(mp4LengthMs(tooSmall)).toBeNull();
    const pastParent = plainM4a();
    const trak = payloadOf(pastParent, "trak") - 8;
    view(pastParent).setUint32(trak, view(pastParent).getUint32(trak) + 8);
    expect(mp4LengthMs(pastParent)).toBeNull();
    const descriptor = plainM4a();
    // esds: version and flags, then the ES_Descriptor's tag and its size, made to run past the box.
    view(descriptor).setUint8(payloadOf(descriptor, "esds") + 5, 0x7f);
    expect(mp4LengthMs(descriptor)).toBeNull();
  });

  it("has no length for a timescale of zero or an unknown header version", () => {
    const zero = plainM4a();
    view(zero).setUint32(payloadOf(zero, "mdhd") + 12, 0);
    expect(mp4LengthMs(zero)).toBeNull();
    const version = plainM4a();
    view(version).setUint8(payloadOf(version, "mvhd"), 2);
    expect(mp4LengthMs(version)).toBeNull();
  });

  it("reads 64-bit box sizes and a last box that runs to the file's end", () => {
    const file = plainM4a({ ms: 7000 });
    const mdat = payloadOf(file, "mdat") - 8;
    const audio = file.subarray(mdat + 8);
    const large = new Uint8Array(16);
    view(large).setUint32(0, 1);
    large.set(new TextEncoder().encode("mdat"), 4);
    view(large).setBigUint64(8, BigInt(16 + audio.length));
    expect(mp4LengthMs(join(file.subarray(0, mdat), large, audio))).toBe(7000);
    const toEnd = file.slice();
    view(toEnd).setUint32(mdat, 0);
    expect(mp4LengthMs(toEnd)).toBe(7000);
    view(large).setBigUint64(8, BigInt(17 + audio.length));
    expect(mp4LengthMs(join(file.subarray(0, mdat), large, audio))).toBeNull();
  });

  it("reads a file that sits inside a larger buffer, as Storage may hand it over", () => {
    const file = plainM4a({ ms: 2500 });
    const pool = new Uint8Array(file.length + 13);
    pool.set(file, 13);
    expect(mp4LengthMs(pool.subarray(13))).toBe(2500);
  });

  it("stops reading past ten thousand boxes", () => {
    const file = plainM4a({ ms: 2000 });
    const free = new Uint8Array(8);
    view(free).setUint32(0, 8);
    free.set(new TextEncoder().encode("free"), 4);
    // The file's own 19 boxes, then these.
    expect(mp4LengthMs(join(file, ...new Array<Uint8Array>(9_981).fill(free)))).toBe(2000);
    expect(mp4LengthMs(join(file, ...new Array<Uint8Array>(9_982).fill(free)))).toBeNull();
  });
});
