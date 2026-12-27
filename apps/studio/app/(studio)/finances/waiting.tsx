// What waits, at the head of Paiements, Remboursements and Versements (spec §33; src/money-health.ts): how many, since
// when, and the way to the oldest. Nothing when nothing waits. When it can't be read, the page says so and stays as
// it is: silence would read as nothing waiting.
import Link from "next/link";

import { call, type MoneyHealthBody } from "../../../src/api.ts";
import { mockCookie } from "../../../src/cookies.ts";
import { pickMoneyHealth, waitingLines, type MoneyHealth, type MoneyPage } from "../../../src/money-health.ts";
import { t } from "../../../src/page-strings.ts";

/** The longest the page waits for its measures: they come beside its list, which never waits longer for them. */
const LONGEST_MS = 3_000;

/** The money's measures for this session, or null when they can't be read. */
export async function moneyHealth(token: string): Promise<MoneyHealth | null> {
  const result = await call<MoneyHealthBody>("getStudioMoneyHealth", {
    method: "get",
    path: "/v1/studio/money-health",
    token,
    mock: await mockCookie(),
    timeoutMs: LONGEST_MS,
  });
  return result.ok ? pickMoneyHealth(result.data) : null;
}

export function Waiting({ health, page }: { readonly health: MoneyHealth | null; readonly page: MoneyPage }) {
  if (health === null) return <p className="secondary">{t("waiting.unavailable")}</p>;
  const lines = waitingLines(health, page);
  if (lines.length === 0) return null;
  return (
    <ul className="waits" aria-label={t("waiting.label")}>
      {lines.map(({ words, link }) => (
        <li key={words}>
          <span>{words}</span>
          {link === null ? null : (
            <Link className="link-button" href={link.href} prefetch={false}>
              {link.label}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
