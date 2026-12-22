// Cloud voice for Trouve-moi ça through the API (Stage 2A slice 4; docs/plans/stage-2a-voice.md section 9;
// ai §11.1, §11.2, §16.1; FQ60, FQ96, FQ98; ADR-049, ADR-060, ADR-061, ADR-064; T1, T7, T13 to T15, T24,
// T54, T55, T68 to T70): the account's consent, given, given again and withdrawn; a recording's signed URL,
// its refusals in order, its key and its limit; the transcription of what arrived, each failure and what it
// answers to any key after, the file gone whatever the outcome, the account's one model call; the words of
// a transcript waiting for a tap, but the category; `voice_available`; and the `voice.sweep` job, so no file
// outlives the day. The platform's AI switches are one row each for the whole database: this file turns
// `ai_request_guidance` and `ai_voice` on, and leaves each as it found it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import {
  DISCLOSURE_VERSION,
  ensureVoiceSweep,
  FAKE_STORAGE_BASE,
  FAKE_TRANSCRIPT,
  fakeEmbedding,
  fakeLanguage,
  MONTHLY_LIMIT_USD_MICROS,
  monthOf,
  plainM4a,
  PLANTED_PDF,
  PRIVATE_BUCKET,
  recordingPath,
  sweepRecordings,
  SWEEP_EVERY_MS,
  SWEEP_SUBJECT,
  URL_END_US,
  URL_LIFE_US,
  type ClaimedJob,
} from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { logText } from "../logs.ts";
import { Catalog, size, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
let tag: string;
/** The category's own word: the fake language model finds the category by it, and no other category holds it. */
let named: string;
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
/** The category's family and its one variant, whose title holds `model`. */
let family: string;
let variant: string;
let model: string;
let zone: string;
let admin: { access: string; id: string };
let was: { guidance: boolean; voice: boolean };

const idOf = (entry: Json) => entry["id"] as string;
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });

interface Buyer {
  access: string;
  id: string;
  phone: string;
}

/** Past the platform's last switch change: its history never runs backwards (studio/switches.test.ts). */
async function pastPlatform(): Promise<void> {
  const [last] = await kit.sql<{ ms: number | null }[]>`
    SELECT (extract(epoch FROM max(changed_at)) * 1000)::float8 AS ms FROM app.feature_switch WHERE scope = 'platform'`;
  const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
  if (last?.ms != null && last.ms >= now) kit.clock.advance(Math.ceil(last.ms - now) + 1000);
}

/** Previews and applies a feature switch as a fresh admin (S14). */
async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  if (scope === "platform") await pastPlatform();
  const by = await operator(kit, "admin");
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", by.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`voice: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", by.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Essai de la voix" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`voice: the switch answered ${applied.body}`);
}

const platformOn = async (key: string) =>
  (
    await kit.sql<{ enabled: boolean }[]>`
      SELECT enabled FROM app.feature_switch WHERE key = ${key} AND scope = 'platform'`
  )[0]?.enabled ?? false;

async function shopper(): Promise<Buyer> {
  const made = await buyer(kit);
  await places.choose(made.id, city.id, [zone]);
  return made;
}

/** The buyer signed in again, once the clock has moved past their session. */
async function again(who: Buyer): Promise<Buyer> {
  return { ...who, access: (await kit.signIn(who.phone, kit.installation())).access };
}

async function started(who: Buyer): Promise<Json> {
  const answer = await call(kit, "POST", "/v1/intent-guidance", who.access, {
    payload: {},
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`voice: starting answered ${answer.body}`);
  return answer.json<Json>();
}

const read = async (who: Buyer, id: string) =>
  (await call(kit, "GET", `/v1/intent-guidance/${id}`, who.access)).json<Json>();

const discard = (who: Buyer, id: string) =>
  call(kit, "POST", `/v1/intent-guidance/${id}/discard`, who.access, {
    payload: {},
    headers: { "idempotency-key": randomUUID() },
  });

const consentOf = async (who: Buyer) => (await call(kit, "GET", "/v1/me/voice-consent", who.access)).json<Json>();

const consent = (who: Buyer, version: number = DISCLOSURE_VERSION, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/me/voice-consent", who.access, {
    payload: { disclosure_version: version },
    headers: key === null ? {} : { "idempotency-key": key },
  });

const withdraw = (who: Buyer, key: string = randomUUID()) =>
  call(kit, "POST", "/v1/me/voice-consent/withdrawal", who.access, {
    payload: {},
    headers: { "idempotency-key": key },
  });

/** A buyer who consented, with an open session. */
async function speaker(): Promise<{ me: Buyer; session: Json; sid: string }> {
  const me = await shopper();
  const given = await consent(me);
  if (given.statusCode !== 201) throw new Error(`voice: the consent answered ${given.body}`);
  const session = await started(me);
  return { me, session, sid: idOf(session) };
}

/** A recording's URL asked for in session `sid`, three seconds of 1 000 bytes unless `body` says otherwise. */
const ask = (who: Buyer, sid: string, body: Json = {}, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/intent-guidance/${sid}/recordings`, who.access, {
    payload: { content_type: "audio/mp4", byte_size: 1000, duration_ms: 3000, ...body },
    headers: key === null ? {} : { "idempotency-key": key },
  });

/** A recording's ticket, declaring `file`'s size unless `declared` says otherwise, and `file` put at its URL. */
async function recorded(who: Buyer, sid: string, file: Uint8Array | null, declared: Json = {}): Promise<string> {
  const made = await ask(who, sid, { byte_size: file?.length ?? 1000, ...declared });
  if (made.statusCode !== 201) throw new Error(`voice: the recording answered ${made.body}`);
  const ticket = made.json<Json>();
  if (file !== null && !kit.storage.arrive(ticket["upload_url"] as string, file, "audio/mp4")) {
    throw new Error("voice: the fake Storage refused the recording's PUT");
  }
  return ticket["recording_id"] as string;
}

const transcribe = (who: Buyer, sid: string, recordingId: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/intent-guidance/${sid}/recordings/${recordingId}/transcription`, who.access, {
    payload: {},
    headers: key === null ? {} : { "idempotency-key": key },
  });

/** The buyer's words, at the session's version now. */
async function say(who: Buyer, sid: string, body: Json): Promise<LightMyRequestResponse> {
  const version = (await read(who, sid))["version"] as number;
  return call(kit, "POST", `/v1/intent-guidance/${sid}/messages`, who.access, {
    payload: body,
    headers: { "if-match": `"${String(version)}"`, "idempotency-key": randomUUID() },
  });
}

const codeOf = (made: LightMyRequestResponse) => made.json<Json>()["code"];
const paramOf = (made: LightMyRequestResponse) => made.json<Json>()["param"];
const terms = (session: Json) => session["terms"] as Json;

interface RecordingFacts {
  state: string;
  failure: string | null;
  byte_size: number;
  duration_ms: number;
  audio_ms: number | null;
  transcribe_key: string | null;
  transcript: string | null;
  removed: boolean;
  url_expires_ms: number;
  created_ms: number;
  removed_ms: number | null;
}

async function recordingOf(id: string): Promise<RecordingFacts | undefined> {
  const [row] = await kit.sql<RecordingFacts[]>`
    SELECT state, failure, byte_size, duration_ms, audio_ms, transcribe_key, transcript,
           removed_at IS NOT NULL AS removed,
           (extract(epoch FROM url_expires_at) * 1000)::float8 AS url_expires_ms,
           (extract(epoch FROM created_at) * 1000)::float8 AS created_ms,
           (extract(epoch FROM removed_at) * 1000)::float8 AS removed_ms
    FROM app.voice_recording WHERE id = ${id}`;
  return row;
}

/** Whether the recording's file is in the fake Storage. */
const stored = (id: string) => kit.storage.objects.has(`${PRIVATE_BUCKET.id}/${recordingPath(id)}`);
const signed = () => kit.storage.calls.filter((each) => each.operation === "sign_upload").length;
const recordingsOf = async (userId: string) =>
  (await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.voice_recording WHERE user_id = ${userId}`)[0]
    ?.n ?? 0;
/** The speech model's usage rows with `outcome`, for counting before and after (one file at a time). */
const speechUsage = async (outcome: string) =>
  (
    await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_usage
      WHERE mode = 'individual_search' AND role = 'speech' AND outcome = ${outcome}`
  )[0]?.n ?? 0;
const leases = async (userId: string) =>
  (await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.ai_call WHERE user_id = ${userId}`)[0]?.n ?? 0;

/** A wait the fake speech model holds its next call on, until the test lets it go. */
function holdSpeech(): () => void {
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  kit.speech.script({ wait });
  return () => {
    release();
  };
}

/** Until the fake speech model received more than `count` calls: the lease is committed by then. */
async function heardMore(count: number): Promise<void> {
  for (let tries = 0; tries < 500; tries += 1) {
    if (kit.speech.received.length > count) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("voice: the speech model was never called");
}

/** Stops the month's inference (the budget's 100 %) for `run`, then takes the stop away. */
async function monthStopped(run: () => Promise<void>): Promise<void> {
  const now = kit.clock.peek().epochMicroseconds;
  const month = monthOf(now);
  const at = new Date(Number(now / 1000n)).toISOString();
  const planted = await kit.sql`
    INSERT INTO app.ai_budget_month (month, limit_usd_micros, spent_usd_micros, crossed_50_at, crossed_80_at,
                                     crossed_100_at, created_at, changed_at)
    VALUES (${month}, ${MONTHLY_LIMIT_USD_MICROS}, ${MONTHLY_LIMIT_USD_MICROS}, ${at}, ${at}, ${at}, ${at}, ${at})
    ON CONFLICT (month) DO NOTHING RETURNING month`;
  expect(planted).toHaveLength(1);
  try {
    await run();
  } finally {
    await kit.sql.begin(async (tx) => {
      await tx`ALTER TABLE app.ai_budget_month DISABLE TRIGGER ai_budget_month_kept`;
      await tx`DELETE FROM app.ai_budget_month WHERE month = ${month}`;
      await tx`ALTER TABLE app.ai_budget_month ENABLE TRIGGER ai_budget_month_kept`;
    });
  }
}

beforeAll(async () => {
  tag = label();
  named = word("tv");
  was = { guidance: await platformOn("ai_request_guidance"), voice: await platformOn("ai_voice") };
  if (!was.guidance) await switched("ai_request_guidance", "platform", "platform", true);
  if (!was.voice) await switched("ai_voice", "platform", "platform", true);
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  city = await places.locality(true);
  screens = await catalog.category(`Téléviseurs ${named}`);
  family = idOf(await catalog.family(screens, `Smart TV ${word("t")} ${tag}`, { attributes: [] }));
  model = word("v");
  variant = idOf(
    await catalog.variant(family, `Hisense 43 ${model} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new"],
    }),
  );
  await switched("requests", "locality", city.id, true);
  zone = (await places.zone(city.id, true, `Zone ${word("z")} ${tag}`)).id;
});
afterAll(async () => {
  if (!was.voice) await switched("ai_voice", "platform", "platform", false);
  if (!was.guidance) await switched("ai_request_guidance", "platform", "platform", false);
  await places.remove();
  await kit.close();
});

describe("the account's voice consent (FQ96; B05 / Consentement, B29 / Transcription vocale)", () => {
  it("reads none, refuses another disclosure, gives it under its key, and answers it as it stands when given again", async () => {
    const me = await shopper();
    expect(await consentOf(me)).toEqual({
      state: "none",
      disclosure_version: DISCLOSURE_VERSION,
      current: false,
      server_time: expect.any(String) as unknown,
    });
    const other = await consent(me, DISCLOSURE_VERSION + 1);
    expect([other.statusCode, codeOf(other)]).toEqual([409, "STATE_CONFLICT"]);
    const key = randomUUID();
    const given = await consent(me, DISCLOSURE_VERSION, key);
    expect(given.statusCode, given.body).toBe(201);
    const body = given.json<Json>();
    expect(body).toEqual({
      state: "given",
      disclosure_version: DISCLOSURE_VERSION,
      given_version: DISCLOSURE_VERSION,
      current: true,
      given_at: body["server_time"],
      server_time: expect.any(String) as unknown,
    });
    const replay = await consent(me, DISCLOSURE_VERSION, key);
    expect([replay.statusCode, replay.body]).toEqual([201, given.body]);
    const changed = await consent(me, DISCLOSURE_VERSION + 1, key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    kit.clock.advance(MINUTE_MS);
    const twice = await consent(me);
    expect(twice.statusCode).toBe(201);
    expect(twice.json<Json>()["given_at"]).toBe(body["given_at"]);
    const keyless = await consent(me, DISCLOSURE_VERSION, null);
    expect([keyless.statusCode, codeOf(keyless), paramOf(keyless)]).toEqual([
      422,
      "INVALID_REQUEST",
      "Idempotency-Key",
    ]);
    expect(await consentOf(me)).toMatchObject({ state: "given", current: true, given_at: body["given_at"] });
    // The guest and Studio's sessions aren't the app's.
    const guest = await call(kit, "GET", "/v1/me/voice-consent", undefined);
    expect(guest.statusCode).toBe(401);
    const studio = await call(kit, "POST", "/v1/me/voice-consent", admin.access, {
      payload: { disclosure_version: DISCLOSURE_VERSION },
      headers: { "idempotency-key": randomUUID() },
    });
    expect([studio.statusCode, codeOf(studio)]).toEqual([401, "UNAUTHENTICATED"]);
  });

  it("withdraws it: recordings not yet transcribed end and their files go, a transcript made stays, and it's given anew", async () => {
    const { me, sid } = await speaker();
    const done = await recorded(me, sid, plainM4a({ ms: 3000 }));
    expect((await transcribe(me, sid, done)).statusCode).toBe(201);
    const waiting = await recorded(me, sid, plainM4a({ ms: 3000 }));
    const unsent = await recorded(me, sid, null);
    expect(stored(waiting)).toBe(true);
    const key = randomUUID();
    const withdrawn = await withdraw(me, key);
    expect(withdrawn.statusCode, withdrawn.body).toBe(201);
    const body = withdrawn.json<Json>();
    expect(body).toMatchObject({ state: "withdrawn", current: false, given_version: DISCLOSURE_VERSION });
    expect(body["withdrawn_at"]).toBe(body["server_time"]);
    for (const id of [waiting, unsent]) {
      expect(await recordingOf(id)).toMatchObject({ state: "failed", failure: "withdrawn", removed: true });
    }
    expect(stored(waiting)).toBe(false);
    expect(await recordingOf(done)).toMatchObject({ state: "transcribed", transcript: FAKE_TRANSCRIPT });
    const replay = await withdraw(me, key);
    expect([replay.statusCode, replay.body]).toEqual([201, withdrawn.body]);
    kit.clock.advance(MINUTE_MS);
    const twice = await withdraw(me);
    expect(twice.json<Json>()).toMatchObject({ state: "withdrawn", withdrawn_at: body["withdrawn_at"] });
    const late = await transcribe(me, sid, waiting);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "VOICE_CONSENT_REQUIRED"]);
    const refused = await ask(me, sid);
    expect([refused.statusCode, codeOf(refused)]).toEqual([409, "VOICE_CONSENT_REQUIRED"]);
    const anew = await consent(me);
    expect(anew.json<Json>()).toMatchObject({ state: "given", current: true });
    expect(anew.json<Json>()["withdrawn_at"]).toBeUndefined();
    expect(anew.json<Json>()["given_at"]).not.toBe(body["given_at"]);
    // A recording the withdrawal ended stays ended: the app records again.
    const still = await transcribe(me, sid, waiting);
    expect([still.statusCode, codeOf(still)]).toEqual([409, "VOICE_CONSENT_REQUIRED"]);
    expect((await ask(me, sid)).statusCode).toBe(201);
    // With none given, a withdrawal answers the consent as it is.
    const stranger = await shopper();
    const none = await withdraw(stranger);
    expect([none.statusCode, none.json<Json>()["state"]]).toEqual([201, "none"]);
  });
});

describe("a recording's signed URL (createIntentGuidanceRecording; B05 / Enregistrement)", () => {
  it("issues one URL for the session's buyer, the recording pending; the same key a fresh URL for it, until its file is there", async () => {
    const { me, sid } = await speaker();
    const key = randomUUID();
    const made = await ask(me, sid, { byte_size: 4321, duration_ms: 12_000 }, key);
    expect(made.statusCode, made.body).toBe(201);
    const ticket = made.json<Json>();
    const id = ticket["recording_id"] as string;
    expect(id).toMatch(/^rec_/u);
    expect(ticket["upload_url"]).toMatch(
      new RegExp(
        `^${FAKE_STORAGE_BASE.replace(/[./]/gu, "\\$&")}/object/upload/sign/${PRIVATE_BUCKET.id}/voice/${id}\\?token=`,
        "u",
      ),
    );
    expect(ticket["headers"]).toEqual([
      { name: "Content-Type", value: "audio/mp4" },
      { name: "Cache-Control", value: "no-store" },
    ]);
    const life = Date.parse(ticket["expires_at"] as string) - Date.parse(ticket["server_time"] as string);
    expect(life).toBe(Number(URL_LIFE_US / 1000n));
    expect(await recordingOf(id)).toMatchObject({
      state: "pending",
      failure: null,
      byte_size: 4321,
      duration_ms: 12_000,
      transcript: null,
      removed: false,
    });
    // The receipt keeps the recording's id alone, never its URL (T13, T15).
    const receipts = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record
      WHERE caller_id = ${me.id} AND operation_id = 'createIntentGuidanceRecording'`;
    expect(receipts).toEqual([{ answer: JSON.stringify({ recording_id: id }) }]);
    expect(logText(kit.logs)).not.toContain(ticket["upload_url"] as string);
    const replay = await ask(me, sid, { byte_size: 4321, duration_ms: 12_000 }, key);
    expect(replay.statusCode, replay.body).toBe(201);
    expect(replay.json<Json>()["recording_id"]).toBe(id);
    expect(replay.json<Json>()["upload_url"]).not.toBe(ticket["upload_url"]);
    const changed = await ask(me, sid, { byte_size: 4322, duration_ms: 12_000 }, key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(kit.storage.arrive(replay.json<Json>()["upload_url"] as string, new Uint8Array(4321), "audio/mp4")).toBe(
      true,
    );
    const arrived = await ask(me, sid, { byte_size: 4321, duration_ms: 12_000 }, key);
    expect([arrived.statusCode, codeOf(arrived)]).toEqual([409, "STATE_CONFLICT"]);
    expect(await recordingsOf(me.id)).toBe(1);
  });

  it("signs a pending recording's URL again for 20 hours after its first, then STATE_CONFLICT", async () => {
    const { me, sid } = await speaker();
    const key = randomUUID();
    const first = await ask(me, sid, {}, key);
    expect(first.statusCode).toBe(201);
    const id = first.json<Json>()["recording_id"] as string;
    kit.clock.advance(20 * HOUR_MS - MINUTE_MS);
    const later = await again(me);
    const near = await ask(later, sid, {}, key);
    expect([near.statusCode, near.json<Json>()["recording_id"]]).toEqual([201, id]);
    const facts = await recordingOf(id);
    expect(facts?.url_expires_ms).toBe(Date.parse(near.json<Json>()["expires_at"] as string));
    kit.clock.advance(2 * MINUTE_MS);
    const past = await ask(later, sid, {}, key);
    expect([past.statusCode, codeOf(past)]).toEqual([409, "STATE_CONFLICT"]);
  });

  it("refuses, in this order and with nothing issued: another's session, the workflow off or the month stopped, no consent, too long, an ended or expired session", async () => {
    const me = await shopper();
    const session = await started(me);
    const sid = idOf(session);
    const stranger = await shopper();
    const before = signed();
    const theirs = await ask(stranger, sid);
    expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    const keyless = await ask(me, sid, {}, null);
    expect([keyless.statusCode, codeOf(keyless)]).toEqual([422, "INVALID_REQUEST"]);
    const none = await ask(me, sid);
    expect([none.statusCode, codeOf(none)]).toEqual([409, "VOICE_CONSENT_REQUIRED"]);
    // The workflow off, or the month stopped, answers before the consent (T69).
    await switched("ai_voice", "platform", "platform", false);
    try {
      const off = await ask(me, sid);
      expect([off.statusCode, codeOf(off)]).toEqual([409, "AI_UNAVAILABLE"]);
      expect((await read(me, sid))["voice_available"]).toBe(false);
    } finally {
      await switched("ai_voice", "platform", "platform", true);
    }
    expect((await read(me, sid))["voice_available"]).toBe(true);
    await monthStopped(async () => {
      const stopped = await ask(me, sid);
      expect([stopped.statusCode, codeOf(stopped)]).toEqual([409, "AI_UNAVAILABLE"]);
      expect((await read(me, sid))["voice_available"]).toBe(false);
    });
    expect((await consent(me)).statusCode).toBe(201);
    const long = await ask(me, sid, { duration_ms: 30_001 });
    expect([long.statusCode, codeOf(long)]).toEqual([422, "AUDIO_TOO_LONG"]);
    for (const body of [
      { content_type: "audio/mpeg" },
      { byte_size: 0 },
      { byte_size: 1_000_001 },
      { duration_ms: 0 },
      { duration_ms: 600_001 },
    ]) {
      const malformed = await ask(me, sid, body);
      expect([malformed.statusCode, codeOf(malformed)]).toEqual([422, "INVALID_REQUEST"]);
    }
    expect(await recordingsOf(me.id)).toBe(0);
    const limit = await ask(me, sid, { duration_ms: 30_000 });
    expect(limit.statusCode, limit.body).toBe(201);
    const dropped = await started(me);
    expect((await discard(me, idOf(dropped))).statusCode).toBe(201);
    const ended = await ask(me, idOf(dropped));
    expect([ended.statusCode, codeOf(ended)]).toEqual([409, "STATE_CONFLICT"]);
    kit.clock.advance(25 * HOUR_MS);
    const later = await again(me);
    const expired = await ask(later, sid);
    expect([expired.statusCode, codeOf(expired)]).toEqual([409, "SESSION_EXPIRED"]);
    expect(signed()).toBe(before + 1);
    expect(await recordingsOf(me.id)).toBe(1);
  });

  it("takes the account's turn (30 in ten minutes): past it RATE_LIMITED before anything is issued, an answered key still signed again", async () => {
    const { me, sid } = await speaker();
    const key = randomUUID();
    expect((await ask(me, sid, {}, key)).statusCode).toBe(201);
    await kit.sql`UPDATE app.read_limit SET reads = 30 WHERE user_id = ${me.id} AND scope = 'voice_recordings'`;
    const before = signed();
    const limited = await ask(me, sid);
    expect([limited.statusCode, codeOf(limited)]).toEqual([429, "RATE_LIMITED"]);
    expect(limited.json<Json>()["retry_after_seconds"]).toBeGreaterThan(0);
    expect(signed()).toBe(before);
    expect((await ask(me, sid, {}, key)).statusCode).toBe(201);
    expect(await recordingsOf(me.id)).toBe(1);
  });
});

describe("a recording's transcription (transcribeIntentGuidanceRecording; B05 / Transcription)", () => {
  it("transcribes what arrived, for its buyer alone: the file to the speech model and gone, the call counted, the same key the same text", async () => {
    const { me, sid } = await speaker();
    const file = plainM4a({ ms: 4200 });
    const id = await recorded(me, sid, file, { duration_ms: 4100 });
    const calls = kit.speech.received.length;
    const ok = await speechUsage("ok");
    // `ai_usage` names no account and keeps every row, at its run's clock: the new row is the one not here before.
    const earlier = (await kit.sql<{ id: string }[]>`SELECT id FROM app.ai_usage WHERE role = 'speech'`).map(
      (row) => row.id,
    );
    const key = randomUUID();
    const heard = await transcribe(me, sid, id, key);
    expect(heard.statusCode, heard.body).toBe(201);
    expect(heard.json<Json>()).toEqual({
      recording_id: id,
      text: FAKE_TRANSCRIPT,
      server_time: expect.any(String) as unknown,
    });
    expect(kit.speech.received.slice(calls)).toEqual([{ bytes: file.length, audioMs: 4200 }]);
    expect(stored(id)).toBe(false);
    expect(await recordingOf(id)).toMatchObject({
      state: "transcribed",
      failure: null,
      audio_ms: 4200,
      transcribe_key: key,
      transcript: FAKE_TRANSCRIPT,
      removed: true,
    });
    expect(await speechUsage("ok")).toBe(ok + 1);
    const usages = await kit.sql<{ audio_ms: number; provider: string }[]>`
      SELECT audio_ms, provider FROM app.ai_usage WHERE role = 'speech' AND NOT (id = ANY (${earlier}::text[]))`;
    expect(usages).toEqual([{ audio_ms: 4200, provider: "fake" }]);
    expect(await leases(me.id)).toBe(0);
    // The receipt keeps the id, never the text (T13); no log line holds the text.
    const receipts = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record
      WHERE caller_id = ${me.id} AND operation_id = 'transcribeIntentGuidanceRecording'`;
    expect(receipts).toEqual([{ answer: JSON.stringify({ recording_id: id }) }]);
    expect(logText(kit.logs)).not.toContain("43 pouces avec wifi");
    const replay = await transcribe(me, sid, id, key);
    expect(replay.statusCode).toBe(201);
    expect(replay.json<Json>()).toMatchObject({ recording_id: id, text: FAKE_TRANSCRIPT });
    expect(kit.speech.received.length).toBe(calls + 1);
    const otherKey = await transcribe(me, sid, id);
    expect([otherKey.statusCode, codeOf(otherKey)]).toEqual([409, "STATE_CONFLICT"]);
    // Anyone else, another of the buyer's sessions, or a guessed recording: as missing (T7).
    const stranger = await shopper();
    const theirs = await transcribe(stranger, sid, id);
    expect([theirs.statusCode, codeOf(theirs)]).toEqual([404, "NOT_FOUND"]);
    const second = await started(me);
    const elsewhere = await transcribe(me, idOf(second), id);
    expect([elsewhere.statusCode, codeOf(elsewhere), paramOf(elsewhere)]).toEqual([404, "NOT_FOUND", undefined]);
    const guessed = await transcribe(me, sid, `rec_${randomUUID().replaceAll("-", "")}`);
    expect([guessed.statusCode, codeOf(guessed)]).toEqual([404, "NOT_FOUND"]);
    const keyless = await transcribe(me, sid, id, null);
    expect([keyless.statusCode, codeOf(keyless)]).toEqual([422, "INVALID_REQUEST"]);
    // Once the session ended, the transcript is read no more, even under its key.
    expect((await discard(me, sid)).statusCode).toBe(201);
    const ended = await transcribe(me, sid, id, key);
    expect([ended.statusCode, codeOf(ended)]).toEqual([409, "STATE_CONFLICT"]);
  });

  it("answers MEDIA_NOT_READY until the file arrives, the recording waiting again, then transcribes it under the same key", async () => {
    const { me, sid } = await speaker();
    const made = await ask(me, sid, { byte_size: plainM4a().length });
    const id = made.json<Json>()["recording_id"] as string;
    const key = randomUUID();
    const calls = kit.speech.received.length;
    const early = await transcribe(me, sid, id, key);
    expect([early.statusCode, codeOf(early), paramOf(early)]).toEqual([409, "MEDIA_NOT_READY", "recording_id"]);
    expect(await recordingOf(id)).toMatchObject({ state: "pending", transcribe_key: null, removed: false });
    expect(await leases(me.id)).toBe(0);
    expect(kit.storage.arrive(made.json<Json>()["upload_url"] as string, plainM4a(), "audio/mp4")).toBe(true);
    const later = await transcribe(me, sid, id, key);
    expect(later.statusCode, later.body).toBe(201);
    expect(kit.speech.received.length).toBe(calls + 1);
  });

  it("ends a recording that isn't the one declared, is too long or wasn't heard, each answered again to any key, its file gone", async () => {
    const { me, sid } = await speaker();
    const ended = async (file: Uint8Array, declared: Json, status: number, code: string, failure: string) => {
      const id = await recorded(me, sid, file, declared);
      const first = await transcribe(me, sid, id);
      expect([first.statusCode, codeOf(first)]).toEqual([status, code]);
      const next = await transcribe(me, sid, id);
      expect([next.statusCode, codeOf(next)]).toEqual([status, code]);
      expect(stored(id)).toBe(false);
      expect(await recordingOf(id)).toMatchObject({ state: "failed", failure, transcript: null, removed: true });
      return id;
    };
    const calls = kit.speech.received.length;
    const m4a = plainM4a({ ms: 3000 });
    // Not what was declared, or not MPEG-4 audio: nothing reaches the model.
    await ended(m4a, { byte_size: m4a.length + 1 }, 422, "AUDIO_UNCLEAR", "size");
    await ended(new Uint8Array(1_000_001), { byte_size: 1_000_000 }, 422, "AUDIO_UNCLEAR", "size");
    await ended(PLANTED_PDF, {}, 422, "AUDIO_UNCLEAR", "type");
    await ended(plainM4a({ handler: "vide" }), {}, 422, "AUDIO_UNCLEAR", "type");
    const long = await ended(
      plainM4a({ movieMs: 2000, trackMs: 30_001 }),
      { duration_ms: 2000 },
      422,
      "AUDIO_TOO_LONG",
      "too_long",
    );
    expect((await recordingOf(long))?.audio_ms).toBe(30_001);
    // Headers that understate what a decoder plays, a length past the row's integer, a fragmented file.
    const frames = await ended(
      plainM4a({ ms: 2000, frames: 1407 }),
      { duration_ms: 2000 },
      422,
      "AUDIO_TOO_LONG",
      "too_long",
    );
    expect((await recordingOf(frames))?.audio_ms).toBe(30_016);
    const huge = await ended(plainM4a({ ms: 2000, frames: 200_000_000 }), {}, 422, "AUDIO_TOO_LONG", "too_long");
    expect((await recordingOf(huge))?.audio_ms).toBe(2_147_483_647);
    await ended(plainM4a({ fragmented: true }), {}, 422, "AUDIO_UNCLEAR", "type");
    expect(kit.speech.received.length).toBe(calls);
    // Heard as nothing, or the model failing or too slow: each call counted (ADR-061).
    const rejected = await speechUsage("policy_reject");
    await ended(plainM4a({ ms: 500 }), {}, 422, "AUDIO_UNCLEAR", "unclear");
    kit.speech.script({ text: " … ?! " });
    await ended(m4a, {}, 422, "AUDIO_UNCLEAR", "unclear");
    expect(await speechUsage("policy_reject")).toBe(rejected + 2);
    const errors = await speechUsage("error");
    const timeouts = await speechUsage("timeout");
    kit.speech.script({ fail: "error" });
    await ended(m4a, {}, 409, "AI_UNAVAILABLE", "unavailable");
    kit.speech.script({ fail: "timeout" });
    await ended(m4a, {}, 409, "AI_UNAVAILABLE", "unavailable");
    expect([await speechUsage("error"), await speechUsage("timeout")]).toEqual([errors + 1, timeouts + 1]);
    expect(kit.speech.received.length).toBe(calls + 4);
    expect(await leases(me.id)).toBe(0);
  });

  it("takes the account's one model call (FQ98): the session not `understanding`, words or another recording RATE_LIMITED, the same key STATE_CONFLICT", async () => {
    const { me, sid } = await speaker();
    const first = await recorded(me, sid, plainM4a());
    const second = await recorded(me, sid, plainM4a());
    const status = (await read(me, sid))["status"];
    const calls = kit.speech.received.length;
    const release = holdSpeech();
    const key = randomUUID();
    const pending = transcribe(me, sid, first, key);
    try {
      await heardMore(calls);
      expect((await read(me, sid))["status"]).toBe(status);
      expect(await recordingOf(first)).toMatchObject({ state: "transcribing", transcribe_key: key });
      const same = await transcribe(me, sid, first, key);
      expect([same.statusCode, codeOf(same)]).toEqual([409, "STATE_CONFLICT"]);
      const other = await transcribe(me, sid, second);
      expect([other.statusCode, codeOf(other)]).toEqual([429, "RATE_LIMITED"]);
      const seconds = other.json<Json>()["retry_after_seconds"] as number;
      expect(seconds).toBeGreaterThan(0);
      expect(seconds).toBeLessThanOrEqual(60);
      const words = await say(me, sid, { text: `${named} 43 pouces` });
      expect([words.statusCode, codeOf(words)]).toEqual([429, "RATE_LIMITED"]);
      expect((await recordingOf(second))?.state).toBe("pending");
    } finally {
      release();
    }
    expect((await pending).statusCode).toBe(201);
    expect((await transcribe(me, sid, second)).statusCode).toBe(201);
    expect(await leases(me.id)).toBe(0);
  });

  it("ends a transcription a withdrawal or the session's end overtakes: the file gone, the call counted", async () => {
    const overtaken = async (meanwhile: (me: Buyer, sid: string) => Promise<LightMyRequestResponse>) => {
      const { me, sid } = await speaker();
      const id = await recorded(me, sid, plainM4a());
      const ok = await speechUsage("ok");
      const calls = kit.speech.received.length;
      const release = holdSpeech();
      const pending = transcribe(me, sid, id);
      try {
        await heardMore(calls);
        expect((await meanwhile(me, sid)).statusCode).toBe(201);
      } finally {
        release();
      }
      const answer = await pending;
      expect(stored(id)).toBe(false);
      expect(await speechUsage("ok")).toBe(ok + 1);
      expect(await leases(me.id)).toBe(0);
      return { answer, facts: await recordingOf(id) };
    };
    const withdrawn = await overtaken((me) => withdraw(me));
    expect([withdrawn.answer.statusCode, codeOf(withdrawn.answer)]).toEqual([409, "VOICE_CONSENT_REQUIRED"]);
    expect(withdrawn.facts).toMatchObject({ state: "failed", failure: "withdrawn", transcript: null, removed: true });
    const discarded = await overtaken((me, sid) => discard(me, sid));
    expect([discarded.answer.statusCode, codeOf(discarded.answer)]).toEqual([409, "STATE_CONFLICT"]);
    expect(discarded.facts).toMatchObject({ state: "failed", failure: "ended", transcript: null, removed: true });
  });

  it("sends nothing to the model once a withdrawal ends the recording before its file is read, or as it's read", async () => {
    const before = async (meanwhile: (me: Buyer) => Promise<void>) => {
      const { me, sid } = await speaker();
      const id = await recorded(me, sid, plainM4a());
      const calls = kit.speech.received.length;
      const usages = await kit.sql`SELECT 1 FROM app.ai_usage WHERE role = 'speech'`;
      // At the transcription's read of the file: the lease committed, the speech model not yet called.
      kit.storage.beforeCall = async () => {
        kit.storage.beforeCall = undefined;
        await meanwhile(me);
      };
      const answer = await transcribe(me, sid, id);
      kit.storage.beforeCall = undefined;
      expect([answer.statusCode, codeOf(answer)]).toEqual([409, "VOICE_CONSENT_REQUIRED"]);
      expect(kit.speech.received.length).toBe(calls);
      expect((await kit.sql`SELECT 1 FROM app.ai_usage WHERE role = 'speech'`).length).toBe(usages.length);
      expect(await leases(me.id)).toBe(0);
      return id;
    };
    // The withdrawal removes the file first: the read finds none, and the recording's end answers.
    const gone = await before(async (me) => {
      expect((await withdraw(me)).statusCode).toBe(201);
    });
    expect(await recordingOf(gone)).toMatchObject({ state: "failed", failure: "withdrawn", removed: true });
    expect(stored(gone)).toBe(false);
    // The recording ended with its file still there as it's read: read again before the call, left to the sweep.
    const read = await before(async (me) => {
      await kit.sql`
        UPDATE app.voice_consent SET withdrawn_at = given_at + interval '1 second', updated_at = given_at + interval '1 second'
        WHERE user_id = ${me.id}`;
      await kit.sql`
        UPDATE app.voice_recording SET state = 'failed', failure = 'withdrawn', ended_at = updated_at
        WHERE user_id = ${me.id} AND state = 'transcribing'`;
    });
    expect(await recordingOf(read)).toMatchObject({ state: "failed", failure: "withdrawn", removed: false });
    expect(stored(read)).toBe(true);
    expect(await sweep()).toBe("swept");
    expect(stored(read)).toBe(false);
  });

  it("settles a transcription whose lease ran out and was taken away meanwhile, as the request's own: no other holds it", async () => {
    const other = await speaker();
    const theirs = await recorded(other.me, other.sid, plainM4a());
    const calls = kit.speech.received.length;
    const release = holdSpeech();
    const pending = transcribe(other.me, other.sid, theirs);
    try {
      await heardMore(calls);
      // As `ai.purge` or the account's next call takes a lease past its end.
      await kit.sql`DELETE FROM app.ai_call WHERE user_id = ${other.me.id}`;
    } finally {
      release();
    }
    const heard = await pending;
    expect(heard.statusCode).toBe(201);
    expect(await recordingOf(theirs)).toMatchObject({ state: "transcribed", removed: true });
    expect(stored(theirs)).toBe(false);
  });

  it("answers AI_UNAVAILABLE with the voice workflow off, leaving the recording to wait; the sweep ends it", async () => {
    const { me, sid } = await speaker();
    const id = await recorded(me, sid, plainM4a());
    await switched("ai_voice", "platform", "platform", false);
    try {
      const off = await transcribe(me, sid, id);
      expect([off.statusCode, codeOf(off)]).toEqual([409, "AI_UNAVAILABLE"]);
      expect(await recordingOf(id)).toMatchObject({ state: "pending", removed: false });
      expect(await sweep()).toBe("swept");
      expect(await recordingOf(id)).toMatchObject({ state: "failed", failure: "unavailable", removed: true });
      expect(stored(id)).toBe(false);
    } finally {
      await switched("ai_voice", "platform", "platform", true);
    }
    const after = await transcribe(me, sid, id);
    expect([after.statusCode, codeOf(after)]).toEqual([409, "AI_UNAVAILABLE"]);
  });
});

describe("a message from a transcript (sendIntentGuidanceMessage; T70)", () => {
  it("makes every value the words hold wait for a tap but the category; the same words typed don't", async () => {
    const { me, sid } = await speaker();
    const words = `Un ${named} de 43 pouces avec wifi, maximum 150 000 F CFA`;
    kit.speech.script({ text: words });
    const id = await recorded(me, sid, plainM4a());
    const heard = await transcribe(me, sid, id);
    expect(heard.json<Json>()["text"]).toBe(words);
    const spoken = await say(me, sid, { text: words, recording_id: id });
    expect(spoken.statusCode, spoken.body).toBe(201);
    expect(terms(spoken.json<Json>())).toMatchObject({
      category: { category: { id: screens }, source: "explicit", confirmation_required: false },
      requirements: [
        { value: { type: "number", key: "ecran_pouces", value: 43 }, confirmation_required: true },
        { value: { type: "boolean", key: "wifi", value: true }, confirmation_required: true },
      ],
      max_total_xof: { value: 150_000, confirmation_required: true },
    });
    const typed = await speaker();
    const written = await say(typed.me, typed.sid, { text: words });
    expect(written.statusCode, written.body).toBe(201);
    expect(terms(written.json<Json>())).toMatchObject({
      category: { category: { id: screens }, confirmation_required: false },
      requirements: [{ confirmation_required: false }, { confirmation_required: false }],
      max_total_xof: { value: 150_000, confirmation_required: true },
    });
  });

  it("lets a product heard filter nothing until the buyer taps it: the category's entries meanwhile (T70)", async () => {
    const { me, sid } = await speaker();
    const words = `Le ${named} Hisense ${model}`;
    kit.speech.script({ text: words });
    const id = await recorded(me, sid, plainM4a());
    expect((await transcribe(me, sid, id)).statusCode).toBe(201);
    const spoken = await say(me, sid, { text: words, recording_id: id });
    expect(spoken.statusCode, spoken.body).toBe(201);
    const heard = spoken.json<Json>();
    expect(terms(heard)["product"]).toMatchObject({ entry: { id: variant }, confirmation_required: true });
    const ids = (session: Json) => (session["candidates"] as Json[]).map((each) => (each["entry"] as Json)["id"]);
    expect(ids(heard).sort()).toEqual([family, variant].sort());
    const tap = await call(kit, "POST", `/v1/intent-guidance/${sid}/answers`, me.access, {
      payload: { kind: "product", entry_id: variant, version: 1 },
      headers: { "if-match": `"${String(heard["version"])}"`, "idempotency-key": randomUUID() },
    });
    expect(tap.statusCode, tap.body).toBe(201);
    expect(terms(tap.json<Json>())["product"]).toMatchObject({ confirmation_required: false });
    expect(ids(tap.json<Json>())).toEqual([variant]);
  });

  it("refuses a recording that isn't the session's own transcribed one, as missing (NOT_FOUND naming recording_id)", async () => {
    const { me, sid } = await speaker();
    const waiting = await recorded(me, sid, plainM4a());
    const second = await started(me);
    const elsewhere = await recorded(me, idOf(second), plainM4a());
    expect((await transcribe(me, idOf(second), elsewhere)).statusCode).toBe(201);
    const stranger = await speaker();
    const theirs = await recorded(stranger.me, stranger.sid, plainM4a());
    expect((await transcribe(stranger.me, stranger.sid, theirs)).statusCode).toBe(201);
    const calls = kit.language.received.length;
    for (const recordingId of [waiting, elsewhere, theirs, `rec_${randomUUID().replaceAll("-", "")}`]) {
      const refused = await say(me, sid, { text: `${named} 43 pouces`, recording_id: recordingId });
      expect([refused.statusCode, codeOf(refused), paramOf(refused)]).toEqual([404, "NOT_FOUND", "recording_id"]);
    }
    expect(kit.language.received.length).toBe(calls);
  });

  it("offers the microphone while the session is open and the voice workflow may run (T69)", async () => {
    const me = await shopper();
    const session = await started(me);
    expect(session["voice_available"]).toBe(true);
    expect((await discard(me, idOf(session))).statusCode).toBe(201);
    expect((await read(me, idOf(session)))["voice_available"]).toBe(false);
  });

  it("offers no microphone, issues no URL and transcribes nothing once no message is left to send a transcript as", async () => {
    const { me, sid } = await speaker();
    const id = await recorded(me, sid, plainM4a());
    await kit.sql`
      UPDATE app.ai_session SET messages_left = 0, version = version + 1, status = 'awaiting_clarification'
      WHERE id = ${sid}`;
    expect((await read(me, sid))["voice_available"]).toBe(false);
    const asked = await ask(me, sid);
    expect([asked.statusCode, codeOf(asked)]).toEqual([409, "STATE_CONFLICT"]);
    const calls = kit.speech.received.length;
    const heard = await transcribe(me, sid, id);
    expect([heard.statusCode, codeOf(heard)]).toEqual([409, "STATE_CONFLICT"]);
    expect(kit.speech.received.length).toBe(calls);
    expect(await sweep()).toBe("swept");
    expect(await recordingOf(id)).toMatchObject({ state: "failed", failure: "ended", removed: true });
  });
});

/** A claim of the one open sweep job, as the worker's (./worker-loop.ts). */
async function claimSweep(): Promise<ClaimedJob> {
  const [row] = await kit.sql<{ id: string; claims: number }[]>`
    UPDATE app.job SET state = 'running', claims = claims + 1, lease_until = now() + interval '1 minute'
    WHERE kind = 'voice.sweep' AND state = 'queued' RETURNING id, claims`;
  if (row === undefined) throw new Error("voice: no sweep job to claim");
  return { id: row.id, kind: "voice.sweep", subjectId: SWEEP_SUBJECT, claim: row.claims, attempt: 1, crashes: 0 };
}

const sweepDeps = () => ({
  sql: kit.sql,
  clock: kit.clock,
  storage: kit.storage,
  language: fakeLanguage(),
  embedding: fakeEmbedding(),
});

/** One run of the sweep from a fresh open job, `batch` rows at most. */
async function sweep(batch?: number): Promise<string> {
  await kit.sql`DELETE FROM app.job WHERE kind = 'voice.sweep'`;
  await ensureVoiceSweep(kit);
  return sweepRecordings(sweepDeps(), await claimSweep(), batch);
}

describe("the `voice.sweep` job (ADR-060; FQ60; T1, T24, T70)", () => {
  afterAll(async () => {
    await kit.sql`DELETE FROM app.job WHERE kind = 'voice.sweep'`;
  });

  it("keeps one open job, due again 15 minutes after a run, at once after a full batch", async () => {
    await kit.sql`DELETE FROM app.job WHERE kind = 'voice.sweep'`;
    await ensureVoiceSweep(kit);
    await ensureVoiceSweep(kit);
    const jobs = await kit.sql<{ state: string; subject_id: string }[]>`
      SELECT state, subject_id FROM app.job WHERE kind = 'voice.sweep'`;
    expect(jobs).toEqual([{ state: "queued", subject_id: SWEEP_SUBJECT }]);
    expect(await sweepRecordings(sweepDeps(), await claimSweep())).toBe("swept");
    const due = async () =>
      (
        await kit.sql<{ state: string; due_ms: number }[]>`
          SELECT state, (extract(epoch FROM run_at - updated_at) * 1000)::float8 AS due_ms
          FROM app.job WHERE kind = 'voice.sweep'`
      )[0];
    expect(await due()).toEqual({ state: "queued", due_ms: SWEEP_EVERY_MS });
    // Two ended sessions' recordings, one row a run: the first run comes back at once.
    const one = await speaker();
    const two = await speaker();
    const ids = [await recorded(one.me, one.sid, null), await recorded(two.me, two.sid, null)];
    expect((await discard(one.me, one.sid)).statusCode).toBe(201);
    expect((await discard(two.me, two.sid)).statusCode).toBe(201);
    expect(await sweepRecordings(sweepDeps(), await claimSweep(), 1)).toBe("more");
    expect(await due()).toEqual({ state: "queued", due_ms: 0 });
    let outcome = "more";
    for (let runs = 0; outcome === "more" && runs < 200; runs += 1) {
      outcome = await sweepRecordings(sweepDeps(), await claimSweep(), 1);
    }
    expect(outcome).toBe("swept");
    for (const id of ids)
      expect(await recordingOf(id)).toMatchObject({ state: "failed", failure: "ended", removed: true });
  });

  it("ends what can't be transcribed any more and removes every file within the day, a late PUT's included", async () => {
    const { me, sid } = await speaker();
    const waiting = await recorded(me, sid, plainM4a());
    const done = await recorded(me, sid, plainM4a());
    expect((await transcribe(me, sid, done)).statusCode).toBe(201);
    const dropped = await started(me);
    const left = await recorded(me, idOf(dropped), plainM4a());
    expect((await discard(me, idOf(dropped))).statusCode).toBe(201);
    // A recording a withdrawal ended before its file arrived, by a URL still working.
    const late = await speaker();
    const made = await ask(late.me, late.sid);
    const lateId = made.json<Json>()["recording_id"] as string;
    expect((await withdraw(late.me)).statusCode).toBe(201);
    expect(await recordingOf(lateId)).toMatchObject({ state: "failed", failure: "withdrawn", removed: true });
    expect(kit.storage.arrive(made.json<Json>()["upload_url"] as string, plainM4a(), "audio/mp4")).toBe(true);
    // A consent no longer current, which no command saw: the sweep ends its recordings.
    const quiet = await speaker();
    const unconsented = await recorded(quiet.me, quiet.sid, plainM4a());
    await kit.sql`
      UPDATE app.voice_consent SET withdrawn_at = given_at + interval '1 second', updated_at = given_at + interval '1 second'
      WHERE user_id = ${quiet.me.id}`;
    // A recording a command holds is left for the next run (SKIP LOCKED).
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.voice_recording WHERE id = ${left} FOR UPDATE`;
      expect(await sweep()).toBe("swept");
      expect((await recordingOf(left))?.state).toBe("pending");
    });
    expect(await recordingOf(unconsented)).toMatchObject({ state: "failed", failure: "withdrawn", removed: true });
    expect(await sweep()).toBe("swept");
    expect(await recordingOf(left)).toMatchObject({ state: "failed", failure: "ended", removed: true });
    expect(stored(left)).toBe(false);
    expect(await recordingOf(waiting)).toMatchObject({ state: "pending", removed: false });
    expect(stored(waiting)).toBe(true);
    expect(await recordingOf(done)).toMatchObject({ state: "transcribed", transcript: FAKE_TRANSCRIPT });
    // The late PUT stays until no URL of its recording can work, then goes.
    expect(stored(lateId)).toBe(true);
    const lateFacts = await recordingOf(lateId);
    const urlEnd = (lateFacts?.url_expires_ms ?? 0) + Number(URL_END_US / 1000n);
    kit.clock.advance(urlEnd - Number(kit.clock.peek().epochMicroseconds / 1000n) - MINUTE_MS);
    expect(await sweep()).toBe("swept");
    expect(stored(lateId)).toBe(true);
    kit.clock.advance(2 * MINUTE_MS);
    expect(await sweep()).toBe("swept");
    expect(stored(lateId)).toBe(false);
    const removedMs = (await recordingOf(lateId))?.removed_ms ?? 0;
    expect(removedMs).toBeGreaterThanOrEqual(urlEnd);
    const removals = kit.storage.calls.filter((each) => each.operation === "remove").length;
    expect(await sweep()).toBe("swept");
    const removedAgain = kit.storage.calls.filter((each) => each.operation === "remove").length;
    expect((await recordingOf(lateId))?.removed_ms).toBe(removedMs);
    expect(removedAgain - removals).toBeLessThanOrEqual(1);
    // 23 hours after its first URL, a recording never transcribed ends; its session still open.
    const facts = await recordingOf(waiting);
    kit.clock.advance((facts?.created_ms ?? 0) + 23 * HOUR_MS - Number(kit.clock.peek().epochMicroseconds / 1000n));
    expect(await sweep()).toBe("swept");
    expect(await recordingOf(waiting)).toMatchObject({ state: "failed", failure: "expired", removed: true });
    expect(stored(waiting)).toBe(false);
    expect((await recordingOf(done))?.transcript).toBe(FAKE_TRANSCRIPT);
    // Its session past its expiry, the transcript is cleared (FQ60).
    kit.clock.advance(2 * HOUR_MS);
    expect(await sweep()).toBe("swept");
    expect(await recordingOf(done)).toMatchObject({ state: "transcribed", transcript: null, removed: true });
  });

  it("removes a file Storage failed to remove as its transcription ended, and retries a run Storage fails", async () => {
    const { me, sid } = await speaker();
    const id = await recorded(me, sid, plainM4a());
    kit.storage.failNext("remove", "unavailable");
    const heard = await transcribe(me, sid, id);
    expect(heard.statusCode, heard.body).toBe(201);
    expect(stored(id)).toBe(true);
    expect(await recordingOf(id)).toMatchObject({ state: "transcribed", removed: false });
    kit.storage.failNext("remove", "unavailable");
    await expect(sweep()).rejects.toMatchObject({ kind: "unavailable" });
    expect(stored(id)).toBe(true);
    expect(await sweep()).toBe("swept");
    expect(stored(id)).toBe(false);
    expect(await recordingOf(id)).toMatchObject({ state: "transcribed", removed: true });
  });
});
