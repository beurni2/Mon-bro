// Planted files for the worker's tests (T14; docs/plans/stage-1-uploads.md section 2): images that
// carry a camera, an author, a location and XMP, each a text the tests look for in the checked copy;
// a PDF; and the metadata `sharp` reads back from a file. Exported only through `@monbro/api/testing`.
import sharp from "sharp";

/** The planted texts: none may survive the check of an image. */
export const PLANTED_TEXTS = ["PlantedCamera", "PlantedCopyright", "PlantedXmpAuthor", "PlantedPngCamera"] as const;

const XMP =
  '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
  '<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>PlantedXmpAuthor</dc:creator>' +
  "</rdf:Description></rdf:RDF></x:xmpmeta>";

/** A 40-by-20 JPEG with a camera, an author, a location, XMP, and EXIF orientation 6 (turn 90° to view). */
export async function plantedJpeg(): Promise<Uint8Array> {
  const data = await sharp({ create: { width: 40, height: 20, channels: 3, background: { r: 200, g: 50, b: 50 } } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExif({
      IFD0: { Make: "PlantedCamera", Copyright: "PlantedCopyright" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 22/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "1/1 31/1 0/1" },
    })
    .withXmp(XMP)
    .toBuffer();
  return new Uint8Array(data);
}

/**
 * A `width` by `height` photograph as `format`, one colour (`background`), with a camera, an author, a
 * location and XMP: a catalog photograph as Studio might upload it (ADR-046).
 */
export async function plantedPhoto(
  width: number,
  height: number,
  format: "jpeg" | "png" | "webp",
  background: { r: number; g: number; b: number; alpha?: number } = { r: 30, g: 120, b: 60 },
): Promise<Uint8Array> {
  const made = sharp({ create: { width, height, channels: 4, background: { alpha: 1, ...background } } });
  const typed = format === "jpeg" ? made.jpeg() : format === "png" ? made.png() : made.webp({ lossless: true });
  const data = await typed
    .withExif({
      IFD0: { Make: "PlantedCamera", Copyright: "PlantedCopyright" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 22/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "1/1 31/1 0/1" },
    })
    .withXmp(XMP)
    .toBuffer();
  return new Uint8Array(data);
}

/** A PNG with a camera in its EXIF. */
export async function plantedPng(width = 10, height = 10): Promise<Uint8Array> {
  const data = await sharp({ create: { width, height, channels: 4, background: "#00ff00" } })
    .png()
    .withMetadata({})
    .withExif({ IFD0: { Make: "PlantedPngCamera" } })
    .toBuffer();
  return new Uint8Array(data);
}

/** A small whole PDF, with an author of its own (a PDF is kept as it came). */
export const PLANTED_PDF = new TextEncoder().encode(
  "%PDF-1.7\n1 0 obj << /Author (Planted) >> endobj\ntrailer << >>\n%%EOF\n",
);

/** An image of `width` by `height` pixels of one colour: small to send, many pixels to decode. */
export async function plainPng(width: number, height: number): Promise<Uint8Array> {
  return new Uint8Array(
    await sharp({ create: { width, height, channels: 3, background: "#ffffff" } })
      .png()
      .toBuffer(),
  );
}

/** What `sharp` reads back from a file: its format, size, and whether any metadata block is left. */
export async function imageFacts(bytes: Uint8Array): Promise<{
  format: string | undefined;
  width: number | undefined;
  height: number | undefined;
  exif: boolean;
  xmp: boolean;
  icc: boolean;
  iptc: boolean;
  orientation: number | undefined;
}> {
  const metadata = await sharp(bytes).metadata();
  return {
    format: metadata.format,
    width: metadata.width,
    height: metadata.height,
    exif: metadata.exif !== undefined,
    xmp: metadata.xmp !== undefined,
    icc: metadata.icc !== undefined,
    iptc: metadata.iptc !== undefined,
    orientation: metadata.orientation,
  };
}

/** What a planted recording's MPEG-4 file states (docs/plans/stage-2a-voice.md section 9). */
export interface M4aOptions {
  /** The length the headers and the sample times state, in milliseconds (default 3 000). */
  readonly ms?: number;
  /** The movie's own length (`mvhd`) when it differs: null leaves `mvhd` out, "unknown" states all ones. */
  readonly movieMs?: number | null | "unknown";
  /** The audio track's own length (`mdhd`) when it differs; "unknown" states all ones. */
  readonly trackMs?: number | "unknown";
  /**
   * The AAC frames `stsz` lists, each 1 024 samples at `rate`, when they differ from what `ms` takes (by
   * default, as many as fit in `ms` at 48 000 Hz, at least one); `stts` then gives each 1 024 units.
   */
  readonly frames?: number;
  /** The AAC rate the `esds` states, which a decoder plays at (default 48 000; another than the table's: explicit). */
  readonly rate?: number;
  /** The AudioSpecificConfig's object type (default 2, AAC LC). */
  readonly objectType?: number;
  /** The `esds`'s `objectTypeIndication` (default 0x40, MPEG-4 audio; 0x6b is MP3). */
  readonly indication?: number;
  /** The sample description's type (default `mp4a`). */
  readonly codec?: string;
  /** The headers' version: 0 (32-bit durations, default) or 1 (64-bit). */
  readonly version?: 0 | 1;
  /** The `moov` box after the audio (`mdat`), as a recorder that writes its header last. */
  readonly moovLast?: boolean;
  /** The track's handler: `soun` (default), or another (`vide`), and then the file has no audio track. */
  readonly handler?: string;
  /** Bytes of (silent) audio data in `mdat` (default 64, or one for each frame when there are more). */
  readonly audioBytes?: number;
  /** A fragmented file: `mvex` in `moov`, then a `moof` before `mdat`. */
  readonly fragmented?: boolean;
  /** How many times `moov` is written (default 1). */
  readonly moovs?: number;
  /** How many audio tracks `moov` holds (default 1). */
  readonly tracks?: number;
}

const ascii = (text: string) => new TextEncoder().encode(text);

/** One box: its size, its type, then its payload. */
function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const size = 8 + parts.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(size);
  new DataView(bytes.buffer).setUint32(0, size);
  bytes.set(ascii(type), 4);
  let at = 8;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

/** Big-endian 32-bit words. */
function words(...values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, place) => {
    view.setUint32(place * 4, value);
  });
  return bytes;
}

/** A full box's version, flags and times (`mvhd`, `mdhd`), then `tail` zero bytes. */
function timed(version: 0 | 1, timescale: number, units: bigint | null, tail: number): Uint8Array {
  const wide = version === 1;
  const bytes = new Uint8Array(4 + (wide ? 28 : 16) + tail);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, version);
  if (wide) {
    view.setUint32(20, timescale);
    view.setBigUint64(24, units ?? 0xffff_ffff_ffff_ffffn);
  } else {
    view.setUint32(12, timescale);
    view.setUint32(16, units === null ? 0xffff_ffff : Number(units));
  }
  return bytes;
}

const unitsOf = (ms: number | "unknown", timescale: number) =>
  ms === "unknown" ? null : (BigInt(ms) * BigInt(timescale)) / 1000n;

/** A descriptor: its tag, its size in one byte, then its payload. */
const descriptor = (tag: number, ...parts: Uint8Array[]) => {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  return Uint8Array.of(tag, size, ...parts.flatMap((part) => [...part]));
};

/** An AudioSpecificConfig: the object type, the rate's index (15: then the rate in 24 bits), one channel. */
function audioConfig(objectType: number, rate: number): Uint8Array {
  const index = [
    96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8_000, 7_350,
  ].indexOf(rate);
  const fields: [number, number][] =
    index === -1
      ? [
          [objectType, 5],
          [15, 4],
          [rate, 24],
          [1, 4],
        ]
      : [
          [objectType, 5],
          [index, 4],
          [1, 4],
        ];
  let bits = "";
  for (const [value, width] of fields) bits += value.toString(2).padStart(width, "0");
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, "0");
  return Uint8Array.from({ length: bits.length / 8 }, (_, place) => parseInt(bits.slice(place * 8, place * 8 + 8), 2));
}

/** The track's sample description: `codec` with its sound description and `esds`. */
function sampleEntry(options: M4aOptions, rate: number): Uint8Array {
  const sound = new Uint8Array(28);
  const view = new DataView(sound.buffer);
  view.setUint16(6, 1); // data_reference_index
  view.setUint16(16, 1); // channels
  view.setUint16(18, 16); // sample size
  view.setUint32(24, Math.min(rate, 0xffff) * 0x1_0000); // the rate, 16.16
  const config = descriptor(
    0x04,
    Uint8Array.of(options.indication ?? 0x40, 0x15, 0, 0x03, 0),
    words(64_000, 64_000),
    descriptor(0x05, audioConfig(options.objectType ?? 2, rate)),
  );
  const es = descriptor(0x03, Uint8Array.of(0, 1, 0), config, descriptor(0x06, Uint8Array.of(0x02)));
  return box(options.codec ?? "mp4a", sound, box("esds", new Uint8Array(4), es));
}

/** How many frames `stsz` lists: as asked, or as many as fit in `ms`. */
const framesIn = (options: M4aOptions, ms: number) =>
  options.frames ?? Math.max(1, Number((BigInt(ms) * 48_000n) / 1000n / 1024n));

/** One audio track: `mdhd` and `hdlr`, then `minf` > `stbl` with its sample description and tables. */
function audioTrack(options: M4aOptions, version: 0 | 1, ms: number): Uint8Array {
  const rate = options.rate ?? 48_000;
  const units = (BigInt(ms) * 48_000n) / 1000n;
  const frames = framesIn(options, ms);
  // Every frame 1 024 units, the last taking what `ms` leaves, unless the frames are given.
  const last = options.frames === undefined ? Number(units) - (frames - 1) * 1024 : 1024;
  const times = frames > 1 ? words(2, frames - 1, 1024, 1, Math.max(1, last)) : words(1, 1, Math.max(1, last));
  const hdlr = new Uint8Array(25);
  hdlr.set(ascii(options.handler ?? "soun"), 8);
  const stbl = box(
    "stbl",
    box("stsd", words(0, 1), sampleEntry(options, rate)),
    box("stts", words(0), times),
    box("stsc", words(0, 1, 1, frames, 1)),
    box("stsz", words(0, 1, frames)),
    box("stco", words(0, 1, 0)),
  );
  return box(
    "trak",
    box("tkhd", new Uint8Array(84)),
    box(
      "mdia",
      box("mdhd", timed(version, 48_000, unitsOf(options.trackMs ?? ms, 48_000), 4)),
      box("hdlr", hdlr),
      box("minf", box("smhd", new Uint8Array(8)), stbl),
    ),
  );
}

/**
 * A recording as `expo-audio` writes one (`.m4a`: `ftyp`, then `moov` with `mvhd` and one AAC track's
 * `mdia` > `mdhd`, `hdlr` and `minf` > `stbl`, then `mdat`), silent, with the lengths and layout `options`
 * state. Exported only through `@monbro/api/testing`.
 */
export function plainM4a(options: M4aOptions = {}): Uint8Array {
  const version = options.version ?? 0;
  const ms = options.ms ?? 3000;
  const movieMs = options.movieMs === undefined ? ms : options.movieMs;
  const tracks = Array.from({ length: options.tracks ?? 1 }, () => audioTrack(options, version, ms));
  const inMoov = [
    ...(movieMs === null ? [] : [box("mvhd", timed(version, 1000, unitsOf(movieMs, 1000), 80))]),
    ...tracks,
    ...(options.fragmented === true ? [box("mvex", box("trex", new Uint8Array(24)))] : []),
  ];
  const moov = box("moov", ...inMoov);
  const moovs = Array.from({ length: options.moovs ?? 1 }, () => moov);
  const ftyp = box("ftyp", ascii("M4A "), new Uint8Array(4), ascii("M4A isommp42"));
  const moof = options.fragmented === true ? [box("moof", box("mfhd", new Uint8Array(8)))] : [];
  const mdat = box("mdat", new Uint8Array(options.audioBytes ?? Math.max(64, framesIn(options, ms))));
  const parts = options.moovLast === true ? [ftyp, ...moof, mdat, ...moovs] : [ftyp, ...moovs, ...moof, mdat];
  const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  let sound = 0;
  for (const part of parts) {
    file.set(part, at);
    if (part === mdat) sound = at + 8;
    at += part.length;
  }
  // The one chunk of each track's frames starts where the audio does.
  const name = ascii("stco");
  for (let place = file.indexOf(name[0] ?? 0); place !== -1; place = file.indexOf(name[0] ?? 0, place + 1)) {
    if (name.every((byte, i) => file[place + i] === byte)) new DataView(file.buffer).setUint32(place + 12, sound);
  }
  return file;
}

/**
 * A real encoder's recording, for the parser to read as a decoder would: one second of a 440 Hz tone, AAC LC at
 * 16 000 Hz in MPEG-4, made with FFmpeg 6.1.1 (`ffmpeg -f lavfi -i "sine=frequency=440:duration=1:sample_rate=16000"
 * -ac 1 -c:a aac -b:a 8k -map_metadata -1 -fflags +bitexact -flags:a +bitexact sine-1s.m4a`): 17 frames in
 * `stsz` (one of them the encoder's priming, which its edit list trims to the 1 000 ms `mdhd` states). Its
 * bytes here, since the API's image takes only code (infra/api/Dockerfile.dockerignore).
 */
export const ENCODED_M4A = Uint8Array.from(
  atob(
    [
      "AAAAHGZ0eXBNNEEgAAACAE00QSBpc29taXNvMgAAAAhmcmVlAAAFHm1kYXQBJk8pCWZW53/S+tS9S5JEkiSIMqznKs5np2zWGenZ",
      "6dbNW0jHWWxWVspkqVA50sr69E/u64MiRUAY3XBgZEiRSmzZsGRIkUsps3KiRSyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy",
      "yyyyyyyyyyyyyyy8AQSU2gl1RLqiXVlOn/+j/7/jrWprXr//D/9/1641bj1//h/9f561xLvf/+P/z/x51qTgJeM9zzzzzwS8mu/w",
      "V7uNd70k6VMVO9PO9PO9PO9zTvTqU8mc51PPc1Vm8TZfFWb1E6Tshbe5ud6fneh53vl9Hvl9Poz5HeeT57Kvpz6R9ujUSBgYGJDm",
      "QbPgARrvCwJnivGfp/e/9P3ebvWpLlyXV8+ZQPmDvvCH/gwSEtjMDZ/cDJ8Nge4D/wA77wg/wYO6CFPxmDvvCD/BgPfQg/xNYP4l",
      "g44V/4fQ8kQIp8AA+i8JgyMrH/+V//w6447+O2TXftrfvrr5+L5H0+n0beeS8899Gwkh9Gc7Od76PJSSuRTIhdnIpAisRWChkILA",
      "MKpEOCUU+AD2LwfN1lV//V/t//v88ae3pMnj8cc+814867HqslbY2bNmyK0GyOxstsTWjsvFFMgE1i6QSiGFUJFwsFSAXAFeAPAv",
      "B83mY//rv/+HnWufbeVL39T1l37+b2FGRvpvv+G+6kH4X/CO9doUKkVSCxgUMwVSBBtIrFSCwCITC6RXgAD6LwfObyq//yT//77a",
      "01nNq5+vb14a789e4/n/NSm/fvvv3lNDe93u37998CsFSKoVIpE1AlBUukFCYWCxBIikXBwA+C8HzbKr//l/X//f51xXFVtOfrrv",
      "1eu+uOxq1K6tV9WquqDFFqhqaq6hImRaSIQULqAgEVAkTSOAC6hgC6UV+ADsLwfPDeP/8uf/7/PHEylZxz93jnU8eZyEkmuuufp/",
      "tmSi/s/tP8msWimRXSLEVTAQVIBBIusEiYAkTAFuAPovB8ZtX/+TX//7zrirzC/H4458VfPXXoa9euevXOU9euaWZrnra2uc1CxF",
      "YgqQWJpAgF2IKFwmAgoaFAFuAPovB8qsqv/9P5//3+dccVzXHfXft59+9a9/PXoNjpbZ6tmzZsilBsjsjstsYdnQsRWDaRUIpAgE",
      "Vi6RUimAikQCYOAA5i8Hz7XzVf/5N//7/bStVOV+P517+OnfWuQotH+uzbt8v9YqQf1j/V7BdIuRcCIQSLkU1AQVJspMJhUKEwmk",
      "T4AA+C8Hzu9q//ya///dcca3HKZ9Xz6efHF7H896lN96b9+8pob77772/fDftiuRTSKkVCChNQF1goTUJkAJFwJFeAD6LwjDhuZV",
      "f/5vf//f7a1vpvHHr79eudOeOvQi4hEUXGKKKIlItTVDVXUKFSKpAIKk1AoCKpBUKGMLBQgoArwA7C8Hz1Oaf/5Of/9/trjfXO9Z",
      "efTvmTvz16FapNXgrn/P+2ZKLwQ8ENTU86pjIqhIisZCCagIKBIuFQEAmFwcAUAvC8VTf/bj/bWru5ckiSSJILpI8CkNhd2G8Alg",
      "jFwjPdIbAkx4FIY90hsCkNgXYbAuw2BSG8CkN4FIbwLsN4F2G8C7DeBdhvAdhvAdg8C7DeA7DfYuw3gOAUgvC8VVV+a/W9XdySSS",
      "SJIgdhfbdhfbdhfzDPoGQzpPmdI7bpZDOk+Z0nzOk+Z0nzOk+bOT5s5PmzlkNnLIbOHxnLIM5ZDZxkNnLIM4yDOMgzjIM/AAAAMa",
      "bW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAA",
      "AAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAml0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAA",
      "A+gAAAAAAAAAAAAAAAEBAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAkZWR0cwAAABxl",
      "bHN0AAAAAAAAAAEAAAPoAAAEAAABAAAAAAHhbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAA+gAAAQoBVxAAAAAAALWhkbHIAAAAA",
      "AAAAAHNvdW4AAAAAAAAAAAAAAABTb3VuZEhhbmRsZXIAAAABjG1pbmYAAAAQc21oZAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAA",
      "AAAAAAABAAAADHVybCAAAAABAAABUHN0YmwAAABqc3RzZAAAAAAAAAABAAAAWm1wNGEAAAAAAAAAAQAAAAAAAAAAAAEAEAAAAAA+",
      "gAAAAAAANmVzZHMAAAAAA4CAgCUAAQAEgICAF0AVAAAAAAAmPQAAJj0FgICABRQIVuUABoCAgAECAAAAIHN0dHMAAAAAAAAAAgAA",
      "ABAAAAQAAAAAAQAAAoAAAAAcc3RzYwAAAAAAAAABAAAAAQAAABEAAAABAAAAWHN0c3oAAAAAAAAAAAAAABEAAAB2AAAAjQAAAFMA",
      "AABHAAAAQQAAAEAAAABDAAAAQQAAAD4AAAA/AAAARAAAAEIAAABBAAAAQAAAAEAAAABaAAAAVgAAABRzdGNvAAAAAAAAAAEAAAAs",
      "AAAAGnNncGQBAAAAcm9sbAAAAAIAAAAB//8AAAAcc2JncAAAAAByb2xsAAAAAQAAABEAAAABAAAAPXVkdGEAAAA1bWV0YQAAAAAA",
      "AAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAIaWxzdA==",
    ].join(""),
  ),
  (char) => char.charCodeAt(0),
);
