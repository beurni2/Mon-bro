// The voice tables (db/migrations/0041; ai §11.1; FQ60, FQ96; ADR-060, ADR-064; T13, T70;
// docs/plans/stage-2a-voice.md section 3): a consent keeps its times in order and is never deleted; a
// recording's state fits its failure, its end, its transcript and its key, within the contract's sizes; its
// owner, session, declared facts and first instant never change; its states move forward alone, a
// transcription that found no file back to `pending` included; an ended recording only has its file removed
// again, later, and its transcript cleared; no row is deleted or truncated; a lease names a recording that
// is there. Every write here is rolled back (closed.test.ts checks row-level security on every table).
import type { PendingQuery, Row, TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";
const T0 = "9990-02-02T08:00:00Z";
const T1 = "9990-02-02T08:01:00Z";
const T2 = "9990-02-02T08:02:00Z";
const T3 = "9990-02-02T08:03:00Z";
const URL_END = "9990-02-02T09:58:00Z";
const SHA = Buffer.alloc(32, 7);
const KEY = "0f0b6b5e-0d1f-4d8a-9a43-3c3a2d6f1e11";

interface Owner {
  readonly user: string;
  readonly session: string;
}

/** An account and its guidance session, as createIntentGuidance writes one (0038). */
async function owner(tx: TransactionSql): Promise<Owner> {
  const user = randomId("usr");
  const session = randomId("aig");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${T0}, ${T0})`;
  await tx`
    INSERT INTO app.ai_session (id, user_id, mode, status, version, terms, step, candidates, extra_zone_ids,
                                messages_left, prompt_version, response_version, intent_id, created_at, updated_at,
                                expires_at)
    VALUES (${session}, ${user}, 'individual_search', 'created', 1,
            ${tx.json({ requirements: [], unknown_keys: [] })}, ${tx.json({ component: "describe" })}, '[]'::jsonb,
            '{}'::text[], 30, 1, 1, NULL, ${T0}, ${T0}, ${T0}::timestamptz + interval '24 hours')`;
  return { user, session };
}

interface Recording {
  id?: string;
  contentType?: string;
  byteSize?: number;
  durationMs?: number;
  state?: string;
  failure?: string | null;
  audioMs?: number | null;
  key?: string | null;
  sha?: Buffer | null;
  transcript?: string | null;
  urlExpiresAt?: string;
  createdAt?: string;
  updatedAt?: string;
  endedAt?: string | null;
  removedAt?: string | null;
}

/** A recording of `at`'s session, pending unless `row` says otherwise; its id. */
async function recording(tx: TransactionSql, at: Owner, row: Recording = {}): Promise<string> {
  const id = row.id ?? randomId("rec");
  await tx`
    INSERT INTO app.voice_recording (id, user_id, session_id, content_type, byte_size, duration_ms, state, failure,
                                     audio_ms, transcribe_key, transcribe_sha256, transcript, url_expires_at,
                                     created_at, updated_at, ended_at, removed_at)
    VALUES (${id}, ${at.user}, ${at.session}, ${row.contentType ?? "audio/mp4"}, ${row.byteSize ?? 4096},
            ${row.durationMs ?? 3000}, ${row.state ?? "pending"}, ${row.failure ?? null},
            ${row.audioMs === undefined ? null : row.audioMs}, ${row.key ?? null}, ${row.sha ?? null},
            ${row.transcript ?? null}, ${row.urlExpiresAt ?? URL_END}, ${row.createdAt ?? T0},
            ${row.updatedAt ?? T0}, ${row.endedAt ?? null}, ${row.removedAt ?? null})`;
  return id;
}

const transcribed: Recording = {
  state: "transcribed",
  audioMs: 3000,
  key: KEY,
  sha: SHA,
  transcript: "Un téléviseur de 43 pouces",
  updatedAt: T1,
  endedAt: T1,
  removedAt: T1,
};

describe("the voice tables (0041)", () => {
  it("keep a consent's times in order, and never delete one", async () => {
    await rolledBack(sql, async (tx) => {
      const at = await owner(tx);
      const consent = (sp: TransactionSql, version: number, given: string, withdrawn: string | null, updated: string) =>
        sp`
          INSERT INTO app.voice_consent (user_id, given_version, given_at, withdrawn_at, updated_at)
          VALUES (${at.user}, ${version}, ${given}, ${withdrawn}, ${updated})`;
      expect(await sqlState(tx, (sp) => consent(sp, 0, T0, null, T0))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => consent(sp, 1, T1, T0, T1))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => consent(sp, 1, T1, null, T0))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => consent(sp, 1, T0, T2, T1))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => consent(sp, 1, T0, T1, T1))).toBe("none");
      expect(await sqlState(tx, (sp) => consent(sp, 1, T2, null, T2))).toBe("23505");
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.voice_consent WHERE user_id = ${at.user}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.voice_consent`)).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`
            UPDATE app.voice_consent SET given_at = ${T2}, withdrawn_at = NULL, updated_at = ${T2}
            WHERE user_id = ${at.user}`,
        ),
      ).toBe("none");
    });
  });

  it("keep a recording's state with its failure, end, transcript and key, within the contract's sizes", async () => {
    await rolledBack(sql, async (tx) => {
      const at = await owner(tx);
      const allowed: Record<string, Recording> = {
        "a pending recording": {},
        "the longest and largest": { byteSize: 1_000_000, durationMs: 30_000 },
        "a transcription under way": { state: "transcribing", key: KEY, sha: SHA, updatedAt: T1 },
        "a transcribed recording": transcribed,
        "its transcript cleared": { ...transcribed, transcript: null },
        "a failed recording, its file not yet removed": {
          state: "failed",
          failure: "unclear",
          audioMs: 500,
          updatedAt: T1,
          endedAt: T1,
        },
      };
      for (const [name, row] of Object.entries(allowed)) {
        expect(await sqlState(tx, (sp) => recording(sp, at, row)), name).toBe("none");
      }
      for (const failure of ["type", "size", "too_long", "unclear", "unavailable", "withdrawn", "ended", "expired"]) {
        const row = { state: "failed", failure, updatedAt: T1, endedAt: T1 };
        expect(await sqlState(tx, (sp) => recording(sp, at, row)), failure).toBe("none");
      }
      const refused: Record<string, Recording> = {
        "another type": { contentType: "audio/mpeg" },
        "an empty file": { byteSize: 0 },
        "past 1 MB": { byteSize: 1_000_001 },
        "no length": { durationMs: 0 },
        "past 30 seconds": { durationMs: 30_001 },
        "a state that isn't one": { state: "heard" },
        "a failure that isn't one": { state: "failed", failure: "noise", updatedAt: T1, endedAt: T1 },
        "a failure on a pending recording": { failure: "unclear" },
        "failed without why": { state: "failed", updatedAt: T1, endedAt: T1 },
        "ended without its end": { ...transcribed, endedAt: null, removedAt: null },
        "pending with an end": { endedAt: T1, updatedAt: T1 },
        "a transcript before it's transcribed": { transcript: "Un téléviseur" },
        "an empty transcript": { ...transcribed, transcript: "" },
        "a transcript past 500 characters": { ...transcribed, transcript: "a".repeat(501) },
        "a key without its hash": { state: "transcribing", key: KEY, updatedAt: T1 },
        "a hash of another size": { state: "transcribing", key: KEY, sha: Buffer.alloc(31), updatedAt: T1 },
        "transcribing without a key": { state: "transcribing", updatedAt: T1 },
        "removed before it ended": { removedAt: T1, updatedAt: T1 },
        "removed before its end": { ...transcribed, removedAt: T0 },
        "a URL that ended as it began": { urlExpiresAt: T0 },
        "changed before it was made": { createdAt: T1, updatedAt: T0, urlExpiresAt: URL_END },
        "ended before it was made": { state: "failed", failure: "type", createdAt: T1, updatedAt: T1, endedAt: T0 },
        "a negative length heard": { ...transcribed, audioMs: -1 },
      };
      for (const [name, row] of Object.entries(refused)) {
        expect(await sqlState(tx, (sp) => recording(sp, at, row)), name).toBe(CHECK);
      }
      // Of an account and a session that are there.
      const stranger = { user: randomId("usr"), session: at.session };
      expect(await sqlState(tx, (sp) => recording(sp, stranger))).toBe(FOREIGN_KEY);
    });
  });

  it("keep a recording's owner, session, declared facts and first instant, and move its states forward alone", async () => {
    await rolledBack(sql, async (tx) => {
      const at = await owner(tx);
      const other = await owner(tx);
      const id = await recording(tx, at);
      const change = (sp: TransactionSql, set: (q: TransactionSql) => PendingQuery<Row[]>) =>
        sp`UPDATE app.voice_recording SET ${set(sp)} WHERE id = ${id}`;
      for (const [name, set] of [
        ["its owner", (q: TransactionSql) => q`user_id = ${other.user}`],
        ["its session", (q: TransactionSql) => q`session_id = ${other.session}`],
        ["its size", (q: TransactionSql) => q`byte_size = 4097`],
        ["its length", (q: TransactionSql) => q`duration_ms = 2999`],
        ["its first instant", (q: TransactionSql) => q`created_at = ${T1}, updated_at = ${T1}`],
      ] as const) {
        expect(await sqlState(tx, (sp) => change(sp, set)), name).toBe(REFUSED);
      }
      // A URL signed again moves its end; nothing moves back.
      expect(
        await sqlState(tx, (sp) =>
          change(sp, (q) => q`url_expires_at = ${T3}::timestamptz + interval '2 hours', updated_at = ${T1}`),
        ),
      ).toBe("none");
      expect(await sqlState(tx, (sp) => change(sp, (q) => q`updated_at = ${T0}`))).toBe(REFUSED);
      // Straight to transcribed: refused; through transcribing, back to pending (no file yet), then on.
      expect(
        await sqlState(tx, (sp) =>
          change(
            sp,
            (q) => q`state = 'transcribed', transcribe_key = ${KEY}, transcribe_sha256 = ${SHA},
               transcript = 'Un frigo', ended_at = ${T1}, updated_at = ${T1}`,
          ),
        ),
      ).toBe(REFUSED);
      const lease = (sp: TransactionSql) =>
        change(
          sp,
          (q) => q`state = 'transcribing', transcribe_key = ${KEY}, transcribe_sha256 = ${SHA},
                   updated_at = ${T1}`,
        );
      expect(await sqlState(tx, lease)).toBe("none");
      expect(
        await sqlState(tx, (sp) =>
          change(sp, (q) => q`state = 'pending', transcribe_key = NULL, transcribe_sha256 = NULL, updated_at = ${T1}`),
        ),
      ).toBe("none");
      expect(await sqlState(tx, lease)).toBe("none");
      expect(
        await sqlState(tx, (sp) =>
          change(
            sp,
            (q) =>
              q`state = 'transcribed', transcript = 'Un frigo', audio_ms = 3000, ended_at = ${T2}, updated_at = ${T2}`,
          ),
        ),
      ).toBe("none");
      // Ended: its file removed, later and later, and its transcript cleared; nothing else.
      for (const [name, set] of [
        ["back to pending", (q: TransactionSql) => q`state = 'pending', transcript = NULL, ended_at = NULL`],
        ["failed after all", (q: TransactionSql) => q`state = 'failed', failure = 'unclear', transcript = NULL`],
        ["another transcript", (q: TransactionSql) => q`transcript = 'Un téléviseur'`],
        ["another length heard", (q: TransactionSql) => q`audio_ms = 2000`],
        ["another end", (q: TransactionSql) => q`ended_at = ${T3}, updated_at = ${T3}`],
        ["another key", (q: TransactionSql) => q`transcribe_key = 'other'`],
        [
          "a URL signed after its end",
          (q: TransactionSql) => q`url_expires_at = ${T3}::timestamptz + interval '3 hours'`,
        ],
      ] as const) {
        expect(await sqlState(tx, (sp) => change(sp, set)), name).toBe(REFUSED);
      }
      expect(await sqlState(tx, (sp) => change(sp, (q) => q`removed_at = ${T2}, updated_at = ${T2}`))).toBe("none");
      expect(await sqlState(tx, (sp) => change(sp, (q) => q`removed_at = ${T3}, updated_at = ${T3}`))).toBe("none");
      expect(await sqlState(tx, (sp) => change(sp, (q) => q`removed_at = ${T2}`))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, (q) => q`removed_at = NULL`))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => change(sp, (q) => q`transcript = NULL`))).toBe("none");
      expect(await sqlState(tx, (sp) => change(sp, (q) => q`transcript = 'Un frigo'`))).toBe(REFUSED);
      // A failed one ends the same way.
      const failed = await recording(tx, at, { state: "failed", failure: "withdrawn", updatedAt: T1, endedAt: T1 });
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.voice_recording SET state = 'pending', failure = NULL, ended_at = NULL WHERE id = ${failed}`,
        ),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.voice_recording SET removed_at = ${T2}, updated_at = ${T2} WHERE id = ${failed}`,
        ),
      ).toBe("none");
    });
  });

  it("never delete or truncate a recording, and lease only one that is there", async () => {
    await rolledBack(sql, async (tx) => {
      const at = await owner(tx);
      const id = await recording(tx, at);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.voice_recording WHERE id = ${id}`)).toBe(REFUSED);
      // With the leases that name recordings, as a truncation must take them too.
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.voice_recording, app.ai_call`)).toBe(REFUSED);
      const lease = (sp: TransactionSql, recordingId: string) => sp`
        INSERT INTO app.ai_call (user_id, session_id, idempotency_key, request_sha256, started_at, lease_until,
                                 recording_id)
        VALUES (${at.user}, ${at.session}, ${KEY}, ${SHA}, ${T0}, ${T1}, ${recordingId})`;
      expect(await sqlState(tx, (sp) => lease(sp, randomId("rec")))).toBe(FOREIGN_KEY);
      expect(await sqlState(tx, (sp) => lease(sp, id))).toBe("none");
    });
  });
});
