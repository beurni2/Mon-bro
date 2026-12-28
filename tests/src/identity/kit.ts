// The sign-in tests' kit (docs/plans/stage-0-identity.md, "Tests first"): the API built over the test
// database as `monbro_app`, with the fake clock, fresh keys and a recording SMS adapter, and the
// steps every test takes through it: ask for a code, verify it, enrol, verify the second factor.
// Every number and installation it hands out is removed with what the API wrote for it.
import { API_LINK, buildApp, connect, HEALTH_LINK, runStaffCommand, type StudioRole } from "@monbro/api";
import {
  fakeClock,
  fakeEmbedding,
  fakeLanguage,
  fakeSpeech,
  fakeStorage,
  recordingSms,
  testAuth,
  totpAt,
  type FakeClock,
  type FakeEmbedding,
  type FakeLanguage,
  type FakeSpeech,
  type FakeStorage,
  type RecordingSms,
} from "@monbro/api/testing";
import type { AuthConfig, PartnerAdapter, SimulatedPages } from "@monbro/api/testing";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import type { Sql } from "postgres";
import { installationId, removeAccounts, syntheticNumber } from "../accounts.ts";
import { appSql, databaseUrl } from "../database.ts";

export type Json = Record<string, unknown>;

export const START = "2026-12-02T08:40:00Z";

export interface Kit {
  readonly sql: Sql;
  readonly app: FastifyInstance;
  readonly clock: FakeClock;
  readonly sms: RecordingSms;
  readonly auth: AuthConfig;
  /** The in-memory Storage the app signs uploads with. */
  readonly storage: FakeStorage;
  /** The language model's test adapter: every call it received, and a script for the next ones (T68). */
  readonly language: FakeLanguage;
  /** The embedding model's test adapter: every text it received, and a script for the next calls (T68). */
  readonly embedding: FakeEmbedding;
  /** The speech model's test adapter: what each call received (never the audio), and a script for the next ones. */
  readonly speech: FakeSpeech;
  /** Every log line the app wrote. */
  readonly logs: string[];
  /** A fresh synthetic number, removed at the end. */
  number(): string;
  /** A number the test chose, removed at the end. */
  adopt(phone: string): string;
  /** A fresh installation, its limits removed at the end. */
  installation(): string;
  post(url: string, payload: Json, headers?: Record<string, string>): Promise<LightMyRequestResponse>;
  get(url: string, token?: string): Promise<LightMyRequestResponse>;
  askCode(phone: string, installation: string): Promise<LightMyRequestResponse>;
  /** Asks for a code and verifies it, answering the verify. */
  verifyNew(phone: string, installation: string, client: "app" | "studio"): Promise<LightMyRequestResponse>;
  /** Signs `phone` in to the app from `installation`, and answers the session. */
  signIn(phone: string, installation: string): Promise<{ access: string; refresh: string }>;
  /** Makes `phone` Studio staff through the staff-grant script. */
  grant(phone: string, role?: StudioRole): Promise<void>;
  /** Signs a staff number in with `client: studio` and answers the second factor's token and whether it must enrol. */
  studioToken(phone: string, installation: string): Promise<{ token: string; enrollmentRequired: boolean }>;
  /** Enrols with `token` and answers the secret from the link. */
  enroll(token: string, installation: string): Promise<Buffer>;
  /** The authenticator's code for `secret` at real time (without the clock's offset, ADR-039), `steps` steps on. */
  totp(secret: Buffer, steps?: number): string;
  /** Makes an enrolled staff member and answers its secret (one Studio sign-in spent on it). */
  enrolledStaff(phone: string, role?: StudioRole): Promise<Buffer>;
  close(): Promise<void>;
}

/** RFC 4648's base32, read back from an `otpauth://` link. */
export function fromBase32(text: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of text) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error(`kit: ${char} isn't base32`);
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function secretOf(uri: string): Buffer {
  const secret = new URL(uri).searchParams.get("secret");
  if (!secret) throw new Error("kit: the link has no secret");
  return fromBase32(secret);
}

/** An answer as two numbers' answers are compared: everything but the date and the request's own id. */
export function comparable(answer: LightMyRequestResponse): string {
  const headers = Object.entries(answer.headers)
    .filter(([name]) => name !== "date" && name !== "x-request-id" && name !== "content-length")
    .sort(([a], [b]) => a.localeCompare(b));
  const body = answer.body === "" ? "" : (JSON.parse(answer.body) as Json);
  if (typeof body === "object") delete body["request_id"];
  return JSON.stringify({ status: answer.statusCode, headers, body });
}

interface KitOptions {
  readonly testCodes?: Record<string, string>;
  readonly environment?: "dev" | "prod";
  /** The API on pools of its own within the server's limits (services/api/src/server.ts), not on the tests' one. */
  readonly limited?: boolean;
  /** The payment partner, where the server has one. */
  readonly partner?: PartnerAdapter;
  /** That partner's own pages, which `dev`'s server has. */
  readonly partnerPages?: SimulatedPages;
}

export function makeKit(options: KitOptions = {}): Kit {
  const sql = appSql(6);
  const served =
    options.limited === true
      ? { sql: connect(databaseUrl(), API_LINK), healthSql: connect(databaseUrl(), HEALTH_LINK) }
      : { sql, healthSql: sql };
  const clock = fakeClock(START);
  const auth = testAuth(options.testCodes);
  const sms = recordingSms(auth);
  const logs: string[] = [];
  const storage = fakeStorage();
  const language = fakeLanguage({ keep: true });
  const embedding = fakeEmbedding({ keep: true });
  const speech = fakeSpeech();
  const app = buildApp(
    {
      ...served,
      clock,
      auth,
      sms,
      environment: options.environment ?? "dev",
      storage,
      language,
      embedding,
      speech,
      ...(options.partner === undefined ? {} : { partner: options.partner }),
      ...(options.partnerPages === undefined ? {} : { partnerPages: options.partnerPages }),
    },
    { logStream: { write: (line) => void logs.push(line.trimEnd()) } },
  );
  const phones: string[] = [];
  const installations: string[] = [];

  const kit: Kit = {
    sql,
    app,
    clock,
    sms,
    auth,
    storage,
    language,
    embedding,
    speech,
    logs,
    number() {
      const phone = syntheticNumber();
      phones.push(phone);
      return phone;
    },
    adopt(phone) {
      phones.push(phone);
      return phone;
    },
    installation() {
      const id = installationId();
      installations.push(id);
      return id;
    },
    post: (url, payload, headers = {}) => app.inject({ method: "POST", url, payload, headers }),
    get: (url, token) =>
      app.inject({ method: "GET", url, headers: token === undefined ? {} : { authorization: `Bearer ${token}` } }),
    askCode: (phone, installation) => kit.post("/v1/auth/code", { phone, installation_id: installation }),
    async verifyNew(phone, installation, client) {
      const asked = await kit.askCode(phone, installation);
      if (asked.statusCode !== 202) throw new Error(`kit: the code request answered ${String(asked.statusCode)}`);
      const challenge = asked.json<Json>()["challenge_id"] as string;
      return kit.post("/v1/auth/verify", {
        challenge_id: challenge,
        code: sms.lastCode(phone) ?? "",
        installation_id: installation,
        client,
      });
    },
    async signIn(phone, installation) {
      const answer = await kit.verifyNew(phone, installation, "app");
      if (answer.statusCode !== 200) throw new Error(`kit: the verify answered ${String(answer.statusCode)}`);
      const session = answer.json<Json>()["session"] as Json;
      return { access: session["access_token"] as string, refresh: session["refresh_token"] as string };
    },
    async grant(phone, role = "admin") {
      await runStaffCommand({ sql, clock }, "grant", phone, role);
    },
    async studioToken(phone, installation) {
      const answer = await kit.verifyNew(phone, installation, "studio");
      if (answer.statusCode !== 200) throw new Error(`kit: the studio verify answered ${String(answer.statusCode)}`);
      const body = answer.json<Json>();
      return {
        token: body["second_factor_token"] as string,
        enrollmentRequired: body["enrollment_required"] as boolean,
      };
    },
    async enroll(token, installation) {
      const answer = await kit.post("/v1/auth/second-factor/enrollment", {
        second_factor_token: token,
        installation_id: installation,
      });
      if (answer.statusCode !== 200) throw new Error(`kit: the enrolment answered ${String(answer.statusCode)}`);
      return secretOf(answer.json<Json>()["otpauth_uri"] as string);
    },
    // As an authenticator app shows it: from real time, without dev's offset (ADR-039).
    totp: (secret, steps = 0) => totpAt(secret, clock.peekWall().wallMicroseconds + BigInt(steps) * 30_000_000n),
    async enrolledStaff(phone, role = "admin") {
      await kit.grant(phone, role);
      const installation = kit.installation();
      const { token } = await kit.studioToken(phone, installation);
      const secret = await kit.enroll(token, installation);
      const verified = await kit.post("/v1/auth/second-factor/verify", {
        second_factor_token: token,
        totp_code: kit.totp(secret),
        installation_id: installation,
      });
      if (verified.statusCode !== 200) throw new Error(`kit: the first code answered ${String(verified.statusCode)}`);
      // The next sign-in's code is a later step's: move past this one and the resend timer.
      clock.advance(61_000);
      return secret;
    },
    async close() {
      // T68, in every file: no number this file drew reached the language model, in any form.
      const reached = phones.filter((phone) =>
        language.received.some((call) =>
          [phone, phone.slice(1), phone.slice(4)].some((form) =>
            `${call.instructions}\n${call.context}`.includes(form),
          ),
        ),
      );
      await app.close();
      await removeAccounts(sql, phones, installations);
      await Promise.all([...new Set([sql, served.sql, served.healthSql])].map((pool) => pool.end({ timeout: 5 })));
      if (reached.length > 0) throw new Error(`kit: ${String(reached.length)} drawn numbers reached the model (T68)`);
    },
  };
  return kit;
}
