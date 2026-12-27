// The staff-grant script's process: `pnpm --filter @monbro/api ops:staff <command> <number> [role]`
// (./staff.ts). It reads MONBRO_ENV (`dev` or `prod`) and DATABASE_URL (as `monbro_app`, a secret:
// never printed, T57) from the environment, runs one command, and prints what it did, the number by
// its last two digits only. `ops` runs it from slice 8b; a mistake in the arguments prints the usage
// and changes nothing, and any other failure prints only its kind (one transaction: nothing changed).

import { connect, SCRIPT_LINK } from "../db/connection.ts";
import { errorKind } from "../health.ts";
import { prepareClock } from "../time/clock.ts";
import { runStaffCommand, STAFF_COMMANDS, StaffCommandError, type StaffCommand } from "./staff.ts";

const USAGE = `usage: ops:staff <${STAFF_COMMANDS.join("|")}> <+226XXXXXXXX> [admin|support|finance]`;

function isCommand(value: string | undefined): value is StaffCommand {
  return value !== undefined && (STAFF_COMMANDS as readonly string[]).includes(value);
}

const [command, phone, role, ...rest] = process.argv.slice(2);
if (!isCommand(command) || phone === undefined || rest.length > 0) {
  console.error(USAGE);
  process.exit(2);
}
const url = process.env["DATABASE_URL"];
if (!url) throw new Error("ops:staff: DATABASE_URL is missing");
const environment = process.env["MONBRO_ENV"];
if (environment !== "dev" && environment !== "prod") throw new Error("ops:staff: MONBRO_ENV must be dev or prod");

const sql = connect(url, SCRIPT_LINK);
try {
  const clock = await prepareClock(environment, sql);
  for (const line of await runStaffCommand({ sql, clock }, command, phone, role)) console.log(line);
} catch (error) {
  if (error instanceof StaffCommandError) {
    console.error(`ops:staff: ${error.message}`);
    console.error(USAGE);
    process.exitCode = 2;
  } else {
    // Only the error's class and code: a database error's message can quote a value (T13, T57).
    console.error(
      `ops:staff: failed (${errorKind(error)}); its one transaction was most likely rolled back, so check before running it again`,
    );
    process.exitCode = 1;
  }
} finally {
  await sql.end({ timeout: 5 });
}
