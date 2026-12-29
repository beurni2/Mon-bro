// A recording's length, from its MPEG-4 container (docs/plans/stage-2a-voice.md section 4; ADR-049, ADR-060;
// FQ60), with no new dependency: what `expo-audio` records in Expo Go (`.m4a`, AAC in MPEG-4: Android's
// `mpeg4`, iOS's `MPEG4AAC`). The file must start with its `ftyp` box, hold one `moov` box, no fragments
// (`moof`, `mvex`), and one audio track (`trak` > `mdia` > `hdlr` of type `soun`) whose one sample
// description is AAC (`mp4a` with an `esds` naming MPEG-4 audio, object type 2, 5 or 29, at a sampling rate
// from 7 350 to 96 000 Hz) and whose sample tables (`stts`, `stsz`) agree on one or more frames.
//
// Its length is the longest of: the movie's (`mvhd`) and the track's (`mdhd`) stated durations, the track's
// sample times (`stts`), and its frames as a decoder plays them (each AAC frame 1 024 samples at the rate
// the `esds` states, which a decoder follows whatever the headers say), each rounded up to the millisecond.
// So a file can't pass a longer recording as shorter by understating one of them: a decoder reads the
// frames `stsz` lists, and those are counted. Any box that runs past its parent, a box too small for its
// header, two of a box read here, or anything else above missing: not one (`null`). Nothing reads the audio.
// `recordingIn` gives the track itself with its length, for the copy that keeps the sound alone (./sound.ts).

/** More boxes than this, among those read (eight levels at most: `moov` > … > `esds`), aren't a recording's. */
const BOX_LIMIT = 10_000;

/** An AAC frame's samples (ISO/IEC 14496-3: 1 024, or 960, which this counts as 1 024, longer). */
const FRAME_SAMPLES = 1024n;

/** `samplingFrequencyIndex`'s rates (ISO/IEC 14496-3, 1.6.3.4); 15 states one in 24 bits. */
const RATES = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8_000, 7_350];
const LOWEST_RATE = 7_350;
const HIGHEST_RATE = 96_000;

/** AAC LC, SBR and PS (HE-AAC): each frame 1 024 samples at the rate first stated. */
const AAC_TYPES = new Set([2, 5, 29]);

/** MPEG-4 audio in an `esds`'s DecoderConfigDescriptor (ISO/IEC 14496-1, `objectTypeIndication`). */
const MPEG4_AUDIO = 0x40;

export interface Box {
  readonly type: string;
  /** The payload's first byte and the box's end, in the file. */
  readonly start: number;
  readonly end: number;
}

const typeAt = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

/** The boxes between `start` and `end`, or null when one runs past `end` or is too small for its header. */
function boxesIn(bytes: Uint8Array, view: DataView, start: number, end: number, count: { n: number }): Box[] | null {
  const boxes: Box[] = [];
  let at = start;
  while (at < end) {
    if (end - at < 8 || ++count.n > BOX_LIMIT) return null;
    let size = view.getUint32(at);
    const type = typeAt(bytes, at + 4);
    let header = 8;
    if (size === 1) {
      if (end - at < 16) return null;
      const large = view.getBigUint64(at + 8);
      if (large > BigInt(end - at)) return null;
      size = Number(large);
      header = 16;
    } else if (size === 0) {
      size = end - at;
    }
    if (size < header || size > end - at) return null;
    boxes.push({ type, start: at + header, end: at + size });
    at += size;
  }
  return boxes;
}

/** An AAC track as its file describes it: what a decoder needs to play it, and where its frames are listed. */
export interface AacTrack {
  /** The rate its frames play at, 1 024 samples each. */
  readonly rate: number;
  /** Its AudioSpecificConfig, as the file has it. */
  readonly config: Uint8Array;
  /** Its frames, as `stsz` counts them. */
  readonly frames: number;
  /** What `stbl` holds: `stsz`, and where the frames are. */
  readonly inStbl: readonly Box[];
}

export interface Recording {
  /** Its length in milliseconds, as above; at most the largest safe number. */
  readonly ms: number;
  /** The file's own boxes. */
  readonly top: readonly Box[];
  readonly track: AacTrack;
}

/** The one box of `type` among `boxes`; null when there's none or more than one. */
export function one(boxes: readonly Box[], type: string): Box | null {
  const found = boxes.filter((box) => box.type === type);
  return found.length === 1 ? (found[0] ?? null) : null;
}

/** A full box's `version`, then its `timescale` and `duration` (`mvhd`, `mdhd`); duration null when unknown. */
function timesOf(view: DataView, box: Box): { timescale: bigint; duration: bigint | null } | null {
  const version = box.end - box.start >= 1 ? view.getUint8(box.start) : -1;
  const at = box.start + 4;
  let timescale: number;
  let duration: bigint | null;
  if (version === 0) {
    if (box.end - at < 16) return null;
    timescale = view.getUint32(at + 8);
    const short = view.getUint32(at + 12);
    duration = short === 0xffff_ffff ? null : BigInt(short);
  } else if (version === 1) {
    if (box.end - at < 28) return null;
    timescale = view.getUint32(at + 16);
    const long = view.getBigUint64(at + 20);
    duration = long === 0xffff_ffff_ffff_ffffn ? null : long;
  } else {
    return null;
  }
  return timescale === 0 ? null : { timescale: BigInt(timescale), duration };
}

/** `units` over `perSecond`, in milliseconds rounded up. */
const msOf = (units: bigint, perSecond: bigint) => (units * 1000n + perSecond - 1n) / perSecond;

/** A descriptor's tag, then its size in one to four bytes of seven bits (ISO/IEC 14496-1, 8.3.3). */
function descriptorAt(view: DataView, at: number, end: number): { tag: number; start: number; end: number } | null {
  if (end - at < 2) return null;
  const tag = view.getUint8(at);
  let size = 0;
  let next = at + 1;
  for (let read = 0; ; read++) {
    if (read === 4 || next >= end) return null;
    const byte = view.getUint8(next++);
    size = size * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) break;
  }
  return size > end - next ? null : { tag, start: next, end: next + size };
}

/** The descriptor of `tag` among those from `at` to `end`, or null. */
function descriptorIn(view: DataView, tag: number, at: number, end: number) {
  while (at < end) {
    const found = descriptorAt(view, at, end);
    if (found === null) return null;
    if (found.tag === tag) return found;
    at = found.end;
  }
  return null;
}

/** How a decoder is told to play an AAC track: its rate, and its AudioSpecificConfig, where the rate is said. */
type Decoding = Pick<AacTrack, "rate" | "config">;

/**
 * How a decoder plays an `esds`'s AAC frames: its ES_Descriptor > DecoderConfigDescriptor (MPEG-4 audio) >
 * DecoderSpecificInfo, the AudioSpecificConfig's object type (2, 5 or 29) and first rate.
 */
function aacDecoding(bytes: Uint8Array, view: DataView, esds: Box): Decoding | null {
  // A full box: version and flags, then the ES_Descriptor.
  const es = descriptorAt(view, esds.start + 4, esds.end);
  if (es?.tag !== 0x03 || es.end - es.start < 3) return null;
  const flags = view.getUint8(es.start + 2);
  let at = es.start + 3;
  if ((flags & 0x80) !== 0) at += 2;
  if ((flags & 0x40) !== 0) {
    if (at >= es.end) return null;
    at += 1 + view.getUint8(at);
  }
  if ((flags & 0x20) !== 0) at += 2;
  if (at > es.end) return null;
  const config = descriptorIn(view, 0x04, at, es.end);
  if (config === null || config.end - config.start < 13 || view.getUint8(config.start) !== MPEG4_AUDIO) return null;
  const specific = descriptorIn(view, 0x05, config.start + 13, config.end);
  if (specific === null) return null;
  // The AudioSpecificConfig's bits: 5 for the object type (31: 6 more, plus 32), 4 for the rate's index (15:
  // the rate in 24 more).
  let bit = 0;
  const bits = (n: number): number | null => {
    let value = 0;
    for (let i = 0; i < n; i++, bit++) {
      const byteAt = specific.start + (bit >> 3);
      if (byteAt >= specific.end) return null;
      value = value * 2 + ((view.getUint8(byteAt) >> (7 - (bit & 7))) & 1);
    }
    return value;
  };
  let type = bits(5);
  if (type === 31) {
    const more = bits(6);
    type = more === null ? null : 32 + more;
  }
  if (type === null || !AAC_TYPES.has(type)) return null;
  const index = bits(4);
  const rate = index === 15 ? bits(24) : index === null ? null : (RATES[index] ?? null);
  if (rate === null || rate < LOWEST_RATE || rate > HIGHEST_RATE) return null;
  return { rate, config: bytes.subarray(specific.start, specific.end) };
}

/** An `mp4a` sample entry's child boxes: after its 8 bytes, then a sound description of version 0, 1 or 2. */
function mp4aChildren(bytes: Uint8Array, view: DataView, mp4a: Box, count: { n: number }): Box[] | null {
  if (mp4a.end - mp4a.start < 28) return null;
  const skip = [28, 44, 64][view.getUint16(mp4a.start + 8)];
  if (skip === undefined || mp4a.end - mp4a.start < skip) return null;
  return boxesIn(bytes, view, mp4a.start + skip, mp4a.end, count);
}

/** How the audio track plays, from `stsd`'s one entry, `mp4a` > `esds` (or > `wave` > `esds`, QuickTime's). */
function decodingOf(bytes: Uint8Array, view: DataView, stsd: Box, count: { n: number }): Decoding | null {
  // A full box: version and flags, then the number of entries, then the entries as boxes.
  if (stsd.end - stsd.start < 8 || view.getUint32(stsd.start + 4) !== 1) return null;
  const entries = boxesIn(bytes, view, stsd.start + 8, stsd.end, count);
  const entry = entries?.length === 1 ? entries[0] : undefined;
  if (entry?.type !== "mp4a") return null;
  const inMp4a = mp4aChildren(bytes, view, entry, count);
  if (inMp4a === null) return null;
  let esds = one(inMp4a, "esds");
  const wave = one(inMp4a, "wave");
  if (esds === null && wave !== null) {
    const inWave = boxesIn(bytes, view, wave.start, wave.end, count);
    esds = inWave === null ? null : one(inWave, "esds");
  }
  return esds === null ? null : aacDecoding(bytes, view, esds);
}

/** `stts`'s samples and their total time in the track's units; null when its entries don't fit. */
function sampleTimes(view: DataView, stts: Box): { samples: bigint; units: bigint } | null {
  if (stts.end - stts.start < 8) return null;
  const entries = view.getUint32(stts.start + 4);
  if (entries * 8 > stts.end - stts.start - 8) return null;
  let samples = 0n;
  let units = 0n;
  for (let i = 0; i < entries; i++) {
    const at = stts.start + 8 + i * 8;
    const n = BigInt(view.getUint32(at));
    samples += n;
    units += n * BigInt(view.getUint32(at + 4));
  }
  return { samples, units };
}

/** `stsz`'s number of samples; null when its sizes, listed one by one, don't fit. */
function sampleCount(view: DataView, stsz: Box): bigint | null {
  if (stsz.end - stsz.start < 12) return null;
  const size = view.getUint32(stsz.start + 4);
  const samples = view.getUint32(stsz.start + 8);
  if (size === 0 && samples * 4 > stsz.end - stsz.start - 12) return null;
  return BigInt(samples);
}

/** The audio track and its lengths in milliseconds, as above, or null when it isn't one AAC track's. */
function trackOf(
  bytes: Uint8Array,
  view: DataView,
  inMdia: readonly Box[],
  count: { n: number },
): { readonly lengths: readonly bigint[]; readonly track: AacTrack } | null {
  const mdhd = one(inMdia, "mdhd");
  const minf = one(inMdia, "minf");
  if (mdhd === null || minf === null) return null;
  const times = timesOf(view, mdhd);
  const inMinf = boxesIn(bytes, view, minf.start, minf.end, count);
  const stbl = inMinf === null ? null : one(inMinf, "stbl");
  const inStbl = times === null || stbl === null ? null : boxesIn(bytes, view, stbl.start, stbl.end, count);
  if (times === null || inStbl === null) return null;
  const stsd = one(inStbl, "stsd");
  const stts = one(inStbl, "stts");
  const stsz = one(inStbl, "stsz");
  if (stsd === null || stts === null || stsz === null) return null;
  const decoding = decodingOf(bytes, view, stsd, count);
  const timed = sampleTimes(view, stts);
  const frames = sampleCount(view, stsz);
  if (decoding === null || timed === null || frames === null || frames === 0n || timed.samples !== frames) return null;
  const lengths = [msOf(timed.units, times.timescale), msOf(frames * FRAME_SAMPLES, BigInt(decoding.rate))];
  if (times.duration !== null) lengths.push(msOf(times.duration, times.timescale));
  return { lengths, track: { ...decoding, frames: Number(frames), inStbl } };
}

/** The recording's length in milliseconds, or null when it isn't one (above); at most the largest safe number. */
export function mp4LengthMs(bytes: Uint8Array): number | null {
  return recordingIn(bytes)?.ms ?? null;
}

/** The recording a file holds, or null when it isn't one (above). */
export function recordingIn(bytes: Uint8Array): Recording | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = { n: 0 };
  const top = boxesIn(bytes, view, 0, bytes.length, count);
  if (top === null || top[0]?.type !== "ftyp" || top.some((box) => box.type === "moof")) return null;
  const moov = one(top, "moov");
  const inMoov = moov === null ? null : boxesIn(bytes, view, moov.start, moov.end, count);
  if (inMoov === null || inMoov.some((box) => box.type === "mvex")) return null;
  const lengths: bigint[] = [];
  if (inMoov.some((box) => box.type === "mvhd")) {
    const mvhd = one(inMoov, "mvhd");
    const movie = mvhd === null ? null : timesOf(view, mvhd);
    if (movie === null) return null;
    if (movie.duration !== null) lengths.push(msOf(movie.duration, movie.timescale));
  }
  let found: AacTrack | null = null;
  for (const trak of inMoov.filter((box) => box.type === "trak")) {
    const inTrak = boxesIn(bytes, view, trak.start, trak.end, count);
    if (inTrak === null) return null;
    const mdia = one(inTrak, "mdia");
    const inMdia = mdia === null ? null : boxesIn(bytes, view, mdia.start, mdia.end, count);
    if (inMdia === null) return null;
    const hdlr = one(inMdia, "hdlr");
    // `hdlr`: version and flags, then a word, then the handler's type.
    if (hdlr === null || hdlr.end - hdlr.start < 12) return null;
    if (typeAt(bytes, hdlr.start + 8) !== "soun") continue;
    const sound = trackOf(bytes, view, inMdia, count);
    if (sound === null || found !== null) return null;
    found = sound.track;
    lengths.push(...sound.lengths);
  }
  if (found === null) return null;
  const longest = lengths.reduce((a, b) => (a > b ? a : b));
  const ms = longest > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(longest);
  return { ms, top, track: found };
}
