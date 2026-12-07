// Before any test file: the migrations, as `monbro_app`, through the runner the `ops` workflow will
// use (services/api/src/db/migrate.ts). ci's db-bootstrap made the role and the schema first.
import { migrate } from "@monbro/api";
import { appSql, MIGRATIONS } from "./database.ts";

export default async function setup(): Promise<void> {
  const sql = appSql(1);
  try {
    await migrate(sql, MIGRATIONS, (line) => {
      console.log(line);
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}
