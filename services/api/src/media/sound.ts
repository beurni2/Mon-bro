// A shop's recording with its sound alone (ADR-092; T14; docs/plans/stage-6-shop-details.md): the AAC frames of
// what the phone recorded, in a new MPEG-4 file made here. Nothing of the phone's file is copied but those frames
// and the few bytes that say how to play them, so whatever else it carries (a place, a date, a name, a picture,
// boxes nobody knows) isn't in the copy, without a list of what to look for.
//
// The new file: `ftyp`, then `moov` with one track, then `mdat` with the frames one after the other. Its times are
// the frames' own, 1 024 samples each at the rate the decoder is told, and its dates are zero. An edit list isn't
// kept: a recorder's trims its first hundredth of a second, silent.

import { one, recordingIn, type Box } from "./mp4.ts";

/** The channels an AudioSpecificConfig states in `channelConfiguration` (1 or 2); a recorder writes no other. */
const CHANNELS = new Set([1, 2]);
/** More frames than this aren't a short recording's: 96 000 Hz for a minute is 5 625. */
const FRAME_LIMIT = 6_000;

const text = (value: string) => Uint8Array.from(value, (char) => char.charCodeAt(0));

function join(...parts: readonly Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  return joined;
}

/** Big-endian 32-bit words. */
function words(...values: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, place) => {
    view.setUint32(place * 4, value);
  });
  return bytes;
}

/** Big-endian 16-bit words. */
const halves = (...values: readonly number[]) => Uint8Array.from(values.flatMap((value) => [value >> 8, value & 0xff]));

const box = (type: string, ...parts: readonly Uint8Array[]) => {
  const payload = join(...parts);
  return join(words(payload.length + 8), text(type), payload);
};

/** A descriptor of `esds`: its tag, its size in one byte (all are under 128), its payload. */
const descriptor = (tag: number, ...parts: readonly Uint8Array[]) => {
  const payload = join(...parts);
  return join(Uint8Array.of(tag, payload.length), payload);
};

/** What the transformation matrix says of a sound: nothing turned or moved. */
const MATRIX = words(0x1_0000, 0, 0, 0, 0x1_0000, 0, 0, 0, 0x4000_0000);

/** Each frame's size, as `stsz` lists them, or null when they don't fit. */
function sizesOf(view: DataView, stsz: Box, frames: number): number[] | null {
  const same = view.getUint32(stsz.start + 4);
  const sizes = Array.from({ length: frames }, (_, i) => (same === 0 ? view.getUint32(stsz.start + 12 + i * 4) : same));
  return sizes.includes(0) ? null : sizes;
}

/** Where each chunk of frames starts, from `stco` or `co64`; null when they don't fit. */
function chunksOf(view: DataView, inStbl: readonly Box[]): number[] | null {
  const narrow = one(inStbl, "stco");
  const wide = one(inStbl, "co64");
  const listed = narrow ?? wide;
  if (listed === null || (narrow !== null && wide !== null) || listed.end - listed.start < 8) return null;
  const width = narrow === null ? 8 : 4;
  const count = view.getUint32(listed.start + 4);
  if (count * width > listed.end - listed.start - 8) return null;
  return Array.from({ length: count }, (_, i) => {
    const at = listed.start + 8 + i * width;
    // Past the largest safe number, it's past the file's end, and refused as such.
    return width === 4 ? view.getUint32(at) : Number(view.getBigUint64(at));
  });
}

/** How many frames each of `chunks` chunks holds, from `stsc`; null when its entries don't fit or don't go up. */
function perChunk(view: DataView, stsc: Box, chunks: number): number[] | null {
  if (stsc.end - stsc.start < 8) return null;
  const entries = view.getUint32(stsc.start + 4);
  if (entries === 0 || entries * 12 > stsc.end - stsc.start - 8) return null;
  const counts: number[] = [];
  for (let i = 0; i < entries; i++) {
    const at = stsc.start + 8 + i * 12;
    // The first chunk an entry speaks of, from 1; it goes on to the next entry's, or to the last chunk.
    if (view.getUint32(at) !== counts.length + 1 || view.getUint32(at + 8) !== 1) return null;
    const until = i + 1 < entries ? view.getUint32(at + 12) : chunks + 1;
    if (until <= counts.length + 1 || until > chunks + 1) return null;
    while (counts.length + 1 < until) counts.push(view.getUint32(at + 4));
  }
  return counts;
}

/** The track's frames, in order, each inside one of the file's `mdat` boxes; null when any isn't. */
function framesOf(bytes: Uint8Array, view: DataView, top: readonly Box[], inStbl: readonly Box[], frames: number) {
  const stsz = one(inStbl, "stsz");
  const stsc = one(inStbl, "stsc");
  const sizes = stsz === null ? null : sizesOf(view, stsz, frames);
  const chunks = sizes === null ? null : chunksOf(view, inStbl);
  const counts = chunks === null || stsc === null ? null : perChunk(view, stsc, chunks.length);
  if (sizes === null || chunks === null || counts === null) return null;
  const sounds = top.filter((found) => found.type === "mdat");
  const found: Uint8Array[] = [];
  for (const [chunk, start] of chunks.entries()) {
    const held = counts[chunk] ?? 0;
    if (held > sizes.length - found.length) return null;
    let at = start;
    for (let i = 0; i < held; i++) {
      const end = at + (sizes[found.length] ?? 0);
      if (!sounds.some((mdat) => at >= mdat.start && end <= mdat.end)) return null;
      found.push(bytes.subarray(at, end));
      at = end;
    }
  }
  // As many bytes as the file has, at most: frames read twice would make a larger file than was sent.
  const total = sizes.reduce((sum, size) => sum + size, 0);
  return found.length === sizes.length && total <= bytes.length ? found : null;
}

/** `channelConfiguration`, after the object type's 5 bits and the rate's 4 (or 28, the rate said in full). */
function channelsOf(config: Uint8Array): number {
  const bit = (at: number) => ((config[at >> 3] ?? 0) >> (7 - (at & 7))) & 1;
  const bits = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => bit(from + i)).reduce((a, b) => a * 2 + b, 0);
  return bits(bits(5, 4) === 15 ? 33 : 9, 4);
}

export interface Sound {
  /** The new file. */
  readonly bytes: Uint8Array;
  /** The recording's length in milliseconds, the longest its own file states or plays (./mp4.ts). */
  readonly ms: number;
}

/** The recording in `bytes` with its sound alone, or null when it isn't one AAC track in MPEG-4, of one or two channels. */
export function soundAlone(bytes: Uint8Array): Sound | null {
  const recording = recordingIn(bytes);
  if (recording === null || recording.track.frames > FRAME_LIMIT) return null;
  const { top, track, ms } = recording;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const channels = channelsOf(track.config);
  const frames = framesOf(bytes, view, top, track.inStbl, track.frames);
  // Two bytes say the type, the rate and the channels; a few more, HE-AAC's. A longer one isn't a recorder's.
  if (frames === null || !CHANNELS.has(channels) || track.config.length > 16) return null;

  const { rate } = track;
  const samples = frames.length * 1024;
  const esds = box(
    "esds",
    words(0),
    descriptor(
      0x03,
      Uint8Array.of(0, 1, 0),
      // MPEG-4 audio, a stream of sound; the buffer and the bit rates, which a player may leave out, as unknown.
      descriptor(0x04, Uint8Array.of(0x40, 0x15, 0, 0, 0), words(0, 0), descriptor(0x05, track.config)),
      descriptor(0x06, Uint8Array.of(0x02)),
    ),
  );
  const mp4a = box(
    "mp4a",
    halves(0, 0, 0, 1),
    words(0, 0),
    halves(channels, 16, 0, 0),
    // The rate in 16.16, zero past what it can say: a decoder reads the config's.
    words(rate > 0xffff ? 0 : rate * 0x1_0000),
    esds,
  );
  const moovWith = (firstFrame: number) =>
    box(
      "moov",
      box(
        "mvhd",
        words(0, 0, 0, rate, samples, 0x1_0000),
        halves(0x0100, 0),
        words(0, 0),
        MATRIX,
        words(0, 0, 0, 0, 0, 0, 2),
      ),
      box(
        "trak",
        // Enabled, in the movie; its first track, as long as the movie, at full volume.
        box("tkhd", words(3, 0, 0, 1, 0, samples, 0, 0), halves(0, 0, 0x0100, 0), MATRIX, words(0, 0)),
        box(
          "mdia",
          box("mdhd", words(0, 0, 0, rate, samples), halves(0x55c4, 0)),
          box("hdlr", words(0, 0), text("soun"), words(0, 0, 0), Uint8Array.of(0)),
          box(
            "minf",
            box("smhd", words(0, 0)),
            box("dinf", box("dref", words(0, 1), box("url ", words(1)))),
            box(
              "stbl",
              box("stsd", words(0, 1), mp4a),
              box("stts", words(0, 1, frames.length, 1024)),
              box("stsc", words(0, 1, 1, frames.length, 1)),
              box("stsz", words(0, 0, frames.length, ...frames.map((frame) => frame.length))),
              box("stco", words(0, 1, firstFrame)),
            ),
          ),
        ),
      ),
    );
  const ftyp = box("ftyp", text("M4A "), words(0), text("M4A isommp42"));
  // The frames start after both boxes and `mdat`'s own header, and `moov` is as long whatever it says of it.
  const start = ftyp.length + moovWith(0).length + 8;
  return { bytes: join(ftyp, moovWith(start), box("mdat", ...frames)), ms };
}
