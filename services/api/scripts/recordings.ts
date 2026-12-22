// The evaluation's synthetic recordings, made again (FQ97; docs/plans/stage-2a-live.md section 8):
//
//   node scripts/recordings.ts
//
// Each case of src/ai/eval/spoken.ts said by `espeak-ng` (Ubuntu's archive), which runs on the machine, so no
// service hears anything, in no speaker's voice; then written by `ffmpeg` as the app records:
// AAC in MPEG-4, 16 kHz, one channel, 32 kbit/s (apps/mobile/src/requests/recorder.ts). `said.json` keeps the
// words each was given and its file's SHA-256, which src/ai/eval/spoken.test.ts holds against the cases and the
// files: no other sound can take one's place. Run by hand in a session when a case said is added or reworded:
// `ci` has neither program.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aloud, SPOKEN } from "../src/ai/eval/spoken.ts";

const OUT = join(import.meta.dirname, "..", "src", "ai", "eval", "recordings");
/** France's voice, a little slower than its own pace of 175 words a minute. */
const VOICE = ["-v", "fr-fr", "-s", "150"] as const;
const AS_THE_APP = ["-ac", "1", "-ar", "16000", "-c:a", "aac", "-b:a", "32k", "-fflags", "+bitexact"] as const;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), "recordings-"));
try {
  const recordings: Record<string, { said: string; sha256: string }> = {};
  for (const spoken of SPOKEN) {
    const words = aloud(spoken.said.words);
    const wav = join(scratch, `${spoken.id}.wav`);
    execFileSync("espeak-ng", [...VOICE, "-w", wav, "--", words]);
    const made = join(OUT, `${spoken.id}.m4a`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-map_metadata", "-1", ...AS_THE_APP, made]);
    const sha256 = createHash("sha256").update(readFileSync(made)).digest("hex");
    recordings[spoken.id] = { said: words, sha256 };
  }
  const version = execFileSync("espeak-ng", ["--version"], { encoding: "utf8" }).split("  ")[0] ?? "";
  const file = { voice: `Synthetic, no speaker's: ${version}, ${VOICE.join(" ")}`, recordings };
  writeFileSync(join(OUT, "said.json"), `${JSON.stringify(file, null, 2)}\n`);
  console.log(`recordings: ${String(SPOKEN.length)} made in ${OUT}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
