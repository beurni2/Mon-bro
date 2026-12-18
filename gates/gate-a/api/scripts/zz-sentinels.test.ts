// Scratch (Gate A evidence, never committed): the world's planted values (sentinels) and who may read each.
import { writeFileSync } from "node:fs";
import { prepareClock } from "@monbro/api";
import { fakeStorage, recordingSms, testAuth } from "@monbro/api/testing";
import { expect, inject, it } from "vitest";
import { appSql } from "../database.ts";
import { SharedObjects } from "./shared-objects.ts";
import { drawNumbersFrom, plantWorld } from "./world.ts";

it("lists the world's sentinels", { timeout: 20 * 60_000 }, async () => {
  const sql = appSql(4);
  const codes = new Map<string, string>();
  const auth = { ...testAuth(), testCodes: codes };
  const sms = recordingSms(auth);
  const storage = fakeStorage({ objects: new SharedObjects(inject("privacyObjects")) });
  drawNumbersFrom(0, 3);
  const clock = await prepareClock("prod", sql);
  const world = await plantWorld(sql, auth, sms, clock, codes, storage);
  try {
    const lines = [
      `Sentinels planted in the privacy matrix's world: ${String(world.sentinels.length)}.`,
      "Each: its label; the roles that may read it in an answer (none: nobody, in any answer); where only some operations may show it. No log line may carry any of them.",
      "",
    ];
    for (const s of world.sentinels) {
      const also = s.alsoTo === undefined ? [] : "roles" in s.alsoTo ? [s.alsoTo] : s.alsoTo;
      lines.push(
        `- ${s.label}: ${s.visibleTo.length === 0 ? "nobody" : s.visibleTo.join(", ")}` +
          (s.onlyIn ? ` (only in ${s.onlyIn.join(", ")})` : "") +
          (also.length > 0 ? `; also ${also.map((r) => `${r.roles.join(", ")} in ${r.onlyIn.join(", ")}`).join("; ")}` : ""),
      );
    }
    writeFileSync("/tmp/p21/sentinels.txt", lines.join("\n") + "\n");
    expect(world.sentinels.length).toBeGreaterThan(0);
  } finally {
    await world.remove();
    await sql.end({ timeout: 5 });
  }
});
